import { Injectable, NotFoundException } from '@nestjs/common';
import {
  activityTypeLabel,
  type ActivityType,
} from '../../common/activity-types';
import {
  RunsRepository,
  StoredRun,
  StoredTrackpoint,
} from '../repositories/runs.repository';
import {
  buildPaceIntervals,
  elevationGainFromTrackpoints,
  formatDuration,
  formatPace,
  PaceInterval,
} from '../utils/run-details.util';

export interface RunDetails {
  id: string;
  type: ActivityType;
  title: string;
  location: { name: string | null; imageUrl: string | null };
  startTime: Date;
  endTime: Date;
  metrics: {
    distanceKm: number;
    durationSeconds: number;
    elapsedTime: string;
    averagePace: number | null;
    averagePaceFormatted: string | null;
    calories: number | null;
    heartRate: number | null;
    cadence: number | null;
    elevationGain: number | null;
  };
  route: unknown;
  paceIntervals: PaceInterval[];
  notes: string | null;
  createdAt: Date;
}

@Injectable()
export class GetRunDetailsUseCase {
  constructor(private readonly runsRepository: RunsRepository) {}

  async execute(userId: string, runId: string): Promise<RunDetails> {
    const record = await this.runsRepository.findByIdForUser(runId, userId);

    if (!record) {
      throw new NotFoundException('Atividade não encontrada');
    }

    return this.toDetails(record.run, record.trackpoints);
  }

  private toDetails(
    run: StoredRun,
    trackpoints: StoredTrackpoint[],
  ): RunDetails {
    return {
      id: run.id,
      type: run.type,
      title: run.title ?? activityTypeLabel(run.type),
      location: {
        name: run.locationName,
        imageUrl: run.locationImageUrl,
      },
      startTime: run.startTime,
      endTime: run.endTime,
      metrics: {
        distanceKm: Number((run.distanceMeters / 1000).toFixed(2)),
        durationSeconds: run.durationSeconds,
        elapsedTime: formatDuration(run.durationSeconds),
        averagePace: run.averagePace,
        averagePaceFormatted: run.averagePace
          ? formatPace(run.averagePace)
          : null,
        calories: run.calories,
        heartRate: run.averageHeartRate,
        cadence: run.averageCadence,
        elevationGain:
          run.elevationGain ?? elevationGainFromTrackpoints(trackpoints),
      },
      route: this.parseRoute(run.routeGeoJson),
      paceIntervals: buildPaceIntervals(trackpoints),
      notes: run.notes,
      createdAt: run.createdAt,
    };
  }

  private parseRoute(geoJson: string | null): unknown {
    if (!geoJson) return null;

    try {
      return JSON.parse(geoJson) as unknown;
    } catch {
      return null;
    }
  }
}
