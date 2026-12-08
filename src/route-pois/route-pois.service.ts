import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';
import { firstValueFrom } from 'rxjs';
import * as crypto from 'crypto';

import { PoisAlongRouteDto } from './dtos/pois-along-route.dto';
import { NearbyPoisDto } from './dtos/nearby-pois.dto';
import { SearchPlacesDto } from './dtos/search-places.dto';
import type {
  PoiCategory,
  PoiImageSource,
  PoiSearchResult,
  PlaceSearchResult,
  RoutePoi,
} from './poi.types';
import { OverpassPoiService } from './services/overpass-poi.service';
import { NominatimPlaceService } from './services/nominatim-place.service';
import { PoiPhotoService } from './services/poi-photo.service';
import { FALLBACK_POIS } from './data/fallback-pois';
import {
  categoryFromTags,
  dedupePois,
  haversineMeters,
  pickDirectImageUrl,
  poiNameFromTags,
} from './utils/poi.util';

interface RotaIaPoiFeature {
  id?: string;
  geometry?: { type?: string; coordinates?: [number, number] } | null;
  properties?: {
    name?: string;
    category?: string;
    distance_m?: number;
    image_url?: string | null;
    image_source?: string | null;
    tags?: Record<string, string>;
  };
}

interface RotaIaPoiCollection {
  type?: string;
  features?: RotaIaPoiFeature[];
  meta?: Record<string, unknown>;
}

const MAX_PHOTO_LOOKUPS = 24;
const MAX_NEARBY_LOOKUPS = 12;
const PHOTO_CONCURRENCY = 6;
const MAX_ALONG_ROUTE_RESULTS = 50;

@Injectable()
export class RoutePoisService {
  private readonly logger = new Logger(RoutePoisService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly overpassPoiService: OverpassPoiService,
    private readonly nominatimPlaceService: NominatimPlaceService,
    private readonly poiPhotoService: PoiPhotoService,
  ) {}

  private get baseUrl(): string {
    return (
      this.configService.get<string>('ROTA_IA_BASE_URL') ||
      'http://localhost:8000'
    ).replace(/\/+$/, '');
  }

  private get timeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROTA_IA_TIMEOUT_MS')) || 15000
    );
  }

  /** Timeout curto só para busca de POIs (a IA pode demorar no Overpass). */
  private get poiAiTimeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROUTE_POI_AI_TIMEOUT_MS')) || 6000
    );
  }

  private get serviceToken(): string | undefined {
    return this.configService.get<string>('ROTA_IA_API_KEY');
  }

  private get headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.serviceToken) {
      headers.Authorization = `Bearer ${this.serviceToken}`;
    }
    return headers;
  }

  private readonly inFlight = new Map<string, Promise<PoiSearchResult>>();
  private aiRetryAfter = 0;

  /**
   * POIs reais por perto, com cache em Redis e deduplicação de requisições.
   * Ordem das fontes: backend Rotas IA → Overpass/OSM → base local do OSM.
   */
  async findNearby(dto: NearbyPoisDto): Promise<PoiSearchResult> {
    const cacheKey = this.buildNearbyCacheKey(dto);
    const cached = await this.readCache<PoiSearchResult>(cacheKey);

    if (cached) {
      return {
        ...cached,
        meta: { ...cached.meta, cached: true, elapsedMs: 0 },
      };
    }

    const running = this.inFlight.get(cacheKey);
    if (running) return running;

    const request = this.computeNearby(dto)
      .then(async (result) => {
        // Cache negativo curto evita martelar serviços fora do ar.
        const ttlMs =
          result.pois.length === 0
            ? 60_000
            : result.meta.source === 'cache'
              ? 5 * 60_000
              : 10 * 60_000;
        await this.writeCache(cacheKey, result, ttlMs);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(cacheKey);
      });

    this.inFlight.set(cacheKey, request);
    return request;
  }

  /** Busca locais por nome/endereço (geocodificação do OpenStreetMap). */
  async searchPlaces(dto: SearchPlacesDto): Promise<PlaceSearchResult> {
    return this.nominatimPlaceService.search({
      query: dto.q,
      lat: dto.lat,
      lon: dto.lon,
      limit: dto.limit,
    });
  }

  private async computeNearby(dto: NearbyPoisDto): Promise<PoiSearchResult> {
    const startedAt = Date.now();
    const center = { lat: dto.lat, lon: dto.lon };
    const radiusM = dto.radius_m ?? 1500;
    const categories = dto.categories ?? [];
    const limit = dto.limit ?? 30;
    const warnings: string[] = [];

    let pois: RoutePoi[] = [];
    let source = 'rota-ia';

    // 1-2) IA e Overpass em paralelo: o primeiro que trouxer POIs vence.
    // Quando ambos falham rápido, cai direto na base local (sem esperar 77s).
    const aiSearch = (
      Date.now() < this.aiRetryAfter
        ? Promise.resolve([] as RoutePoi[])
        : this.searchAiPois({
            lat: center.lat,
            lon: center.lon,
            radiusM,
            categories,
            limit,
          }).catch(() => {
            // Circuit breaker: não repete a espera de 6s por 60s.
            this.aiRetryAfter = Date.now() + 60_000;
            return [] as RoutePoi[];
          })
    ).then((items) => ({ pois: items, source: 'rota-ia' }));

    const overpassSearch = this.overpassPoiService
      .search({
        lat: center.lat,
        lon: center.lon,
        radiusM,
        categories,
        limit,
      })
      .then((items) => ({ pois: items, source: 'overpass' }))
      .catch(() => ({ pois: [] as RoutePoi[], source: 'overpass' }));

    const firstNonEmpty = (
      pending: Promise<{ pois: RoutePoi[]; source: string }>,
    ): Promise<{ pois: RoutePoi[]; source: string }> =>
      pending.then((value) =>
        value.pois.length > 0
          ? value
          : new Promise<{ pois: RoutePoi[]; source: string }>(() => {
              // Nunca resolve: quem decide é a outra fonte ou o allSettled.
            }),
      );

    const allSettled = Promise.allSettled([aiSearch, overpassSearch]).then(
      (): null => null,
    );

    const winner = await Promise.race([
      firstNonEmpty(aiSearch),
      firstNonEmpty(overpassSearch),
      allSettled,
    ]);

    if (winner) {
      pois = winner.pois;
      source = winner.source;
    } else {
      warnings.push(
        'Serviços de mapa indisponíveis agora; tentando a base local.',
      );
    }

    // 3) Base local de POIs reais (OSM) - garante o recurso mesmo offline.
    if (pois.length === 0) {
      pois = this.searchFallbackPois({
        lat: center.lat,
        lon: center.lon,
        radiusM,
        categories,
        limit,
      });
      source = 'cache';

      if (pois.length > 0) {
        warnings.push(
          'Mostrando lugares em cache: o serviço de mapas está indisponível agora.',
        );
      } else {
        warnings.push(
          'Nenhum ponto de interesse encontrado nesta região. Aumente o raio ou tente outra área.',
        );
      }
    }

    pois = await this.enrichPhotos(pois);

    return {
      pois,
      meta: {
        center,
        radiusM,
        categories,
        source,
        count: pois.length,
        elapsedMs: Date.now() - startedAt,
        warnings,
        cached: false,
      },
    };
  }

  private buildNearbyCacheKey(dto: NearbyPoisDto): string {
    return [
      'route-pois:nearby:v3',
      dto.lat.toFixed(4),
      dto.lon.toFixed(4),
      dto.radius_m ?? 1500,
      [...(dto.categories ?? [])].sort().join('+') || 'all',
      dto.limit ?? 30,
    ].join(':');
  }

  private async readCache<T>(key: string): Promise<T | null> {
    try {
      return (await this.cache.get<T>(key)) ?? null;
    } catch {
      return null; // cache é opcional: nunca derruba a requisição.
    }
  }

  private async writeCache<T>(
    key: string,
    value: T,
    ttlMs: number,
  ): Promise<void> {
    try {
      await this.cache.set(key, value, ttlMs);
    } catch {
      // idem: falha de cache não afeta a resposta.
    }
  }

  /**
   * POIs ao longo de uma rota. O traçado pode vir pronto (`route`) ou ser
   * calculado pelo backend Rotas IA a partir de `start`/`end`.
   */
  async getPoisAlongRoute(dto: PoisAlongRouteDto, userId?: string) {
    if (!dto.route && !(dto.start && dto.end)) {
      throw new BadRequestException(
        'Informe "route" (LineString) ou "start" + "end".',
      );
    }

    const startedAt = Date.now();
    const radiusM = dto.radius_m ?? 300;
    const maxResults = Math.min(
      MAX_ALONG_ROUTE_RESULTS,
      dto.max_results ?? MAX_ALONG_ROUTE_RESULTS,
    );

    const cacheKey = this.buildCacheKey({ alongRoute: dto }, userId);

    try {
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        this.logger.debug(`Cache hit for ${cacheKey}`);
        return cached;
      }
    } catch (cacheError: unknown) {
      const message =
        cacheError instanceof Error ? cacheError.message : String(cacheError);
      this.logger.warn(`Cache GET falhou: ${message}`);
    }

    const { points, routeSource, warnings } =
      await this.resolveAlongRouteGeometry(dto);

    if (points.length < 2) {
      throw new BadRequestException(
        'Não foi possível determinar o traçado da rota.',
      );
    }

    const bbox = this.bboxOf(points);
    const center = {
      lat: (bbox[1] + bbox[3]) / 2,
      lon: (bbox[0] + bbox[2]) / 2,
    };
    const maxDistanceToCenter = Math.max(
      ...points.map((point) => haversineMeters(center, point)),
    );
    const searchRadiusM = Math.min(
      5000,
      Math.ceil(maxDistanceToCenter + radiusM),
    );

    const validCategories = (dto.categories ?? []).filter(
      (category): category is PoiCategory =>
        (['cafe', 'restaurant', 'viewpoint', 'park'] as string[]).includes(
          category,
        ),
    );

    const nearby = await this.findNearby({
      lat: center.lat,
      lon: center.lon,
      radius_m: searchRadiusM,
      categories: validCategories,
      limit: MAX_ALONG_ROUTE_RESULTS,
    });

    const pois = nearby.pois
      .map((poi) => ({
        ...poi,
        routeDistanceM:
          Math.round(this.minDistanceToRoute(poi.point, points) * 10) / 10,
      }))
      .filter((poi) => poi.routeDistanceM <= radiusM)
      .sort((a, b) => a.routeDistanceM - b.routeDistanceM)
      .slice(0, maxResults);

    const result = {
      success: true,
      message: 'POIs ao longo da rota carregados com sucesso.',
      data: {
        route: {
          type: 'LineString',
          coordinates: points.map((point) => [point.lon, point.lat]),
        },
        pois: {
          type: 'FeatureCollection',
          features: pois.map((poi) => ({
            type: 'Feature',
            id: poi.id,
            geometry: {
              type: 'Point',
              coordinates: [poi.point.lon, poi.point.lat],
            },
            properties: {
              name: poi.name,
              category: poi.category,
              distance_m: poi.routeDistanceM,
              image_url: poi.imageUrl,
              tags: poi.tags,
            },
          })),
          meta: { count: pois.length },
        },
        meta: {
          route_source: routeSource,
          pois_source: nearby.meta.source,
          bbox,
          route_length_m: Math.round(this.routeLengthMeters(points)),
          poi_count: pois.length,
          warnings: [...warnings, ...nearby.meta.warnings],
          elapsed_ms: Date.now() - startedAt,
        },
      },
    };

    try {
      await this.cache.set(cacheKey, result, 60_000);
    } catch (cacheError: unknown) {
      const message =
        cacheError instanceof Error ? cacheError.message : String(cacheError);
      this.logger.warn(`Cache SET falhou: ${message}`);
    }

    return result;
  }

  /** Usa o traçado enviado ou pede a rota ao backend de IA (fallback: linha reta). */
  private async resolveAlongRouteGeometry(dto: PoisAlongRouteDto): Promise<{
    points: Array<{ lat: number; lon: number }>;
    routeSource: string;
    warnings: string[];
  }> {
    const coordinates = dto.route?.coordinates;
    if (Array.isArray(coordinates) && coordinates.length >= 2) {
      return {
        points: coordinates
          .filter(
            (coordinate) => Array.isArray(coordinate) && coordinate.length >= 2,
          )
          .map(([lon, lat]) => ({ lat: Number(lat), lon: Number(lon) })),
        routeSource: 'input',
        warnings: [],
      };
    }

    if (dto.start && dto.end) {
      try {
        const response = await firstValueFrom(
          this.httpService.post(
            `${this.baseUrl}/api/v1/routes`,
            {
              start: dto.start,
              end: dto.end,
              profile: dto.profile ?? 'bike',
            },
            { timeout: this.timeoutMs, headers: this.headers },
          ),
        );

        const aiCoordinates = (
          response.data as { geometry?: { coordinates?: number[][] } }
        )?.geometry?.coordinates;

        if (Array.isArray(aiCoordinates) && aiCoordinates.length >= 2) {
          return {
            points: aiCoordinates.map(([lon, lat]) => ({
              lat: Number(lat),
              lon: Number(lon),
            })),
            routeSource:
              (response.data as { properties?: { source?: string } })
                ?.properties?.source ?? 'rota-ia',
            warnings:
              (response.data as { properties?: { warnings?: string[] } })
                ?.properties?.warnings ?? [],
          };
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Rota da IA indisponível: ${message}`);
      }
    }

    return {
      points: dto.start && dto.end ? [dto.start, dto.end] : [],
      routeSource: 'straight_line',
      warnings: [
        'Não foi possível calcular a rota; usando linha reta entre os pontos.',
      ],
    };
  }

  private bboxOf(
    points: Array<{ lat: number; lon: number }>,
  ): [number, number, number, number] {
    const lats = points.map((point) => point.lat);
    const lons = points.map((point) => point.lon);
    return [
      Math.min(...lons),
      Math.min(...lats),
      Math.max(...lons),
      Math.max(...lats),
    ];
  }

  private routeLengthMeters(
    points: Array<{ lat: number; lon: number }>,
  ): number {
    let total = 0;
    for (let index = 1; index < points.length; index += 1) {
      total += haversineMeters(points[index - 1], points[index]);
    }
    return total;
  }

  /** Menor distância de um ponto até os vértices do traçado (suficientemente denso). */
  private minDistanceToRoute(
    point: { lat: number; lon: number },
    route: Array<{ lat: number; lon: number }>,
  ): number {
    let min = Number.POSITIVE_INFINITY;
    for (const vertex of route) {
      const distance = haversineMeters(point, vertex);
      if (distance < min) min = distance;
    }
    return Number.isFinite(min) ? min : 0;
  }

  /** Backend Rotas IA (`GET /api/v1/pois`, com categorias e paginação). */
  private async searchAiPois(params: {
    lat: number;
    lon: number;
    radiusM: number;
    categories: PoiCategory[];
    limit: number;
  }): Promise<RoutePoi[]> {
    const response = await firstValueFrom(
      this.httpService.get<RotaIaPoiCollection>(`${this.baseUrl}/api/v1/pois`, {
        timeout: this.poiAiTimeoutMs,
        headers: this.headers,
        params: {
          lat: params.lat,
          lon: params.lon,
          radius_m: Math.round(params.radiusM),
          limit: params.limit,
          ...(params.categories.length > 0
            ? { categories: params.categories.join(',') }
            : {}),
        },
      }),
    );

    const center = { lat: params.lat, lon: params.lon };
    const requested = new Set<string>(params.categories);
    const pois: RoutePoi[] = [];

    for (const feature of response.data?.features ?? []) {
      const coordinates = feature.geometry?.coordinates;
      if (!coordinates || coordinates.length < 2) continue;

      const point = { lat: coordinates[1], lon: coordinates[0] };
      const tags = feature.properties?.tags ?? {};
      const category = feature.properties?.category ?? categoryFromTags(tags);

      if (requested.size > 0 && !requested.has(category)) continue;

      pois.push({
        id: String(feature.id ?? `${point.lat},${point.lon}`),
        name:
          feature.properties?.name ?? poiNameFromTags(tags, String(category)),
        category,
        point,
        distanceM:
          typeof feature.properties?.distance_m === 'number'
            ? feature.properties.distance_m
            : Math.round(haversineMeters(center, point) * 10) / 10,
        address: null,
        imageUrl: feature.properties?.image_url ?? pickDirectImageUrl(tags),
        imageSource: this.normalizeAiImageSource(
          feature.properties?.image_source,
        ),
        tags,
        source: 'rota-ia',
      });
    }

    return dedupePois(pois)
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, params.limit);
  }

  /** Último recurso: base local com POIs reais do OSM (cache offline). */
  private searchFallbackPois(params: {
    lat: number;
    lon: number;
    radiusM: number;
    categories: PoiCategory[];
    limit: number;
  }): RoutePoi[] {
    const center = { lat: params.lat, lon: params.lon };
    const requested = new Set<string>(params.categories);

    const mapped: RoutePoi[] = FALLBACK_POIS.filter(
      (poi) => requested.size === 0 || requested.has(poi.category),
    )
      .map((poi) => {
        const imageUrl = pickDirectImageUrl(poi.tags);

        return {
          id: poi.id,
          name: poi.name,
          category: poi.category,
          point: poi.point,
          distanceM: Math.round(haversineMeters(center, poi.point) * 10) / 10,
          address: poi.address,
          imageUrl,
          imageSource: imageUrl ? ('osm' as const) : null,
          tags: poi.tags,
          source: 'overpass' as const,
        };
      })
      .sort((a, b) => a.distanceM - b.distanceM);

    const insideRadius = mapped.filter(
      (poi) => poi.distanceM <= params.radiusM,
    );

    // Fora do raio não é "por perto": melhor vazio do que um lugar distante.
    return insideRadius.slice(0, params.limit);
  }

  /**
   * Completa as fotos dos primeiros POIs: foto exata (OSM/Wikipédia/Wikidata/
   * Commons) e, se não houver, um verbete próximo - marcado como
   * `wikipedia_nearby` para o app não fingir que é o lugar exato.
   */
  private async enrichPhotos(
    pois: RoutePoi[],
    max = MAX_PHOTO_LOOKUPS,
  ): Promise<RoutePoi[]> {
    const queue = pois.slice(0, max).filter((poi) => !poi.imageUrl);
    let nearbyBudget = MAX_NEARBY_LOOKUPS;

    let index = 0;
    const workers = Array.from(
      { length: Math.min(PHOTO_CONCURRENCY, queue.length) },
      async () => {
        while (index < queue.length) {
          const poi = queue[index];
          index += 1;

          const exact = await this.poiPhotoService
            .resolve(poi.tags)
            .catch(() => null);

          if (exact) {
            poi.imageUrl = exact.url;
            poi.imageSource = exact.source;
            continue;
          }

          if (nearbyBudget <= 0) continue;
          nearbyBudget -= 1;

          const nearby = await this.poiPhotoService
            .resolveNearby(poi.point)
            .catch(() => null);

          if (nearby) {
            poi.imageUrl = nearby;
            poi.imageSource = 'wikipedia_nearby';
          }
        }
      },
    );

    await Promise.all(workers);
    return pois;
  }

  private normalizeAiImageSource(value?: string | null): PoiImageSource | null {
    switch ((value ?? '').toLowerCase()) {
      case 'osm':
        return 'osm';
      case 'wikipedia':
        return 'wikipedia';
      case 'wikidata':
        return 'wikidata';
      case 'commons':
        return 'commons';
      case 'wikipedia_nearby':
        return 'wikipedia_nearby';
      case 'landmark_nearby':
        return 'landmark_nearby';
      default:
        return null;
    }
  }

  private buildCacheKey(payload: unknown, userId?: string): string {
    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')
      .slice(0, 16);

    return `route-pois:v3:${userId || 'anon'}:${hash}`;
  }
}
