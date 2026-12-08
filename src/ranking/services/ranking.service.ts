import { Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import {
  HistoryRange,
  RankingChangesQueryDto,
  RankingComparison,
  RankingEvolutionQueryDto,
  RankingLeaderboardQueryDto,
  RankingPeriod,
  RankingQueryDto,
} from '../dtos/ranking-queries.dto';
import {
  RankingRepository,
  RankingRow,
} from '../repositories/ranking.repository';
import { PointsService, POINT_RULES } from './points.service';
import { RankingCacheService } from './ranking-cache.service';

const DAY_MS = 86_400_000;

@Injectable()
export class RankingService {
  constructor(
    private readonly repository: RankingRepository,
    private readonly pointsService: PointsService,
    private readonly cache: RankingCacheService,
  ) {}

  async leaderboard(
    query: RankingLeaderboardQueryDto,
    pagination: PaginationDto,
    viewerId?: string,
  ) {
    const period = query.period ?? 'all';
    const compare = query.compare ?? 'week';
    const category = query.category ?? 'all';
    const search = query.search?.trim() || undefined;
    const clubId = query.clubId?.trim() || undefined;
    const limit = pagination.limit ?? 20;
    const offset = pagination.offset ?? 0;
    const now = new Date();
    const since = this.periodStart(period, now);
    const comparisonSince = this.comparisonStart(period, compare, now);

    return this.cache.wrap(
      [
        'leaderboard',
        period,
        compare,
        category,
        search,
        clubId,
        limit,
        offset,
        viewerId,
      ],
      async () => {
        const rows = await this.repository.leaderboard(
          now,
          since,
          limit,
          offset,
          { viewerId, category, search, clubId },
        );
        const previousRanks = await this.repository.ranksAt(
          comparisonSince,
          rows.map((row) => row.userId),
          clubId,
        );

        return {
          period,
          compare,
          since,
          comparisonSince,
          category,
          members: rows.map((row) =>
            this.toMemberWithDelta(row, previousRanks.get(row.userId)),
          ),
        };
      },
    );
  }

  /** Quem mais avançou e quem mais perdeu posições na janela comparada. */
  async changes(query: RankingChangesQueryDto) {
    const period = query.period ?? 'all';
    const compare = query.compare ?? 'period';
    const limit = query.limit ?? 5;
    const now = new Date();
    const comparisonSince = this.comparisonStart(period, compare, now);

    return this.cache.wrap(['changes', period, compare, limit], async () => {
      const { up, down } = await this.repository.movers(
        now,
        comparisonSince,
        limit,
      );

      return {
        period,
        compare,
        since: comparisonSince,
        up: up.map((row) => this.toMemberWithDelta(row, row.previousRank)),
        down: down.map((row) => this.toMemberWithDelta(row, row.previousRank)),
      };
    });
  }

  /** Dados completos da tela "Evolução no Ranking" em uma única chamada. */
  async evolution(userId: string, query: RankingEvolutionQueryDto) {
    const period = query.period ?? 'all';
    const historyRange = query.history ?? '4w';
    const now = new Date();
    const since = this.periodStart(period, now);

    const position = await this.requirePosition(userId, now, since);
    const [history, neighbors, statement] = await Promise.all([
      this.positionHistory(userId, historyRange),
      this.neighbors(position.rank, now, since),
      this.pointsService.statement(userId, { limit: 6, offset: 0 }),
    ]);

    const previousRank = history[0]?.position ?? position.rank;
    const positionsGained = previousRank - position.rank;
    const needed = neighbors.ahead
      ? Math.max(0, neighbors.ahead.points - position.points)
      : 0;
    const margin = neighbors.behind
      ? Math.max(0, position.points - neighbors.behind.points)
      : 0;

    return {
      period,
      historyRange,
      generatedAt: now,
      hero: {
        position: position.rank,
        positionLabel: this.ordinal(position.rank),
        points: position.points,
        positionsGained,
        changeLabel:
          positionsGained > 0
            ? `+${positionsGained} posições`
            : positionsGained < 0
              ? `${positionsGained} posições`
              : 'Mesma posição',
      },
      rivals: {
        ahead: neighbors.ahead
          ? {
              ...this.toMember(neighbors.ahead),
              pointsNeeded: needed,
              label: `+${needed} pt necessários`,
            }
          : null,
        behind: neighbors.behind
          ? {
              ...this.toMember(neighbors.behind),
              pointsMargin: margin,
              label: `+${margin} pt de folga`,
            }
          : null,
      },
      history: {
        range: historyRange,
        points: history,
      },
      suggestions: this.buildSuggestions(needed, neighbors.ahead?.alias),
      statement,
    };
  }

  async me(userId: string, query: RankingQueryDto) {
    const period = query.period ?? 'all';
    const now = new Date();
    const since = this.periodStart(period, now);
    const comparisonSince = this.comparisonStart(period, 'period', now);

    return this.cache.wrap(['me', userId, period], async () => {
      const position = await this.requirePosition(userId, now, since);
      const neighbors = await this.neighbors(position.rank, now, since);
      const previousRanks = await this.repository.ranksAt(comparisonSince, [
        userId,
      ]);

      return {
        period,
        comparisonSince,
        me: this.toMemberWithDelta(position, previousRanks.get(userId)),
        rivals: {
          ahead: neighbors.ahead ? this.toMember(neighbors.ahead) : null,
          behind: neighbors.behind ? this.toMember(neighbors.behind) : null,
        },
      };
    });
  }

  async history(userId: string, range: HistoryRange) {
    return this.positionHistory(userId, range);
  }

  async suggestions(userId: string, query: RankingQueryDto) {
    const now = new Date();
    const since = this.periodStart(query.period ?? 'all', now);
    const position = await this.requirePosition(userId, now, since);
    const neighbors = await this.neighbors(position.rank, now, since);
    const needed = neighbors.ahead
      ? Math.max(0, neighbors.ahead.points - position.points)
      : 0;
    return this.buildSuggestions(needed, neighbors.ahead?.alias);
  }

  statement(userId: string, pagination: PaginationDto) {
    return this.pointsService.statement(userId, pagination);
  }

  /* ----------------------------- Auxiliares ---------------------------- */

  private async requirePosition(
    userId: string,
    asOf: Date,
    since: Date | null,
  ) {
    const position = await this.repository.findPosition(userId, asOf, since);
    if (!position) throw new EntityNotFoundError('Usuário não encontrado');
    return position;
  }

  private async neighbors(rank: number, asOf: Date, since: Date | null) {
    const rows = await this.repository.leaderboard(
      asOf,
      since,
      3,
      Math.max(0, rank - 2),
    );
    return {
      ahead: rows.find((row) => row.rank === rank - 1) ?? null,
      behind: rows.find((row) => row.rank === rank + 1) ?? null,
    };
  }

  private async positionHistory(userId: string, range: HistoryRange) {
    const buckets = this.buckets(range);
    const positions = await Promise.all(
      buckets.map(async (bucket, index) => {
        const row = await this.repository.findPosition(
          userId,
          index === buckets.length - 1 ? new Date() : bucket.end,
          null,
        );
        return {
          label: bucket.label,
          asOf: index === buckets.length - 1 ? new Date() : bucket.end,
          position: row?.rank ?? null,
          points: row?.points ?? 0,
        };
      }),
    );
    return positions;
  }

  private buckets(range: HistoryRange) {
    const now = new Date();
    if (range === '3m') {
      return Array.from({ length: 3 }, (_, index) => {
        const offset = 2 - index;
        const end = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth() - offset + 1,
            0,
            23,
            59,
            59,
            999,
          ),
        );
        return {
          label: index === 2 ? 'Atual' : `Mês ${index + 1}`,
          end,
        };
      });
    }

    return Array.from({ length: 4 }, (_, index) => {
      const offset = 3 - index;
      const start = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() - offset * 7,
        ),
      );
      const weekday = start.getUTCDay() || 7;
      start.setUTCDate(start.getUTCDate() - weekday + 1);
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 7);
      end.setUTCMilliseconds(end.getUTCMilliseconds() - 1);
      if (index === 3) end.setTime(now.getTime());
      return { label: index === 3 ? 'Atual' : `Sem ${index + 1}`, end };
    });
  }

  private periodStart(period: RankingPeriod, now: Date): Date | null {
    if (period === 'all') return null;
    if (period === 'year') {
      return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    }
    if (period === 'month') {
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    }
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const weekday = start.getUTCDay() || 7;
    start.setUTCDate(start.getUTCDate() - weekday + 1);
    return start;
  }

  /** Instante de referência para "avançou/perdeu posições". */
  private comparisonStart(
    period: RankingPeriod,
    compare: RankingComparison,
    now: Date,
  ): Date {
    if (compare === 'day') return new Date(now.getTime() - DAY_MS);
    if (compare === 'week') return this.periodStart('week', now) as Date;
    if (compare === 'month') return this.periodStart('month', now) as Date;
    // 'period': início da janela escolhida; para "all" usa os últimos 7 dias.
    return (
      this.periodStart(period, now) ?? new Date(now.getTime() - 7 * DAY_MS)
    );
  }

  private buildSuggestions(needed: number, rivalAlias?: string) {
    const quickPoints =
      5 * POINT_RULES.RUN_PER_KM + POINT_RULES.RUN_TEMPO_BONUS;
    const repeat = Math.max(1, Math.ceil(needed / quickPoints));
    const target = rivalAlias ? ` para alcançar ${rivalAlias}` : '';

    return [
      {
        id: 'quick-run',
        icon: 'person-running',
        title: 'Corrida Rápida de 5 km',
        description:
          repeat > 1
            ? `Repita ${repeat}x${target}`
            : `Soma pontos suficientes${target}`,
        points: quickPoints,
      },
      {
        id: 'tempo-run',
        icon: 'bolt',
        title: 'Treino de Ritmo (Pace < 4\'40")',
        description: 'Bônus de velocidade para a classificação semanal',
        points: POINT_RULES.RUN_TEMPO_BONUS,
      },
    ];
  }

  private ordinal(rank: number): string {
    return `${rank}º`;
  }

  private toMember(row: RankingRow) {
    return {
      rank: row.rank,
      userId: row.userId,
      alias: row.alias,
      avatarUrl: row.avatarUrl,
      points: row.points,
      positionLabel: this.ordinal(row.rank),
    };
  }

  /** Membro com a variação de posição face ao instante de comparação. */
  private toMemberWithDelta(row: RankingRow, previousRank?: number) {
    const positionDelta = previousRank != null ? previousRank - row.rank : null;

    return {
      ...this.toMember(row),
      previousRank: previousRank ?? null,
      positionDelta,
      direction:
        positionDelta == null
          ? ('new' as const)
          : positionDelta > 0
            ? ('up' as const)
            : positionDelta < 0
              ? ('down' as const)
              : ('same' as const),
    };
  }
}
