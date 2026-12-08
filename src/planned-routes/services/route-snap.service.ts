import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from '@nestjs/cache-manager';
import { firstValueFrom } from 'rxjs';
import * as crypto from 'crypto';
import {
  decodePolyline,
  dedupeByDistance,
  haversineMeters,
  normalizePoints,
  resamplePoints,
  routeDistanceMeters,
  simplifyPoints,
  smoothPoints,
  type LatLng,
  type RouteProfile,
} from '../utils/route-geometry.util';

export type RoutingProvider = 'google' | 'osrm' | 'fallback';

export interface SnappedRoute {
  points: LatLng[];
  distanceMeters: number;
  snapped: boolean;
  provider: RoutingProvider;
}

const MAX_ROUTE_WAYPOINTS = 9;
// O servidor público de OSRM aceita no máximo 10 pontos por requisição de
// map-matching. Enviamos em blocos com sobreposição de 1 ponto.
const OSRM_MATCH_CHUNK_SIZE = 10;
const MAX_MATCH_POINTS = 46;

@Injectable()
export class RouteSnapService {
  private readonly logger = new Logger(RouteSnapService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  private get googleKey(): string | undefined {
    return (
      this.configService.get<string>('GOOGLE_MAPS_SERVER_KEY') ||
      this.configService.get<string>('GOOGLE_MAPS_API_KEY') ||
      undefined
    );
  }

  private get osrmBaseUrl(): string {
    return (
      this.configService.get<string>('ROUTE_ROUTING_OSRM_BASE_URL') ||
      'https://routing.openstreetmap.de'
    ).replace(/\/+$/, '');
  }

  private get timeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROUTE_ROUTING_TIMEOUT_MS')) ||
      12000
    );
  }

  async snap(
    rawPoints: ReadonlyArray<LatLng>,
    profile: RouteProfile,
  ): Promise<SnappedRoute> {
    const normalized = normalizePoints(rawPoints);

    if (normalized.length < 2) {
      throw new ServiceUnavailableException(
        'É necessário desenhar pelo menos dois pontos para criar a rota.',
      );
    }

    // Muitos waypoints intermediários fazem o provedor "voltar" sobre o traçado
    // e criam ramificações. Usamos poucos pontos, bem espaçados, apenas para o
    // roteamento por waypoints (fallback).
    const waypoints = resamplePoints(
      dedupeByDistance(simplifyPoints(normalized, 18), 6),
      MAX_ROUTE_WAYPOINTS,
    );

    // O map-matching recebe um traçado mais fiel ao desenho do usuário e
    // acompanha as ruas sem criar desvios entre waypoints distantes.
    const trace = resamplePoints(
      dedupeByDistance(simplifyPoints(normalized, 4), 2),
      MAX_MATCH_POINTS,
    );

    const cacheKey = this.buildCacheKey(waypoints, profile);
    const cached = await this.readCache<SnappedRoute>(cacheKey);
    if (cached) {
      this.logger.debug(`Cache hit para ${cacheKey}`);
      return cached;
    }

    let result: SnappedRoute | null = null;

    if (this.googleKey) {
      result = await this.tryProvider('Google Directions', () =>
        this.snapWithGoogle(waypoints, profile),
      );
    }

    if (!result) {
      result = await this.tryProvider('OSRM match', () =>
        this.snapWithOsrmMatch(trace, profile),
      );
    }

    if (!result) {
      result = await this.tryProvider('OSRM', () =>
        this.snapWithOsrm(waypoints, profile),
      );
    }

    if (!result) {
      result = this.buildFallback(normalized);
    }

    await this.writeCache(cacheKey, result);
    return result;
  }

  private async tryProvider(
    label: string,
    factory: () => Promise<SnappedRoute>,
  ): Promise<SnappedRoute | null> {
    try {
      const result = await factory();
      if (!result.points.length) return null;
      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Falha ao ajustar rota com ${label}: ${message}`);
      return null;
    }
  }

  private async snapWithGoogle(
    waypoints: LatLng[],
    profile: RouteProfile,
  ): Promise<SnappedRoute> {
    const origin = waypoints[0];
    const destination = waypoints[waypoints.length - 1];
    const intermediates = waypoints.slice(1, -1);

    const response = await firstValueFrom(
      this.httpService.get(
        'https://maps.googleapis.com/maps/api/directions/json',
        {
          timeout: this.timeoutMs,
          params: {
            origin: `${origin.latitude},${origin.longitude}`,
            destination: `${destination.latitude},${destination.longitude}`,
            waypoints: intermediates
              .map((point) => `${point.latitude},${point.longitude}`)
              .join('|'),
            mode: profile === 'bike' ? 'bicycling' : 'walking',
            alternatives: 'false',
            overview: 'full',
            key: this.googleKey,
          },
        },
      ),
    );

    const data = response.data as {
      status?: string;
      error_message?: string;
      routes?: Array<{
        overview_polyline?: { points?: string };
        legs?: Array<{
          distance?: { value?: number };
          steps?: Array<{
            distance?: { value?: number };
            polyline?: { points?: string };
          }>;
        }>;
      }>;
    };

    if (data?.status !== 'OK' || !data.routes?.length) {
      throw new Error(
        data?.error_message || `Google Directions retornou "${data?.status}"`,
      );
    }

    const route = data.routes[0];
    const points: LatLng[] = [];
    let distanceMeters = 0;

    for (const leg of route.legs ?? []) {
      distanceMeters += leg.distance?.value ?? 0;
      for (const step of leg.steps ?? []) {
        const encoded = step.polyline?.points;
        if (!encoded) continue;
        const decoded = decodePolyline(encoded);
        for (const point of decoded) {
          const previous = points[points.length - 1];
          if (
            previous &&
            previous.latitude === point.latitude &&
            previous.longitude === point.longitude
          ) {
            continue;
          }
          points.push(point);
        }
      }
    }

    if (points.length < 2 && route.overview_polyline?.points) {
      points.push(...decodePolyline(route.overview_polyline.points));
    }

    if (distanceMeters <= 0) {
      distanceMeters = routeDistanceMeters(points);
    }

    return {
      points,
      distanceMeters,
      snapped: true,
      provider: 'google',
    };
  }

  private async snapWithOsrmMatch(
    trace: LatLng[],
    profile: RouteProfile,
  ): Promise<SnappedRoute> {
    const routeProfile =
      profile === 'bike'
        ? 'routed-bike/match/v1/bike'
        : 'routed-foot/match/v1/foot';

    const points: LatLng[] = [];
    let distanceMeters = 0;
    let offset = 0;

    while (offset < trace.length) {
      if (trace.length - offset < 2) break;

      const chunk = trace.slice(offset, offset + OSRM_MATCH_CHUNK_SIZE);
      const matching = await this.requestOsrmMatch(chunk, routeProfile);

      for (const point of matching.points) {
        const previous = points[points.length - 1];
        if (
          previous &&
          previous.latitude === point.latitude &&
          previous.longitude === point.longitude
        ) {
          continue;
        }
        points.push(point);
      }

      distanceMeters += matching.distanceMeters;

      if (chunk.length < OSRM_MATCH_CHUNK_SIZE) break;
      // Avança mantendo o último ponto como início do próximo bloco.
      offset += OSRM_MATCH_CHUNK_SIZE - 1;
    }

    if (points.length < 2) {
      throw new Error('OSRM match não retornou um traçado válido.');
    }

    return {
      points,
      distanceMeters:
        distanceMeters > 0 ? distanceMeters : routeDistanceMeters(points),
      snapped: true,
      provider: 'osrm',
    };
  }

  private async requestOsrmMatch(
    chunk: LatLng[],
    routeProfile: string,
  ): Promise<{ points: LatLng[]; distanceMeters: number }> {
    const coordinates = chunk
      .map((point) => `${point.longitude},${point.latitude}`)
      .join(';');
    const url = `${this.osrmBaseUrl}/${routeProfile}/${coordinates}`;

    let lastError: Error | null = null;

    // Um raio maior encaixa melhor um traçado feito com o dedo; se a busca
    // espacial ficar grande demais no servidor, tentamos um raio menor.
    for (const radius of [25, 10]) {
      try {
        const response = await firstValueFrom(
          this.httpService.get(url, {
            timeout: this.timeoutMs,
            validateStatus: () => true,
            params: {
              overview: 'full',
              geometries: 'geojson',
              tidy: 'true',
              gaps: 'ignore',
              annotations: 'false',
              steps: 'false',
              radiuses: chunk.map(() => radius).join(';'),
            },
            headers: {
              Accept: 'application/json',
              'User-Agent': 'ROTA-TCC/1.0 (route-planner)',
            },
          }),
        );

        const data = response.data as {
          code?: string;
          message?: string;
          matchings?: Array<{
            distance?: number;
            geometry?: { coordinates?: [number, number][] };
          }>;
        };

        if (data?.code !== 'Ok' || !data.matchings?.length) {
          const providerError = new Error(
            data?.message || `OSRM match retornou "${data?.code}"`,
          ) as Error & { code?: string };
          providerError.code = data?.code;
          throw providerError;
        }

        const matching = data.matchings[0];
        const points = normalizePoints(
          (matching.geometry?.coordinates ?? []).map(
            ([longitude, latitude]) => ({ latitude, longitude }),
          ),
        );

        if (points.length < 2) {
          throw new Error('OSRM match não retornou um traçado válido.');
        }

        return {
          points,
          distanceMeters:
            typeof matching.distance === 'number' && matching.distance > 0
              ? matching.distance
              : routeDistanceMeters(points),
        };
      } catch (error: unknown) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const code = (error as { code?: string }).code;
        if (code === 'TooBig' && radius !== 10) continue;
        throw lastError;
      }
    }

    throw lastError ?? new Error('OSRM match falhou.');
  }

  private async snapWithOsrm(
    waypoints: LatLng[],
    profile: RouteProfile,
  ): Promise<SnappedRoute> {
    const routeProfile =
      profile === 'bike'
        ? 'routed-bike/route/v1/bike'
        : 'routed-foot/route/v1/foot';
    const coordinates = waypoints
      .map((point) => `${point.longitude},${point.latitude}`)
      .join(';');

    const url = `${this.osrmBaseUrl}/${routeProfile}/${coordinates}`;

    const response = await firstValueFrom(
      this.httpService.get(url, {
        timeout: this.timeoutMs,
        params: {
          overview: 'full',
          geometries: 'geojson',
          alternatives: 'false',
          steps: 'false',
          continue_straight: 'true',
        },
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ROTA-TCC/1.0 (route-planner)',
        },
      }),
    );

    const data = response.data as {
      code?: string;
      message?: string;
      routes?: Array<{
        distance?: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };

    if (data?.code !== 'Ok' || !data.routes?.length) {
      throw new Error(data?.message || `OSRM retornou "${data?.code}"`);
    }

    const route = data.routes[0];
    const points = normalizePoints(
      (route.geometry?.coordinates ?? []).map(([longitude, latitude]) => ({
        latitude,
        longitude,
      })),
    );

    return {
      points,
      distanceMeters:
        typeof route.distance === 'number' && route.distance > 0
          ? route.distance
          : routeDistanceMeters(points),
      snapped: true,
      provider: 'osrm',
    };
  }

  private buildFallback(points: LatLng[]): SnappedRoute {
    const simplified = smoothPoints(simplifyPoints(points, 6), 2);
    const distanceMeters = routeDistanceMeters(simplified);

    return {
      points: simplified,
      distanceMeters,
      snapped: false,
      provider: 'fallback',
    };
  }

  private buildCacheKey(
    waypoints: ReadonlyArray<LatLng>,
    profile: RouteProfile,
  ): string {
    const hash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          profile,
          points: waypoints.map((point) => [
            Number(point.latitude.toFixed(5)),
            Number(point.longitude.toFixed(5)),
          ]),
        }),
      )
      .digest('hex')
      .slice(0, 24);

    return `planned-route-snap:v2:${hash}`;
  }

  private async readCache<T>(key: string): Promise<T | null> {
    try {
      const cached = await this.cache.get<T>(key);
      return cached ?? null;
    } catch {
      return null;
    }
  }

  private async writeCache(key: string, value: SnappedRoute): Promise<void> {
    try {
      await this.cache.set(key, value, 10 * 60_000);
    } catch {
      // cache é opcional: nunca deve impedir a criação da rota.
    }
  }

  /** Mantido para uso em testes e diagnósticos. */
  distanceMeters(points: ReadonlyArray<LatLng>): number {
    let total = 0;
    for (let index = 1; index < points.length; index += 1) {
      total += haversineMeters(points[index - 1], points[index]);
    }
    return total;
  }
}
