import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationsService } from './notifications.service';
import { NotificationsRepository } from './notifications.repository';
import { NotificationType, SocialEvent } from './notification.types';

/* ----------------------------- Event payloads ----------------------------- */

export interface PostCreatedEvent {
  postId: string;
  actorId: string;
  content: string | null;
  runId: string | null;
}

export interface PostLikedEvent {
  postId: string;
  actorId: string;
  recipientId: string;
  isRun: boolean;
}

export interface CommentCreatedEvent {
  commentId: string;
  postId: string;
  actorId: string;
  recipientId: string;
  parentId: string | null;
  content: string;
}

export interface CommentRepliedEvent {
  commentId: string;
  postId: string;
  actorId: string;
  recipientId: string;
  content: string;
}

export interface CommentLikedEvent {
  commentId: string;
  postId: string;
  actorId: string;
  recipientId: string;
}

export interface UserFollowedEvent {
  actorId: string;
  recipientId: string;
}

export interface StoryCreatedEvent {
  storyId: string;
  actorId: string;
}

/* -------------------------------- Listener -------------------------------- */

@Injectable()
export class NotificationListener {
  private readonly logger = new Logger(NotificationListener.name);

  constructor(
    private readonly notifications: NotificationsService,
    private readonly repository: NotificationsRepository,
  ) {}

  /* ------------------------------ kudos/like ------------------------------ */

  @OnEvent(SocialEvent.PostLiked)
  async onPostLiked(event: PostLikedEvent) {
    const actor = await this.actorName(event.actorId);
    await this.safe(() =>
      this.notifications.notify({
        recipientId: event.recipientId,
        type: NotificationType.PostLiked,
        title: event.isRun ? 'Novo kudos na sua corrida' : 'Novo kudos',
        body: event.isRun
          ? `${actor} deu kudos na sua corrida`
          : `${actor} curtiu sua publicação`,
        actorId: event.actorId,
        entityType: 'post',
        entityId: event.postId,
        data: {
          postId: event.postId,
          isRun: event.isRun,
          deepLink: `/post/${event.postId}`,
        },
        dedupeKey: `post.liked:${event.postId}:${event.actorId}`,
      }),
    );
  }

  /* ------------------------------ comentário ------------------------------ */

  @OnEvent(SocialEvent.CommentCreated)
  async onCommentCreated(event: CommentCreatedEvent) {
    const actor = await this.actorName(event.actorId);

    // Comentário no seu post.
    await this.safe(() =>
      this.notifications.notify({
        recipientId: event.recipientId,
        type: NotificationType.CommentCreated,
        title: 'Novo comentário',
        body: `${actor} comentou na sua publicação`,
        actorId: event.actorId,
        entityType: 'post',
        entityId: event.postId,
        data: {
          postId: event.postId,
          commentId: event.commentId,
          deepLink: `/post/${event.postId}`,
        },
        dedupeKey: `comment.created:${event.commentId}`,
      }),
    );

    // Menções no comentário.
    await this.notifyMentions(event.content, event.actorId, {
      entityType: 'comment',
      entityId: event.commentId,
      data: {
        postId: event.postId,
        commentId: event.commentId,
        deepLink: `/post/${event.postId}`,
      },
      dedupeScope: `comment:${event.commentId}`,
    });
  }

  @OnEvent(SocialEvent.CommentReplied)
  async onCommentReplied(event: CommentRepliedEvent) {
    const actor = await this.actorName(event.actorId);
    await this.safe(() =>
      this.notifications.notify({
        recipientId: event.recipientId,
        type: NotificationType.CommentReplied,
        title: 'Nova resposta',
        body: `${actor} respondeu ao seu comentário`,
        actorId: event.actorId,
        entityType: 'comment',
        entityId: event.commentId,
        data: {
          postId: event.postId,
          commentId: event.commentId,
          deepLink: `/post/${event.postId}`,
        },
        dedupeKey: `comment.replied:${event.commentId}`,
      }),
    );

    await this.notifyMentions(event.content, event.actorId, {
      entityType: 'comment',
      entityId: event.commentId,
      data: {
        postId: event.postId,
        commentId: event.commentId,
        deepLink: `/post/${event.postId}`,
      },
      dedupeScope: `comment:${event.commentId}`,
    });
  }

  @OnEvent(SocialEvent.CommentLiked)
  async onCommentLiked(event: CommentLikedEvent) {
    const actor = await this.actorName(event.actorId);
    await this.safe(() =>
      this.notifications.notify({
        recipientId: event.recipientId,
        type: NotificationType.CommentLiked,
        title: 'Curtida no comentário',
        body: `${actor} curtiu seu comentário`,
        actorId: event.actorId,
        entityType: 'comment',
        entityId: event.commentId,
        data: {
          postId: event.postId,
          commentId: event.commentId,
          deepLink: `/post/${event.postId}`,
        },
        dedupeKey: `comment.liked:${event.commentId}:${event.actorId}`,
      }),
    );
  }

  /* ------------------------------- follow ------------------------------- */

  @OnEvent(SocialEvent.UserFollowed)
  async onUserFollowed(event: UserFollowedEvent) {
    const actor = await this.actorName(event.actorId);
    await this.safe(() =>
      this.notifications.notify({
        recipientId: event.recipientId,
        type: NotificationType.UserFollowed,
        title: 'Novo seguidor',
        body: `${actor} começou a seguir você`,
        actorId: event.actorId,
        entityType: 'user',
        entityId: event.actorId,
        data: { userId: event.actorId, deepLink: `/profile/${event.actorId}` },
        dedupeKey: `user.followed:${event.actorId}:${event.recipientId}`,
      }),
    );
  }

  /* ---------------------------- new post fanout ---------------------------- */

  @OnEvent(SocialEvent.PostCreated)
  async onPostCreated(event: PostCreatedEvent) {
    const actor = await this.actorName(event.actorId);

    // Menções no conteúdo do post.
    await this.notifyMentions(event.content ?? '', event.actorId, {
      entityType: 'post',
      entityId: event.postId,
      data: { postId: event.postId, deepLink: `/post/${event.postId}` },
      dedupeScope: `post:${event.postId}`,
    });

    // Fanout para seguidores.
    const followers = await this.repository.listFollowerIds(event.actorId);
    const body = event.runId
      ? `${actor} compartilhou uma corrida`
      : `${actor} publicou algo`;

    await Promise.all(
      followers.map((followerId) =>
        this.safe(() =>
          this.notifications.notify({
            recipientId: followerId,
            type: NotificationType.PostCreated,
            title: 'Nova publicação',
            body,
            actorId: event.actorId,
            entityType: 'post',
            entityId: event.postId,
            data: {
              postId: event.postId,
              isRun: !!event.runId,
              deepLink: `/post/${event.postId}`,
            },
            dedupeKey: `post.created:${event.postId}:${followerId}`,
          }),
        ),
      ),
    );
  }

  /* ------------------------------- story ------------------------------- */

  @OnEvent(SocialEvent.StoryCreated)
  async onStoryCreated(event: StoryCreatedEvent) {
    const actor = await this.actorName(event.actorId);
    const followers = await this.repository.listFollowerIds(event.actorId);

    await Promise.all(
      followers.map((followerId) =>
        this.safe(() =>
          this.notifications.notify({
            recipientId: followerId,
            type: NotificationType.StoryCreated,
            title: 'Novo story',
            body: `${actor} publicou um story`,
            actorId: event.actorId,
            entityType: 'story',
            entityId: event.storyId,
            data: { storyId: event.storyId, userId: event.actorId },
            dedupeKey: `story.created:${event.storyId}:${followerId}`,
          }),
        ),
      ),
    );
  }

  /* ------------------------------- helpers ------------------------------- */

  private async notifyMentions(
    content: string,
    actorId: string,
    ctx: {
      entityType: string;
      entityId: string;
      data: Record<string, unknown>;
      dedupeScope: string;
    },
  ) {
    const aliases = extractMentions(content);
    if (aliases.length === 0) return;

    const ids = await this.repository.findUserIdsByAliases(aliases);
    const actor = await this.actorName(actorId);

    await Promise.all(
      ids
        .filter((id) => id !== actorId)
        .map((recipientId) =>
          this.safe(() =>
            this.notifications.notify({
              recipientId,
              type: NotificationType.UserMentioned,
              title: 'Você foi mencionado',
              body: `${actor} mencionou você`,
              actorId,
              entityType: ctx.entityType,
              entityId: ctx.entityId,
              data: ctx.data,
              dedupeKey: `user.mentioned:${ctx.dedupeScope}:${recipientId}`,
            }),
          ),
        ),
    );
  }

  private async actorName(actorId: string): Promise<string> {
    const alias = await this.repository.findAlias(actorId).catch(() => null);
    return alias ? `@${alias}` : 'Alguém';
  }

  private async safe(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (err) {
      this.logger.error(
        `Falha ao criar notificação: ${(err as Error)?.message}`,
      );
    }
  }
}

/** Extrai @aliases de um texto. */
export function extractMentions(content: string): string[] {
  const re = /(?:^|\s)@([a-zA-Z0-9_.-]+)/g;
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    found.add(match[1]);
  }
  return [...found];
}
