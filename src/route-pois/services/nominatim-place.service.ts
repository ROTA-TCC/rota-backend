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

import type { PlaceSearchItem, PlaceSearchResult } from '../poi.types';

interface NominatimPlace {
  place_id?: number | string;
  osm_type?: string;
  osm_id?: number | string;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  type?: string;
  class?: string;
  category?: string;
}

export interface NominatimSearchParams {
  query: string;
  /** Centro do mapa: só um viés de proximidade, não restringe o resultado. */
  lat?: number;
  lon?: number;
  limit?: number;
}

const DEFAULT_URL = 'https://nominatim.openstreetmap.org';
const CACHE_TTL_MS = 24 * 60 * 60_000;
const EMPTY_CACHE_TTL_MS = 5 * 60_000;
const VIEWBOX_DEGREES = 0.6;

/**
 * Busca locais por nome/endereço no OpenStreetMap (Nominatim).
 *
 * O Nominatim pede um User-Agent identificável e no máximo uma requisição por
 * segundo, então os resultados são cacheados e requisições iguais simultâneas
 * são unidas.
 */
@Injectable()
export class NominatimPlaceService {
  private readonly logger = new Logger(NominatimPlaceService.name);
  private readonly inFlight = new Map<string, Promise<PlaceSearchResult>>();

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  private get baseUrl(): string {
    return (
      this.configService.get<string>('ROUTE_POI_NOMINATIM_URL') || DEFAULT_URL
    ).replace(/\/+$/, '');
  }

  private get timeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROUTE_POI_TIMEOUT_MS')) || 8000
    );
  }

  async search(params: NominatimSearchParams): Promise<PlaceSearchResult> {
    const query = params.query.trim();
    const limit = params.limit ?? 8;

    if (query.length < 2) {
      return {
        places: [],
        meta: {
          query,
          count: 0,
          source: 'nominatim',
          cached: false,
          elapsedMs: 0,
        },
      };
    }

    const cacheKey = this.buildCacheKey({ ...params, query, limit });
    const cached = await this.readCache(cacheKey);
    if (cached) {
      return {
        ...cached,
        meta: { ...cached.meta, cached: true, elapsedMs: 0 },
      };
    }

    const running = this.inFlight.get(cacheKey);
    if (running) return running;

    const request = this.fetchPlaces({ ...params, query, limit })
      .then(async (result) => {
        await this.writeCache(cacheKey, result);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(cacheKey);
      });

    this.inFlight.set(cacheKey, request);
    return request;
  }

  private async fetchPlaces(
    params: NominatimSearchParams & { query: string; limit: number },
  ): Promise<PlaceSearchResult> {
    const startedAt = Date.now();

    const query: Record<string, string | number> = {
      q: params.query,
      format: 'jsonv2',
      addressdetails: 1,
      limit: params.limit,
      'accept-language': 'pt-BR,pt,en',
    };

    if (params.lat != null && params.lon != null) {
      const deltaLon =
        VIEWBOX_DEGREES / Math.max(Math.cos((params.lat * Math.PI) / 180), 0.2);
      const left = params.lon - deltaLon;
      const top = params.lat + VIEWBOX_DEGREES;
      const right = params.lon + deltaLon;
      const bottom = params.lat - VIEWBOX_DEGREES;

      // bounded=0: prioriza a região sem esconder resultados de fora dela.
      query.viewbox = [left, top, right, bottom].join(',');
      query.bounded = 0;
    }

    try {
      const { data } = await firstValueFrom(
        this.httpService.get<NominatimPlace[]>(`${this.baseUrl}/search`, {
          params: query,
          timeout: this.timeoutMs,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'ROTA-TCC/1.0 (route planner)',
          },
        }),
      );

      const places = this.normalize(
        Array.isArray(data) ? data : [],
        params.limit,
      );

      return {
        places,
        meta: {
          query: params.query,
          count: places.length,
          source: 'nominatim',
          cached: false,
          elapsedMs: Date.now() - startedAt,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Busca de locais indisponível: ${message}`);
      throw new ServiceUnavailableException(
        'Não foi possível procurar locais agora. Tente novamente em instantes.',
      );
    }
  }

  private normalize(items: NominatimPlace[], limit: number): PlaceSearchItem[] {
    const seen = new Set<string>();
    const places: PlaceSearchItem[] = [];

    for (const item of items) {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const id =
        item.osm_type && item.osm_id != null
          ? `${item.osm_type}/${item.osm_id}`
          : item.place_id != null
            ? `place/${item.place_id}`
            : `${lat.toFixed(5)},${lon.toFixed(5)}`;
      if (seen.has(id)) continue;
      seen.add(id);

      const address = item.display_name?.trim() || null;
      const name =
        item.name?.trim() || address?.split(',')[0]?.trim() || 'Local sem nome';

      places.push({
        id,
        name,
        address,
        point: { lat, lon },
        category: item.type ?? item.category ?? item.class ?? null,
      });

      if (places.length >= limit) break;
    }

    return places;
  }

  private buildCacheKey(params: {
    query: string;
    lat?: number;
    lon?: number;
    limit: number;
  }): string {
    const hash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          q: params.query.toLowerCase(),
          lat: params.lat != null ? Number(params.lat.toFixed(2)) : null,
          lon: params.lon != null ? Number(params.lon.toFixed(2)) : null,
          limit: params.limit,
        }),
      )
      .digest('hex')
      .slice(0, 20);

    return `route-pois:nominatim:v1:${hash}`;
  }

  private async readCache(key: string): Promise<PlaceSearchResult | null> {
    try {
      const cached = await this.cache.get<PlaceSearchResult>(key);
      return cached ?? null;
    } catch {
      return null;
    }
  }

  private async writeCache(
    key: string,
    value: PlaceSearchResult,
  ): Promise<void> {
    try {
      await this.cache.set(
        key,
        value,
        value.places.length > 0 ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS,
      );
    } catch {
      // cache é opcional: nunca impede a resposta.
    }
  }
}
