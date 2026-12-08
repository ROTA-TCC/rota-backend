import { RankingService } from './ranking.service';
import { PointsService } from './points.service';
import { RankingRepository } from '../repositories/ranking.repository';
import { RankingCacheService } from './ranking-cache.service';

const at = (rank: number, alias: string, points: number) => ({
  userId: `user-${rank}`,
  alias,
  avatarUrl: null,
  rank,
  points,
});

describe('RankingService', () => {
  let repository: jest.Mocked<RankingRepository>;
  let points: jest.Mocked<PointsService>;
  let cache: jest.Mocked<RankingCacheService>;
  let service: RankingService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    repository = {
      leaderboard: jest
        .fn()
        .mockResolvedValue([
          at(7, 'Lucas', 1895),
          at(8, 'Samantha', 1850),
          at(9, 'Pedro', 1730),
        ]),
      ranksAt: jest.fn().mockResolvedValue(new Map()),
      movers: jest.fn().mockResolvedValue({ up: [], down: [] }),
      viewerTraits: jest.fn().mockResolvedValue({ idade: null, genero: null }),
      findPosition: jest.fn((_userId: string, asOf: Date) =>
        Promise.resolve(
          asOf.getTime() < new Date('2026-09-22T00:00:00.000Z').getTime()
            ? { ...at(8, 'Samantha', 1850), rank: 12 }
            : at(8, 'Samantha', 1850),
        ),
      ),
    } as unknown as jest.Mocked<RankingRepository>;
    points = {
      statement: jest.fn().mockResolvedValue([
        {
          id: 'point-1',
          reason: 'RUN',
          points: 40,
          title: 'Corrida Matinal (10,2 km)',
          earnedAt: new Date('2026-10-09T06:30:00.000Z'),
          dateLabel: 'Ontem às 06:30',
        },
      ]),
    } as unknown as jest.Mocked<PointsService>;
    cache = {
      wrap: jest.fn((_parts: any, compute: () => Promise<any>) => compute()),
    } as unknown as jest.Mocked<RankingCacheService>;
    service = new RankingService(repository, points, cache);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('monta a tela com posição, variação, rivais e sugestões', async () => {
    const evolution = await service.evolution('user-8', {
      period: 'all',
      history: '4w',
    });

    expect(evolution.hero).toMatchObject({
      position: 8,
      positionLabel: '8º',
      points: 1850,
      positionsGained: 4,
      changeLabel: '+4 posições',
    });
    expect(evolution.rivals.ahead).toMatchObject({
      alias: 'Lucas',
      points: 1895,
      pointsNeeded: 45,
      label: '+45 pt necessários',
    });
    expect(evolution.rivals.behind).toMatchObject({
      alias: 'Pedro',
      pointsMargin: 120,
      label: '+120 pt de folga',
    });
    expect(evolution.suggestions[0]).toMatchObject({
      title: 'Corrida Rápida de 5 km',
      points: 50,
    });
    expect(evolution.statement[0].dateLabel).toBe('Ontem às 06:30');
  });

  it('gera quatro pontos no histórico semanal', async () => {
    const history = await service.history('user-8', '4w');

    expect(history).toHaveLength(4);
    expect(history[0]).toMatchObject({ label: 'Sem 1', position: 12 });
    expect(history[3]).toMatchObject({ label: 'Atual', position: 8 });
  });

  it('lista o ranking global com posição e pontos', async () => {
    const result = await service.leaderboard(
      { period: 'all' },
      { limit: 20, offset: 0 },
    );

    expect(result.period).toBe('all');
    expect(result.members[0]).toMatchObject({
      rank: 7,
      alias: 'Lucas',
      points: 1895,
      positionLabel: '7º',
    });
  });

  it('restringe ranking e posições anteriores aos membros de um clube', async () => {
    await service.leaderboard(
      { period: 'week', clubId: ' club-123 ' },
      { limit: 20, offset: 0 },
      'viewer-1',
    );

    expect(repository.leaderboard.mock.calls[0]).toEqual([
      expect.any(Date),
      expect.any(Date),
      20,
      0,
      expect.objectContaining({ clubId: 'club-123', viewerId: 'viewer-1' }),
    ]);
    expect(repository.ranksAt.mock.calls[0]).toEqual([
      expect.any(Date),
      ['user-7', 'user-8', 'user-9'],
      'club-123',
    ]);
  });

  it('marca avanço e queda de posições face ao início da janela', async () => {
    repository.ranksAt.mockResolvedValueOnce(
      new Map([
        ['user-7', 9],
        ['user-8', 6],
        ['user-9', 9],
      ]),
    );

    const result = await service.leaderboard(
      { period: 'week', compare: 'week' },
      { limit: 20, offset: 0 },
    );

    expect(result.members[0]).toMatchObject({
      rank: 7,
      previousRank: 9,
      positionDelta: 2,
      direction: 'up',
    });
    expect(result.members[1]).toMatchObject({
      rank: 8,
      previousRank: 6,
      positionDelta: -2,
      direction: 'down',
    });
    expect(result.members[2]).toMatchObject({
      rank: 9,
      previousRank: 9,
      positionDelta: 0,
      direction: 'same',
    });
  });

  it('separa quem subiu e quem desceu no período', async () => {
    repository.movers.mockResolvedValueOnce({
      up: [{ ...at(3, 'Ana', 900), previousRank: 10 }],
      down: [{ ...at(9, 'Bruno', 120), previousRank: 2 }],
    });

    const result = await service.changes({ period: 'week', limit: 5 });

    expect(result.up[0]).toMatchObject({
      alias: 'Ana',
      positionDelta: 7,
      direction: 'up',
    });
    expect(result.down[0]).toMatchObject({
      alias: 'Bruno',
      positionDelta: -7,
      direction: 'down',
    });
    expect(result.since).toEqual(new Date('2026-10-05T00:00:00.000Z'));
  });

  it('três meses gera três pontos no histórico', async () => {
    const history = await service.history('user-8', '3m');

    expect(history.map((point) => point.label)).toEqual([
      'Mês 1',
      'Mês 2',
      'Atual',
    ]);
  });
});
