import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  SQL,
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
} from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';
import { FeedRow } from '../interfaces/feed-row.interface';

type Db = NodePgDatabase<typeof schema>;
type PostRow = typeof schema.posts.$inferSelect;
type CommentRow = typeof schema.comments.$inferSelect;
type LikeRow = typeof schema.postLikes.$inferSelect;
type SaveRow = typeof schema.savedPosts.$inferSelect;
type FollowRow = typeof schema.follows.$inferSelect;

export interface Engagement {
  likes: Map<string, number>;
  comments: Map<string, number>;
  saves: Map<string, number>;
  likedByViewer: Set<string>;
  savedByViewer: Set<string>;
}

@Injectable()
export class SocialRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /* ------------------------------------------------------------------ */
  /* Posts                                                               */
  /* ------------------------------------------------------------------ */

  /** Visibilidade padrão das atividades do usuário (`privacy.activityVisibility.visibility`). */
  async getActivityVisibility(
    userId: string,
  ): Promise<'public' | 'friends' | 'private'> {
    const [row] = await this.db
      .select()
      .from(schema.userSettings)
      .where(eq(schema.userSettings.userId, userId))
      .limit(1);
    const settings = (row?.settings ?? {}) as Record<string, unknown>;

    // Frontend grava `privacy.activityVisibility` = { visibility, leaderboards, shareLiveRoute }.
    const activity = settings['privacy.activityVisibility'];
    let value: unknown = null;
    if (typeof activity === 'object' && activity !== null) {
      value = (activity as { visibility?: unknown }).visibility;
    } else if (activity === 'public' || activity === 'private' || activity === 'friends') {
      value = activity;
    }

    return value === 'public' || value === 'private' || value === 'friends'
      ? value
      : 'friends';
  }

  async createPost(values: typeof schema.posts.$inferInsert): Promise<PostRow> {
    const [row] = await this.db.insert(schema.posts).values(values).returning();
    return row;
  }

  async findPostById(id: string): Promise<PostRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.posts)
      .where(eq(schema.posts.id, id))
      .limit(1);
    return row ?? null;
  }

  async updatePost(
    id: string,
    values: Partial<typeof schema.posts.$inferInsert>,
  ): Promise<PostRow | null> {
    const [row] = await this.db
      .update(schema.posts)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(schema.posts.id, id))
      .returning();
    return row ?? null;
  }

  async deletePost(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.posts)
      .where(eq(schema.posts.id, id))
      .returning({ id: schema.posts.id });
    return rows.length > 0;
  }

  /**
   * Usada apenas para validar a propriedade da corrida. Não seleciona
   * `routeGeometry`: o driver Drizzle não desserializa LineString/EWKB.
   */
  async findRunById(id: string) {
    const [row] = await this.db
      .select({ id: schema.runs.id, userId: schema.runs.userId })
      .from(schema.runs)
      .where(eq(schema.runs.id, id))
      .limit(1);
    return row ?? null;
  }

  async findUserById(id: string) {
    const [row] = await this.db
      .select({
        id: schema.users.id,
        alias: schema.users.alias,
        email: schema.users.email,
        plan: schema.users.plan,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, id))
      .limit(1);
    return row ?? null;
  }

  /* ------------------------------------------------------------------ */
  /* Feed projections                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Projeção usada pelo feed e pela lista de publicações salvas.
   * A geometria da corrida é devolvida como GeoJSON para o mapa do card.
   */
  async findFeedRows(options: {
    viewerId: string;
    where?: SQL;
    limit: number;
    offset: number;
  }): Promise<FeedRow[]> {
    const rows = await this.db
      .select({
        postId: schema.posts.id,
        postUserId: schema.posts.userId,
        postRunId: schema.posts.runId,
        postClubId: schema.posts.clubId,
        clubId: schema.clubs.id,
        clubName: schema.clubs.name,
        clubLogoUrl: schema.clubs.logoUrl,
        content: schema.posts.content,
        postImageUrls: schema.posts.imageUrls,
        postVideoUrls: schema.posts.videoUrls,
        postCreatedAt: schema.posts.createdAt,
        postUpdatedAt: schema.posts.updatedAt,
        authorId: schema.users.id,
        authorAlias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        bio: schema.profiles.bio,
        runId: schema.runs.id,
        runType: schema.runs.type,
        startTime: schema.runs.startTime,
        endTime: schema.runs.endTime,
        durationSeconds: schema.runs.durationSeconds,
        distanceMeters: schema.runs.distanceMeters,
        averagePace: schema.runs.averagePace,
        calories: schema.runs.calories,
        routeGeoJson: sql<
          string | null
        >`ST_AsGeoJSON(${schema.runs.routeGeometry})`,
        followed: schema.follows.id,
      })
      .from(schema.posts)
      .innerJoin(schema.users, eq(schema.posts.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .leftJoin(schema.runs, eq(schema.posts.runId, schema.runs.id))
      .leftJoin(schema.clubs, eq(schema.posts.clubId, schema.clubs.id))
      .leftJoin(
        schema.follows,
        and(
          eq(schema.follows.followingId, schema.posts.userId),
          eq(schema.follows.followerId, options.viewerId),
        ),
      )
      .where(and(options.where ?? sql`true`, this.visibilityFilter(options.viewerId)))
      .orderBy(desc(schema.posts.createdAt))
      .limit(options.limit)
      .offset(options.offset);

    return rows.map((row) => ({
      post: {
        id: row.postId,
        userId: row.postUserId,
        runId: row.postRunId,
        clubId: row.postClubId,
        content: row.content,
        imageUrls: row.postImageUrls ?? [],
        videoUrls: row.postVideoUrls ?? [],
        createdAt: row.postCreatedAt,
        updatedAt: row.postUpdatedAt,
      },
      author: {
        id: row.authorId,
        alias: row.authorAlias,
        avatarUrl: row.avatarUrl,
        bio: row.bio,
      },
      club: row.clubId
        ? { id: row.clubId, name: row.clubName!, logoUrl: row.clubLogoUrl }
        : null,
      activity: row.runId
        ? {
            // O left join só devolve runId quando a atividade existe.
            id: row.runId,
            sportType: row.runType ?? 'RUN',
            startTime: row.startTime!,
            endTime: row.endTime!,
            durationSeconds: row.durationSeconds!,
            distanceMeters: row.distanceMeters!,
            averagePace: row.averagePace,
            calories: row.calories,
            routeGeoJson: row.routeGeoJson,
          }
        : null,
    }));
  }

  feedWhere(options: {
    scope: 'all' | 'following' | 'mine';
    viewerId: string;
    postId?: string;
  }): SQL {
    const conditions: SQL[] = [];

    if (options.scope === 'following') {
      conditions.push(isNotNull(schema.follows.id));
      // O próprio usuário também aparece no feed de quem ele segue, como no Strava.
      conditions.push(
        sql`(${schema.posts.userId} = ${options.viewerId} OR ${schema.follows.id} IS NOT NULL)`,
      );
    }

    if (options.scope === 'mine') {
      conditions.push(eq(schema.posts.userId, options.viewerId));
    }

    if (options.postId) {
      conditions.push(eq(schema.posts.id, options.postId));
    }

    return conditions.length ? and(...conditions)! : sql`true`;
  }

  /** Filtro de privacidade da atividade (`public` | `friends` | `private`). */
  private visibilityFilter(viewerId: string): SQL {
    const own = eq(schema.posts.userId, viewerId);
    const publicPost = eq(schema.posts.visibility, 'public');
    const friendsPost = and(
      eq(schema.posts.visibility, 'friends'),
      isNotNull(schema.follows.id),
    )!;
    // private: somente o autor.
    return sql`(${own} OR ${publicPost} OR ${friendsPost})`;
  }

  async findSavedRows(
    viewerId: string,
    limit: number,
    offset: number,
  ): Promise<FeedRow[]> {
    const rows = await this.db
      .select({ postId: schema.savedPosts.postId })
      .from(schema.savedPosts)
      .where(eq(schema.savedPosts.userId, viewerId))
      .limit(limit)
      .offset(offset)
      .orderBy(desc(schema.savedPosts.createdAt));

    if (!rows.length) return [];

    const postIds = rows.map((row) => row.postId);
    const feedRows = await this.findFeedRows({
      viewerId,
      where: inArray(schema.posts.id, postIds),
      limit,
      offset: 0,
    });

    // Mantém a ordem em que o usuário salvou cada publicação.
    const position = new Map(postIds.map((id, index) => [id, index]));
    return feedRows.sort(
      (a, b) => (position.get(a.post.id) ?? 0) - (position.get(b.post.id) ?? 0),
    );
  }

  /** Contadores e estado do usuário atual em lote (evita N+1 no feed). */
  async getEngagement(
    postIds: string[],
    viewerId: string,
  ): Promise<Engagement> {
    const empty = {
      likes: new Map<string, number>(),
      comments: new Map<string, number>(),
      saves: new Map<string, number>(),
      likedByViewer: new Set<string>(),
      savedByViewer: new Set<string>(),
    };

    if (!postIds.length) return empty;

    const [likes, comments, saves, liked, saved] = await Promise.all([
      this.db
        .select({
          postId: schema.postLikes.postId,
          total: sql<number>`count(*)::int`,
        })
        .from(schema.postLikes)
        .where(inArray(schema.postLikes.postId, postIds))
        .groupBy(schema.postLikes.postId),
      this.db
        .select({
          postId: schema.comments.postId,
          total: sql<number>`count(*)::int`,
        })
        .from(schema.comments)
        .where(inArray(schema.comments.postId, postIds))
        .groupBy(schema.comments.postId),
      this.db
        .select({
          postId: schema.savedPosts.postId,
          total: sql<number>`count(*)::int`,
        })
        .from(schema.savedPosts)
        .where(inArray(schema.savedPosts.postId, postIds))
        .groupBy(schema.savedPosts.postId),
      this.db
        .select({ postId: schema.postLikes.postId })
        .from(schema.postLikes)
        .where(
          and(
            inArray(schema.postLikes.postId, postIds),
            eq(schema.postLikes.userId, viewerId),
          ),
        ),
      this.db
        .select({ postId: schema.savedPosts.postId })
        .from(schema.savedPosts)
        .where(
          and(
            inArray(schema.savedPosts.postId, postIds),
            eq(schema.savedPosts.userId, viewerId),
          ),
        ),
    ]);

    return {
      likes: new Map(likes.map((row) => [row.postId, Number(row.total)])),
      comments: new Map(comments.map((row) => [row.postId, Number(row.total)])),
      saves: new Map(saves.map((row) => [row.postId, Number(row.total)])),
      likedByViewer: new Set(liked.map((row) => row.postId)),
      savedByViewer: new Set(saved.map((row) => row.postId)),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Likes                                                               */
  /* ------------------------------------------------------------------ */

  async findLike(postId: string, userId: string): Promise<LikeRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.postLikes)
      .where(
        and(
          eq(schema.postLikes.postId, postId),
          eq(schema.postLikes.userId, userId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addLike(postId: string, userId: string): Promise<void> {
    await this.db
      .insert(schema.postLikes)
      .values({ postId, userId })
      .onConflictDoNothing();
  }

  async removeLike(postId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.postLikes)
      .where(
        and(
          eq(schema.postLikes.postId, postId),
          eq(schema.postLikes.userId, userId),
        ),
      );
  }

  async listLikers(postId: string, limit: number, offset: number) {
    return this.db
      .select({
        id: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        likedAt: schema.postLikes.createdAt,
      })
      .from(schema.postLikes)
      .innerJoin(schema.users, eq(schema.postLikes.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(eq(schema.postLikes.postId, postId))
      .orderBy(desc(schema.postLikes.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /* ------------------------------------------------------------------ */
  /* Comments                                                            */
  /* ------------------------------------------------------------------ */

  async createComment(
    values: typeof schema.comments.$inferInsert,
  ): Promise<CommentRow> {
    const [row] = await this.db
      .insert(schema.comments)
      .values(values)
      .returning();
    return row;
  }

  async findCommentById(id: string): Promise<CommentRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.id, id))
      .limit(1);
    return row ?? null;
  }

  async updateComment(id: string, content: string): Promise<CommentRow | null> {
    const [row] = await this.db
      .update(schema.comments)
      .set({ content, updatedAt: new Date() })
      .where(eq(schema.comments.id, id))
      .returning();
    return row ?? null;
  }

  async deleteComment(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.comments)
      .where(eq(schema.comments.id, id))
      .returning({ id: schema.comments.id });
    return rows.length > 0;
  }

  private commentSelection(viewerId: string) {
    const likes = sql<number>`(
      select count(*)::int
      from ${schema.commentLikes}
      where ${schema.commentLikes.commentId} = ${schema.comments.id}
    )`;
    const viewerLiked = sql<boolean>`exists (
      select 1
      from ${schema.commentLikes}
      where ${schema.commentLikes.commentId} = ${schema.comments.id}
        and ${schema.commentLikes.userId} = ${viewerId}
    )`;
    const replyCount = sql<number>`(
      select count(*)::int
      from ${schema.comments} as replies
      where replies.parent_id = ${schema.comments.id}
    )`;

    return {
      id: schema.comments.id,
      postId: schema.comments.postId,
      parentId: schema.comments.parentId,
      content: schema.comments.content,
      createdAt: schema.comments.createdAt,
      updatedAt: schema.comments.updatedAt,
      likes,
      replyCount,
      viewerLiked,
      author: {
        id: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
      },
    };
  }

  async listComments(
    postId: string,
    viewerId: string,
    sort: 'relevant' | 'newest',
    limit: number,
    offset: number,
  ) {
    const likesOrder = sql<number>`(
      select count(*)::int
      from ${schema.commentLikes}
      where ${schema.commentLikes.commentId} = ${schema.comments.id}
    )`;
    const roots = await this.db
      .select(this.commentSelection(viewerId))
      .from(schema.comments)
      .innerJoin(schema.users, eq(schema.comments.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(
        and(
          eq(schema.comments.postId, postId),
          isNull(schema.comments.parentId),
        ),
      )
      .orderBy(
        ...(sort === 'newest'
          ? [desc(schema.comments.createdAt)]
          : [desc(likesOrder), desc(schema.comments.createdAt)]),
      )
      .limit(limit)
      .offset(offset);

    if (roots.length === 0) return roots;

    const replies = await this.db
      .select(this.commentSelection(viewerId))
      .from(schema.comments)
      .innerJoin(schema.users, eq(schema.comments.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(
        and(
          eq(schema.comments.postId, postId),
          inArray(
            schema.comments.parentId,
            roots.map((root) => root.id),
          ),
        ),
      )
      .orderBy(schema.comments.createdAt);

    return [...roots, ...replies];
  }

  async findCommentWithAuthor(id: string, viewerId: string) {
    const [row] = await this.db
      .select(this.commentSelection(viewerId))
      .from(schema.comments)
      .innerJoin(schema.users, eq(schema.comments.userId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(eq(schema.comments.id, id))
      .limit(1);
    return row ?? null;
  }

  async findCommentLike(commentId: string, userId: string) {
    const [row] = await this.db
      .select()
      .from(schema.commentLikes)
      .where(
        and(
          eq(schema.commentLikes.commentId, commentId),
          eq(schema.commentLikes.userId, userId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addCommentLike(commentId: string, userId: string): Promise<void> {
    await this.db
      .insert(schema.commentLikes)
      .values({ commentId, userId })
      .onConflictDoNothing();
  }

  async removeCommentLike(commentId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.commentLikes)
      .where(
        and(
          eq(schema.commentLikes.commentId, commentId),
          eq(schema.commentLikes.userId, userId),
        ),
      );
  }

  async countCommentLikes(commentId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.commentLikes)
      .where(eq(schema.commentLikes.commentId, commentId));
    return row?.count ?? 0;
  }

  /* ------------------------------------------------------------------ */
  /* Saved posts                                                         */
  /* ------------------------------------------------------------------ */

  async findSave(postId: string, userId: string): Promise<SaveRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.savedPosts)
      .where(
        and(
          eq(schema.savedPosts.postId, postId),
          eq(schema.savedPosts.userId, userId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addSave(postId: string, userId: string): Promise<void> {
    await this.db
      .insert(schema.savedPosts)
      .values({ postId, userId })
      .onConflictDoNothing();
  }

  async removeSave(postId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.savedPosts)
      .where(
        and(
          eq(schema.savedPosts.postId, postId),
          eq(schema.savedPosts.userId, userId),
        ),
      );
  }

  /* ------------------------------------------------------------------ */
  /* Follows                                                             */
  /* ------------------------------------------------------------------ */

  async findFollow(
    followerId: string,
    followingId: string,
  ): Promise<FollowRow | null> {
    const [row] = await this.db
      .select()
      .from(schema.follows)
      .where(
        and(
          eq(schema.follows.followerId, followerId),
          eq(schema.follows.followingId, followingId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async addFollow(followerId: string, followingId: string): Promise<void> {
    await this.db
      .insert(schema.follows)
      .values({ followerId, followingId })
      .onConflictDoNothing();
  }

  async removeFollow(followerId: string, followingId: string): Promise<void> {
    await this.db
      .delete(schema.follows)
      .where(
        and(
          eq(schema.follows.followerId, followerId),
          eq(schema.follows.followingId, followingId),
        ),
      );
  }

  async listFollowers(userId: string, limit: number, offset: number) {
    return this.db
      .select({
        id: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        followedAt: schema.follows.createdAt,
      })
      .from(schema.follows)
      .innerJoin(schema.users, eq(schema.follows.followerId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(eq(schema.follows.followingId, userId))
      .orderBy(desc(schema.follows.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async listFollowing(userId: string, limit: number, offset: number) {
    return this.db
      .select({
        id: schema.users.id,
        alias: schema.users.alias,
        avatarUrl: schema.profiles.avatarUrl,
        followedAt: schema.follows.createdAt,
      })
      .from(schema.follows)
      .innerJoin(schema.users, eq(schema.follows.followingId, schema.users.id))
      .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
      .where(eq(schema.follows.followerId, userId))
      .orderBy(desc(schema.follows.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async getUserStats(userId: string) {
    const [postRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.posts)
      .where(eq(schema.posts.userId, userId));
    const [runRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.runs)
      .where(eq(schema.runs.userId, userId));
    const [followerRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.follows)
      .where(eq(schema.follows.followingId, userId));
    const [followingRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.follows)
      .where(eq(schema.follows.followerId, userId));
    const [likeRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.postLikes)
      .innerJoin(schema.posts, eq(schema.postLikes.postId, schema.posts.id))
      .where(eq(schema.posts.userId, userId));

    return {
      posts: Number(postRow?.total ?? 0),
      runs: Number(runRow?.total ?? 0),
      followers: Number(followerRow?.total ?? 0),
      following: Number(followingRow?.total ?? 0),
      likesReceived: Number(likeRow?.total ?? 0),
    };
  }
}
