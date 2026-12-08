import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { SQL, and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;
type ClubRow = typeof schema.clubs.$inferSelect;
type MemberRow = typeof schema.clubMembers.$inferSelect;

@Injectable()
export class ClubsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /* ------------------------------- Clubes ------------------------------ */

  async createWithOwner(
    values: typeof schema.clubs.$inferInsert,
    userId: string,
  ): Promise<ClubRow> {
    return this.db.transaction(async (tx) => {
      const [club] = await tx.insert(schema.clubs).values(values).returning();
      await tx.insert(schema.clubMembers).values({
        clubId: club.id,
        userId,
        role: 'OWNER',
      });
      return club;
    });
  }

  async findById(id: string) {
    const [row] = await this.db
      .select({
        id: schema.clubs.id,
        name: schema.clubs.name,
        description: schema.clubs.description,
        location: schema.clubs.location,
        coverUrl: schema.clubs.coverUrl,
        logoUrl: schema.clubs.logoUrl,
        challengeTitle: schema.clubs.challengeTitle,
        challengeDescription: schema.clubs.challengeDescription,
        challengeTargetKm: schema.clubs.challengeTargetKm,
        challengeStartsAt: schema.clubs.challengeStartsAt,
        challengeEndsAt: schema.clubs.challengeEndsAt,
        createdAt: schema.clubs.createdAt,
        creator: {
          id: schema.users.id,
          alias: schema.users.alias,
        },
      })
      .from(schema.clubs)
      .innerJoin(schema.users, eq(schema.clubs.createdBy, schema.users.id))
      .where(eq(schema.clubs.id, id))
      .limit(1);

    return row ?? null;
  }

  async list(limit: number, offset: number) {
    return this.db
      .select({
        id: schema.clubs.id,
        name: schema.clubs.name,
        description: schema.clubs.description,
        location: schema.clubs.location,
        coverUrl: schema.clubs.coverUrl,
        logoUrl: schema.clubs.logoUrl,
        challengeTargetKm: schema.clubs.challengeTargetKm,
        members: sql<number>`(
          select count(*)::int from ${schema.clubMembers}
          where ${schema.clubMembers.clubId} = ${schema.clubs.id}
        )`,
        createdAt: schema.clubs.createdAt,
      })
      .from(schema.clubs)
      .orderBy(desc(schema.clubs.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /* ------------------------------ Membros ------------------------------ */

  async updateChallenge(
    clubId: string,
    values: {
      challengeTitle: string | null;
      challengeDescription: string | null;
      challengeTargetKm: number;
      challengeStartsAt: Date | null;
      challengeEndsAt: Date | null;
    },
  ): Promise<void> {
    await this.db
      .update(schema.clubs)
      .set(values)
      .where(eq(schema.clubs.id, clubId));
  }

  async updateImages(
    clubId: string,
    values: { coverUrl?: string; logoUrl?: string },
  ): Promise<void> {
    await this.db
      .update(schema.clubs)
      .set(values)
      .where(eq(schema.clubs.id, clubId));
  }

  /* --------------------- Desafios coletivos (múltiplos) ---------------- */

  async listClubChallenges(clubId: string): Promise<ClubChallengeRow[]> {
    return this.db
      .select()
      .from(schema.clubChallenges)
      .where(eq(schema.clubChallenges.clubId, clubId))
      .orderBy(schema.clubChallenges.createdAt)
      .limit(MAX_CLUB_CHALLENGES);
  }

  async countClubChallenges(clubId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.clubChallenges)
      .where(eq(schema.clubChallenges.clubId, clubId));
    return Number(row?.count ?? 0);
  }

  async createClubChallenge(values: {
    clubId: string;
    title: string;
    description: string | null;
    targetKm: number;
    startsAt: Date | null;
    endsAt: Date | null;
  }): Promise<ClubChallengeRow> {
    const [row] = await this.db
      .insert(schema.clubChallenges)
      .values(values)
      .returning();
    return row;
  }

  async findMembership(
    clubId: string,
    userId: string,
  ): Promise<MemberRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.clubMembers)
      .where(
        and(
          eq(schema.clubMembers.clubId, clubId),
          eq(schema.clubMembers.userId, userId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addMember(clubId: string, userId: string): Promise<void> {
    await this.db
      .insert(schema.clubMembers)
      .values({ clubId, userId, role: 'MEMBER' })
      .onConflictDoNothing();
  }

  async removeMember(clubId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.clubMembers)
      .where(
        and(
          eq(schema.clubMembers.clubId, clubId),
          eq(schema.clubMembers.userId, userId),
        ),
      );
  }

  async countMembers(clubId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.clubMembers)
      .where(eq(schema.clubMembers.clubId, clubId));
    return Number(row?.total ?? 0);
  }

  /** Distância acumulada pelos membros em um período (desafio coletivo). */
  async sumMemberDistance(
    clubId: string,
    from: Date,
    to: Date,
  ): Promise<number> {
    const [row] = await this.db
      .select({
        meters: sql<number>`coalesce(sum(${schema.runs.distanceMeters}), 0)::float8`,
      })
      .from(schema.runs)
      .innerJoin(
        schema.clubMembers,
        eq(schema.runs.userId, schema.clubMembers.userId),
      )
      .where(
        and(
          eq(schema.clubMembers.clubId, clubId),
          gte(schema.runs.startTime, from),
          lte(schema.runs.startTime, to),
        ),
      );
    return Number(row?.meters ?? 0);
  }

  /* ------------------------------- Eventos ----------------------------- */

  async createEvent(values: typeof schema.clubEvents.$inferInsert) {
    const [row] = await this.db
      .insert(schema.clubEvents)
      .values(values)
      .returning();
    return row;
  }

  async findEventById(clubId: string, eventId: string) {
    const [row] = await this.db
      .select({ id: schema.clubEvents.id })
      .from(schema.clubEvents)
      .where(
        and(
          eq(schema.clubEvents.clubId, clubId),
          eq(schema.clubEvents.id, eventId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addEventAttendee(eventId: string, userId: string): Promise<void> {
    await this.db
      .insert(schema.clubEventAttendees)
      .values({ eventId, userId })
      .onConflictDoNothing();
  }

  async removeEventAttendee(eventId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.clubEventAttendees)
      .where(
        and(
          eq(schema.clubEventAttendees.eventId, eventId),
          eq(schema.clubEventAttendees.userId, userId),
        ),
      );
  }

  async countEventAttendees(eventId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.clubEventAttendees)
      .where(eq(schema.clubEventAttendees.eventId, eventId));
    return Number(row?.count ?? 0);
  }

  async listEvents(
    clubId: string,
    status: 'upcoming' | 'past' | 'all',
    limit: number,
    offset: number,
    viewerId?: string,
  ) {
    const conditions: SQL[] = [eq(schema.clubEvents.clubId, clubId)];
    const now = new Date();

    if (status === 'upcoming') {
      conditions.push(gte(schema.clubEvents.startsAt, now));
    } else if (status === 'past') {
      conditions.push(lte(schema.clubEvents.startsAt, now));
    }

    const attendeesCount = sql<number>`(
      select count(*)::int
      from ${schema.clubEventAttendees}
      where ${schema.clubEventAttendees.eventId} = ${schema.clubEvents.id}
    )`;

    const isAttending = viewerId
      ? sql<boolean>`exists (
          select 1
          from ${schema.clubEventAttendees}
          where ${schema.clubEventAttendees.eventId} = ${schema.clubEvents.id}
            and ${schema.clubEventAttendees.userId} = ${viewerId}
        )`
      : sql<boolean>`false`;

    return this.db
      .select({
        id: schema.clubEvents.id,
        title: schema.clubEvents.title,
        description: schema.clubEvents.description,
        startsAt: schema.clubEvents.startsAt,
        location: schema.clubEvents.location,
        distanceLabel: schema.clubEvents.distanceLabel,
        durationMin: schema.clubEvents.durationMin,
        attendeesCount,
        isAttending,
      })
      .from(schema.clubEvents)
      .where(and(...conditions))
      .orderBy(
        status === 'past'
          ? desc(schema.clubEvents.startsAt)
          : asc(schema.clubEvents.startsAt),
      )
      .limit(limit)
      .offset(offset);
  }

  /* ----------------------------- Ranking ------------------------------- */

  async leaderboard(
    clubId: string,
    since: Date | null,
    limit: number,
    offset: number,
  ) {
    const runConditions = [eq(schema.runs.userId, schema.users.id)];
    if (since) runConditions.push(gte(schema.runs.startTime, since));

    return this.db
      .select({
        userId: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        distanceMeters: sql<number>`coalesce(sum(${schema.runs.distanceMeters}), 0)::float8`,
        runs: sql<number>`count(${schema.runs.id})::int`,
      })
      .from(schema.clubMembers)
      .innerJoin(schema.users, eq(schema.clubMembers.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .leftJoin(schema.runs, and(...runConditions))
      .where(eq(schema.clubMembers.clubId, clubId))
      .groupBy(schema.users.id, schema.users.alias, schema.profiles.avatarUrl)
      .orderBy(
        desc(sql`coalesce(sum(${schema.runs.distanceMeters}), 0)`),
        asc(schema.users.alias),
      )
      .limit(limit)
      .offset(offset);
  }
}

export const MAX_CLUB_CHALLENGES = 5;

export interface ClubChallengeRow {
  id: string;
  clubId: string;
  title: string;
  description: string | null;
  targetKm: number;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
}
