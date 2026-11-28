import { ForbiddenException } from '@nestjs/common';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { PostsService } from './posts.service';

describe('PostsService', () => {
  let repository: any;
  let feedService: any;
  let service: PostsService;

  const post = {
    id: 'post-1',
    userId: 'owner',
    runId: null,
    content: 'Treino leve',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    repository = {
      createPost: jest.fn().mockResolvedValue(post),
      findPostById: jest.fn().mockResolvedValue(post),
      findRunById: jest
        .fn()
        .mockResolvedValue({ id: 'run-1', userId: 'owner' }),
      findUserById: jest.fn().mockResolvedValue({ id: 'owner' }),
      updatePost: jest.fn().mockResolvedValue(post),
      deletePost: jest.fn().mockResolvedValue(true),
      findLike: jest.fn().mockResolvedValue(null),
      addLike: jest.fn(),
      removeLike: jest.fn(),
      getEngagement: jest.fn().mockResolvedValue({
        likes: new Map([['post-1', 1]]),
        comments: new Map([['post-1', 2]]),
        saves: new Map([['post-1', 3]]),
        likedByViewer: new Set(),
        savedByViewer: new Set(),
      }),
      listLikers: jest.fn().mockResolvedValue([]),
      createComment: jest.fn().mockImplementation(async (values) => ({
        id: 'comment-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...values,
      })),
      findCommentById: jest.fn().mockResolvedValue({
        id: 'comment-1',
        postId: 'post-1',
        userId: 'owner',
        content: 'Boa!',
      }),
      updateComment: jest.fn().mockResolvedValue({
        id: 'comment-1',
        postId: 'post-1',
        userId: 'owner',
        content: 'Atualizado',
      }),
      deleteComment: jest.fn().mockResolvedValue(true),
      findSave: jest.fn().mockResolvedValue(null),
      addSave: jest.fn(),
      removeSave: jest.fn(),
      listComments: jest.fn().mockResolvedValue([]),
    };
    feedService = {
      getPost: jest.fn().mockResolvedValue({ id: 'post-1' }),
      getByAuthor: jest.fn().mockResolvedValue([]),
    };
    service = new PostsService(repository, feedService);
  });

  it('cria publicação de texto e devolve o card do feed', async () => {
    await expect(
      service.create('owner', { content: '  Treino leve  ' }),
    ).resolves.toEqual({ id: 'post-1' });

    expect(repository.createPost).toHaveBeenCalledWith({
      userId: 'owner',
      runId: null,
      content: 'Treino leve',
    });
    expect(feedService.getPost).toHaveBeenCalledWith('owner', 'post-1');
  });

  it('liga uma corrida própria à publicação', async () => {
    await service.create('owner', { runId: 'run-1' });
    expect(repository.createPost).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'run-1' }),
    );
  });

  it('rejeita publicação vazia e corrida de outro usuário', async () => {
    await expect(service.create('owner', {})).rejects.toThrow(
      BusinessRuleError,
    );

    repository.findRunById.mockResolvedValueOnce({
      id: 'run-1',
      userId: 'other',
    });
    await expect(service.create('owner', { runId: 'run-1' })).rejects.toThrow(
      BusinessRuleError,
    );
  });

  it('curtir alterna o estado e devolve a contagem', async () => {
    await expect(service.toggleLike('viewer', 'post-1')).resolves.toEqual({
      postId: 'post-1',
      liked: true,
      likes: 1,
    });
    expect(repository.addLike).toHaveBeenCalledWith('post-1', 'viewer');

    repository.findLike.mockResolvedValueOnce({ id: 'like-1' });
    await expect(service.toggleLike('viewer', 'post-1')).resolves.toEqual({
      postId: 'post-1',
      liked: false,
      likes: 1,
    });
    expect(repository.removeLike).toHaveBeenCalledWith('post-1', 'viewer');
  });

  it('salva e remove dos salvos', async () => {
    await expect(service.toggleSave('viewer', 'post-1')).resolves.toEqual({
      postId: 'post-1',
      saved: true,
      saves: 3,
    });
    expect(repository.addSave).toHaveBeenCalledWith('post-1', 'viewer');

    repository.findSave.mockResolvedValueOnce({ id: 'save-1' });
    await expect(service.toggleSave('viewer', 'post-1')).resolves.toEqual({
      postId: 'post-1',
      saved: false,
      saves: 3,
    });
    expect(repository.removeSave).toHaveBeenCalledWith('post-1', 'viewer');
  });

  it('comenta e impede que outro usuário edite o comentário', async () => {
    const result = await service.createComment('viewer', 'post-1', {
      content: 'Boa corrida!',
    });

    expect(repository.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'Boa corrida!', userId: 'viewer' }),
    );
    expect(result).toMatchObject({
      comment: { postId: 'post-1', authorId: 'viewer' },
      comments: 2,
    });

    await expect(
      service.updateComment('intruder', 'comment-1', { content: 'Hack' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('impede que outro usuário exclua a publicação', async () => {
    await expect(service.remove('intruder', 'post-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('falha com 404 quando a publicação não existe', async () => {
    repository.findPostById.mockResolvedValueOnce(null);
    await expect(service.getById('viewer', 'missing')).rejects.toThrow(
      EntityNotFoundError,
    );
  });
});
