import { NotificationsService } from './notifications.service';
import { NotificationsRepository } from './notifications.repository';
import { extractMentions } from './notification.listener';

describe('NotificationsService', () => {
  function makeService(overrides: Partial<NotificationsRepository> = {}) {
    const repo = {
      getSettings: jest.fn().mockResolvedValue({ pauseAll: false }),
      isChannelEnabled: jest.fn().mockResolvedValue(true),
      create: jest.fn().mockImplementation((d: Record<string, unknown>) => ({
        id: 'n1',
        readAt: null,
        seenAt: null,
        createdAt: new Date(),
        ...d,
      })),
      ...overrides,
    } as unknown as NotificationsRepository;
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    return {
      service: new NotificationsService(repo, queue as any),
      repo,
      queue,
    };
  }

  it('não notifica a si mesmo', async () => {
    const { service } = makeService();
    const res = await service.notify({
      recipientId: 'u1',
      actorId: 'u1',
      type: 'post.liked',
      title: 'x',
      body: 'y',
    });
    expect(res).toBeNull();
  });

  it('respeita pausa global', async () => {
    const { service } = makeService({
      getSettings: jest.fn().mockResolvedValue({ pauseAll: true }),
    });
    const res = await service.notify({
      recipientId: 'u1',
      actorId: 'u2',
      type: 'post.liked',
      title: 'x',
      body: 'y',
    });
    expect(res).toBeNull();
  });

  it('persiste in-app e enfileira push quando habilitados', async () => {
    const { service, queue } = makeService();
    const res = await service.notify({
      recipientId: 'u1',
      actorId: 'u2',
      type: 'user.followed',
      title: 'Novo seguidor',
      body: '@u2 começou a seguir você',
    });
    expect(res?.id).toBe('n1');
    expect(queue.add).toHaveBeenCalledWith(
      'push',
      expect.objectContaining({ userId: 'u1', type: 'user.followed' }),
      expect.objectContaining({ jobId: 'push:n1' }),
    );
  });

  it('não reenfileira quando dedupe retorna null', async () => {
    const { service, queue } = makeService({
      create: jest.fn().mockResolvedValue(null),
    });
    const res = await service.notify({
      recipientId: 'u1',
      actorId: 'u2',
      type: 'post.liked',
      title: 'x',
      body: 'y',
      dedupeKey: 'post.liked:p1:u2',
    });
    expect(res).toBeNull();
    expect(queue.add).not.toHaveBeenCalled();
  });
});

describe('list (enriquecimento + agrupamento)', () => {
  const baseRow = {
    id: 'n1',
    userId: 'recipient',
    type: 'post.liked',
    category: 'social' as const,
    actorId: 'a1',
    entityType: 'post',
    entityId: 'p1',
    title: 'Novo kudos',
    body: '@ana curtiu sua publicação',
    data: { postId: 'p1', isRun: false },
    dedupeKey: null,
    readAt: null,
    seenAt: null,
    createdAt: new Date('2024-01-01T10:00:00Z'),
  };

  function makeListService(rows: unknown[]) {
    const repo = {
      list: jest.fn().mockResolvedValue(rows),
      listActors: jest.fn().mockImplementation((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({
            id,
            alias: id,
            avatarUrl: `/uploads/avatars/${id}.png`,
            fullName: null,
          })),
        ),
      ),
      findCommentsByIds: jest.fn().mockResolvedValue([]),
      findPostsByIds: jest.fn().mockResolvedValue([
        {
          id: 'p1',
          content: 'Minha corrida de hoje',
          imageUrls: ['/uploads/posts/x.jpg'],
        },
      ]),
      findStoriesByIds: jest.fn().mockResolvedValue([]),
    } as unknown as NotificationsRepository;
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    return new NotificationsService(repo, queue as any);
  }

  it('enriquece com ator, trecho e miniatura', async () => {
    const service = makeListService([baseRow]);
    const res = await service.list('recipient', {});
    expect(res.items).toHaveLength(1);
    const item = res.items[0];
    expect(item.actor).toMatchObject({ id: 'a1', alias: 'a1' });
    expect(item.actors).toHaveLength(1);
    expect(item.snippet).toBe('Minha corrida de hoje');
    expect(item.thumbnailUrl).toBe('/uploads/posts/x.jpg');
  });

  it('agrupa kudos no mesmo post com avatares sobrepostos', async () => {
    const second = {
      ...baseRow,
      id: 'n2',
      actorId: 'a2',
      body: '@bia curtiu sua publicação',
      createdAt: new Date('2024-01-01T11:00:00Z'),
    };
    const service = makeListService([baseRow, second]);
    const res = await service.list('recipient', { grouped: true });
    expect(res.items).toHaveLength(1);
    const group = res.items[0];
    expect(group.count).toBe(2);
    expect(group.actorCount).toBe(2);
    expect(group.notificationIds).toEqual(['n1', 'n2']);
    expect(group.actors.map((a) => a.id).sort()).toEqual(['a1', 'a2']);
    // representante = notificação mais recente
    expect(group.actors[0].id).toBe('a2');
    // não lida se qualquer membro não lido
    expect(group.readAt).toBeNull();
  });

  it('não agrupa tipos não agrupáveis', async () => {
    const comment = {
      ...baseRow,
      id: 'n3',
      type: 'comment.created',
      entityType: 'post',
    };
    const service = makeListService([baseRow, comment]);
    const res = await service.list('recipient', { grouped: true });
    expect(res.items).toHaveLength(2);
  });
});

describe('extractMentions', () => {
  it('extrai @aliases únicos', () => {
    expect(extractMentions('oi @ana e @joao.b, @ana!')).toEqual([
      'ana',
      'joao.b',
    ]);
  });
  it('não captura e-mail', () => {
    expect(extractMentions('fala com a@b.com')).toEqual([]);
  });
});
