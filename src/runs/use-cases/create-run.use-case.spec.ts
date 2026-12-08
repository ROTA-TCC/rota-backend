jest.mock('../repositories/runs.repository', () => ({
  RunsRepository: class RunsRepository {},
}));

import { Test, TestingModule } from '@nestjs/testing';
import { CreateRunUseCase } from './create-run.use-case';
import { RunsRepository } from '../repositories/runs.repository';
import { CreateRunDto } from '../dtos/create-run.dto';
import type { CreateRunData } from '../repositories/runs.repository';
import type { RunTrackpointLike } from '../utils/run-details.util';
import { PointsService } from '../../ranking/services/points.service';
import { PostsService } from '../../social/services/posts.service';

describe('CreateRunUseCase', () => {
  let useCase: CreateRunUseCase;

  const create = jest.fn<
    Promise<unknown>,
    [CreateRunData, RunTrackpointLike[]]
  >();
  const createPost = jest.fn();
  const awardForActivity = jest.fn();

  beforeEach(async () => {
    create.mockReset().mockResolvedValue({ id: 'run-1' });
    createPost.mockReset().mockResolvedValue({ id: 'post-1' });
    awardForActivity.mockReset().mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateRunUseCase,
        { provide: RunsRepository, useValue: { create } },
        { provide: PointsService, useValue: { awardForActivity } },
        { provide: PostsService, useValue: { create: createPost } },
      ],
    }).compile();

    useCase = module.get<CreateRunUseCase>(CreateRunUseCase);
  });

  it.each([
    'RUN',
    'TRAIL_RUN',
    'WALK',
    'HIKING',
    'HALF_MARATHON',
    'MARATHON',
    'CROSS_COUNTRY',
    'RACE_WALK',
  ] as const)('stores on-foot run type %s', async (type) => {
    await useCase.execute('user-1', {
      type,
      startTime: '2026-11-27T08:00:00.000Z',
      endTime: '2026-11-27T08:28:45.000Z',
      durationSeconds: 1725,
      distanceMeters: 5200,
      trackpoints: [],
    });

    expect(create.mock.calls[0][0].type).toBe(type);
  });

  it('defaults legacy clients to RUN and never requires bicycle type', async () => {
    await useCase.execute('user-1', {
      startTime: '2026-11-27T08:00:00.000Z',
      endTime: '2026-11-27T08:28:45.000Z',
      durationSeconds: 1725,
      distanceMeters: 5200,
      trackpoints: [],
    });

    expect(create.mock.calls[0][0].type).toBe('RUN');
  });

  it('stores the activity details and converts trackpoints for the repository', async () => {
    const dto = {
      startTime: '2026-11-27T08:00:00.000Z',
      endTime: '2026-11-27T08:28:45.000Z',
      durationSeconds: 1725,
      distanceMeters: 5200,
      calories: 320,
      title: 'Corrida Matinal',
      locationName: 'Parque Ibirapuera',
      locationImageUrl: 'https://example.com/ibirapuera.jpg',
      averageHeartRate: 152,
      averageCadence: 168,
      elevationGain: 45,
      notes: 'Corrida leve no parque',
      trackpoints: [
        {
          latitude: -23.5874,
          longitude: -46.6576,
          altitude: 70,
          speedMps: 3,
          recordedAt: '2026-11-27T08:00:00.000Z',
        },
        {
          latitude: -23.5874,
          longitude: -46.6567,
          altitude: 75,
          speedMps: 3.2,
          recordedAt: '2026-11-27T08:00:30.000Z',
        },
      ],
    } as CreateRunDto;

    await useCase.execute('user-1', dto);

    expect(create).toHaveBeenCalledTimes(1);
    const [runData, trackpoints] = create.mock.calls[0];

    expect(runData).toMatchObject({
      userId: 'user-1',
      durationSeconds: 1725,
      distanceMeters: 5200,
      calories: 320,
      title: 'Corrida Matinal',
      locationName: 'Parque Ibirapuera',
      locationImageUrl: 'https://example.com/ibirapuera.jpg',
      averageHeartRate: 152,
      averageCadence: 168,
      elevationGain: 45,
      notes: 'Corrida leve no parque',
    });
    expect(runData.averagePace).toBeCloseTo(1725 / 60 / 5.2, 5);
    expect(trackpoints).toHaveLength(2);
    expect(trackpoints[0]).toEqual({
      latitude: -23.5874,
      longitude: -46.6576,
      altitude: 70,
      speedMps: 3,
      recordedAt: new Date('2026-11-27T08:00:00.000Z'),
    });
  });

  it('publishes a saved run to the feed with description, media and privacy', async () => {
    await useCase.execute('user-1', {
      startTime: '2026-11-27T08:00:00.000Z',
      endTime: '2026-11-27T08:28:45.000Z',
      durationSeconds: 1725,
      distanceMeters: 5200,
      description: '  Treino leve no parque  ',
      imageUrls: ['/uploads/posts/photo.jpg'],
      videoUrls: ['/uploads/posts/video.mp4'],
      visibility: 'public',
      trackpoints: [],
    });

    expect(createPost).toHaveBeenCalledWith('user-1', {
      runId: 'run-1',
      content: 'Treino leve no parque',
      imageUrls: ['/uploads/posts/photo.jpg'],
      videoUrls: ['/uploads/posts/video.mp4'],
      visibility: 'public',
    });
  });

  it('allows a saved run to stay out of the feed', async () => {
    await useCase.execute('user-1', {
      startTime: '2026-11-27T08:00:00.000Z',
      endTime: '2026-11-27T08:28:45.000Z',
      durationSeconds: 1725,
      distanceMeters: 5200,
      muteActivity: true,
      trackpoints: [],
    });

    expect(createPost).not.toHaveBeenCalled();
    expect(awardForActivity).toHaveBeenCalled();
  });

  it('keeps the run and feed when points cannot be awarded', async () => {
    awardForActivity.mockRejectedValueOnce(new Error('ranking unavailable'));

    await expect(
      useCase.execute('user-1', {
        startTime: '2026-11-27T08:00:00.000Z',
        endTime: '2026-11-27T08:28:45.000Z',
        durationSeconds: 1725,
        distanceMeters: 5200,
        trackpoints: [],
      }),
    ).resolves.toMatchObject({ id: 'run-1' });

    expect(createPost).toHaveBeenCalled();
  });
});
