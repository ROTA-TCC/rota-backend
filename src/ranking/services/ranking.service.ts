import { Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import {
  HistoryRange,
  RankingEvolutionQueryDto,
  RankingPeriod,
  RankingQueryDto,
} from '../dtos/ranking-queries.dto';
import {
  RankingRepository,
  RankingRow,
} from '../repositories/ranking.repository';
import { PointsService, POINT_RULES } from './points.service';

@Injectable()
export class RankingService {
  constructor(
    private readonly repository: RankingRepository,
    private readonly pointsService: PointsService,
  ) {}

  async leaderboard(query: RankingQueryDto, pagination: PaginationDto) {
    const period = query.period ?? 'all';
    const now = new Date();
    const since = this.periodStart(period, now);
    const rows = await this.repository.leaderboard(
      now,
      since,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );

    return {
      period,
      since,
      members: rows.map((row) => this.toMember(row)),
    };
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
    const position = await this.requirePosition(userId, now, since);
    const neighbors = await this.neighbors(position.rank, now, since);

    return {
      period,
      me: this.toMember(position),
      rivals: {
        ahead: neighbors.ahead ? this.toMember(neighbors.ahead) : null,
        behind: neighbors.behind ? this.toMember(neighbors.behind) : null,
      },
    };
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
}
