import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  AnyColumn,
  SQL,
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  lte,
  sql,
} from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;

export interface RankingRow {
  userId: string;
  alias: string;
  avatarUrl: string | null;
  points: number;
  rank: number;
}

export interface RankingFilter {
  viewerId?: string;
  category?: 'all' | 'friends' | 'age' | 'gender';
  search?: string;
  clubId?: string;
}

export interface RankingTraits {
  idade: number | null;
  genero: string | null;
}

export interface RankingMoverRow extends RankingRow {
  previousRank: number;
}

/** Colunas da subconsulta de ranking usadas para montar filtros. */
interface RankedSubquery {
  userId: AnyColumn;
  alias: AnyColumn;
}

@Injectable()
export class RankingRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /**
   * Subconsulta base do ranking: soma do ledger por usuário e posição
   * num instante `asOf`. Usada pelo ranking atual, pelo histórico e pelos deltas.
   * Com `clubId`, a classificação considera somente membros do clube.
   */
  private rankedQuery(asOf: Date, since: Date | null, clubId?: string | null) {
    const pointConditions: SQL[] = [
      lte(schema.pointTransactions.earnedAt, asOf),
    ];
    if (since)
      pointConditions.push(gte(schema.pointTransactions.earnedAt, since));

    const totals = this.db
      .select({
        userId: schema.pointTransactions.userId,
        points:
          sql<number>`coalesce(sum(${schema.pointTransactions.points}), 0)::int`.as(
            'points',
          ),
      })
      .from(schema.pointTransactions)
      .where(and(...pointConditions))
      .groupBy(schema.pointTransactions.userId)
      .as('totals');

    return (
      this.db
        .select({
          userId: schema.users.id,
          alias: schema.users.alias,
          avatarUrl: schema.profiles.avatarUrl,
          points: sql<number>`coalesce(${totals.points}, 0)::int`.as('points'),
          rank: sql<number>`row_number() over (
          order by coalesce(${totals.points}, 0) desc,
                   ${schema.users.createdAt} asc,
                   ${schema.users.alias} asc
        )::int`.as('rank'),
        })
        .from(schema.users)
        .leftJoin(totals, eq(schema.users.id, totals.userId))
        .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
        // Sem isso, usuários criados depois de `asOf` apareceriam no passado com 0 pt.
        .where(
          and(
            lte(schema.users.createdAt, asOf),
            this.leaderboardsEnabled(),
            clubId ? this.clubMembership(clubId) : undefined,
          ),
        )
    );
  }

  /** Opt-out `privacy.activityVisibility.leaderboards=false`. */
  private leaderboardsEnabled(): SQL {
    return sql`COALESCE((
      SELECT us.settings -> 'privacy.activityVisibility' ->> 'leaderboards'
      FROM ${schema.userSettings} us
      WHERE us.user_id = ${schema.users.id}
    ), 'true') <> 'false'`;
  }

  /** Restringe a classificação aos atletas pertencentes ao clube. */
  private clubMembership(clubId: string): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(schema.clubMembers)
        .where(
          and(
            eq(schema.clubMembers.clubId, clubId),
            eq(schema.clubMembers.userId, schema.users.id),
          ),
        ),
    );
  }

  /** Ranking. `since` filtra a janela; `asOf` permite posições históricas. */
  async leaderboard(
    asOf: Date,
    since: Date | null,
    limit: number,
    offset: number,
    filter: RankingFilter = {},
  ): Promise<RankingRow[]> {
    const ranked = this.rankedQuery(asOf, since, filter.clubId).as('ranked');
    const conditions = await this.filterConditions(ranked, filter);

    const query = this.db.select().from(ranked).orderBy(asc(ranked.rank));
    const filtered = conditions.length
      ? query.where(and(...conditions))
      : query;
    return filtered.limit(limit).offset(offset);
  }

  /** Características do visitante usadas nas categorias "Idade" e "Género". */
  async viewerTraits(userId: string): Promise<RankingTraits> {
    const [row] = await this.db
      .select({ idade: schema.profiles.idade, genero: schema.profiles.genero })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, userId))
      .limit(1);
    return { idade: row?.idade ?? null, genero: row?.genero ?? null };
  }

  /** Posições de um conjunto de usuários num instante passado (para o delta). */
  async ranksAt(
    asOf: Date,
    userIds: string[],
    clubId?: string | null,
  ): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();

    const ranked = this.rankedQuery(asOf, null, clubId).as('ranked');
    const rows = await this.db
      .select({ userId: ranked.userId, rank: ranked.rank })
      .from(ranked)
      .where(inArray(ranked.userId, userIds));

    return new Map(rows.map((row) => [row.userId, row.rank]));
  }

  /** Quem mais ganhou e quem mais perdeu posições entre dois instantes. */
  async movers(
    asOf: Date,
    previousAsOf: Date,
    limit: number,
  ): Promise<{ up: RankingMoverRow[]; down: RankingMoverRow[] }> {
    const current = this.rankedQuery(asOf, null).as('current_rank');
    const previous = this.rankedQuery(previousAsOf, null).as('previous_rank');

    // O Drizzle não qualifica colunas definidas via `sql.as()` ao juntar duas
    // subconsultas com os mesmos nomes ("points"/"rank"), o que gera
    // "column reference is ambiguous" no Postgres. Qualificamos à mão.
    const currentRank = sql<number>`"current_rank"."rank"`;
    const currentPoints = sql<number>`"current_rank"."points"`;
    const previousRank = sql<number>`"previous_rank"."rank"`;
    const delta = sql<number>`${previousRank} - ${currentRank}`;

    const base = () =>
      this.db
        .select({
          userId: current.userId,
          alias: current.alias,
          avatarUrl: current.avatarUrl,
          points: currentPoints,
          rank: currentRank,
          previousRank,
        })
        .from(current)
        .innerJoin(previous, eq(previous.userId, current.userId));

    const [up, down] = await Promise.all([
      base()
        .where(and(sql`${currentPoints} > 0`, sql`${delta} > 0`))
        .orderBy(desc(delta), asc(currentRank))
        .limit(limit),
      base()
        .where(and(sql`${currentPoints} > 0`, sql`${delta} < 0`))
        .orderBy(asc(delta), asc(currentRank))
        .limit(limit),
    ]);

    return { up, down };
  }

  async findPosition(userId: string, asOf: Date, since: Date | null) {
    const ranked = this.rankedQuery(asOf, since).as('ranked');
    const [row] = await this.db
      .select()
      .from(ranked)
      .where(eq(ranked.userId, userId))
      .limit(1);
    return row ?? null;
  }

  /* ----------------------------- Auxiliares ---------------------------- */

  private async filterConditions(
    ranked: RankedSubquery,
    filter: RankingFilter,
  ): Promise<SQL[]> {
    const conditions: SQL[] = [];

    const search = filter.search?.trim();
    if (search) {
      conditions.push(ilike(ranked.alias, `%${search}%`));
    }

    if (!filter.viewerId) return conditions;

    if (filter.category === 'friends') {
      conditions.push(
        exists(
          this.db
            .select({ one: sql`1` })
            .from(schema.follows)
            .where(
              and(
                eq(schema.follows.followerId, filter.viewerId),
                eq(schema.follows.followingId, ranked.userId),
              ),
            ),
        ),
      );
    }

    if (filter.category === 'age' || filter.category === 'gender') {
      const traits = await this.viewerTraits(filter.viewerId);

      if (filter.category === 'age' && traits.idade != null) {
        const bucketStart = Math.floor(traits.idade / 10) * 10;
        conditions.push(
          exists(
            this.db
              .select({ one: sql`1` })
              .from(schema.profiles)
              .where(
                and(
                  eq(schema.profiles.userId, ranked.userId),
                  sql`${schema.profiles.idade} between ${bucketStart} and ${bucketStart + 9}`,
                ),
              ),
          ),
        );
      }

      if (filter.category === 'gender' && traits.genero) {
        conditions.push(
          exists(
            this.db
              .select({ one: sql`1` })
              .from(schema.profiles)
              .where(
                and(
                  eq(schema.profiles.userId, ranked.userId),
                  sql`${schema.profiles.genero} = ${traits.genero}`,
                ),
              ),
          ),
        );
      }
    }

    return conditions;
  }
}
