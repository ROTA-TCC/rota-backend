import { Injectable, Logger } from '@nestjs/common';
import { RunsRepository } from '../repositories/runs.repository';
import { CreateRunDto } from '../dtos/create-run.dto';
import { RunTrackpointLike } from '../utils/run-details.util';
import { PointsService } from '../../ranking/services/points.service';
import { PostsService } from '../../social/services/posts.service';

@Injectable()
export class CreateRunUseCase {
  private readonly logger = new Logger(CreateRunUseCase.name);

  constructor(
    private readonly runsRepository: RunsRepository,
    private readonly pointsService: PointsService,
    private readonly postsService: PostsService,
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
        durationSeconds: Math.round(dto.durationSeconds),
        distanceMeters: dto.distanceMeters,
        averagePace,
        calories: dto.calories == null ? undefined : Math.round(dto.calories),
        title: dto.title?.trim() || undefined,
        locationName: dto.locationName,
        locationImageUrl: dto.locationImageUrl,
        averageHeartRate:
          dto.averageHeartRate == null
            ? undefined
            : Math.round(dto.averageHeartRate),
        averageCadence:
          dto.averageCadence == null
            ? undefined
            : Math.round(dto.averageCadence),
        elevationGain: dto.elevationGain,
        notes: dto.notes?.trim() || undefined,
      },
      trackpoints,
    );

    if (!dto.muteActivity) {
      await this.postsService.create(userId, {
        runId: run.id,
        content: dto.description?.trim() || undefined,
        imageUrls: dto.imageUrls ?? [],
        videoUrls: dto.videoUrls ?? [],
        visibility: dto.visibility,
      });
    }

    try {
      await this.pointsService.awardForActivity({
        userId,
        activityId: run.id,
        type: dto.type ?? 'RUN',
        distanceMeters: run.distanceMeters ?? dto.distanceMeters,
        averagePace: run.averagePace ?? averagePace,
        startTime: run.startTime ?? new Date(dto.startTime),
      });
    } catch (error) {
      // A pontuação é secundária: a atividade e o feed já foram registrados.
      this.logger.error(
        `Falha ao pontuar a atividade ${run.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }

    return run;
  }
}
