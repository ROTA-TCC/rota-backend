import { Injectable } from '@nestjs/common';
import { activityTypeLabel } from '../../common/activity-types';
import type { ActivityType } from '../../common/activity-types';
import { eq } from 'drizzle-orm';
import * as schema from '../../drizzle/schema';
import {
  SocialRepository,
  Engagement,
} from '../repositories/social.repository';
import { FeedRow } from '../interfaces/feed-row.interface';
import { FeedQueryDto } from '../dtos/feed-query.dto';
import { PaginationDto } from '../dtos/pagination.dto';

@Injectable()
export class FeedService {
  constructor(private readonly repository: SocialRepository) {}

  /** Feed cronológico no estilo Strava: cards de atividade com atleta, métricas e engajamento. */
  async getFeed(viewerId: string, query: FeedQueryDto) {
    const scope = query.scope ?? 'all';
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;

    const where = this.repository.feedWhere({ scope, viewerId });
    const rows = await this.repository.findFeedRows({
      viewerId,
      where,
      limit,
      offset,
    });

    return this.toCards(rows, viewerId);
  }

  async getPost(viewerId: string, postId: string) {
    const rows = await this.repository.findFeedRows({
      viewerId,
      where: eq(schema.posts.id, postId),
      limit: 1,
      offset: 0,
    });

    const [card] = await this.toCards(rows, viewerId);
    return card ?? null;
  }

  async getByAuthor(
    viewerId: string,
    userId: string,
    pagination: PaginationDto,
  ) {
    const rows = await this.repository.findFeedRows({
      viewerId,
      where: eq(schema.posts.userId, userId),
      limit: pagination.limit ?? 20,
      offset: pagination.offset ?? 0,
    });

    return this.toCards(rows, viewerId);
  }

  /** Publicações de um clube, no mesmo formato do feed principal. */
  async getByClub(viewerId: string, clubId: string, pagination: PaginationDto) {
    const rows = await this.repository.findFeedRows({
      viewerId,
      where: eq(schema.posts.clubId, clubId),
      limit: pagination.limit ?? 20,
      offset: pagination.offset ?? 0,
    });

    return this.toCards(rows, viewerId);
  }

  async getSaved(viewerId: string, pagination: PaginationDto) {
    const rows = await this.repository.findSavedRows(
      viewerId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );

    return this.toCards(rows, viewerId);
  }

  private async toCards(rows: FeedRow[], viewerId: string) {
    const engagement = await this.repository.getEngagement(
      rows.map((row) => row.post.id),
      viewerId,
    );

    return rows.map((row) => this.toCard(row, engagement, viewerId));
  }

  private toCard(row: FeedRow, engagement: Engagement, viewerId: string) {
    const { post } = row;

    return {
      id: post.id,
      content: post.content,
      imageUrls: post.imageUrls ?? [],
      videoUrls: post.videoUrls ?? [],
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      clubId: post.clubId,
      club: row.club,
      author: row.author,
      activity: row.activity
        ? {
            ...row.activity,
            sportType: row.activity.sportType,
            type: this.sportLabel(row.activity.sportType),
            distanceKm: Number((row.activity.distanceMeters / 1000).toFixed(2)),
            elapsedTime: this.formatDuration(row.activity.durationSeconds),
            averagePaceFormatted: row.activity.averagePace
              ? this.formatPace(row.activity.averagePace)
              : null,
            route: this.parseRoute(row.activity.routeGeoJson),
          }
        : null,
      stats: {
        likes: engagement.likes.get(post.id) ?? 0,
        comments: engagement.comments.get(post.id) ?? 0,
        saves: engagement.saves.get(post.id) ?? 0,
      },
      viewer: {
        liked: engagement.likedByViewer.has(post.id),
        saved: engagement.savedByViewer.has(post.id),
        isAuthor: post.userId === viewerId,
      },
    };
  }

  private parseRoute(geoJson: string | null): unknown {
    if (!geoJson) return null;
    try {
      return JSON.parse(geoJson);
    } catch {
      return null;
    }
  }

  private sportLabel(sportType: ActivityType): string {
    return activityTypeLabel(sportType);
  }

  private formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remaining = Math.floor(seconds % 60);
    return [hours, minutes, remaining]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
  }

  private formatPace(minutesPerKm: number): string {
    const minutes = Math.floor(minutesPerKm);
    const seconds = Math.round((minutesPerKm - minutes) * 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}/km`;
  }
}
