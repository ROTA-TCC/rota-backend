/** Canal de entrega. */
export type NotificationChannel = 'in_app' | 'push';

/** Categoria (MVP social). */
export type NotificationCategory = 'social';

/** Tipos sociais estáveis. */
export const NotificationType = {
  PostLiked: 'post.liked',
  CommentCreated: 'comment.created',
  CommentReplied: 'comment.replied',
  CommentLiked: 'comment.liked',
  UserFollowed: 'user.followed',
  PostCreated: 'post.created',
  StoryCreated: 'story.created',
  UserMentioned: 'user.mentioned',
} as const;

export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];

/** Eventos de domínio emitidos via @nestjs/event-emitter. */
export const SocialEvent = {
  PostCreated: 'social.post.created',
  PostLiked: 'social.post.liked',
  CommentCreated: 'social.comment.created',
  CommentReplied: 'social.comment.replied',
  CommentLiked: 'social.comment.liked',
  UserFollowed: 'social.user.followed',
  StoryCreated: 'social.story.created',
} as const;

export type SocialEvent = (typeof SocialEvent)[keyof typeof SocialEvent];

export interface NotifyParams {
  recipientId: string;
  type: string;
  title: string;
  body: string;
  category?: NotificationCategory;
  actorId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  data?: Record<string, unknown>;
  dedupeKey?: string | null;
}

export interface NotificationRecord {
  id: string;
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
  readAt: Date | null;
  seenAt: Date | null;
  createdAt: Date;
}

/** Autor resumido (tabela User + profiles) para renderizar avatar. */
export interface NotificationActor {
  id: string;
  alias: string;
  avatarUrl: string | null;
  fullName: string | null;
}

/** Notificação pronta para a UI (ator + trecho + miniatura da entidade). */
export interface EnrichedNotification extends NotificationRecord {
  /** Autor principal (primeiro autor do grupo), ou null se indisponível. */
  actor: NotificationActor | null;
  /** Todos os autores do grupo (sem repetição, mais recente primeiro). */
  actors: NotificationActor[];
  /** Texto da entidade referenciada (comentário, publicação, story). */
  snippet: string | null;
  /** Miniatura da entidade referenciada (imagem da publicação/story/post). */
  thumbnailUrl: string | null;
}

/**
 * Grupo de notificações equivalentes (ex.: vários kudos na mesma publicação
 * ou várias curtidas no mesmo comentário) reunidas em um único item.
 */
export interface NotificationGroup extends EnrichedNotification {
  /** Ids de todas as notificações reunidas no grupo. */
  notificationIds: string[];
  /** Quantas notificações foram reunidas. */
  count: number;
  /** Quantidade de autores distintos no grupo. */
  actorCount: number;
}

/** Tipos que podem ser agrupados quando apontam para a mesma entidade. */
export const GROUPABLE_TYPES: readonly string[] = [
  'post.liked',
  'comment.liked',
];

/** Tipos que carregam um comentário como entidade referenciada. */
export const COMMENT_TYPES: readonly string[] = [
  'comment.created',
  'comment.replied',
  'comment.liked',
];

export interface PreferenceItem {
  type: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
}

export interface NotificationSettingsDto {
  pauseAll: boolean;
}

export interface PreferencesResponse {
  settings: NotificationSettingsDto;
  preferences: PreferenceItem[];
}

/** Job enfileirado para entrega em um canal. */
export interface DeliveryJob {
  userId: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  notificationId: string | null;
}

export const NOTIFICATIONS_QUEUE = 'notifications';
