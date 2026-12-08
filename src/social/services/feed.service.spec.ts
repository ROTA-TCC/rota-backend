import { FeedService } from './feed.service';
import { FeedRow } from '../interfaces/feed-row.interface';

const createdAt = new Date('2026-01-10T12:00:00.000Z');

const activityRow: FeedRow = {
  post: {
    id: 'post-1',
    userId: 'user-1',
    runId: 'run-1',
    clubId: null,
    content: 'Treino de hoje',
    imageUrls: [],
    videoUrls: [],
    createdAt,
    updatedAt: createdAt,
  },
  author: {
    id: 'user-1',
    alias: 'athlete',
    avatarUrl: 'https://cdn/avatar.png',
    bio: 'Corredor',
  },
  club: null,
  activity: {
    id: 'run-1',
    sportType: 'RUN',
    startTime: createdAt,
    endTime: new Date('2026-01-10T12:40:00.000Z'),
    durationSeconds: 2400,
    distanceMeters: 8000,
    averagePace: 5.2,
    calories: 520,
    routeGeoJson: JSON.stringify({ type: 'LineString', coordinates: [] }),
  },
};

const textRow: FeedRow = {
  ...activityRow,
  post: { ...activityRow.post, id: 'post-2', runId: null, content: 'Texto' },
  activity: null,
};

describe('FeedService', () => {
  let repository: any;
  let service: FeedService;

  beforeEach(() => {
    repository = {
      feedWhere: jest.fn().mockResolvedValue(undefined),
      findFeedRows: jest.fn().mockResolvedValue([activityRow, textRow]),
      findSavedRows: jest.fn().mockResolvedValue([textRow]),
      getEngagement: jest.fn().mockResolvedValue({
        likes: new Map([
          ['post-1', 12],
          ['post-2', 1],
        ]),
        comments: new Map([['post-1', 3]]),
        saves: new Map([['post-1', 2]]),
        likedByViewer: new Set(['post-1']),
        savedByViewer: new Set(['post-2']),
      }),
    };
    service = new FeedService(repository);
  });

  it('monta cards no estilo Strava com métricas, rota e engajamento', async () => {
    const cards = await service.getFeed('viewer-1', {
      limit: 20,
      offset: 0,
      scope: 'all',
    });

    expect(repository.feedWhere).toHaveBeenCalledWith({
      scope: 'all',
      viewerId: 'viewer-1',
    });
    expect(cards).toHaveLength(2);

    expect(cards[0]).toMatchObject({
      id: 'post-1',
      author: { alias: 'athlete' },
      activity: {
        type: 'Corrida',
        distanceKm: 8,
        elapsedTime: '00:40:00',
        averagePaceFormatted: '5:12/km',
        route: { type: 'LineString', coordinates: [] },
      },
      stats: { likes: 12, comments: 3, saves: 2 },
      viewer: { liked: true, saved: false, isAuthor: false },
    });

    expect(cards[1]).toMatchObject({
      id: 'post-2',
      activity: null,
      stats: { likes: 1, comments: 0, saves: 0 },
      viewer: { liked: false, saved: true, isAuthor: false },
    });
  });

  it('usa o escopo following e a paginação informada', async () => {
    await service.getFeed('viewer-1', {
      limit: 5,
      offset: 10,
      scope: 'following',
    });

    expect(repository.feedWhere).toHaveBeenCalledWith({
      scope: 'following',
      viewerId: 'viewer-1',
    });
    expect(repository.findFeedRows).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 5, offset: 10 }),
    );
  });

  it('devolve publicações salvas no mesmo formato do feed', async () => {
    const cards = await service.getSaved('viewer-1', { limit: 10, offset: 0 });

    expect(repository.findSavedRows).toHaveBeenCalledWith('viewer-1', 10, 0);
    expect(cards).toHaveLength(1);
    expect(cards[0].viewer.saved).toBe(true);
  });

  it('mostra o tipo de atividade a pé no card', async () => {
    repository.findFeedRows.mockResolvedValueOnce([
      {
        ...activityRow,
        activity: { ...activityRow.activity!, sportType: 'TRAIL_RUN' },
      },
    ]);

    const [card] = await service.getFeed('viewer-1', { scope: 'all' });
    expect(card.activity).toMatchObject({
      type: 'Trail run',
      sportType: 'TRAIL_RUN',
    });
  });

  it('devolve o clube no card e suporta o feed por clube', async () => {
    repository.findFeedRows.mockResolvedValueOnce([
      {
        ...activityRow,
        post: { ...activityRow.post, clubId: 'club-1' },
        club: { id: 'club-1', name: 'Running Rebels', logoUrl: null },
      },
    ]);

    const cards = await service.getByClub('viewer-1', 'club-1', {
      limit: 10,
      offset: 0,
    });

    expect(cards[0]).toMatchObject({
      clubId: 'club-1',
      club: { id: 'club-1', name: 'Running Rebels' },
    });
    expect(repository.findFeedRows).toHaveBeenCalledWith(
      expect.objectContaining({ viewerId: 'viewer-1', limit: 10, offset: 0 }),
    );
  });

  it('não quebra quando a rota não é um GeoJSON válido', async () => {
    repository.findFeedRows.mockResolvedValueOnce([
      {
        ...activityRow,
        activity: { ...activityRow.activity!, routeGeoJson: 'not-json' },
      },
    ]);

    const [card] = await service.getFeed('viewer-1', { scope: 'all' });
    expect(card.activity!.route).toBeNull();
  });
});
