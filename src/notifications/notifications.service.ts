import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { NotificationsRepository } from './notifications.repository';
import {
  COMMENT_TYPES,
  EnrichedNotification,
  GROUPABLE_TYPES,
  NOTIFICATIONS_QUEUE,
  NotificationActor,
  NotificationCategory,
  NotificationGroup,
  NotificationRecord,
  NotifyParams,
  PreferencesResponse,
} from './notification.types';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly repository: NotificationsRepository,
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  /**
   * Cria uma notificação (respeitando preferências + idempotência) e enfileira
   * a entrega nos canais habilitados. Retorna null quando suprimida.
   */
  async notify(params: NotifyParams): Promise<NotificationRecord | null> {
    const {
      recipientId,
      type,
      title,
      body,
      category = 'social',
      actorId = null,
      entityType = null,
      entityId = null,
      data = {},
      dedupeKey = null,
    } = params;

    // Nunca notificar a si mesmo.
    if (actorId && actorId === recipientId) return null;
    if (!recipientId) return null;

    // Pausa global.
    const settings = await this.repository.getSettings(recipientId);
    if (settings.pauseAll) return null;

    // Canal in_app?
    const inAppEnabled = await this.repository.isChannelEnabled(
      recipientId,
      type,
      'in_app',
    );
    const pushEnabled = await this.repository.isChannelEnabled(
      recipientId,
      type,
      'push',
    );

    // Se nenhum canal habilitado, nada a fazer.
    if (!inAppEnabled && !pushEnabled) return null;

    const fullData: Record<string, unknown> = { ...data };
    if (actorId) fullData.actorId = actorId;
    if (entityType) fullData.entityType = entityType;
    if (entityId) fullData.entityId = entityId;

    // Canal in-app = persistência. Canal push = job com payload inline.
    let record: NotificationRecord | null = null;
    let pushDedupeId: string | null = null;

    if (inAppEnabled) {
      record = await this.repository.create({
        userId: recipientId,
        type,
        category,
        actorId,
        entityType,
        entityId,
        title,
        body,
        data: fullData,
        dedupeKey,
      });
      // null => já existia (dedupe). Não reenfileira push.
      if (!record) return null;
      pushDedupeId = record.id;
    } else {
      // Sem in-app, usa dedupeKey/uuid sintético para jobId único.
      pushDedupeId = dedupeKey ?? `push:${recipientId}:${Date.now()}`;
    }

    if (pushEnabled) {
      await this.queue
        .add(
          'push',
          {
            userId: recipientId,
            type,
            title,
            body,
            data: fullData,
            notificationId: record?.id ?? null,
          },
          {
            jobId: `push:${pushDedupeId}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: true,
            removeOnFail: 100,
          },
        )
        .catch((err) =>
          this.logger.error(
            `Falha ao enfileirar push: ${(err as Error)?.message}`,
          ),
        );
    }

    return record;
  }

  /* ------------------------------ Queries ------------------------------ */

  async list(
    userId: string,
    opts: {
      limit?: number;
      offset?: number;
      unreadOnly?: boolean;
      type?: string;
      /** Reunir notificações equivalentes num único item (ex.: kudos no mesmo post). */
      grouped?: boolean;
    },
  ) {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const offset = Math.max(opts.offset ?? 0, 0);

    if (!opts.grouped) {
      const rows = await this.repository.list({
        userId,
        limit,
        offset,
        unreadOnly: opts.unreadOnly,
        type: opts.type,
      });
      const items = await this.enrichNotifications(rows);
      return { items, limit, offset };
    }

    // Agrupamento: lê uma janela ampla e agrupa em memória antes de paginar.
    const rows = await this.repository.list({
      userId,
      limit: GROUPED_SCAN_LIMIT,
      offset: 0,
      unreadOnly: opts.unreadOnly,
      type: opts.type,
    });
    const enriched = await this.enrichNotifications(rows);
    const groups = groupNotifications(enriched);
    const items = groups.slice(offset, offset + limit);
    return { items, limit, offset };
  }

  /* ----------------------- Enriquecimento p/ UI ----------------------- */

  private async enrichNotifications(
    rows: NotificationRecord[],
  ): Promise<EnrichedNotification[]> {
    if (rows.length === 0) return [];

    const actorIds = rows
      .map((r) => r.actorId)
      .filter((id): id is string => Boolean(id));

    // Referências por notificação.
    const refs = rows.map((r) => notificationRefs(r));

    const commentIds = refs.flatMap((r) => (r.commentId ? [r.commentId] : []));
    const postIds = refs.flatMap((r) => (r.postId ? [r.postId] : []));
    const storyIds = refs.flatMap((r) => (r.storyId ? [r.storyId] : []));

    const [actors, comments, posts, stories] = await Promise.all([
      this.repository.listActors(actorIds),
      this.repository.findCommentsByIds(commentIds),
      this.repository.findPostsByIds(postIds),
      this.repository.findStoriesByIds(storyIds),
    ]);

    const actorById = new Map<string, NotificationActor>(
      actors.map((a) => [a.id, a]),
    );
    const commentById = new Map(comments.map((c) => [c.id, c]));
    const postById = new Map(posts.map((p) => [p.id, p]));
    const storyById = new Map(stories.map((s) => [s.id, s]));

    // Publicações dos comentários referenciados (miniatura/trecho da origem).
    const commentPostIds = comments.map((c) => c.postId).filter(Boolean);
    const missingPostIds = commentPostIds.filter((id) => !postById.has(id));
    if (missingPostIds.length > 0) {
      const extraPosts = await this.repository.findPostsByIds(missingPostIds);
      for (const p of extraPosts) postById.set(p.id, p);
    }

    return rows.map((row, i) => {
      const ref = refs[i];
      const actor = row.actorId ? (actorById.get(row.actorId) ?? null) : null;
      const comment = ref.commentId
        ? commentById.get(ref.commentId)
        : undefined;
      const post = ref.postId ? postById.get(ref.postId) : undefined;
      const postFromComment = comment
        ? postById.get(comment.postId)
        : undefined;
      const story = ref.storyId ? storyById.get(ref.storyId) : undefined;

      const snippet = pickSnippet(row, {
        commentContent: comment?.content ?? null,
        postContent: post?.content ?? postFromComment?.content ?? null,
        storyCaption: story?.caption ?? null,
      });

      const thumbnailUrl =
        post?.imageUrls?.[0] ??
        postFromComment?.imageUrls?.[0] ??
        story?.imageUrl ??
        null;

      return {
        ...row,
        actor,
        actors: actor ? [actor] : [],
        snippet,
        thumbnailUrl,
      };
    });
  }

  async unreadCount(userId: string) {
    return { count: await this.repository.unreadCount(userId) };
  }

  async markRead(userId: string, id: string) {
    const record = await this.repository.markRead(userId, id);
    return { updated: Boolean(record), notification: record };
  }

  async markAllRead(userId: string, type?: string) {
    const updated = await this.repository.markAllRead(userId, type);
    return { updated };
  }

  async markAllSeen(userId: string) {
    const updated = await this.repository.markAllSeen(userId);
    return { updated };
  }

  async remove(userId: string, id: string) {
    const removed = await this.repository.remove(userId, id);
    return { removed };
  }

  /* ---------------------------- Preferences ---------------------------- */

  async getPreferences(userId: string): Promise<PreferencesResponse> {
    const [settings, preferences] = await Promise.all([
      this.repository.getSettings(userId),
      this.repository.listPreferences(userId),
    ]);
    return { settings, preferences };
  }

  async setPauseAll(userId: string, pauseAll: boolean) {
    await this.repository.setPauseAll(userId, pauseAll);
    return { pauseAll };
  }

  async setPreference(params: {
    userId: string;
    type: string;
    category?: NotificationCategory;
    channel: 'in_app' | 'push';
    enabled: boolean;
  }) {
    await this.repository.upsertPreference({
      userId: params.userId,
      type: params.type,
      category: params.category ?? 'social',
      channel: params.channel,
      enabled: params.enabled,
    });
    return { ok: true };
  }

  /* ---------------------------- Push tokens ---------------------------- */

  async registerPushToken(params: {
    userId: string;
    token: string;
    platform: string;
    deviceId?: string | null;
    appVersion?: string | null;
  }) {
    await this.repository.upsertPushToken(params);
    return { ok: true };
  }

  async removePushToken(userId: string, token: string) {
    const removed = await this.repository.removePushToken(userId, token);
    return { removed };
  }
}

/* ------------------------------ Helpers ------------------------------ */

/** Janela lida do banco antes de agrupar em memória. */
const GROUPED_SCAN_LIMIT = 500;

interface NotificationRefs {
  commentId: string | null;
  postId: string | null;
  storyId: string | null;
}

/** Extrai ids de comentário/publicação/story de `data` + `entityType`. */
function notificationRefs(row: NotificationRecord): NotificationRefs {
  const data = row.data ?? {};
  const str = (v: unknown): string | null =>
    typeof v === 'string' && v.length > 0 ? v : null;

  const commentId =
    str(data.commentId) ?? (row.entityType === 'comment' ? row.entityId : null);
  const postId =
    str(data.postId) ?? (row.entityType === 'post' ? row.entityId : null);
  const storyId =
    str(data.storyId) ?? (row.entityType === 'story' ? row.entityId : null);

  return { commentId, postId, storyId };
}

/** Escolhe o trecho exibido sob a manchete (só dados reais do Rota). */
function pickSnippet(
  row: NotificationRecord,
  found: {
    commentContent: string | null;
    postContent: string | null;
    storyCaption: string | null;
  },
): string | null {
  const type = row.type;
  const isComment =
    COMMENT_TYPES.includes(type) ||
    (type === 'user.mentioned' && row.entityType === 'comment');

  if (isComment) return found.commentContent ?? null;
  if (type === 'user.mentioned' && row.entityType === 'post')
    return found.postContent ?? null;
  if (type === 'post.liked' || type === 'post.created')
    return found.postContent ?? null;
  if (type === 'story.created') return found.storyCaption ?? null;
  return null;
}

/** Reúne notificações equivalentes (tipo + entidade) num único item. */
function groupNotifications(
  items: EnrichedNotification[],
): NotificationGroup[] {
  const groups: NotificationGroup[] = [];
  const indexByKey = new Map<string, number>();
  const representativeByIndex: EnrichedNotification[] = [];
  const membersByIndex: EnrichedNotification[][] = [];

  for (const item of items) {
    const groupable =
      GROUPABLE_TYPES.includes(item.type) &&
      Boolean(item.entityType) &&
      Boolean(item.entityId);

    if (!groupable) {
      groups.push(buildGroup(item, [item]));
      representativeByIndex.push(item);
      membersByIndex.push([item]);
      continue;
    }

    const key = `${item.type}:${item.entityType}:${item.entityId}`;
    const existingIndex = indexByKey.get(key);
    if (existingIndex === undefined) {
      indexByKey.set(key, groups.length);
      representativeByIndex.push(item);
      membersByIndex.push([item]);
      groups.push(buildGroup(item, [item]));
    } else {
      const members = membersByIndex[existingIndex];
      members.push(item);
      groups[existingIndex] = buildGroup(
        representativeByIndex[existingIndex],
        members,
      );
    }
  }

  // Ordena por data mais recente do grupo.
  groups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return groups;
}

/** Monta um grupo a partir do representante (notificação mais recente). */
function buildGroup(
  representative: EnrichedNotification,
  members: EnrichedNotification[],
): NotificationGroup {
  const actors = distinctActors(members);
  const unread = members.some((m) => m.readAt === null);
  const latest = members.reduce(
    (acc, m) => (m.createdAt > acc ? m.createdAt : acc),
    representative.createdAt,
  );
  const latestRead = members.reduce<Date | null>((acc, m) => {
    if (!m.readAt) return acc;
    return !acc || m.readAt > acc ? m.readAt : acc;
  }, null);

  return {
    ...representative,
    createdAt: latest,
    readAt: unread ? null : latestRead,
    notificationIds: members.map((m) => m.id),
    count: members.length,
    actorCount: actors.length,
    actor: actors[0] ?? null,
    actors,
  };
}

/** Autores distintos do grupo, mais recente primeiro. */
function distinctActors(members: EnrichedNotification[]): NotificationActor[] {
  const seen = new Map<string, NotificationActor>();
  const sorted = [...members].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  for (const m of sorted) {
    for (const a of m.actors) {
      if (!seen.has(a.id)) seen.set(a.id, a);
    }
  }
  return [...seen.values()];
}
