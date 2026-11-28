import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { SQL, and, asc, eq, gte, lte, sql } from 'drizzle-orm';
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

@Injectable()
export class RankingRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Ranking global. `since` filtra a janela; `asOf` permite posições históricas. */
  async leaderboard(
    asOf: Date,
    since: Date | null,
    limit: number,
    offset: number,
    userId?: string,
  ): Promise<RankingRow[]> {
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

    // A posição é calculada antes do filtro do usuário; caso contrário,
    // uma consulta individual sempre devolveria o rank 1.
    const ranked = this.db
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
      .as('ranked');

    const query = this.db.select().from(ranked).orderBy(asc(ranked.rank));
    const filtered = userId ? query.where(eq(ranked.userId, userId)) : query;
    return filtered.limit(limit).offset(offset);
  }

  async findPosition(userId: string, asOf: Date, since: Date | null) {
    const [row] = await this.leaderboard(asOf, since, 1, 0, userId);
    return row ?? null;
  }
}
