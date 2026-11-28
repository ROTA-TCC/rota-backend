import { ForbiddenException, Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { SocialRepository } from '../repositories/social.repository';
import { FeedService } from './feed.service';
import { CreatePostDto } from '../dtos/create-post.dto';
import { UpdatePostDto } from '../dtos/update-post.dto';
import { CreateCommentDto } from '../dtos/create-comment.dto';
import { UpdateCommentDto } from '../dtos/update-comment.dto';
import { PaginationDto } from '../dtos/pagination.dto';

@Injectable()
export class PostsService {
  constructor(
    private readonly repository: SocialRepository,
    private readonly feedService: FeedService,
  ) {}

  /* --------------------------- Publicações --------------------------- */

  async create(userId: string, dto: CreatePostDto) {
    const content = dto.content?.trim() || null;

    if (!content && !dto.runId) {
      throw new BusinessRuleError(
        'A publicação precisa de um texto ou de uma corrida.',
        'EMPTY_POST',
      );
    }

    if (dto.runId) {
      await this.assertRunIsOwned(dto.runId, userId);
    }

    const post = await this.repository.createPost({
      userId,
      runId: dto.runId ?? null,
      content,
    });

    return this.feedService.getPost(userId, post.id);
  }

  async getById(viewerId: string, postId: string) {
    await this.requirePost(postId);
    const post = await this.feedService.getPost(viewerId, postId);
    if (!post) throw new EntityNotFoundError('Publicação não encontrada');
    return post;
  }

  async listByAuthor(
    viewerId: string,
    userId: string,
    pagination: PaginationDto,
  ) {
    await this.assertUserExists(userId);
    return this.feedService.getByAuthor(viewerId, userId, pagination);
  }

  async update(userId: string, postId: string, dto: UpdatePostDto) {
    const post = await this.requirePost(postId);

    if (post.userId !== userId) {
      throw new ForbiddenException('Você não pode editar esta publicação');
    }

    const content =
      dto.content === undefined ? post.content : dto.content.trim() || null;
    const runId = dto.runId === undefined ? post.runId : dto.runId;

    if (!content && !runId) {
      throw new BusinessRuleError(
        'A publicação precisa de um texto ou de uma corrida.',
        'EMPTY_POST',
      );
    }

    if (runId && runId !== post.runId) {
      await this.assertRunIsOwned(runId, userId);
    }

    await this.repository.updatePost(postId, { content, runId });
    return this.feedService.getPost(userId, postId);
  }

  async remove(userId: string, postId: string) {
    const post = await this.requirePost(postId);

    if (post.userId !== userId) {
      throw new ForbiddenException('Você não pode excluir esta publicação');
    }

    await this.repository.deletePost(postId);
    return { id: postId, deleted: true };
  }

  /* ------------------------------ Likes ------------------------------ */

  async toggleLike(userId: string, postId: string) {
    await this.requirePost(postId);

    const existing = await this.repository.findLike(postId, userId);
    if (existing) {
      await this.repository.removeLike(postId, userId);
    } else {
      await this.repository.addLike(postId, userId);
    }

    const engagement = await this.repository.getEngagement([postId], userId);
    return {
      postId,
      liked: !existing,
      likes: engagement.likes.get(postId) ?? 0,
    };
  }

  async unlike(userId: string, postId: string) {
    await this.requirePost(postId);
    await this.repository.removeLike(postId, userId);

    const engagement = await this.repository.getEngagement([postId], userId);
    return {
      postId,
      liked: false,
      likes: engagement.likes.get(postId) ?? 0,
    };
  }

  async listLikers(postId: string, pagination: PaginationDto) {
    await this.requirePost(postId);
    return this.repository.listLikers(
      postId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
  }

  /* ---------------------------- Comentários -------------------------- */

  async createComment(userId: string, postId: string, dto: CreateCommentDto) {
    await this.requirePost(postId);

    const comment = await this.repository.createComment({
      postId,
      userId,
      content: dto.content.trim(),
    });

    const engagement = await this.repository.getEngagement([postId], userId);
    return {
      comment: this.toComment(comment, userId),
      comments: engagement.comments.get(postId) ?? 0,
    };
  }

  async listComments(postId: string, pagination: PaginationDto) {
    await this.requirePost(postId);
    return this.repository.listComments(
      postId,
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
  }

  async updateComment(
    userId: string,
    commentId: string,
    dto: UpdateCommentDto,
  ) {
    const comment = await this.requireComment(commentId);

    if (comment.userId !== userId) {
      throw new ForbiddenException('Você não pode editar este comentário');
    }

    const updated = await this.repository.updateComment(
      commentId,
      dto.content.trim(),
    );
    return this.toComment(updated!, userId);
  }

  async removeComment(userId: string, commentId: string) {
    const comment = await this.requireComment(commentId);

    if (comment.userId !== userId) {
      throw new ForbiddenException('Você não pode excluir este comentário');
    }

    await this.repository.deleteComment(commentId);
    return { id: commentId, deleted: true };
  }

  /* ----------------------------- Salvos ------------------------------ */

  async toggleSave(userId: string, postId: string) {
    await this.requirePost(postId);

    const existing = await this.repository.findSave(postId, userId);
    if (existing) {
      await this.repository.removeSave(postId, userId);
    } else {
      await this.repository.addSave(postId, userId);
    }

    const engagement = await this.repository.getEngagement([postId], userId);
    return {
      postId,
      saved: !existing,
      saves: engagement.saves.get(postId) ?? 0,
    };
  }

  async unsave(userId: string, postId: string) {
    await this.requirePost(postId);
    await this.repository.removeSave(postId, userId);

    const engagement = await this.repository.getEngagement([postId], userId);
    return {
      postId,
      saved: false,
      saves: engagement.saves.get(postId) ?? 0,
    };
  }

  /* ---------------------------- Auxiliares --------------------------- */

  private async requirePost(postId: string) {
    const post = await this.repository.findPostById(postId);
    if (!post) throw new EntityNotFoundError('Publicação não encontrada');
    return post;
  }

  private async requireComment(commentId: string) {
    const comment = await this.repository.findCommentById(commentId);
    if (!comment) throw new EntityNotFoundError('Comentário não encontrado');
    return comment;
  }

  private async assertRunIsOwned(runId: string, userId: string) {
    const run = await this.repository.findRunById(runId);
    if (!run) throw new EntityNotFoundError('Corrida não encontrada');
    if (run.userId !== userId) {
      throw new BusinessRuleError(
        'Só é possível publicar as próprias corridas.',
        'RUN_OWNERSHIP',
      );
    }
  }

  private async assertUserExists(userId: string) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new EntityNotFoundError('Usuário não encontrado');
  }

  private toComment(
    comment: {
      id: string;
      userId: string;
      postId: string;
      content: string;
      createdAt: Date;
      updatedAt: Date;
    },
    viewerId: string,
  ) {
    return {
      id: comment.id,
      postId: comment.postId,
      content: comment.content,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
      authorId: comment.userId,
      viewer: { isAuthor: comment.userId === viewerId },
    };
  }
}
