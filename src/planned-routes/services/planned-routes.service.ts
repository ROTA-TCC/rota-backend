import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PlannedRoutesRepository,
  type StoredPlannedRoute,
} from '../repositories/planned-routes.repository';
import { RouteSnapService } from './route-snap.service';
import { CreatePlannedRouteDto } from '../dtos/create-planned-route.dto';
import { SnapRouteDto } from '../dtos/snap-route.dto';
import {
  estimateDurationSeconds,
  normalizePoints,
  parseLineStringGeoJson,
  routeDistanceMeters,
  simplifyPoints,
  toLineStringWkt,
  type LatLng,
  type RouteProfile,
} from '../utils/route-geometry.util';

const MAX_ROUTE_POINTS = 50_000;

@Injectable()
export class PlannedRoutesService {
  constructor(
    private readonly repository: PlannedRoutesRepository,
    private readonly routeSnapService: RouteSnapService,
  ) {}

  async snap(dto: SnapRouteDto) {
    const profile: RouteProfile = dto.profile ?? 'foot';
    const points = this.ensureDrawable(dto.points);

    const result = await this.routeSnapService.snap(points, profile);
    const snappedPoints = result.points.length >= 2 ? result.points : points;
    const distanceMeters =
      result.distanceMeters > 0
        ? result.distanceMeters
        : routeDistanceMeters(snappedPoints);

    return {
      points: snappedPoints.map((point) => [point.latitude, point.longitude]),
      distanceMeters: Math.round(distanceMeters),
      estimatedDurationSeconds: estimateDurationSeconds(
        distanceMeters,
        profile,
      ),
      snapped: result.snapped,
      provider: result.provider,
      profile,
    };
  }

  async create(userId: string, dto: CreatePlannedRouteDto) {
    const points = this.ensureDrawable(dto.points);
    const distanceMeters =
      dto.distanceMeters && dto.distanceMeters > 0
        ? dto.distanceMeters
        : routeDistanceMeters(points);
    const provider = dto.provider ?? 'manual';
    const isSnapped =
      dto.snapped ?? (provider === 'google' || provider === 'osrm');
    const wkt = toLineStringWkt(points);

    if (!wkt) {
      throw new BadRequestException(
        'Não foi possível gerar a geometria da rota.',
      );
    }

    const start = points[0];
    const end = points[points.length - 1];

    const stored = await this.repository.create({
      userId,
      name: this.resolveName(dto.name),
      distanceMeters,
      estimatedDurationSeconds: estimateDurationSeconds(distanceMeters, 'foot'),
      routeWkt: wkt,
      startLatitude: start.latitude,
      startLongitude: start.longitude,
      endLatitude: end.latitude,
      endLongitude: end.longitude,
      isSnapped,
      provider,
    });

    return this.serialize(stored);
  }

  async list(userId: string, limit = 20, offset = 0) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safeOffset = Math.max(offset, 0);

    const [routes, total] = await Promise.all([
      this.repository.listForUser(userId, safeLimit, safeOffset),
      this.repository.countForUser(userId),
    ]);

    return {
      items: routes.map((route) => this.serialize(route)),
      total,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  async findOne(userId: string, routeId: string) {
    const route = await this.repository.findByIdForUser(routeId, userId);

    if (!route) {
      throw new NotFoundException('Rota não encontrada.');
    }

    return this.serialize(route);
  }

  async remove(userId: string, routeId: string) {
    const deleted = await this.repository.deleteByIdForUser(routeId, userId);

    if (!deleted) {
      throw new NotFoundException('Rota não encontrada.');
    }

    return { id: routeId, deleted: true };
  }

  private ensureDrawable(points: ReadonlyArray<Partial<LatLng>>): LatLng[] {
    const normalized = normalizePoints(points);

    if (normalized.length < 2) {
      throw new BadRequestException(
        'Desenhe pelo menos dois pontos válidos para criar a rota.',
      );
    }

    if (normalized.length > MAX_ROUTE_POINTS) {
      return simplifyPoints(normalized, 3);
    }

    return normalized;
  }

  private resolveName(name?: string): string {
    const trimmed = name?.trim();

    if (trimmed) {
      return trimmed.slice(0, 80);
    }

    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');

    return `Rota de ${day}/${month}`;
  }

  private serialize(route: StoredPlannedRoute) {
    const points = parseLineStringGeoJson(route.routeGeoJson);

    return {
      id: route.id,
      name: route.name,
      distanceMeters: Math.round(route.distanceMeters),
      estimatedDurationSeconds: route.estimatedDurationSeconds,
      points: points.map((point) => [point.latitude, point.longitude]),
      start: [route.startLatitude, route.startLongitude],
      end: [route.endLatitude, route.endLongitude],
      snapped: route.isSnapped,
      provider: route.provider,
      createdAt: route.createdAt.toISOString(),
      updatedAt: route.updatedAt.toISOString(),
    };
  }
}
