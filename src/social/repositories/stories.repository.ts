import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, desc, eq, gt, isNotNull, or } from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;
type StoryInsert = typeof schema.stories.$inferInsert;

export interface StoryRow {
  id: string;
  userId: string;
  alias: string;
  avatarUrl: string | null;
  imageUrl: string;
  mediaType: 'IMAGE' | 'VIDEO';
  caption: string | null;
  createdAt: Date;
  expiresAt: Date;
}

@Injectable()
export class StoriesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(values: StoryInsert): Promise<StoryRow> {
    const [row] = await this.db
      .insert(schema.stories)
      .values(values)
      .returning();

    const author = await this.db
      .select({
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
      })
      .from(schema.users)
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(eq(schema.users.id, row.userId))
      .limit(1);

    return {
      id: row.id,
      userId: row.userId,
      alias: author[0]?.alias ?? 'Usuário',
      avatarUrl: author[0]?.avatarUrl ?? null,
      imageUrl: row.imageUrl,
      mediaType: row.mediaType,
      caption: row.caption,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  async listActive(now: Date, viewerId: string): Promise<StoryRow[]> {
    const rows = await this.db
      .select({
        id: schema.stories.id,
        userId: schema.stories.userId,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        imageUrl: schema.stories.imageUrl,
        mediaType: schema.stories.mediaType,
        caption: schema.stories.caption,
        createdAt: schema.stories.createdAt,
        expiresAt: schema.stories.expiresAt,
      })
      .from(schema.stories)
      .innerJoin(schema.users, eq(schema.stories.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .leftJoin(
        schema.follows,
        and(
          eq(schema.follows.followerId, viewerId),
          eq(schema.follows.followingId, schema.stories.userId),
        ),
      )
      .where(
        and(
          gt(schema.stories.expiresAt, now),
          or(
            eq(schema.stories.userId, viewerId),
            isNotNull(schema.follows.id),
          ),
        ),
      )
      .orderBy(desc(schema.stories.createdAt));

    return rows;
  }

  async findViewedStoryIds(viewerId: string): Promise<string[]> {
    const rows = await this.db
      .select({ storyId: schema.storyViews.storyId })
      .from(schema.storyViews)
      .where(eq(schema.storyViews.viewerId, viewerId));
    return rows.map((row) => row.storyId);
  }

  async findById(id: string) {
    const [row] = await this.db
      .select()
      .from(schema.stories)
      .where(eq(schema.stories.id, id))
      .limit(1);
    return row ?? null;
  }

  async markViewed(storyId: string, viewerId: string): Promise<void> {
    await this.db
      .insert(schema.storyViews)
      .values({ storyId, viewerId })
      .onConflictDoNothing();
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.stories)
      .where(eq(schema.stories.id, id))
      .returning({ id: schema.stories.id });
    return rows.length > 0;
  }
}
