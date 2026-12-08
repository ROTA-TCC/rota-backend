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
    imageUrls: [],
    videoUrls: [],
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
      findCommentWithAuthor: jest.fn().mockResolvedValue({
        id: 'comment-1',
        postId: 'post-1',
        content: 'Boa!',
        createdAt: new Date(),
        updatedAt: new Date(),
        author: { id: 'viewer', alias: 'ana', avatarUrl: null },
      }),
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
      findCommentLike: jest.fn().mockResolvedValue(null),
      addCommentLike: jest.fn(),
      removeCommentLike: jest.fn(),
      countCommentLikes: jest.fn().mockResolvedValue(1),
      findSave: jest.fn().mockResolvedValue(null),
      addSave: jest.fn(),
      removeSave: jest.fn(),
      listComments: jest.fn().mockResolvedValue([]),
    };
    feedService = {
      getPost: jest.fn().mockResolvedValue({ id: 'post-1' }),
      getByAuthor: jest.fn().mockResolvedValue([]),
    };
    service = new PostsService(repository, feedService, { emit: jest.fn() } as any);
  });

  it('cria publicação de texto e devolve o card do feed', async () => {
    await expect(
      service.create('owner', { content: '  Treino leve  ' }),
    ).resolves.toEqual({ id: 'post-1' });

    expect(repository.createPost).toHaveBeenCalledWith({
      userId: 'owner',
      runId: null,
      content: 'Treino leve',
      imageUrls: [],
      videoUrls: [],
      visibility: 'friends',
    });
    expect(feedService.getPost).toHaveBeenCalledWith('owner', 'post-1');
  });

  it('cria publicação apenas com imagens', async () => {
    await service.create('owner', {
      imageUrls: ['/uploads/posts/foto-1.jpg'],
    });

    expect(repository.createPost).toHaveBeenCalledWith({
      userId: 'owner',
      runId: null,
      content: null,
      imageUrls: ['/uploads/posts/foto-1.jpg'],
      videoUrls: [],
      visibility: 'friends',
    });
  });

  it('cria publicação apenas com vídeos', async () => {
    await service.create('owner', {
      videoUrls: ['/uploads/posts/video-1.mp4'],
    });

    expect(repository.createPost).toHaveBeenCalledWith({
      userId: 'owner',
      runId: null,
      content: null,
      imageUrls: [],
      videoUrls: ['/uploads/posts/video-1.mp4'],
      visibility: 'friends',
    });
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
      content: '  Boa corrida!  ',
    });

    expect(repository.createComment).toHaveBeenCalledWith(
      expect.objectContaining({
        content: 'Boa corrida!',
        userId: 'viewer',
        parentId: null,
      }),
    );
    expect(result).toMatchObject({
      comment: {
        postId: 'post-1',
        authorId: 'viewer',
        author: { id: 'viewer', alias: 'ana' },
        viewer: { isAuthor: true },
      },
      comments: 2,
    });

    await expect(
      service.updateComment('intruder', 'comment-1', { content: 'Hack' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('responde um comentário no mesmo fio e rejeita pai de outro post', async () => {
    repository.findCommentById.mockResolvedValueOnce({
      id: 'comment-root',
      postId: 'post-1',
      userId: 'owner',
      parentId: null,
      content: 'Boa!',
    });

    await service.createComment('viewer', 'post-1', {
      content: 'Também achei!',
      parentId: 'comment-root',
    });

    expect(repository.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: 'comment-root' }),
    );

    repository.findCommentById.mockResolvedValueOnce({
      id: 'comment-other',
      postId: 'post-2',
      userId: 'owner',
      parentId: null,
      content: 'Outro post',
    });

    await expect(
      service.createComment('viewer', 'post-1', {
        content: 'Resposta inválida',
        parentId: 'comment-other',
      }),
    ).rejects.toThrow(BusinessRuleError);
  });

  it('curtir comentário alterna o estado e devolve a contagem', async () => {
    await expect(
      service.toggleCommentLike('viewer', 'comment-1'),
    ).resolves.toEqual({ commentId: 'comment-1', liked: true, likes: 1 });
    expect(repository.addCommentLike).toHaveBeenCalledWith(
      'comment-1',
      'viewer',
    );

    repository.findCommentLike.mockResolvedValueOnce({ id: 'like-1' });
    repository.countCommentLikes.mockResolvedValueOnce(0);
    await expect(
      service.toggleCommentLike('viewer', 'comment-1'),
    ).resolves.toEqual({ commentId: 'comment-1', liked: false, likes: 0 });
    expect(repository.removeCommentLike).toHaveBeenCalledWith(
      'comment-1',
      'viewer',
    );
  });

  it('encaminha a ordenação escolhida para o repositório', async () => {
    await service.listComments('viewer', 'post-1', {
      sort: 'newest',
      limit: 10,
      offset: 5,
    });

    expect(repository.listComments).toHaveBeenCalledWith(
      'post-1',
      'viewer',
      'newest',
      10,
      5,
    );
  });

  it('rejeita comentário vazio ou apenas com espaços', async () => {
    await expect(
      service.createComment('viewer', 'post-1', { content: '   ' }),
    ).rejects.toThrow(BusinessRuleError);

    expect(repository.createComment).not.toHaveBeenCalled();
  });

  it('lista comentários com autor e indicação de autoria', async () => {
    repository.listComments.mockResolvedValueOnce([
      {
        id: 'comment-1',
        postId: 'post-1',
        content: 'Boa!',
        createdAt: new Date(),
        updatedAt: new Date(),
        author: { id: 'viewer', alias: 'ana', avatarUrl: '/uploads/ana.png' },
      },
      {
        id: 'comment-2',
        postId: 'post-1',
        content: 'Valeu!',
        createdAt: new Date(),
        updatedAt: new Date(),
        author: { id: 'other', alias: 'bia', avatarUrl: null },
      },
    ]);

    const comments = await service.listComments('viewer', 'post-1', {});

    expect(repository.listComments).toHaveBeenCalledWith(
      'post-1',
      'viewer',
      'relevant',
      20,
      0,
    );
    expect(comments).toHaveLength(2);
    expect(comments[0]).toMatchObject({
      id: 'comment-1',
      author: { alias: 'ana' },
      viewer: { isAuthor: true },
    });
    expect(comments[1]).toMatchObject({
      id: 'comment-2',
      author: { alias: 'bia' },
      viewer: { isAuthor: false },
    });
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
