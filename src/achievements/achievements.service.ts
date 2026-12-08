import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { DRIZZLE } from '../drizzle/drizzle.module';
import * as schema from '../drizzle/schema';
import { computeStreak, type StreakResult } from './streak.util';

type Db = NodePgDatabase<typeof schema>;

@Injectable()
export class AchievementsService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async getMedals(userId: string) {
    const [stats] = await this.db
      .select({
        runs: sql<number>`count(*)::int`,
        maxDistance: sql<number>`coalesce(max(${schema.runs.distanceMeters}), 0)::float8`,
      })
      .from(schema.runs)
      .where(eq(schema.runs.userId, userId));

    const runs = Number(stats?.runs ?? 0);
    const maxDistance = Number(stats?.maxDistance ?? 0);

    const definitions = [
      { id: 'first-run', title: 'Primeira corrida', description: 'Complete sua primeira atividade', icon: '🏃', earned: runs >= 1 },
      { id: '5k', title: '5 km', description: 'Complete uma corrida de 5 km', icon: '🏅', earned: maxDistance >= 5000 },
      { id: '10k', title: '10 km', description: 'Complete uma corrida de 10 km', icon: '🥈', earned: maxDistance >= 10000 },
      { id: 'half', title: 'Meia maratona', description: 'Complete 21,1 km', icon: '🥉', earned: maxDistance >= 21097 },
      { id: 'marathon', title: 'Maratona', description: 'Complete 42,2 km', icon: '🏆', earned: maxDistance >= 42195 },
      { id: '10-runs', title: '10 corridas', description: 'Complete 10 atividades', icon: '🔥', earned: runs >= 10 },
      { id: '50-runs', title: '50 corridas', description: 'Complete 50 atividades', icon: '⭐', earned: runs >= 50 },
    ];

    return definitions.map((m) => ({ ...m, earnedAt: m.earned ? new Date() : null }));
  }

  async getChallenges(userId: string) {
    const goals = await this.db
      .select()
      .from(schema.goals)
      .where(eq(schema.goals.userId, userId));

    const personal = await Promise.all(
      goals.map(async (goal) => {
        const conditions: any[] = [
          eq(schema.runs.userId, userId),
          gte(schema.runs.startTime, goal.startsAt),
          lte(schema.runs.startTime, goal.endsAt),
        ];
        if (goal.scope !== 'ALL') {
          conditions.push(eq(schema.runs.type, goal.scope));
        }
        const [row] = await this.db
          .select({ total: sql<number>`count(*)::int` })
          .from(schema.runs)
          .where(and(...conditions));
        const completed = Number(row?.total ?? 0);
        const target = goal.targetWorkouts;
        return {
          id: goal.id,
          type: 'personal',
          scope: goal.scope,
          period: goal.period,
          title: `Meta ${goal.period === 'MONTH' ? 'mensal' : 'semanal'} (${goal.scope})`,
          targetWorkouts: target,
          completedWorkouts: completed,
          progressPercent: target > 0 ? Math.min(100, Math.round((completed / target) * 100)) : 0,
          startsAt: goal.startsAt,
          endsAt: goal.endsAt,
        };
      }),
    );

    const memberships = await this.db
      .select({ clubId: schema.clubMembers.clubId })
      .from(schema.clubMembers)
      .where(eq(schema.clubMembers.userId, userId));

    const clubChallenges = await Promise.all(
      memberships.map(async (m) => {
        const [club] = await this.db
          .select()
          .from(schema.clubs)
          .where(eq(schema.clubs.id, m.clubId))
          .limit(1);
        if (!club || !club.challengeTargetKm) return null;

        const startsAt = club.challengeStartsAt ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const endsAt = club.challengeEndsAt ?? new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0, 23, 59, 59, 999);

        const [row] = await this.db
          .select({ meters: sql<number>`coalesce(sum(${schema.runs.distanceMeters}), 0)::float8` })
          .from(schema.runs)
          .innerJoin(schema.clubMembers, eq(schema.runs.userId, schema.clubMembers.userId))
          .where(
            and(
              eq(schema.clubMembers.clubId, club.id),
              eq(schema.runs.type, 'RUN'),
              gte(schema.runs.startTime, startsAt),
              lte(schema.runs.startTime, endsAt),
            ),
          );

        const currentKm = Number((Number(row?.meters ?? 0) / 1000).toFixed(1));
        const targetKm = club.challengeTargetKm;
        return {
          id: club.id,
          type: 'club',
          title: club.challengeTitle ?? `Desafio ${club.name}`,
          description: club.challengeDescription,
          clubName: club.name,
          currentKm,
          targetKm,
          progressPercent: targetKm ? Math.min(100, Number(((currentKm / targetKm) * 100).toFixed(1))) : 0,
          startsAt,
          endsAt,
        };
      }),
    );

    return {
      personal,
      clubs: clubChallenges.filter(Boolean),
    };
  }

  /** Ofensiva de dias consecutivos com atividade (gamificação). */
  async getStreak(userId: string): Promise<StreakResult> {
    const dayExpr = sql<string>`to_char(${schema.runs.startTime}::date, 'YYYY-MM-DD')`;

    const [dayRows, today] = await Promise.all([
      this.db
        .selectDistinct({ day: dayExpr })
        .from(schema.runs)
        .where(eq(schema.runs.userId, userId))
        .orderBy(dayExpr),
      this.getCurrentDate(),
    ]);

    const days = dayRows.map((r) => r.day).filter(Boolean).sort();

    return computeStreak(days, today);
  }

  private async getCurrentDate(): Promise<string> {
    const result = await this.db.execute(sql`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today`);
    const rows = ((result as unknown as { rows?: { today: string }[] }).rows ?? []) as { today: string }[];
    return rows[0]?.today ?? new Date().toISOString().slice(0, 10);
  }
}