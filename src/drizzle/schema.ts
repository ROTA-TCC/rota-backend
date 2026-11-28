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
} from 'drizzle-orm/pg-core';
import { geometry } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const planEnum = pgEnum('Plan', ['GRATIS', 'PRO']);
export type Plan = (typeof planEnum.enumValues)[number];

export const transactionTypeEnum = pgEnum('TransactionType', [
  'PLAN_SUBSCRIPTION',
]);
export type TransactionType = (typeof transactionTypeEnum.enumValues)[number];
export const transactionStatusEnum = pgEnum('TransactionStatus', [
  'PENDING',
  'PAID',
  'CANCELLED',
  'EXPIRED',
  'REFUNDED',
]);

export const oauthProviderEnum = pgEnum('OAuthProvider', [
  'GOOGLE',
  'FACEBOOK',
]);
export type OAuthProvider = (typeof oauthProviderEnum.enumValues)[number];

export const clubRoleEnum = pgEnum('ClubRole', ['OWNER', 'MEMBER']);
export type ClubRole = (typeof clubRoleEnum.enumValues)[number];

export const activityTypeEnum = pgEnum('ActivityType', ['RUN', 'BIKE']);
export type ActivityType = (typeof activityTypeEnum.enumValues)[number];

export const goalScopeEnum = pgEnum('GoalScope', ['ALL', 'RUN', 'BIKE']);
export type GoalScope = (typeof goalScopeEnum.enumValues)[number];

export const goalPeriodEnum = pgEnum('GoalPeriod', ['WEEK', 'MONTH']);
export type GoalPeriod = (typeof goalPeriodEnum.enumValues)[number];

export const pointReasonEnum = pgEnum('PointReason', [
  'RUN',
  'BIKE',
  'STREAK',
  'CHALLENGE',
]);
export type PointReason = (typeof pointReasonEnum.enumValues)[number];

export const users = pgTable('User', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  alias: text('alias').notNull().unique(),
  email: text('email').notNull().unique(),
  password: text('password'),
  role: text('role').default('FULL').notNull(),
  plan: planEnum('plan').default('GRATIS').notNull(),
  isVerified: boolean('isVerified').default(false).notNull(),
  is2faEnabled: boolean('is2faEnabled').default(false).notNull(),
  twoFactorCode: text('twoFactorCode'),
  twoFactorExpiresAt: timestamp('twoFactorExpiresAt'),
  verificationToken: text('verificationToken').unique(),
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
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    clubAgendaIndex: index('club_events_club_starts_index').on(
      table.clubId,
      table.startsAt,
    ),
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
  amount: integer('amount').notNull(),
  status: transactionStatusEnum('status').default('PENDING').notNull(),
  type: transactionTypeEnum('type').notNull(),
  metadata: jsonb('metadata'),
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
    content: text('content').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    postTimeline: index('comments_post_created_index').on(
      table.postId,
      table.createdAt,
    ),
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
