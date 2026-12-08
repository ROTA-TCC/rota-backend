import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { DRIZZLE } from '../drizzle/drizzle.module';
import * as schema from '../drizzle/schema';
import {
  NotificationActor,
  NotificationCategory,
  NotificationChannel,
  NotificationRecord,
  PreferenceItem,
} from './notification.types';

type Db = NodePgDatabase<typeof schema>;

@Injectable()
export class NotificationsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /* ---------------------------- Notifications ---------------------------- */

  async create(data: {
    userId: string;
    type: string;
    category: NotificationCategory;
    actorId: string | null;
    entityType: string | null;
    entityId: string | null;
    title: string;
    body: string;
    data: Record<string, unknown>;
    dedupeKey: string | null;
  }): Promise<NotificationRecord | null> {
    const [row] = await this.db
      .insert(schema.notifications)
      .values(data)
      // Idempotência: se já existe com mesmo (userId, dedupeKey), não duplica.
      .onConflictDoNothing()
      .returning();
    return row ?? null;
  }

  async findById(
    userId: string,
    id: string,
  ): Promise<NotificationRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.id, id),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async list(params: {
    userId: string;
    limit: number;
    offset: number;
    unreadOnly?: boolean;
    type?: string;
  }): Promise<NotificationRecord[]> {
    const conditions = [eq(schema.notifications.userId, params.userId)];
    if (params.unreadOnly) {
      conditions.push(isNull(schema.notifications.readAt));
    }
    if (params.type) {
      conditions.push(eq(schema.notifications.type, params.type));
    }

    const rows = await this.db
      .select()
      .from(schema.notifications)
      .where(and(...conditions))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(params.limit)
      .offset(params.offset);
    return rows;
  }

  async unreadCount(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, userId),
          isNull(schema.notifications.readAt),
        ),
      );
    return row?.total ?? 0;
  }

  async markRead(
    userId: string,
    id: string,
  ): Promise<NotificationRecord | null> {
    const [row] = await this.db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.id, id),
          isNull(schema.notifications.readAt),
        ),
      )
      .returning();
    // Retorna registro mesmo se já estava lido.
    return row ?? (await this.findById(userId, id));
  }

  async markAllRead(userId: string, type?: string): Promise<number> {
    const conditions = [
      eq(schema.notifications.userId, userId),
      isNull(schema.notifications.readAt),
    ];
    if (type) conditions.push(eq(schema.notifications.type, type));
    const rows = await this.db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(and(...conditions))
      .returning({ id: schema.notifications.id });
    return rows.length;
  }

  async markAllSeen(userId: string): Promise<number> {
    const rows = await this.db
      .update(schema.notifications)
      .set({ seenAt: new Date() })
      .where(
        and(
          eq(schema.notifications.userId, userId),
          isNull(schema.notifications.seenAt),
        ),
      )
      .returning({ id: schema.notifications.id });
    return rows.length;
  }

  async remove(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.id, id),
        ),
      )
      .returning({ id: schema.notifications.id });
    return rows.length > 0;
  }

  /* ---------------------------- Preferences ---------------------------- */

  async listPreferences(userId: string): Promise<PreferenceItem[]> {
    const rows = await this.db
      .select()
      .from(schema.notificationPreferences)
      .where(eq(schema.notificationPreferences.userId, userId));
    return rows.map((r) => ({
      type: r.type,
      category: r.category,
      channel: r.channel,
      enabled: r.enabled,
    }));
  }

  async isChannelEnabled(
    userId: string,
    type: string,
    channel: NotificationChannel,
  ): Promise<boolean> {
    // Precedência: tipo específico > categoria (*) > default (true).
    const rows = await this.db
      .select()
      .from(schema.notificationPreferences)
      .where(
        and(
          eq(schema.notificationPreferences.userId, userId),
          eq(schema.notificationPreferences.channel, channel),
          or(
            eq(schema.notificationPreferences.type, type),
            eq(schema.notificationPreferences.type, '*'),
          ),
        ),
      );

    const specific = rows.find((r) => r.type === type);
    if (specific) return specific.enabled;
    const wildcard = rows.find((r) => r.type === '*');
    if (wildcard) return wildcard.enabled;
    return true;
  }

  async upsertPreference(params: {
    userId: string;
    type: string;
    category: NotificationCategory;
    channel: NotificationChannel;
    enabled: boolean;
  }): Promise<void> {
    await this.db
      .insert(schema.notificationPreferences)
      .values({
        userId: params.userId,
        type: params.type,
        category: params.category,
        channel: params.channel,
        enabled: params.enabled,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          schema.notificationPreferences.userId,
          schema.notificationPreferences.type,
          schema.notificationPreferences.channel,
        ],
        set: { enabled: params.enabled, updatedAt: new Date() },
      });
  }

  /* ------------------------------ Settings ------------------------------ */

  async getSettings(userId: string): Promise<{ pauseAll: boolean }> {
    const [row] = await this.db
      .select()
      .from(schema.notificationSettings)
      .where(eq(schema.notificationSettings.userId, userId))
      .limit(1);
    return { pauseAll: row?.pauseAll ?? false };
  }

  async setPauseAll(userId: string, pauseAll: boolean): Promise<void> {
    await this.db
      .insert(schema.notificationSettings)
      .values({ userId, pauseAll, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.notificationSettings.userId,
        set: { pauseAll, updatedAt: new Date() },
      });
  }

  /* ---------------------------- Push tokens ---------------------------- */

  async upsertPushToken(params: {
    userId: string;
    token: string;
    platform: string;
    deviceId?: string | null;
    appVersion?: string | null;
  }): Promise<void> {
    await this.db
      .insert(schema.pushTokens)
      .values({
        userId: params.userId,
        token: params.token,
        platform: params.platform,
        deviceId: params.deviceId ?? null,
        appVersion: params.appVersion ?? null,
        lastUsedAt: new Date(),
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: schema.pushTokens.token,
        set: {
          userId: params.userId,
          platform: params.platform,
          deviceId: params.deviceId ?? null,
          appVersion: params.appVersion ?? null,
          lastUsedAt: new Date(),
          revokedAt: null,
        },
      });
  }

  async removePushToken(userId: string, token: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.pushTokens)
      .where(
        and(
          eq(schema.pushTokens.userId, userId),
          eq(schema.pushTokens.token, token),
        ),
      )
      .returning({ id: schema.pushTokens.id });
    return rows.length > 0;
  }

  async listPushTokens(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({ token: schema.pushTokens.token })
      .from(schema.pushTokens)
      .where(
        and(
          eq(schema.pushTokens.userId, userId),
          isNull(schema.pushTokens.revokedAt),
        ),
      );
    return rows.map((r) => r.token);
  }

  async revokePushToken(token: string): Promise<void> {
    await this.db
      .update(schema.pushTokens)
      .set({ revokedAt: new Date() })
      .where(eq(schema.pushTokens.token, token));
  }

  async touchPushTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.db
      .update(schema.pushTokens)
      .set({ lastUsedAt: new Date() })
      .where(inArray(schema.pushTokens.token, tokens));
  }

  /* ------------------------------- Social ------------------------------- */

  async listFollowerIds(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({ followerId: schema.follows.followerId })
      .from(schema.follows)
      .where(eq(schema.follows.followingId, userId));
    return rows.map((r) => r.followerId);
  }

  async findAlias(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ alias: schema.users.alias })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    return row?.alias ?? null;
  }

  async findUserIdsByAliases(aliases: string[]): Promise<string[]> {
    if (aliases.length === 0) return [];
    const rows = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(inArray(schema.users.alias, aliases));
    return rows.map((r) => r.id);
  }

  /* ----------------------- Enriquecimento p/ UI ----------------------- */

  /** Autores (User + profiles) por id, para avatar e nome. */
  async listActors(ids: string[]): Promise<NotificationActor[]> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    const rows = await this.db
      .select({
        id: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        fullName: schema.profiles.fullName,
      })
      .from(schema.users)
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(inArray(schema.users.id, unique));
    return rows.map((r) => ({
      id: r.id,
      alias: r.alias,
      avatarUrl: r.avatarUrl ?? null,
      fullName: r.fullName ?? null,
    }));
  }

  /** Comentários referenciados (texto + post) por id. */
  async findCommentsByIds(
    ids: string[],
  ): Promise<Array<{ id: string; content: string; postId: string }>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    return this.db
      .select({
        id: schema.comments.id,
        content: schema.comments.content,
        postId: schema.comments.postId,
      })
      .from(schema.comments)
      .where(inArray(schema.comments.id, unique));
  }

  /** Publicações referenciadas (texto + imagens) por id. */
  async findPostsByIds(
    ids: string[],
  ): Promise<
    Array<{ id: string; content: string | null; imageUrls: string[] }>
  > {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    const rows = await this.db
      .select({
        id: schema.posts.id,
        content: schema.posts.content,
        imageUrls: schema.posts.imageUrls,
      })
      .from(schema.posts)
      .where(inArray(schema.posts.id, unique));
    return rows.map((r) => ({
      id: r.id,
      content: r.content ?? null,
      imageUrls: Array.isArray(r.imageUrls) ? r.imageUrls : [],
    }));
  }

  /** Stories referenciadas (imagem + legenda) por id. */
  async findStoriesByIds(
    ids: string[],
  ): Promise<Array<{ id: string; imageUrl: string; caption: string | null }>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    const rows = await this.db
      .select({
        id: schema.stories.id,
        imageUrl: schema.stories.imageUrl,
        caption: schema.stories.caption,
      })
      .from(schema.stories)
      .where(inArray(schema.stories.id, unique));
    return rows.map((r) => ({
      id: r.id,
      imageUrl: r.imageUrl,
      caption: r.caption ?? null,
    }));
  }
}
