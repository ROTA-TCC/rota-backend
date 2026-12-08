import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { PointsRepository } from '../repositories/points.repository';
import { RANKING_POINTS_AWARDED } from '../ranking.events';
import * as schema from '../../drizzle/schema';

export const POINT_RULES = {
  RUN_PER_KM: 4,
  RUN_FAST_BONUS: 10,
  RUN_TEMPO_BONUS: 30,
  BIKE_PER_KM: 1,
  STREAK: 25,
  CHALLENGE: 50,
} as const;

export interface ActivityAward {
  userId: string;
  activityId: string;
  type: schema.ActivityType;
  distanceMeters: number;
  averagePace: number | null;
  startTime: Date;
}

@Injectable()
export class PointsService {
  constructor(
    private readonly repository: PointsRepository,
    private readonly events: EventEmitter2,
  ) {}

  /** Pontua atividade, sequência semanal e desafios de clube de uma só vez. */
  async awardForActivity(input: ActivityAward) {
    const earnedAt = new Date(input.startTime);
    const points = this.activityPoints(
      input.type,
      input.distanceMeters,
      input.averagePace,
    );

    if (points > 0) {
      await this.repository.award({
        userId: input.userId,
        reason: input.type,
        points,
        sourceId: input.activityId,
        description: this.activityDescription(input.type, input.distanceMeters),
        earnedAt,
      });
    }

    await this.awardWeeklyStreak(input.userId, earnedAt);
    await this.awardCompletedChallenges(input.userId, earnedAt);

    // Invalida o cache do ranking (posições e pontos mudaram).
    this.events.emit(RANKING_POINTS_AWARDED, { userId: input.userId });
  }

  private activityPoints(
    type: schema.ActivityType,
    distanceMeters: number,
    averagePace: number | null,
  ): number {
    const km = distanceMeters / 1000;
    if (km <= 0) return 0;

    if (type === 'BIKE') {
      return Math.max(1, Math.round(km * POINT_RULES.BIKE_PER_KM));
    }

    const pace = averagePace ?? Infinity;
    const bonus =
      pace < 4 + 40 / 60
        ? POINT_RULES.RUN_TEMPO_BONUS
        : pace < 5
          ? POINT_RULES.RUN_FAST_BONUS
          : 0;
    return Math.round(km * POINT_RULES.RUN_PER_KM) + bonus;
  }

  private activityDescription(
    type: schema.ActivityType,
    distanceMeters: number,
  ) {
    const km = Number((distanceMeters / 1000).toFixed(1)).toLocaleString(
      'pt-BR',
      { minimumFractionDigits: 1, maximumFractionDigits: 1 },
    );
    return type === 'BIKE'
      ? `Pedalada (${km} km)`
      : `Corrida Matinal (${km} km)`;
  }

  /** +25 pontos na primeira atividade de uma semana que sucede outra ativa. */
  private async awardWeeklyStreak(userId: string, earnedAt: Date) {
    const weekStart = this.weekStart(earnedAt);
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
    const previousStart = new Date(weekStart);
    previousStart.setUTCDate(previousStart.getUTCDate() - 7);

    const [activitiesThisWeek, activitiesLastWeek] = await Promise.all([
      this.repository.countRuns(userId, weekStart, weekEnd),
      this.repository.countRuns(userId, previousStart, weekStart),
    ]);

    if (activitiesThisWeek !== 1 || activitiesLastWeek === 0) return;

    const sourceId = `streak:${weekStart.toISOString().slice(0, 10)}`;
    if (await this.repository.findSource(userId, 'STREAK', sourceId)) return;

    await this.repository.award({
      userId,
      reason: 'STREAK',
      points: POINT_RULES.STREAK,
      sourceId,
      description: 'Sequência Semanal Ativa',
      earnedAt: weekStart,
    });
  }

  /** +50 pontos quando um desafio de clube chega a 100% na janela ativa. */
  private async awardCompletedChallenges(userId: string, earnedAt: Date) {
    const clubs = await this.repository.listClubsWithChallenge(userId);

    for (const club of clubs) {
      const startsAt =
        club.startsAt ??
        new Date(earnedAt.getUTCFullYear(), earnedAt.getUTCMonth(), 1);
      const endsAt =
        club.endsAt ??
        new Date(
          earnedAt.getUTCFullYear(),
          earnedAt.getUTCMonth() + 1,
          0,
          23,
          59,
          59,
          999,
        );

      if (earnedAt < startsAt || earnedAt > endsAt) continue;
      if (!club.targetKm || club.targetKm <= 0) continue;

      const meters = await this.repository.sumMemberDistance(
        club.clubId,
        startsAt,
        endsAt,
      );
      if (meters / 1000 < club.targetKm) continue;

      const sourceId = `challenge:${club.clubId}:${startsAt
        .toISOString()
        .slice(0, 10)}`;
      if (await this.repository.findSource(userId, 'CHALLENGE', sourceId)) {
        continue;
      }

      await this.repository.award({
        userId,
        reason: 'CHALLENGE',
        points: POINT_RULES.CHALLENGE,
        sourceId,
        description: `Desafio "${club.title ?? club.clubName}"`,
        earnedAt,
      });
    }
  }

  async statement(userId: string, pagination: PaginationDto) {
    const rows = await this.repository.listTransactions(
      userId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );

    return rows.map((row) => ({
      id: row.id,
      reason: row.reason,
      points: row.points,
      title: row.description,
      earnedAt: row.earnedAt,
      dateLabel: this.formatWhen(row.earnedAt),
    }));
  }

  private weekStart(date: Date) {
    const start = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const weekday = start.getUTCDay() || 7;
    start.setUTCDate(start.getUTCDate() - weekday + 1);
    return start;
  }

  private formatWhen(date: Date): string {
    const now = new Date();
    const day = (value: Date) =>
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
    const diff = Math.round((day(now) - day(date)) / 86_400_000);
    const time = new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(date);

    if (diff === 0) return `Hoje às ${time}`;
    if (diff === 1) return `Ontem às ${time}`;

    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'long',
      timeZone: 'UTC',
    }).format(date);
  }
}
