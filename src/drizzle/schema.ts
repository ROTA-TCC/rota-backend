import {
  pgTable,
  text,
  integer,
  doublePrecision,
  timestamp,
  boolean,
  jsonb,
  pgEnum,
  index,
  uniqueIndex,
  customType,
  AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { geometry } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { ACTIVITY_TYPES, type ActivityType } from '../common/activity-types';

export const planEnum = pgEnum('Plan', ['GRATIS', 'PRO']);
export type Plan = (typeof planEnum.enumValues)[number];

export const transactionTypeEnum = pgEnum('TransactionType', [
  'PLAN_SUBSCRIPTION',
]);
export type TransactionType = (typeof transactionTypeEnum.enumValues)[number];
export const transactionStatusEnum = pgEnum('TransactionStatus', [
  'PENDING',
  'PAID',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
  'REFUNDED',
]);

export const subscriptionStatusEnum = pgEnum('SubscriptionStatus', [
  'PENDING',
  'ACTIVE',
  'CANCELLED',
  'EXPIRED',
]);

export const oauthProviderEnum = pgEnum('OAuthProvider', [
  'GOOGLE',
  'FACEBOOK',
]);
export type OAuthProvider = (typeof oauthProviderEnum.enumValues)[number];

export const clubRoleEnum = pgEnum('ClubRole', ['OWNER', 'MEMBER']);
export type ClubRole = (typeof clubRoleEnum.enumValues)[number];

export const activityTypeEnum = pgEnum('ActivityType', [...ACTIVITY_TYPES]);
export type { ActivityType };

export const goalScopeEnum = pgEnum('GoalScope', ['ALL', 'RUN']);
export type GoalScope = (typeof goalScopeEnum.enumValues)[number];

export const goalPeriodEnum = pgEnum('GoalPeriod', ['WEEK', 'MONTH']);
export type GoalPeriod = (typeof goalPeriodEnum.enumValues)[number];

export const pointReasonEnum = pgEnum('PointReason', [
  'RUN',
  'STREAK',
  'CHALLENGE',
]);
export type PointReason = (typeof pointReasonEnum.enumValues)[number];

/** Género declarado no perfil; usado em filtros do ranking e na edição de perfil. */
export const profileGenderEnum = pgEnum('ProfileGender', [
  'MASCULINO',
  'FEMININO',
  'OUTRO',
  'PREFIRO_NAO_DIZER',
]);
export type ProfileGender = (typeof profileGenderEnum.enumValues)[number];

export const users = pgTable('User', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  alias: text('alias').notNull().unique(),
  email: text('email').notNull().unique(),
  password: text('password'),
  role: text('role').default('FULL').notNull(),
  plan: planEnum('plan').default('GRATIS').notNull(),
  billingCustomerId: text('billingCustomerId'),
  isVerified: boolean('isVerified').default(false).notNull(),
  is2faEnabled: boolean('is2faEnabled').default(false).notNull(),
  twoFactorCode: text('twoFactorCode'),
  twoFactorExpiresAt: timestamp('twoFactorExpiresAt'),
  verificationToken: text('verificationToken').unique(),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

/**
 * Assinatura recorrente de um usuário. `externalId` é a chave de idempotência
 * usada no checkout da AbacatePay; `providerCheckoutId` (bill_) e
 * `providerSubscriptionId` (subs_) ligam o registro ao provedor.
 */
export const subscriptions = pgTable(
  'Subscription',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plan: planEnum('plan').notNull(),
    status: subscriptionStatusEnum('status').default('PENDING').notNull(),
    provider: text('provider').default('ABACATEPAY').notNull(),
    externalId: text('externalId').notNull().unique(),
    providerCheckoutId: text('providerCheckoutId').unique(),
    providerSubscriptionId: text('providerSubscriptionId').unique(),
    providerCustomerId: text('providerCustomerId'),
    amount: integer('amount').notNull(),
    currency: text('currency').default('BRL').notNull(),
    interval: text('interval').default('MONTHLY').notNull(),
    trialDays: integer('trialDays'),
    trialEndsAt: timestamp('trialEndsAt'),
    currentPeriodStart: timestamp('currentPeriodStart'),
    currentPeriodEnd: timestamp('currentPeriodEnd'),
    nextChargeAt: timestamp('nextChargeAt'),
    checkoutUrl: text('checkoutUrl'),
    cancelAtPeriodEnd: boolean('cancelAtPeriodEnd').default(false).notNull(),
    canceledAt: timestamp('canceledAt'),
    cancelledDueTo: text('cancelledDueTo'),
    cancelPolicy: text('cancelPolicy'),
    lastPaymentFailedAt: timestamp('lastPaymentFailedAt'),
    createdAt: timestamp('createdAt').defaultNow().notNull(),
    updatedAt: timestamp('updatedAt').defaultNow().notNull(),
  },
  (table) => ({
    // Garante no máximo uma assinatura ativa por usuário.
    activeUserUnique: uniqueIndex('Subscription_user_active_unique')
      .on(table.userId)
      .where(sql`${table.status} = 'ACTIVE'`),
    userIdIndex: index('Subscription_userId_index').on(table.userId),
  }),
);

/** Eventos de webhook já recebidos, usados para idempotência. */
export const paymentEvents = pgTable('PaymentEvent', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  provider: text('provider').default('ABACATEPAY').notNull(),
  subscriptionId: text('subscriptionId'),
  payload: jsonb('payload'),
  processedAt: timestamp('processedAt'),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

export const userIdentity = pgTable(
  'UserIdentity',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: oauthProviderEnum('provider').notNull(),
    providerAccountId: text('providerAccountId').notNull(),
    providerEmail: text('providerEmail'),
    emailVerified: boolean('emailVerified').default(false).notNull(),
    createdAt: timestamp('createdAt').defaultNow().notNull(),
    updatedAt: timestamp('updatedAt').defaultNow().notNull(),
  },
  (table) => ({
    providerAccountUnique: uniqueIndex(
      'UserIdentity_provider_account_unique',
    ).on(table.provider, table.providerAccountId),
    userProviderUnique: uniqueIndex('UserIdentity_user_provider_unique').on(
      table.userId,
      table.provider,
    ),
    userIdIndex: index('UserIdentity_userId_index').on(table.userId),
  }),
);

export const profiles = pgTable('profiles', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()::text`),

  userId: text('userId')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),

  peso: doublePrecision('peso'),
  altura: doublePrecision('altura'),
  idade: integer('idade'),
  genero: profileGenderEnum('genero'),
  nivelDificuldade: text('nivelDificuldade'),

  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  fullName: text('full_name'),
  phone: text('phone'),

  hideoutLocation: geometry('hideoutLocation', {
    type: 'point',
    mode: 'xy',
    srid: 4326,
  }),

  hideoutRadius: integer('hideoutRadius'),

  updatedAt: timestamp('updatedAt', { precision: 3, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** Clube/comunidade com desafio coletivo calculado a partir das corridas dos membros. */
export const clubs = pgTable('clubs', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  name: text('name').notNull(),
  description: text('description'),
  location: text('location'),
  coverUrl: text('cover_url'),
  logoUrl: text('logo_url'),
  challengeTitle: text('challenge_title'),
  challengeDescription: text('challenge_description'),
  challengeTargetKm: doublePrecision('challenge_target_km'),
  challengeStartsAt: timestamp('challenge_starts_at'),
  challengeEndsAt: timestamp('challenge_ends_at'),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clubMembers = pgTable(
  'club_members',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: clubRoleEnum('role').default('MEMBER').notNull(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => ({
    oneMembershipPerUser: uniqueIndex('club_members_club_user_unique').on(
      table.clubId,
      table.userId,
    ),
    userClubsIndex: index('club_members_user_index').on(table.userId),
  }),
);

/** Desafios coletivos do clube. Um clube pode ter vários (até 5). */
export const clubChallenges = pgTable('club_challenges', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  clubId: text('club_id')
    .notNull()
    .references(() => clubs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  targetKm: doublePrecision('target_km').notNull(),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clubEvents = pgTable(
  'club_events',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    startsAt: timestamp('starts_at').notNull(),
    location: text('location'),
    distanceLabel: text('distance_label'),
    durationMin: integer('duration_min').notNull().default(60),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    clubAgendaIndex: index('club_events_club_starts_index').on(
      table.clubId,
      table.startsAt,
    ),
  }),
);

/** Confirmação de presença em treinos/eventos do clube. */
export const clubEventAttendees = pgTable(
  'club_event_attendees',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => clubEvents.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    eventUserUnique: uniqueIndex('club_event_attendees_event_user_unique').on(
      table.eventId,
      table.userId,
    ),
    eventIndex: index('club_event_attendees_event_index').on(table.eventId),
    userIndex: index('club_event_attendees_user_index').on(table.userId),
  }),
);

/** Meta pessoal de treinos em um período; o progresso é calculado das atividades. */
export const goals = pgTable('goals', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  scope: goalScopeEnum('scope').default('ALL').notNull(),
  period: goalPeriodEnum('period').default('MONTH').notNull(),
  targetWorkouts: integer('target_workouts').notNull(),
  startsAt: timestamp('starts_at').notNull(),
  endsAt: timestamp('ends_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/** Ledger de pontos: cada entrada é uma conquista e alimenta o ranking global. */
export const pointTransactions = pgTable(
  'point_transactions',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: pointReasonEnum('reason').notNull(),
    points: integer('points').notNull(),
    sourceId: text('source_id'),
    description: text('description').notNull(),
    earnedAt: timestamp('earned_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    userEarnedIndex: index('point_transactions_user_earned_index').on(
      table.userId,
      table.earnedAt,
    ),
    sourceUnique: uniqueIndex('point_transactions_source_unique').on(
      table.userId,
      table.reason,
      table.sourceId,
    ),
  }),
);

export const passwordReset = pgTable('PasswordReset', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expiresAt').notNull(),
  usedAt: timestamp('usedAt'),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

export const sessions = pgTable('Session', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  refreshToken: text('refreshToken').notNull().unique(),
  ipAddress: text('ipAddress').notNull(),
  userAgent: text('userAgent').notNull(),
  deviceId: text('deviceId'),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
  updatedAt: timestamp('updatedAt').defaultNow().notNull(),
});

export const auditLog = pgTable('AuditLog', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  details: jsonb('details'),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

export const knownDevice = pgTable('KnownDevice', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  deviceFingerprint: text('deviceFingerprint').notNull(),
  lastUsed: timestamp('lastUsed').defaultNow().notNull(),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

export const transaction = pgTable('Transaction', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  externalId: text('externalId').notNull().unique(),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subscriptionId: text('subscriptionId').references(() => subscriptions.id, {
    onDelete: 'set null',
  }),
  provider: text('provider').default('ABACATEPAY').notNull(),
  providerPaymentId: text('providerPaymentId').unique(),
  amount: integer('amount').notNull(),
  status: transactionStatusEnum('status').default('PENDING').notNull(),
  type: transactionTypeEnum('type').notNull(),
  metadata: jsonb('metadata'),
  paidAt: timestamp('paidAt'),
  receiptUrl: text('receiptUrl'),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
  updatedAt: timestamp('updatedAt').notNull(),
});

export const runs = pgTable('runs', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: activityTypeEnum('type').default('RUN').notNull(),
  startTime: timestamp('start_time').notNull(),
  endTime: timestamp('end_time').notNull(),
  durationSeconds: integer('duration_seconds').notNull(),
  distanceMeters: doublePrecision('distance_meters').notNull(),
  averagePace: doublePrecision('average_pace'),
  calories: integer('calories'),
  routeGeometry: geometry('route_geometry', { type: 'lineString', srid: 4326 }),
  title: text('title'),
  locationName: text('location_name'),
  locationImageUrl: text('location_image_url'),
  averageHeartRate: integer('average_heart_rate'),
  averageCadence: integer('average_cadence'),
  elevationGain: doublePrecision('elevation_gain'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const runTrackpoints = pgTable('run_trackpoints', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  runId: text('run_id')
    .notNull()
    .references(() => runs.id, { onDelete: 'cascade' }),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  altitude: doublePrecision('altitude'),
  speedMps: doublePrecision('speed_mps'),
  recordedAt: timestamp('recorded_at').notNull(),
  location: geometry('location', { type: 'point', srid: 4326 }),
});

/** Publicação do feed: texto, corrida ou ambos. */
export const posts = pgTable(
  'posts',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    runId: text('run_id').references(() => runs.id, { onDelete: 'set null' }),
    clubId: text('club_id').references(() => clubs.id, {
      onDelete: 'set null',
    }),
    content: text('content'),
    /** URLs das imagens e GIFs anexados (servidos em /uploads/posts/...). */
    imageUrls: jsonb('image_urls')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** URLs dos vídeos anexados (servidos em /uploads/posts/...). */
    videoUrls: jsonb('video_urls')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * Visibilidade da atividade/publicação (`privacy.activityVisibility.visibility`).
     * `public` | `friends` | `private`. Default `friends`.
     */
    visibility: text('visibility').notNull().default('friends'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    authorTimeline: index('posts_user_created_index').on(
      table.userId,
      table.createdAt,
    ),
    clubTimeline: index('posts_club_created_index').on(
      table.clubId,
      table.createdAt,
    ),
    onePostPerRun: uniqueIndex('posts_run_id_unique').on(table.runId),
  }),
);

/** Curtidas (kudos no estilo Strava): no máximo uma por usuário e publicação. */
export const postLikes = pgTable(
  'post_likes',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    oneLikePerUser: uniqueIndex('post_likes_post_user_unique').on(
      table.postId,
      table.userId,
    ),
    postIndex: index('post_likes_post_id_index').on(table.postId),
  }),
);

export const comments = pgTable(
  'comments',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Comentário raiz quando nulo; respostas apontam para o comentário pai. */
    parentId: text('parent_id').references((): AnyPgColumn => comments.id, {
      onDelete: 'cascade',
    }),
    content: text('content').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    postTimeline: index('comments_post_created_index').on(
      table.postId,
      table.createdAt,
    ),
    threadTimeline: index('comments_post_parent_created_index').on(
      table.postId,
      table.parentId,
      table.createdAt,
    ),
    parentIndex: index('comments_parent_id_index').on(table.parentId),
  }),
);

/** Curtidas em comentários, com no máximo uma por usuário e comentário. */
export const commentLikes = pgTable(
  'comment_likes',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    commentId: text('comment_id')
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    oneLikePerUser: uniqueIndex('comment_likes_comment_user_unique').on(
      table.commentId,
      table.userId,
    ),
    commentIndex: index('comment_likes_comment_id_index').on(table.commentId),
  }),
);

export const savedPosts = pgTable(
  'saved_posts',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    oneSavePerUser: uniqueIndex('saved_posts_post_user_unique').on(
      table.postId,
      table.userId,
    ),
    userTimeline: index('saved_posts_user_created_index').on(
      table.userId,
      table.createdAt,
    ),
  }),
);

/** Seguidores: base do feed "seguindo" no estilo Strava. */
export const follows = pgTable(
  'follows',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    followerId: text('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followingId: text('following_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    oneFollow: uniqueIndex('follows_follower_following_unique').on(
      table.followerId,
      table.followingId,
    ),
    followingIndex: index('follows_following_id_index').on(table.followingId),
  }),
);

/** Story efêmero (24h) publicado pelo usuário, com imagem e legenda curta. */
export const storyMediaTypeEnum = pgEnum('StoryMediaType', ['IMAGE', 'VIDEO']);

export const stories = pgTable(
  'stories',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    imageUrl: text('image_url').notNull(),
    mediaType: storyMediaTypeEnum('media_type').default('IMAGE').notNull(),
    caption: text('caption'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => ({
    userCreatedIndex: index('stories_user_created_index').on(
      table.userId,
      table.createdAt,
    ),
    expiresIndex: index('stories_expires_at_index').on(table.expiresAt),
  }),
);

/** Marca stories como vistos por usuário. */
export const storyViews = pgTable(
  'story_views',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    storyId: text('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    viewerId: text('viewer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => ({
    oneViewPerUser: uniqueIndex('story_views_story_viewer_unique').on(
      table.storyId,
      table.viewerId,
    ),
    viewerIndex: index('story_views_viewer_index').on(table.viewerId),
  }),
);

/**
 * Drizzle não expõe LineString nativo no helper `geometry`; o tipo customizado
 * mantém a migration e o snapshot corretos. As queries sempre usam ST_AsGeoJSON
 * e ST_GeomFromText, então o valor lido/gravado continua sendo texto.
 */
const lineStringGeometry = customType<{ data: string }>({
  dataType: () => 'geometry(LineString, 4326)',
});

/**
 * Rota planejada pelo usuário no mapa. `route_geometry` guarda o traçado final
 * (ajustado às ruas quando possível) e os campos de início/fim permitem montar
 * cards e miniaturas sem precisar carregar a geometria completa.
 */
export const plannedRoutes = pgTable(
  'planned_routes',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    distanceMeters: doublePrecision('distance_meters').notNull(),
    estimatedDurationSeconds: integer('estimated_duration_seconds').notNull(),
    routeGeometry: lineStringGeometry('route_geometry').notNull(),
    startLatitude: doublePrecision('start_latitude').notNull(),
    startLongitude: doublePrecision('start_longitude').notNull(),
    endLatitude: doublePrecision('end_latitude').notNull(),
    endLongitude: doublePrecision('end_longitude').notNull(),
    isSnapped: boolean('is_snapped').default(false).notNull(),
    provider: text('provider').default('manual').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    userCreatedIndex: index('planned_routes_user_created_index').on(
      table.userId,
      table.createdAt,
    ),
  }),
);

/* -------------------------------------------------------------------- */
/* Notificações                                                          */
/* -------------------------------------------------------------------- */

/** Canal de entrega de uma notificação. */
export const notificationChannelEnum = pgEnum('NotificationChannel', [
  'in_app',
  'push',
]);
export type NotificationChannel =
  (typeof notificationChannelEnum.enumValues)[number];

/** Categoria de uma notificação (MVP social). */
export const notificationCategoryEnum = pgEnum('NotificationCategory', [
  'social',
]);
export type NotificationCategory =
  (typeof notificationCategoryEnum.enumValues)[number];

/** Notificação in-app de um usuário. */
export const notifications = pgTable(
  'notifications',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Tipo estável, ex.: `post.liked`, `comment.created`, `user.followed`. */
    type: text('type').notNull(),
    category: notificationCategoryEnum('category').default('social').notNull(),
    /** Quem gerou a notificação (null para sistema). */
    actorId: text('actor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** Payload extra para deep link (postId, commentId, deepLink, ...). */
    data: jsonb('data')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Chave de idempotência; única por usuário quando presente. */
    dedupeKey: text('dedupe_key'),
    readAt: timestamp('read_at'),
    seenAt: timestamp('seen_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    userCreatedIndex: index('notifications_user_created_index').on(
      table.userId,
      table.createdAt,
    ),
    userUnreadIndex: index('notifications_user_unread_index').on(
      table.userId,
      table.readAt,
    ),
    userTypeIndex: index('notifications_user_type_index').on(
      table.userId,
      table.type,
    ),
    dedupeUnique: uniqueIndex('notifications_user_dedupe_unique')
      .on(table.userId, table.dedupeKey)
      .where(sql`${table.dedupeKey} is not null`),
  }),
);

/** Preferência por tipo × canal. Ausência de linha = habilitado. */
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Tipo da notificação (ex.: `post.liked`) ou `*` para a categoria toda. */
    type: text('type').notNull(),
    category: notificationCategoryEnum('category').default('social').notNull(),
    channel: notificationChannelEnum('channel').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    prefUnique: uniqueIndex('notification_preferences_unique').on(
      table.userId,
      table.type,
      table.channel,
    ),
    userIndex: index('notification_preferences_user_index').on(table.userId),
  }),
);

/** Configurações globais por usuário. */
export const notificationSettings = pgTable('notification_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** "Pausar notificações". */
  pauseAll: boolean('pause_all').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** Token de push (Expo) por dispositivo. */
export const pushTokens = pgTable(
  'push_tokens',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    platform: text('platform').notNull(), // ios | android
    deviceId: text('device_id'),
    appVersion: text('app_version'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => ({
    userIndex: index('push_tokens_user_index').on(table.userId),
  }),
);

/** Configurações gerais por usuário ("Configurações gerais" + subpáginas), guardadas como mapa chave→valor. */
export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Mapa chave→valor (ex.: `{ "units.system": "metric", "audio.frequency": "1km" }`). */
  settings: jsonb('settings')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});
