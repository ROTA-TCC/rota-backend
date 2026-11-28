import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { SQL, and, desc, eq, gte, isNotNull, lte, sql } from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;
type PointReason = schema.PointReason;

@Injectable()
export class PointsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Inserção única por (usuário, motivo, origem), permitindo retentativas seguras. */
  async award(values: typeof schema.pointTransactions.$inferInsert) {
    const [row] = await this.db
      .insert(schema.pointTransactions)
      .values(values)
      .onConflictDoNothing()
      .returning();
    return row ?? null;
  }

  async findSource(userId: string, reason: PointReason, sourceId: string) {
    const [row] = await this.db
      .select({ id: schema.pointTransactions.id })
      .from(schema.pointTransactions)
      .where(
        and(
          eq(schema.pointTransactions.userId, userId),
          eq(schema.pointTransactions.reason, reason),
          eq(schema.pointTransactions.sourceId, sourceId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async listTransactions(userId: string, limit: number, offset: number) {
    return this.db
      .select({
        id: schema.pointTransactions.id,
        reason: schema.pointTransactions.reason,
        points: schema.pointTransactions.points,
        description: schema.pointTransactions.description,
        earnedAt: schema.pointTransactions.earnedAt,
      })
      .from(schema.pointTransactions)
      .where(eq(schema.pointTransactions.userId, userId))
      .orderBy(
        desc(schema.pointTransactions.earnedAt),
        desc(schema.pointTransactions.createdAt),
      )
      .limit(limit)
      .offset(offset);
  }

  async countRuns(userId: string, from: Date, to: Date): Promise<number> {
    const conditions: SQL[] = [
      eq(schema.runs.userId, userId),
      gte(schema.runs.startTime, from),
      lte(schema.runs.startTime, to),
    ];
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.runs)
      .where(and(...conditions));
    return Number(row?.total ?? 0);
  }

  async listClubsWithChallenge(userId: string) {
    return this.db
      .select({
        clubId: schema.clubs.id,
        clubName: schema.clubs.name,
        title: schema.clubs.challengeTitle,
        targetKm: schema.clubs.challengeTargetKm,
        startsAt: schema.clubs.challengeStartsAt,
        endsAt: schema.clubs.challengeEndsAt,
      })
      .from(schema.clubMembers)
      .innerJoin(schema.clubs, eq(schema.clubMembers.clubId, schema.clubs.id))
      .where(
        and(
          eq(schema.clubMembers.userId, userId),
          isNotNull(schema.clubs.challengeTargetKm),
        ),
      );
  }

  async sumMemberDistance(clubId: string, from: Date, to: Date) {
    const [row] = await this.db
      .select({
        meters: sql<number>`coalesce(sum(${schema.runs.distanceMeters}), 0)::float8`,
      })
      .from(schema.clubMembers)
      .innerJoin(schema.runs, eq(schema.runs.userId, schema.clubMembers.userId))
      .where(
        and(
          eq(schema.clubMembers.clubId, clubId),
          eq(schema.runs.type, 'RUN'),
          gte(schema.runs.startTime, from),
          lte(schema.runs.startTime, to),
        ),
      );
    return Number(row?.meters ?? 0);
  }
}
