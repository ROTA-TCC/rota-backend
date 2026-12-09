import { ActivitiesService } from './activities.service';
import { ActivitiesRepository } from '../repositories/activities.repository';
import { PointsService } from '../../ranking/services/points.service';

const runRow = {
  id: 'run-1',
  type: 'RUN' as const,
  startTime: new Date('2026-10-09T07:00:00.000Z'),
  endTime: new Date('2026-10-09T07:40:00.000Z'),
  durationSeconds: 2400,
  distanceMeters: 5200,
  averagePace: 7.69,
  calories: 420,
};

const trailRunRow = {
  id: 'trail-run-1',
  type: 'TRAIL_RUN' as const,
  startTime: new Date('2026-10-07T07:00:00.000Z'),
  endTime: new Date('2026-10-07T07:40:00.000Z'),
  durationSeconds: 2400,
  distanceMeters: 18000,
  averagePace: 2.22,
  calories: 610,
};

describe('ActivitiesService', () => {
  let repository: jest.Mocked<ActivitiesRepository>;
  let service: ActivitiesService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    repository = {
      create: jest.fn().mockResolvedValue(runRow),
      findLatestByType: jest.fn((_userId: string, type: string) =>
        Promise.resolve(type === 'RUN' ? runRow : trailRunRow),
      ),
      listRuns: jest.fn().mockResolvedValue([runRow]),
      findGoal: jest.fn().mockResolvedValue({
        id: 'goal-1',
        userId: 'user-1',
        scope: 'ALL',
        period: 'MONTH',
        targetWorkouts: 35,
        startsAt: new Date('2026-10-01T00:00:00.000Z'),
        endsAt: new Date('2026-10-31T23:59:59.999Z'),
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      }),
      upsertGoal: jest.fn().mockResolvedValue({}),
      countWorkouts: jest.fn().mockResolvedValue(21),
    } as unknown as jest.Mocked<ActivitiesRepository>;
    service = new ActivitiesService(repository, {
      awardForActivity: jest.fn(),
    } as unknown as PointsService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('monta o resumo com meta e última atividade de cada esporte', async () => {
    const summary = await service.getSummary('user-1');

    expect(summary.goal).toMatchObject({
      title: 'Progresso da Meta',
      subtitle: '14 treinos restantes',
      targetWorkouts: 35,
      completedWorkouts: 21,
      remainingWorkouts: 14,
      progressPercent: 60,
    });
    expect(summary.sports[0].last).toMatchObject({
      day: 'Ontem',
      summary: 'Ontem • 5,2 km',
      distanceKm: 5.2,
    });
  });

  it('cria trail run como atividade a pé com type TRAIL_RUN', async () => {
    repository.create.mockResolvedValueOnce(
      trailRunRow as Awaited<ReturnType<ActivitiesRepository['create']>>,
    );

    const result = await service.createRun('user-1', {
      type: 'TRAIL_RUN',
      startTime: '2026-10-07T07:00:00.000Z',
      endTime: '2026-10-07T07:40:00.000Z',
      durationSeconds: 2400,
      distanceMeters: 18000,
      calories: 610,
    });

    expect(repository.create.mock.calls[0][0]).toMatchObject({
      userId: 'user-1',
      type: 'TRAIL_RUN',
      distanceMeters: 18000,
    });
    expect(result).toMatchObject({
      sportType: 'TRAIL_RUN',
      name: 'Trail run',
    });
  });

  it('usa meta padrão quando o usuário ainda não cadastrou uma', async () => {
    repository.findGoal.mockResolvedValueOnce(null as any);
    repository.countWorkouts.mockResolvedValueOnce(7);

    const progress = await service.getGoalProgress('user-1', {
      scope: 'ALL',
      period: 'MONTH',
    });

    expect(progress).toMatchObject({
      targetWorkouts: 35,
      completedWorkouts: 7,
      remainingWorkouts: 28,
      progressPercent: 20,
    });
  });

  it('não aceita meta salva com quantidade inválida', async () => {
    repository.findGoal.mockResolvedValueOnce({
      id: 'goal-invalid',
      userId: 'user-1',
      scope: 'ALL',
      period: 'MONTH',
      targetWorkouts: 0,
      startsAt: new Date('2026-10-01T00:00:00.000Z'),
      endsAt: new Date('2026-10-31T23:59:59.999Z'),
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
    });
    repository.countWorkouts.mockResolvedValueOnce(0);

    const progress = await service.getGoalProgress('user-1', {
      scope: 'ALL',
      period: 'MONTH',
    });

    expect(progress).toMatchObject({
      targetWorkouts: 35,
      completedWorkouts: 0,
      remainingWorkouts: 35,
      progressPercent: 0,
    });
  });

  it('salva a meta com a janela do período informado', async () => {
    await service.createGoal('user-1', {
      scope: 'RUN',
      period: 'MONTH',
      targetWorkouts: 10,
    });

    const goalValues = repository.upsertGoal.mock.calls[0][0];
    expect(goalValues).toMatchObject({
      userId: 'user-1',
      scope: 'RUN',
      period: 'MONTH',
      targetWorkouts: 10,
    });
    expect(goalValues.startsAt).toBeInstanceOf(Date);
    expect(goalValues.endsAt).toBeInstanceOf(Date);
  });
});
