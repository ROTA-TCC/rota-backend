import { Injectable } from '@nestjs/common';
import { RunsRepository } from '../repositories/runs.repository';
import { CreateRunDto } from '../dtos/create-run.dto';
import { RunTrackpointLike } from '../utils/run-details.util';
import { PointsService } from '../../ranking/services/points.service';

@Injectable()
export class CreateRunUseCase {
  constructor(
    private readonly runsRepository: RunsRepository,
    private readonly pointsService: PointsService,
  ) {}

  async execute(userId: string, dto: CreateRunDto) {
    const km = dto.distanceMeters / 1000;
    const minutes = dto.durationSeconds / 60;
    const averagePace = km > 0 ? minutes / km : 0;

    const trackpoints: RunTrackpointLike[] = (dto.trackpoints ?? []).map(
      (point) => ({
        latitude: point.latitude,
        longitude: point.longitude,
        altitude: point.altitude,
        speedMps: point.speedMps,
        recordedAt: new Date(point.recordedAt),
      }),
    );

    const run = await this.runsRepository.create(
      {
        userId,
        type: dto.type ?? 'RUN',
        startTime: new Date(dto.startTime),
        endTime: new Date(dto.endTime),
        durationSeconds: dto.durationSeconds,
        distanceMeters: dto.distanceMeters,
        averagePace,
        calories: dto.calories,
        title: dto.title,
        locationName: dto.locationName,
        locationImageUrl: dto.locationImageUrl,
        averageHeartRate: dto.averageHeartRate,
        averageCadence: dto.averageCadence,
        elevationGain: dto.elevationGain,
        notes: dto.notes,
      },
      trackpoints,
    );

    await this.pointsService.awardForActivity({
      userId,
      activityId: run.id,
      type: dto.type ?? 'RUN',
      distanceMeters: run.distanceMeters,
      averagePace: run.averagePace,
      startTime: run.startTime,
    });

    return run;
  }
}
