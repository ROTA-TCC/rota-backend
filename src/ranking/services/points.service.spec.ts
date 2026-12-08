import { PointsService, POINT_RULES } from './points.service';
import { PointsRepository } from '../repositories/points.repository';
import { EventEmitter2 } from '@nestjs/event-emitter';

describe('PointsService', () => {
  let repository: jest.Mocked<PointsRepository>;
  let service: PointsService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    repository = {
      award: jest.fn().mockResolvedValue({ id: 'point-1' }),
      findSource: jest.fn().mockResolvedValue(null),
      listTransactions: jest.fn().mockResolvedValue([
        {
          id: 'point-1',
          reason: 'RUN',
          points: 40,
          description: 'Corrida Matinal (10,2 km)',
          earnedAt: new Date('2026-10-09T18:40:00.000Z'),
        },
      ]),
      countRuns: jest.fn().mockResolvedValue(1),
      listClubsWithChallenge: jest.fn().mockResolvedValue([]),
      sumMemberDistance: jest.fn().mockResolvedValue(0),
    } as unknown as jest.Mocked<PointsRepository>;
    service = new PointsService(repository, {
      emit: jest.fn(),
    } as unknown as EventEmitter2);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('pontua corrida rápida com bônus de ritmo e usa a atividade como origem', async () => {
    await service.awardForActivity({
      userId: 'user-1',
      activityId: 'run-1',
      type: 'RUN',
      distanceMeters: 5000,
      averagePace: 4.5,
      startTime: new Date('2026-10-10T07:00:00.000Z'),
    });

    expect(repository.award.mock.calls[0][0]).toMatchObject({
      userId: 'user-1',
      reason: 'RUN',
      points: 50,
      sourceId: 'run-1',
      description: 'Corrida Matinal (5,0 km)',
    });
  });

  it('pontua trail run por quilômetro com as regras de corrida a pé', async () => {
    await service.awardForActivity({
      userId: 'user-1',
      activityId: 'trail-run-1',
      type: 'TRAIL_RUN',
      distanceMeters: 18000,
      averagePace: null,
      startTime: new Date('2026-10-10T07:00:00.000Z'),
    });

    expect(repository.award.mock.calls[0][0]).toMatchObject({
      reason: 'RUN',
      points: 72,
      description: 'Trail run (18,0 km)',
    });
  });

  it('dá o bônus de sequência apenas na primeira atividade da semana', async () => {
    repository.countRuns.mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    await service.awardForActivity({
      userId: 'user-1',
      activityId: 'run-1',
      type: 'RUN',
      distanceMeters: 5000,
      averagePace: 6,
      startTime: new Date('2026-10-10T07:00:00.000Z'),
    });

    expect(repository.award.mock.calls.map(([values]) => values)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'STREAK',
          points: POINT_RULES.STREAK,
          sourceId: 'streak:2026-10-05',
        }),
      ]),
    );
  });

  it('dá o bônus do desafio quando a meta coletiva é atingida', async () => {
    repository.listClubsWithChallenge.mockResolvedValueOnce([
      {
        clubId: 'club-1',
        clubName: 'Running Rebels',
        title: 'Meta de Outubro',
        targetKm: 5,
        startsAt: new Date('2026-10-01T00:00:00.000Z'),
        endsAt: new Date('2026-10-31T23:59:59.999Z'),
      },
    ]);
    repository.sumMemberDistance.mockResolvedValueOnce(5200);

    await service.awardForActivity({
      userId: 'user-1',
      activityId: 'run-1',
      type: 'RUN',
      distanceMeters: 5000,
      averagePace: 6,
      startTime: new Date('2026-10-10T07:00:00.000Z'),
    });

    expect(repository.award.mock.calls.map(([values]) => values)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'CHALLENGE',
          points: POINT_RULES.CHALLENGE,
          sourceId: 'challenge:club-1:2026-10-01',
          description: 'Desafio "Meta de Outubro"',
        }),
      ]),
    );
  });

  it('formata o extrato com data relativa', async () => {
    const statement = await service.statement('user-1', {
      limit: 20,
      offset: 0,
    });

    expect(statement[0]).toMatchObject({
      points: 40,
      title: 'Corrida Matinal (10,2 km)',
      dateLabel: 'Ontem às 18:40',
    });
  });
});
