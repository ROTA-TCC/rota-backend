import { ForbiddenException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SocialEvent } from '../../notifications/notification.types';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import {
  StoriesRepository,
  StoryRow,
} from '../repositories/stories.repository';
import { CreateStoryDto } from '../dtos/create-story.dto';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export interface StorySlideDto {
  id: string;
  imageUrl: string;
  mediaType: 'IMAGE' | 'VIDEO';
  caption?: string;
  createdAt: Date;
  expiresAt: Date;
  seen: boolean;
}

export interface StoryGroupDto {
  user: {
    id: string;
    alias: string;
    avatarUrl: string | null;
  };
  isOwn: boolean;
  seen: boolean;
  latestCreatedAt: Date;
  slides: StorySlideDto[];
}

@Injectable()
export class StoriesService {
  constructor(
    private readonly repository: StoriesRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(userId: string, dto: CreateStoryDto) {
    const imageUrl = dto.imageUrl?.trim();
    if (!imageUrl) {
      throw new BusinessRuleError(
        'O story precisa de uma imagem.',
        'EMPTY_STORY',
      );
    }

    const caption = dto.caption?.trim() || null;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + STORY_TTL_MS);

    const story = await this.repository.create({
      userId,
      imageUrl,
      mediaType: dto.mediaType ?? 'IMAGE',
      caption,
      expiresAt,
    });

    this.eventEmitter.emit(SocialEvent.StoryCreated, {
      storyId: story.id,
      actorId: userId,
    });

    return this.toSlide(story, true);
  }

  async listForViewer(viewerId: string): Promise<StoryGroupDto[]> {
    const [rows, viewedIds] = await Promise.all([
      this.repository.listActive(new Date(), viewerId),
      this.repository.findViewedStoryIds(viewerId),
    ]);

    const viewed = new Set(viewedIds);
    const groups = new Map<string, StoryGroupDto>();

    for (const row of rows) {
      const isOwn = row.userId === viewerId;
      const slide = this.toSlide(row, isOwn ? true : viewed.has(row.id));

      const existing = groups.get(row.userId);
      if (existing) {
        existing.slides.push(slide);
        existing.seen = existing.seen && slide.seen;
        if (row.createdAt > existing.latestCreatedAt) {
          existing.latestCreatedAt = row.createdAt;
        }
        continue;
      }

      groups.set(row.userId, {
        user: {
          id: row.userId,
          alias: row.alias,
          avatarUrl: row.avatarUrl,
        },
        isOwn,
        seen: slide.seen,
        latestCreatedAt: row.createdAt,
        slides: [slide],
      });
    }

    return Array.from(groups.values()).sort((a, b) => {
      if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
      if (a.seen !== b.seen) return a.seen ? 1 : -1;
      return b.latestCreatedAt.getTime() - a.latestCreatedAt.getTime();
    });
  }

  async markViewed(viewerId: string, storyId: string) {
    const story = await this.repository.findById(storyId);
    if (!story) throw new EntityNotFoundError('Story não encontrado');
    if (story.expiresAt.getTime() <= Date.now()) {
      throw new EntityNotFoundError('Story expirado');
    }

    if (story.userId !== viewerId) {
      await this.repository.markViewed(storyId, viewerId);
    }

    return { storyId, viewed: true };
  }

  async remove(userId: string, storyId: string) {
    const story = await this.repository.findById(storyId);
    if (!story) throw new EntityNotFoundError('Story não encontrado');
    if (story.userId !== userId) {
      throw new ForbiddenException('Você não pode excluir este story');
    }

    await this.repository.delete(storyId);
    return { id: storyId, deleted: true };
  }

  private toSlide(row: StoryRow, seen: boolean): StorySlideDto {
    return {
      id: row.id,
      imageUrl: row.imageUrl,
      mediaType: row.mediaType,
      caption: row.caption ?? undefined,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      seen,
    };
  }
}
