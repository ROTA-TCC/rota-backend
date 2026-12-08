import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';
import type { ActivityType } from '../../common/activity-types';
import { RunTrackpointLike, toLineStringWkt } from '../utils/run-details.util';

type RunInsert = typeof schema.runs.$inferInsert;

export type CreateRunData = Omit<RunInsert, 'routeGeometry'> & {
  routeWkt?: string | null;
};

export interface StoredRun {
  id: string;
  userId: string;
  type: ActivityType;
  title: string | null;
  locationName: string | null;
  locationImageUrl: string | null;
  startTime: Date;
  endTime: Date;
  durationSeconds: number;
  distanceMeters: number;
  averagePace: number | null;
  calories: number | null;
  averageHeartRate: number | null;
  averageCadence: number | null;
  elevationGain: number | null;
  notes: string | null;
  createdAt: Date;
  routeGeoJson: string | null;
}

export type StoredTrackpoint = RunTrackpointLike & {
  id: string;
  runId: string;
};

@Injectable()
export class RunsRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  /** Salva a atividade, a geometria da rota e os trackpoints na mesma transação. */
  async create(data: CreateRunData, trackpoints: RunTrackpointLike[] = []) {
    const { routeWkt, ...values } = data;
    const route = routeWkt ?? toLineStringWkt(trackpoints);

    return this.db.transaction(async (tx) => {
      const [run] = await tx
        .insert(schema.runs)
        .values({
          ...values,
          routeGeometry: route
            ? sql`ST_GeomFromText(${route}, 4326)::geometry(LineString, 4326)`
            : null,
        })
        .returning({
          id: schema.runs.id,
          userId: schema.runs.userId,
          type: schema.runs.type,
          title: schema.runs.title,
          locationName: schema.runs.locationName,
          locationImageUrl: schema.runs.locationImageUrl,
          startTime: schema.runs.startTime,
          endTime: schema.runs.endTime,
          durationSeconds: schema.runs.durationSeconds,
          distanceMeters: schema.runs.distanceMeters,
          averagePace: schema.runs.averagePace,
          calories: schema.runs.calories,
          averageHeartRate: schema.runs.averageHeartRate,
          averageCadence: schema.runs.averageCadence,
          elevationGain: schema.runs.elevationGain,
          notes: schema.runs.notes,
          createdAt: schema.runs.createdAt,
        });

      if (trackpoints.length > 0) {
        await tx.insert(schema.runTrackpoints).values(
          trackpoints.map((point) => ({
            runId: run.id,
            latitude: point.latitude,
            longitude: point.longitude,
            altitude: point.altitude ?? null,
            speedMps: point.speedMps ?? null,
            recordedAt: point.recordedAt,
            location: sql`ST_SetSRID(ST_MakePoint(${point.longitude}, ${point.latitude}), 4326)::geometry(Point, 4326)`,
          })),
        );
      }

      return run;
    });
  }

  /** Busca uma atividade do usuário com a rota em GeoJSON e os trackpoints ordenados. */
  async findByIdForUser(
    runId: string,
    userId: string,
  ): Promise<{ run: StoredRun; trackpoints: StoredTrackpoint[] } | null> {
    const [run] = await this.db
      .select({
        id: schema.runs.id,
        userId: schema.runs.userId,
        type: schema.runs.type,
        title: schema.runs.title,
        locationName: schema.runs.locationName,
        locationImageUrl: schema.runs.locationImageUrl,
        startTime: schema.runs.startTime,
        endTime: schema.runs.endTime,
        durationSeconds: schema.runs.durationSeconds,
        distanceMeters: schema.runs.distanceMeters,
        averagePace: schema.runs.averagePace,
        calories: schema.runs.calories,
        averageHeartRate: schema.runs.averageHeartRate,
        averageCadence: schema.runs.averageCadence,
        elevationGain: schema.runs.elevationGain,
        notes: schema.runs.notes,
        createdAt: schema.runs.createdAt,
        routeGeoJson: sql<
          string | null
        >`ST_AsGeoJSON(${schema.runs.routeGeometry})`,
      })
      .from(schema.runs)
      .where(and(eq(schema.runs.id, runId), eq(schema.runs.userId, userId)))
      .limit(1);

    if (!run) return null;

    const trackpoints = await this.db
      .select({
        id: schema.runTrackpoints.id,
        runId: schema.runTrackpoints.runId,
        latitude: schema.runTrackpoints.latitude,
        longitude: schema.runTrackpoints.longitude,
        altitude: schema.runTrackpoints.altitude,
        speedMps: schema.runTrackpoints.speedMps,
        recordedAt: schema.runTrackpoints.recordedAt,
      })
      .from(schema.runTrackpoints)
      .where(eq(schema.runTrackpoints.runId, runId))
      .orderBy(asc(schema.runTrackpoints.recordedAt));

    return { run, trackpoints };
  }
}
