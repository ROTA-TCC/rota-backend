import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';

export interface CreatePlannedRouteData {
  userId: string;
  name: string;
  distanceMeters: number;
  estimatedDurationSeconds: number;
  routeWkt: string;
  startLatitude: number;
  startLongitude: number;
  endLatitude: number;
  endLongitude: number;
  isSnapped: boolean;
  provider: string;
}

export interface StoredPlannedRoute {
  id: string;
  userId: string;
  name: string;
  distanceMeters: number;
  estimatedDurationSeconds: number;
  startLatitude: number;
  startLongitude: number;
  endLatitude: number;
  endLongitude: number;
  isSnapped: boolean;
  provider: string;
  createdAt: Date;
  updatedAt: Date;
  routeGeoJson: string | null;
}

const routeColumns = {
  id: schema.plannedRoutes.id,
  userId: schema.plannedRoutes.userId,
  name: schema.plannedRoutes.name,
  distanceMeters: schema.plannedRoutes.distanceMeters,
  estimatedDurationSeconds: schema.plannedRoutes.estimatedDurationSeconds,
  startLatitude: schema.plannedRoutes.startLatitude,
  startLongitude: schema.plannedRoutes.startLongitude,
  endLatitude: schema.plannedRoutes.endLatitude,
  endLongitude: schema.plannedRoutes.endLongitude,
  isSnapped: schema.plannedRoutes.isSnapped,
  provider: schema.plannedRoutes.provider,
  createdAt: schema.plannedRoutes.createdAt,
  updatedAt: schema.plannedRoutes.updatedAt,
  routeGeoJson: sql<
    string | null
  >`ST_AsGeoJSON(${schema.plannedRoutes.routeGeometry})`.as('route_geo_json'),
};

@Injectable()
export class PlannedRoutesRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  async create(data: CreatePlannedRouteData): Promise<StoredPlannedRoute> {
    const [inserted] = await this.db
      .insert(schema.plannedRoutes)
      .values({
        userId: data.userId,
        name: data.name,
        distanceMeters: data.distanceMeters,
        estimatedDurationSeconds: data.estimatedDurationSeconds,
        routeGeometry: sql`ST_GeomFromText(${data.routeWkt}, 4326)::geometry(LineString, 4326)`,
        startLatitude: data.startLatitude,
        startLongitude: data.startLongitude,
        endLatitude: data.endLatitude,
        endLongitude: data.endLongitude,
        isSnapped: data.isSnapped,
        provider: data.provider,
      })
      .returning({ id: schema.plannedRoutes.id });

    const stored = await this.findByIdForUser(inserted.id, data.userId);

    if (!stored) {
      throw new Error('Rota criada, mas não foi possível carregá-la.');
    }

    return stored;
  }

  async listForUser(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<StoredPlannedRoute[]> {
    return this.db
      .select(routeColumns)
      .from(schema.plannedRoutes)
      .where(eq(schema.plannedRoutes.userId, userId))
      .orderBy(desc(schema.plannedRoutes.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async countForUser(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.plannedRoutes)
      .where(eq(schema.plannedRoutes.userId, userId));

    return row?.total ?? 0;
  }

  async findByIdForUser(
    routeId: string,
    userId: string,
  ): Promise<StoredPlannedRoute | null> {
    const [route] = await this.db
      .select(routeColumns)
      .from(schema.plannedRoutes)
      .where(
        and(
          eq(schema.plannedRoutes.id, routeId),
          eq(schema.plannedRoutes.userId, userId),
        ),
      )
      .limit(1);

    return route ?? null;
  }

  async deleteByIdForUser(routeId: string, userId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(schema.plannedRoutes)
      .where(
        and(
          eq(schema.plannedRoutes.id, routeId),
          eq(schema.plannedRoutes.userId, userId),
        ),
      )
      .returning({ id: schema.plannedRoutes.id });

    return deleted.length > 0;
  }
}
