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

import type { PoiCategory, RoutePoi } from '../poi.types';
import {
  CATEGORY_OVERPASS_QUERIES,
  addressFromTags,
  categoryFromTags,
  dedupePois,
  haversineMeters,
  pickDirectImageUrl,
  poiNameFromTags,
} from '../utils/poi.util';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

export interface OverpassSearchParams {
  lat: number;
  lon: number;
  radiusM: number;
  categories: PoiCategory[];
  limit: number;
}

const DEFAULT_HOSTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const CACHE_TTL_MS = 10 * 60_000;
const MAX_ELEMENTS = 400;

/**
 * Busca pontos de interesse reais no OpenStreetMap via Overpass API.
 *
 * Usa vários espelhos públicos (o Overpass gratuito cai com frequência),
 * deduplica resultados, ordena por distância e guarda em cache.
 */
@Injectable()
export class OverpassPoiService {
  private readonly logger = new Logger(OverpassPoiService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  private get hosts(): string[] {
    const configured = this.configService.get<string>(
      'ROUTE_POI_OVERPASS_URLS',
    );
    const hosts = (configured ?? DEFAULT_HOSTS.join(','))
      .split(',')
      .map((url) => url.trim())
      .filter(Boolean);

    return hosts.length > 0 ? hosts : DEFAULT_HOSTS;
  }

  private get timeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROUTE_POI_TIMEOUT_MS')) || 8000
    );
  }

  private retryAfter = 0;

  async search(params: OverpassSearchParams): Promise<RoutePoi[]> {
    const cacheKey = this.buildCacheKey(params);
    const cached = await this.readCache(cacheKey);
    if (cached) return cached;

    if (Date.now() < this.retryAfter) {
      throw new ServiceUnavailableException(
        'OpenStreetMap temporariamente indisponível.',
      );
    }

    const query = this.buildQuery(params);
    let lastError: Error | null = null;

    for (const host of this.hosts) {
      try {
        const elements = await this.fetchFromHost(host, query);
        if (elements.length === 0) {
          // Um host "vazio" pode ser um problema momentâneo do Overpass;
          // tenta o próximo antes de assumir que não há POIs na região.
          continue;
        }

        const pois = this.normalize(elements, params);
        await this.writeCache(cacheKey, pois);
        return pois;
      } catch (error: unknown) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `Overpass indisponível em ${host}: ${lastError.message}`,
        );
      }
    }

    if (lastError) {
      // Evita repetir a espera longa em cada toque por 60s.
      this.retryAfter = Date.now() + 60_000;
      throw new ServiceUnavailableException(
        'Não foi possível consultar os pontos de interesse no OpenStreetMap.',
      );
    }

    // Todos os hosts responderam sem POIs (região realmente vazia).
    await this.writeCache(cacheKey, []);
    return [];
  }

  private buildQuery(params: OverpassSearchParams): string {
    const categories =
      params.categories.length > 0
        ? params.categories
        : (Object.keys(CATEGORY_OVERPASS_QUERIES) as PoiCategory[]);

    const around = `(around:${Math.round(params.radiusM)},${params.lat},${params.lon})`;
    const clauses = categories
      .flatMap((category) => CATEGORY_OVERPASS_QUERIES[category] ?? [])
      .map((clause) => `${clause}${around};`)
      .join('\n  ');

    return `[out:json][timeout:25];\n(\n  ${clauses}\n);\nout center tags ${MAX_ELEMENTS};`;
  }

  private async fetchFromHost(
    host: string,
    query: string,
  ): Promise<OverpassElement[]> {
    const body = new URLSearchParams({ data: query });

    const response = await firstValueFrom(
      this.httpService.post<OverpassResponse>(host, body.toString(), {
        timeout: this.timeoutMs,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'ROTA-TCC/1.0 (route planner)',
        },
      }),
    );

    const elements = response.data?.elements;
    if (!Array.isArray(elements)) {
      throw new Error('resposta do Overpass sem lista de elementos');
    }

    return elements;
  }

  private normalize(
    elements: OverpassElement[],
    params: OverpassSearchParams,
  ): RoutePoi[] {
    const center = { lat: params.lat, lon: params.lon };
    const requested = new Set<string>(params.categories);

    const pois: RoutePoi[] = [];

    for (const element of elements) {
      const tags = element.tags ?? {};
      const lat = element.lat ?? element.center?.lat;
      const lon = element.lon ?? element.center?.lon;

      if (typeof lat !== 'number' || typeof lon !== 'number') continue;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const category = categoryFromTags(tags);
      if (requested.size > 0 && !requested.has(category)) continue;

      const point = { lat, lon };
      const imageUrl = pickDirectImageUrl(tags);

      pois.push({
        id: `${element.type}/${element.id}`,
        name: poiNameFromTags(tags, category),
        category,
        point,
        distanceM: Math.round(haversineMeters(center, point) * 10) / 10,
        address: addressFromTags(tags),
        imageUrl,
        imageSource: imageUrl ? 'osm' : null,
        tags,
        source: 'overpass',
      });
    }

    return dedupePois(pois)
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, params.limit);
  }

  private buildCacheKey(params: OverpassSearchParams): string {
    const hash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          lat: Number(params.lat.toFixed(4)),
          lon: Number(params.lon.toFixed(4)),
          radius: Math.round(params.radiusM),
          categories: [...params.categories].sort(),
        }),
      )
      .digest('hex')
      .slice(0, 20);

    return `route-pois:overpass:v3:${hash}`;
  }

  private async readCache(key: string): Promise<RoutePoi[] | null> {
    try {
      const cached = await this.cache.get<RoutePoi[]>(key);
      return cached ?? null;
    } catch {
      return null;
    }
  }

  private async writeCache(key: string, value: RoutePoi[]): Promise<void> {
    try {
      await this.cache.set(key, value, CACHE_TTL_MS);
    } catch {
      // cache é opcional: nunca impede a resposta.
    }
  }
}
