import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { SQL, and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import { ACTIVITY_TYPES } from '../../common/activity-types';
import * as schema from '../../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;
type ActivityType = schema.ActivityType;
type GoalScope = schema.GoalScope;
type GoalPeriod = schema.GoalPeriod;

@Injectable()
export class ActivitiesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(values: typeof schema.runs.$inferInsert) {
    const [row] = await this.db.insert(schema.runs).values(values).returning();
    return row;
  }

  /** Atividades com frequência cardíaca média real registrada desde `since`. */
  async findHeartRateRunsSince(userId: string, since: Date) {
    return this.db
      .select({
        id: schema.runs.id,
        type: schema.runs.type,
        title: schema.runs.title,
        startTime: schema.runs.startTime,
        durationSeconds: schema.runs.durationSeconds,
        averageHeartRate: schema.runs.averageHeartRate,
      })
      .from(schema.runs)
      .where(
        and(
          eq(schema.runs.userId, userId),
          gte(schema.runs.startTime, since),
          sql`${schema.runs.averageHeartRate} is not null`,
          sql`${schema.runs.averageHeartRate} > 0`,
        ),
      )
      .orderBy(asc(schema.runs.startTime));
  }

  async findTodayRuns(userId: string) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return this.db
      .select({
        id: schema.runs.id,
        type: schema.runs.type,
        distanceMeters: schema.runs.distanceMeters,
        durationSeconds: schema.runs.durationSeconds,
        calories: schema.runs.calories,
        averageHeartRate: schema.runs.averageHeartRate,
      })
      .from(schema.runs)
      .where(
        and(
          eq(schema.runs.userId, userId),
          gte(schema.runs.startTime, start),
          lte(schema.runs.startTime, end),
        ),
      );
  }

  async findLatestByType(userId: string, type: ActivityType) {
    const [row] = await this.db
      .select({
        id: schema.runs.id,
        type: schema.runs.type,
        startTime: schema.runs.startTime,
        endTime: schema.runs.endTime,
        durationSeconds: schema.runs.durationSeconds,
        distanceMeters: schema.runs.distanceMeters,
        averagePace: schema.runs.averagePace,
        calories: schema.runs.calories,
      })
      .from(schema.runs)
      .where(and(eq(schema.runs.userId, userId), eq(schema.runs.type, type)))
      .orderBy(desc(schema.runs.startTime))
      .limit(1);
    return row ?? null;
  }

  async listRuns(userId: string, limit: number, offset: number) {
    return this.db
      .select({
        id: schema.runs.id,
        type: schema.runs.type,
        startTime: schema.runs.startTime,
        endTime: schema.runs.endTime,
        durationSeconds: schema.runs.durationSeconds,
        distanceMeters: schema.runs.distanceMeters,
        averagePace: schema.runs.averagePace,
        calories: schema.runs.calories,
      })
      .from(schema.runs)
      .where(eq(schema.runs.userId, userId))
      .orderBy(desc(schema.runs.startTime))
      .limit(limit)
      .offset(offset);
  }

  /* ------------------------------- Metas ------------------------------- */

  async upsertGoal(values: typeof schema.goals.$inferInsert) {
    const [row] = await this.db.insert(schema.goals).values(values).returning();
    return row;
  }

  async findGoal(userId: string, scope: GoalScope, period: GoalPeriod) {
    const [row] = await this.db
      .select()
      .from(schema.goals)
      .where(
        and(
          eq(schema.goals.userId, userId),
          eq(schema.goals.scope, scope),
          eq(schema.goals.period, period),
        ),
      )
      .orderBy(desc(schema.goals.createdAt))
      .limit(1);
    return row ?? null;
  }

  async countWorkouts(
    userId: string,
    scope: GoalScope,
    from: Date,
    to: Date,
  ): Promise<number> {
    const conditions: SQL[] = [
      eq(schema.runs.userId, userId),
      gte(schema.runs.startTime, from),
      lte(schema.runs.startTime, to),
    ];

    if (scope === 'RUN') {
      conditions.push(inArray(schema.runs.type, [...ACTIVITY_TYPES]));
    }

    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.runs)
      .where(and(...conditions));
    return Number(row?.total ?? 0);
  }
}
