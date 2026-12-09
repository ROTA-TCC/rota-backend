import { Injectable } from '@nestjs/common';
import { ActivitiesRepository } from '../repositories/activities.repository';
import { CreateActivityDto } from '../dtos/create-activity.dto';
import { CreateGoalDto, GoalQueryDto, GOAL_PERIODS } from '../dtos/goal.dto';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { PointsService } from '../../ranking/services/points.service';
import {
  activityTypeLabel,
  type ActivityType,
} from '../../common/activity-types';

type GoalPeriod = (typeof GOAL_PERIODS)[number];

interface ActivityRow {
  id: string;
  type: ActivityType;
  startTime: Date;
  endTime: Date;
  durationSeconds: number;
  distanceMeters: number;
  averagePace: number | null;
  calories: number | null;
}

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly repository: ActivitiesRepository,
    private readonly pointsService: PointsService,
  ) {}

  /* ----------------------------- Atividades --------------------------- */

  async createRun(userId: string, dto: CreateActivityDto) {
    return this.create(userId, dto.type ?? 'RUN', dto);
  }

  async getLatestRun(userId: string) {
    const row = await this.repository.findLatestByType(userId, 'RUN');
    return row ? this.toActivity(row) : null;
  }

  async listRuns(userId: string, pagination: PaginationDto) {
    const rows = await this.repository.listRuns(
      userId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
    return rows.map((row) => this.toActivity(row));
  }

  /**
   * Frequência cardíaca real registrada nos últimos `days` dias.
   * Retorna apenas atividades com `averageHeartRate` medida e persistida;
   * nenhum dado sintético. Agregação por dia fica a cargo do cliente
   * (fuso horário local do usuário).
   */
  async getHeartRateRuns(userId: string, days = 7) {
    const totalDays = Math.min(
      Math.max(Number.isFinite(days) ? Math.floor(days) : 7, 1),
      30,
    );
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (totalDays - 1));

    const rows = await this.repository.findHeartRateRunsSince(userId, start);

    return rows.map((row) => ({
      id: row.id,
      startTime: row.startTime.toISOString(),
      averageHeartRate: row.averageHeartRate as number,
      durationSeconds: row.durationSeconds ?? 0,
      title: row.title ?? null,
      type: row.type ?? 'RUN',
    }));
  }

  /** Dados prontos para os cards da tela "Gravar". */
  async getDailySummary(userId: string) {
    const rows = await this.repository.findTodayRuns(userId);

    let calories = 0;
    let distanceMeters = 0;
    let durationSeconds = 0;
    let hrSum = 0;
    let hrCount = 0;

    for (const row of rows) {
      calories += row.calories ?? 0;
      distanceMeters += row.distanceMeters ?? 0;
      durationSeconds += row.durationSeconds ?? 0;
      if (row.averageHeartRate) {
        hrSum += row.averageHeartRate;
        hrCount += 1;
      }
    }

    // Passos aproximados: ~1 passo por 0,7m (média).
    const steps = Math.round(distanceMeters / 0.7);

    return {
      date: new Date().toISOString().slice(0, 10),
      steps,
      calories,
      averageHeartRate: hrCount > 0 ? Math.round(hrSum / hrCount) : null,
      distanceMeters,
      durationSeconds,
      activities: rows.length,
    };
  }

  async getSummary(userId: string) {
    const [run, goal] = await Promise.all([
      this.repository.findLatestByType(userId, 'RUN'),
      this.getGoalProgress(userId, { scope: 'ALL', period: 'MONTH' }),
    ]);
    const now = new Date();

    return {
      goal,
      sports: [
        {
          id: 'running',
          type: 'RUN' as const,
          name: 'Corrida',
          trackingType: 'RUN',
          last: this.toLast(run, now),
        },
      ],
    };
  }

  private async create(
    userId: string,
    type: ActivityType,
    dto: CreateActivityDto,
  ) {
    const km = dto.distanceMeters / 1000;
    const minutes = dto.durationSeconds / 60;

    const row = await this.repository.create({
      userId,
      type,
      startTime: new Date(dto.startTime),
      endTime: new Date(dto.endTime),
      durationSeconds: dto.durationSeconds,
      distanceMeters: dto.distanceMeters,
      averagePace: km > 0 ? minutes / km : 0,
      calories: dto.calories ?? null,
    });

    await this.pointsService.awardForActivity({
      userId,
      activityId: row.id,
      type,
      distanceMeters: row.distanceMeters,
      averagePace: row.averagePace,
      startTime: row.startTime,
    });

    return this.toActivity(row);
  }

  /* -------------------------------- Metas ------------------------------ */

  async createGoal(userId: string, dto: CreateGoalDto) {
    const window = this.window(dto.period, dto.startsAt, dto.endsAt);

    await this.repository.upsertGoal({
      userId,
      scope: dto.scope,
      period: dto.period,
      targetWorkouts: dto.targetWorkouts,
      startsAt: window.startsAt,
      endsAt: window.endsAt,
    });

    return this.getGoalProgress(userId, {
      scope: dto.scope,
      period: dto.period,
    });
  }

  async getGoalProgress(userId: string, query: GoalQueryDto) {
    const scope = query.scope ?? 'ALL';
    const period = query.period ?? 'MONTH';
    const goal = await this.repository.findGoal(userId, scope, period);

    // Sem meta cadastrada (ou com meta inválida), usa uma referência padrão para a tela não ficar vazia.
    const window = goal
      ? { startsAt: goal.startsAt, endsAt: goal.endsAt }
      : this.window(period);
    const defaultTargetWorkouts = period === 'MONTH' ? 35 : 7;
    const targetWorkouts =
      goal?.targetWorkouts != null && goal.targetWorkouts > 0
        ? goal.targetWorkouts
        : defaultTargetWorkouts;
    const completedWorkouts = await this.repository.countWorkouts(
      userId,
      scope,
      window.startsAt,
      window.endsAt,
    );
    const remainingWorkouts = Math.max(0, targetWorkouts - completedWorkouts);

    return {
      title: 'Progresso da Meta',
      subtitle:
        remainingWorkouts > 0
          ? `${remainingWorkouts} treinos restantes`
          : 'Meta concluída',
      scope,
      period,
      targetWorkouts,
      completedWorkouts,
      remainingWorkouts,
      progressPercent:
        targetWorkouts > 0
          ? Math.min(
              100,
              Math.round((completedWorkouts / targetWorkouts) * 100),
            )
          : 0,
      startsAt: window.startsAt,
      endsAt: window.endsAt,
    };
  }

  private window(
    period: GoalPeriod,
    startsAt?: string,
    endsAt?: string,
  ): { startsAt: Date; endsAt: Date } {
    if (startsAt && endsAt) {
      return { startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
    }

    const now = new Date();
    if (period === 'MONTH') {
      return {
        startsAt: new Date(now.getFullYear(), now.getMonth(), 1),
        endsAt: new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0,
          23,
          59,
          59,
          999,
        ),
      };
    }

    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    return { startsAt: start, endsAt: now };
  }

  /* ----------------------------- Formatação ---------------------------- */

  private toActivity(row: ActivityRow) {
    const distanceKm = Number((row.distanceMeters / 1000).toFixed(1));
    return {
      id: row.id,
      sportType: row.type,
      name: activityTypeLabel(row.type),
      startTime: row.startTime,
      endTime: row.endTime,
      durationSeconds: row.durationSeconds,
      elapsedTime: this.formatDuration(row.durationSeconds),
      distanceMeters: row.distanceMeters,
      distanceKm,
      distanceLabel: `${distanceKm.toLocaleString('pt-BR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} km`,
      averagePaceFormatted: row.averagePace
        ? this.formatPace(row.averagePace)
        : null,
      calories: row.calories,
    };
  }

  private toLast(row: ActivityRow | null, now: Date) {
    if (!row) return null;
    const activity = this.toActivity(row);
    const day = this.relativeDay(row.startTime, now);
    return {
      ...activity,
      day,
      summary: `${day} • ${activity.distanceLabel}`,
    };
  }

  private relativeDay(date: Date, now: Date): string {
    const dayOf = (value: Date) =>
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
    const diff = Math.round((dayOf(now) - dayOf(date)) / 86_400_000);

    if (diff <= 0) return 'Hoje';
    if (diff === 1) return 'Ontem';
    if (diff < 7) return `Há ${diff} dias`;

    const weekday = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(date);
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }

  private formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours > 0
      ? `${hours}h ${String(minutes).padStart(2, '0')}min`
      : `${minutes} min`;
  }

  private formatPace(minutesPerKm: number): string {
    const minutes = Math.floor(minutesPerKm);
    const seconds = Math.round((minutesPerKm - minutes) * 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}/km`;
  }
}
