import { ForbiddenException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SocialEvent } from '../../notifications/notification.types';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { SocialRepository } from '../repositories/social.repository';
import { FeedService } from './feed.service';
import { CreatePostDto } from '../dtos/create-post.dto';
import { UpdatePostDto } from '../dtos/update-post.dto';
import { CreateCommentDto } from '../dtos/create-comment.dto';
import { UpdateCommentDto } from '../dtos/update-comment.dto';
import { PaginationDto } from '../dtos/pagination.dto';
import { CommentQueryDto } from '../dtos/comment-query.dto';

interface CommentWithAuthor {
  id: string;
  postId: string;
  parentId: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  likes: number;
  replyCount: number;
  viewerLiked: boolean;
  author: {
    id: string;
    alias: string;
    avatarUrl: string | null;
  };
}

@Injectable()
export class PostsService {
  constructor(
    private readonly repository: SocialRepository,
    private readonly feedService: FeedService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /* --------------------------- Publicações --------------------------- */

  async create(userId: string, dto: CreatePostDto) {
    const content = dto.content?.trim() || null;
    const imageUrls = dto.imageUrls ?? [];
    const videoUrls = dto.videoUrls ?? [];
    const requestedVisibility = dto.visibility;

    if (
      !content &&
      !dto.runId &&
      imageUrls.length === 0 &&
      videoUrls.length === 0
    ) {
      throw new BusinessRuleError(
        'A publicação precisa de um texto, uma mídia ou uma corrida.',
        'EMPTY_POST',
      );
    }

    if (dto.runId) {
      await this.assertRunIsOwned(dto.runId, userId);
    }

    const visibility =
      requestedVisibility ??
      (await this.repository.getActivityVisibility?.(userId)) ??
      'friends';

    const post = await this.repository.createPost({
      userId,
      runId: dto.runId ?? null,
      content,
      imageUrls,
      videoUrls,
      visibility,
    });

    this.eventEmitter.emit(SocialEvent.PostCreated, {
      postId: post.id,
      actorId: userId,
      content,
      runId: dto.runId ?? null,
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
    const imageUrls =
      dto.imageUrls === undefined ? (post.imageUrls ?? []) : dto.imageUrls;
    const videoUrls =
      dto.videoUrls === undefined ? (post.videoUrls ?? []) : dto.videoUrls;

    if (
      !content &&
      !runId &&
      imageUrls.length === 0 &&
      videoUrls.length === 0
    ) {
      throw new BusinessRuleError(
        'A publicação precisa de um texto, uma mídia ou uma corrida.',
        'EMPTY_POST',
      );
    }

    if (runId && runId !== post.runId) {
      await this.assertRunIsOwned(runId, userId);
    }

    await this.repository.updatePost(postId, {
      content,
      runId,
      imageUrls,
      videoUrls,
    });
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
      // Notifica autor do post (kudos). `post` já carregado acima.
      const post = await this.repository.findPostById(postId);
      if (post) {
        this.eventEmitter.emit(SocialEvent.PostLiked, {
          postId,
          actorId: userId,
          recipientId: post.userId,
          isRun: Boolean(post.runId),
        });
      }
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
    const post = await this.requirePost(postId);
    const parentId = await this.resolveCommentParent(postId, dto.parentId);

    const content = this.normalizeCommentContent(dto.content);
    const comment = await this.repository.createComment({
      postId,
      userId,
      parentId,
      content,
    });

    // Notifica autor do post (comentário novo).
    this.eventEmitter.emit(SocialEvent.CommentCreated, {
      commentId: comment.id,
      postId,
      actorId: userId,
      recipientId: post.userId,
      parentId,
      content,
    });

    // Notifica autor do comentário pai (resposta).
    if (parentId) {
      const parent = await this.repository.findCommentById(parentId);
      if (parent) {
        this.eventEmitter.emit(SocialEvent.CommentReplied, {
          commentId: comment.id,
          postId,
          actorId: userId,
          recipientId: parent.userId,
          content,
        });
      }
    }

    const [view, engagement] = await Promise.all([
      this.repository.findCommentWithAuthor(comment.id, userId),
      this.repository.getEngagement([postId], userId),
    ]);
    if (!view) throw new EntityNotFoundError('Comentário não encontrado');

    return {
      comment: this.toComment(view, userId, post.userId),
      comments: engagement.comments.get(postId) ?? 0,
    };
  }

  async listComments(viewerId: string, postId: string, query: CommentQueryDto) {
    const post = await this.requirePost(postId);
    const comments = await this.repository.listComments(
      postId,
      viewerId,
      query.sort ?? 'relevant',
      query.limit ?? 20,
      query.offset ?? 0,
    );
    return comments.map((comment) =>
      this.toComment(comment, viewerId, post.userId),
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

    const post = await this.requirePost(comment.postId);
    const updated = await this.repository.updateComment(
      commentId,
      this.normalizeCommentContent(dto.content),
    );
    if (!updated) throw new EntityNotFoundError('Comentário não encontrado');

    const view = await this.repository.findCommentWithAuthor(commentId, userId);
    if (!view) throw new EntityNotFoundError('Comentário não encontrado');

    return this.toComment(view, userId, post.userId);
  }

  async removeComment(userId: string, commentId: string) {
    const comment = await this.requireComment(commentId);

    if (comment.userId !== userId) {
      throw new ForbiddenException('Você não pode excluir este comentário');
    }

    await this.repository.deleteComment(commentId);
    const engagement = await this.repository.getEngagement(
      [comment.postId],
      userId,
    );
    return {
      id: commentId,
      deleted: true,
      comments: engagement.comments.get(comment.postId) ?? 0,
    };
  }

  async toggleCommentLike(userId: string, commentId: string) {
    const comment = await this.requireComment(commentId);

    const existing = await this.repository.findCommentLike(commentId, userId);
    if (existing) {
      await this.repository.removeCommentLike(commentId, userId);
    } else {
      await this.repository.addCommentLike(commentId, userId);
      this.eventEmitter.emit(SocialEvent.CommentLiked, {
        commentId,
        postId: comment.postId,
        actorId: userId,
        recipientId: comment.userId,
      });
    }

    const likes = await this.repository.countCommentLikes(commentId);
    return { commentId, liked: !existing, likes };
  }

  async unlikeComment(userId: string, commentId: string) {
    await this.requireComment(commentId);
    await this.repository.removeCommentLike(commentId, userId);

    const likes = await this.repository.countCommentLikes(commentId);
    return { commentId, liked: false, likes };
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

  private async resolveCommentParent(
    postId: string,
    parentId?: string,
  ): Promise<string | null> {
    if (!parentId) return null;

    const parent = await this.requireComment(parentId);
    if (parent.postId !== postId) {
      throw new BusinessRuleError(
        'O comentário respondido pertence a outra publicação.',
        'COMMENT_PARENT_MISMATCH',
      );
    }

    // As conversas têm apenas um nível: responder a uma resposta
    // mantém a mensagem no mesmo fio do comentário raiz.
    return parent.parentId ?? parent.id;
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

  private normalizeCommentContent(content: string) {
    const normalized = content.trim();
    if (!normalized) {
      throw new BusinessRuleError(
        'O comentário não pode estar vazio.',
        'EMPTY_COMMENT',
      );
    }
    return normalized;
  }

  private toComment(
    comment: CommentWithAuthor,
    viewerId: string,
    postAuthorId: string,
  ) {
    return {
      id: comment.id,
      postId: comment.postId,
      parentId: comment.parentId ?? null,
      content: comment.content,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
      authorId: comment.author.id,
      author: {
        id: comment.author.id,
        alias: comment.author.alias,
        avatarUrl: comment.author.avatarUrl,
      },
      isPostAuthor: comment.author.id === postAuthorId,
      likes: comment.likes ?? 0,
      replyCount: comment.replyCount ?? 0,
      viewer: {
        isAuthor: comment.author.id === viewerId,
        liked: Boolean(comment.viewerLiked),
      },
    };
  }
}
