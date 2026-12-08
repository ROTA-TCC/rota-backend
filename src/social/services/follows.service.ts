import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SocialEvent } from '../../notifications/notification.types';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { SocialRepository } from '../repositories/social.repository';
import { PaginationDto } from '../dtos/pagination.dto';

@Injectable()
export class FollowsService {
  constructor(
    private readonly repository: SocialRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async toggle(followerId: string, followingId: string) {
    if (followerId === followingId) {
      throw new BusinessRuleError(
        'Você não pode seguir o próprio perfil.',
        'CANNOT_FOLLOW_SELF',
      );
    }

    await this.assertUserExists(followingId);

    const existing = await this.repository.findFollow(followerId, followingId);
    if (existing) {
      await this.repository.removeFollow(followerId, followingId);
    } else {
      await this.repository.addFollow(followerId, followingId);
      this.eventEmitter.emit(SocialEvent.UserFollowed, {
        actorId: followerId,
        recipientId: followingId,
      });
    }

    const stats = await this.repository.getUserStats(followingId);
    return {
      following: !existing,
      userId: followingId,
      followers: stats.followers,
    };
  }

  async unfollow(followerId: string, followingId: string) {
    await this.repository.removeFollow(followerId, followingId);
    const stats = await this.repository.getUserStats(followingId);
    return {
      following: false,
      userId: followingId,
      followers: stats.followers,
    };
  }

  async isFollowing(followerId: string, followingId: string) {
    const follow = await this.repository.findFollow(followerId, followingId);
    return Boolean(follow);
  }

  async listFollowers(userId: string, pagination: PaginationDto) {
    await this.assertUserExists(userId);
    return this.repository.listFollowers(
      userId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
  }

  async listFollowing(userId: string, pagination: PaginationDto) {
    await this.assertUserExists(userId);
    return this.repository.listFollowing(
      userId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
  }

  private async assertUserExists(userId: string) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new EntityNotFoundError('Usuário não encontrado');
  }
}
