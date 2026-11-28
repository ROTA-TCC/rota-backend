jest.mock('../repositories/runs.repository', () => ({
  RunsRepository: class RunsRepository {},
}));

import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { GetRunDetailsUseCase } from './get-run-details.use-case';
import { RunsRepository } from '../repositories/runs.repository';
import type {
  StoredRun,
  StoredTrackpoint,
} from '../repositories/runs.repository';

describe('GetRunDetailsUseCase', () => {
  let useCase: GetRunDetailsUseCase;

  const findByIdForUser = jest.fn<
    Promise<{ run: StoredRun; trackpoints: StoredTrackpoint[] } | null>,
    [string, string]
  >();

  const startTime = new Date('2026-11-27T08:00:00.000Z');

  const run: StoredRun = {
    id: 'run-1',
    userId: 'user-1',
    type: 'RUN',
    title: 'Corrida Matinal',
    locationName: 'Parque Ibirapuera',
    locationImageUrl: 'https://example.com/ibirapuera.jpg',
    startTime,
    endTime: new Date('2026-11-27T08:28:45.000Z'),
    durationSeconds: 1725,
    distanceMeters: 5200,
    averagePace: 5.5166,
    calories: 320,
    averageHeartRate: 152,
    averageCadence: 168,
    elevationGain: null,
    notes: 'Corrida leve no parque',
    createdAt: startTime,
    routeGeoJson: JSON.stringify({ type: 'LineString', coordinates: [] }),
  };

  const trackpoints: StoredTrackpoint[] = [
    {
      id: 'point-1',
      runId: 'run-1',
      latitude: 0,
      longitude: 0,
      altitude: 10,
      speedMps: 3,
      recordedAt: startTime,
    },
    {
      id: 'point-2',
      runId: 'run-1',
      latitude: 0,
      longitude: 0.0011,
      altitude: 15,
      speedMps: 2.5,
      recordedAt: new Date(startTime.getTime() + 30_000),
    },
    {
      id: 'point-3',
      runId: 'run-1',
      latitude: 0,
      longitude: 0.0022,
      altitude: 16,
      speedMps: 3.2,
      recordedAt: new Date(startTime.getTime() + 60_000),
    },
  ];

  beforeEach(async () => {
    findByIdForUser.mockReset().mockResolvedValue({ run, trackpoints });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GetRunDetailsUseCase,
        { provide: RunsRepository, useValue: { findByIdForUser } },
      ],
    }).compile();

    useCase = module.get<GetRunDetailsUseCase>(GetRunDetailsUseCase);
  });

  it('maps the fields needed by the activity details screen', async () => {
    const details = await useCase.execute('user-1', 'run-1');

    expect(findByIdForUser).toHaveBeenCalledWith('run-1', 'user-1');
    expect(details).toMatchObject({
      id: 'run-1',
      title: 'Corrida Matinal',
      location: {
        name: 'Parque Ibirapuera',
        imageUrl: 'https://example.com/ibirapuera.jpg',
      },
      metrics: {
        distanceKm: 5.2,
        durationSeconds: 1725,
        elapsedTime: '28:45',
        averagePaceFormatted: `5'31"/km`,
        calories: 320,
        heartRate: 152,
        cadence: 168,
        elevationGain: 6,
      },
      notes: 'Corrida leve no parque',
    });
    expect(details.route).toEqual({ type: 'LineString', coordinates: [] });
  });

  it('builds 100m pace intervals and highlights the fastest one', async () => {
    const details = await useCase.execute('user-1', 'run-1');

    expect(details.paceIntervals).toHaveLength(2);
    expect(details.paceIntervals[0]).toMatchObject({
      fromMeters: 0,
      toMeters: 100,
      paceSecondsPerKm: 400,
      paceFormatted: `6'40"/km`,
      isFastest: false,
    });
    expect(details.paceIntervals[1]).toMatchObject({
      fromMeters: 100,
      toMeters: 200,
      paceSecondsPerKm: 313,
      paceFormatted: `5'13"/km`,
      isFastest: true,
    });
  });

  it('uses a default title when the activity has none', async () => {
    findByIdForUser.mockResolvedValue({
      run: { ...run, title: null, routeGeoJson: null },
      trackpoints: [],
    });

    const details = await useCase.execute('user-1', 'run-1');

    expect(details.title).toBe('Corrida');
    expect(details.route).toBeNull();
    expect(details.paceIntervals).toEqual([]);
  });

  it('does not expose activities owned by another user', async () => {
    findByIdForUser.mockResolvedValue(null);

    await expect(useCase.execute('user-1', 'foreign-run')).rejects.toThrow(
      NotFoundException,
    );
  });
});
