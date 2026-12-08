import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import type { PoiImageSource } from '../poi.types';
import {
  commonsFilePath,
  normalizePhotoUrl,
  pickDirectImageUrl,
} from '../utils/poi.util';

interface WikipediaResponse {
  query?: {
    pages?: Record<string, { title?: string; thumbnail?: { source?: string } }>;
  };
}

interface WikidataResponse {
  claims?: {
    P18?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
  };
}

interface CommonsResponse {
  query?: {
    pages?: Record<
      string,
      { imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }
    >;
  };
}

export interface ResolvedPoiImage {
  url: string;
  source: PoiImageSource;
}

const NEARBY_RADIUS_M = 400;

/**
 * Resolve uma foto real do lugar a partir das tags do OSM.
 *
 * Ordem: URL direta (`image`, `wikimedia_commons=File:`) → artigo da
 * Wikipédia (`wikipedia`) → entidade do Wikidata (`wikidata`) → categoria do
 * Commons (`wikimedia_commons=Category:`). Qualquer falha externa retorna
 * `null` e nunca derruba a busca de POIs.
 */
@Injectable()
export class PoiPhotoService {
  private readonly logger = new Logger(PoiPhotoService.name);
  private readonly cache = new Map<string, ResolvedPoiImage | null>();
  private readonly inFlight = new Map<
    string,
    Promise<ResolvedPoiImage | null>
  >();
  private readonly nearbyCache = new Map<string, string | null>();
  private readonly nearbyInFlight = new Map<string, Promise<string | null>>();

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  private get timeoutMs(): number {
    return (
      Number(this.configService.get<string>('ROUTE_POI_PHOTO_TIMEOUT_MS')) ||
      4000
    );
  }

  private get headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      // Política da Wikimedia: UA identificável com contato.
      'User-Agent': 'ROTA-TCC/1.0 (route planner; contact: dev@rota.app)',
    };
  }

  /** Repete uma vez em 429/5xx respeitando (até 1,5s de) Retry-After. */
  private async withRetry<T>(
    factory: () => Promise<T>,
    retries = 1,
  ): Promise<T> {
    try {
      return await factory();
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; headers?: Record<string, string> };
      };
      const status = err?.response?.status ?? 0;

      if (retries > 0 && (status === 429 || status >= 500)) {
        const retryAfter = Number(err?.response?.headers?.['retry-after']);
        const delayMs = Math.min(
          1500,
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : 400,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        return this.withRetry(factory, retries - 1);
      }

      throw error;
    }
  }

  /**
   * Imagens que representam o lugar de verdade - descarta logo, ícone, mapa,
   * planta, brasão ou bandeira que aparecem como imagem principal de alguns
   * artigos/categorias.
   */
  private isPlacePhoto(url: string): boolean {
    const decoded = decodeURIComponent(url);
    return !/(?:^|[/_\-. ])(logo|icon|icone|ícone|map|mapa|planta|brasao|brasão|coat[ _-]?of[ _-]?arms|flag|bandeira)(?:[/_\-. ]|$)/i.test(
      decoded,
    );
  }

  /** Foto exata do lugar a partir das tags do OSM. */
  async resolve(
    tags: Record<string, string>,
  ): Promise<ResolvedPoiImage | null> {
    if (!tags) return null;

    const direct = pickDirectImageUrl(tags);
    if (direct) return { url: direct, source: 'osm' };

    const category = tags.wikimedia_commons?.startsWith('Category:')
      ? tags.wikimedia_commons
      : undefined;

    if (!tags.wikipedia && !tags.wikidata && !category) return null;

    const key = JSON.stringify({
      wikipedia: tags.wikipedia,
      wikidata: tags.wikidata,
      category,
    });

    if (this.cache.has(key)) return this.cache.get(key) ?? null;

    const running = this.inFlight.get(key);
    if (running) return running;

    const promise = this.withRetry(() => this.fetchPhoto(tags))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.debug(`Foto do POI indisponível: ${message}`);
        return undefined; // erro não entra no cache
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise as Promise<ResolvedPoiImage | null>);
    const result = await promise;
    const normalized = result
      ? { ...result, url: normalizePhotoUrl(result.url) }
      : null;
    if (result !== undefined) this.cache.set(key, normalized);
    return normalized;
  }

  /**
   * Foto de um verbete próximo da Wikipédia (não é o lugar exato).
   * Usada só quando não existe foto ligada ao próprio POI.
   */
  async resolveNearby(point: {
    lat: number;
    lon: number;
  }): Promise<string | null> {
    const key = `${point.lat.toFixed(4)},${point.lon.toFixed(4)}`;
    if (this.nearbyCache.has(key)) return this.nearbyCache.get(key) ?? null;

    const running = this.nearbyInFlight.get(key);
    if (running) return running;

    const promise = this.withRetry(() => this.fetchNearby(point))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.debug(`Foto dos arredores indisponível: ${message}`);
        return undefined; // erro não entra no cache
      })
      .finally(() => {
        this.nearbyInFlight.delete(key);
      });

    this.nearbyInFlight.set(key, promise as Promise<string | null>);
    const result = await promise;
    const normalized = result ? normalizePhotoUrl(result) : null;
    if (result !== undefined) this.nearbyCache.set(key, normalized);
    return normalized;
  }

  private async fetchPhoto(
    tags: Record<string, string>,
  ): Promise<ResolvedPoiImage | null> {
    if (tags.wikipedia) {
      const url = await this.fromWikipedia(tags.wikipedia);
      if (url) return { url, source: 'wikipedia' };
    }

    if (tags.wikidata) {
      const url = await this.fromWikidata(tags.wikidata);
      if (url) return { url, source: 'wikidata' };
    }

    if (tags.wikimedia_commons?.startsWith('Category:')) {
      const url = await this.fromCommonsCategory(tags.wikimedia_commons);
      if (url) return { url, source: 'commons' };
    }

    return null;
  }

  private async fetchNearby(point: {
    lat: number;
    lon: number;
  }): Promise<string | null> {
    const response = await firstValueFrom(
      this.httpService.get<WikipediaResponse>(
        'https://pt.wikipedia.org/w/api.php',
        {
          timeout: this.timeoutMs,
          headers: this.headers,
          params: {
            action: 'query',
            generator: 'geosearch',
            ggscoord: `${point.lat}|${point.lon}`,
            ggsradius: NEARBY_RADIUS_M,
            ggslimit: 5,
            prop: 'pageimages',
            pithumbsize: 480,
            format: 'json',
          },
        },
      ),
    );

    const pages = Object.values(response.data?.query?.pages ?? {});
    for (const page of pages) {
      const source = page.thumbnail?.source;
      if (source && this.isPlacePhoto(source)) return source;
    }

    return null;
  }

  private async fromWikipedia(value: string): Promise<string | null> {
    const separator = value.indexOf(':');
    const maybeLang = separator > 0 ? value.slice(0, separator) : '';
    const lang = /^[a-z]{2,3}$/i.test(maybeLang) ? maybeLang : 'pt';
    const title = maybeLang === lang ? value.slice(separator + 1) : value;

    const response = await firstValueFrom(
      this.httpService.get<WikipediaResponse>(
        `https://${lang}.wikipedia.org/w/api.php`,
        {
          timeout: this.timeoutMs,
          headers: this.headers,
          params: {
            action: 'query',
            titles: title,
            prop: 'pageimages',
            pithumbsize: 480,
            redirects: 1,
            format: 'json',
          },
        },
      ),
    );

    const pages = Object.values(response.data?.query?.pages ?? {});
    const thumbnail = pages
      .map((page) => page.thumbnail?.source)
      .find(
        (source): source is string => !!source && this.isPlacePhoto(source),
      );

    return thumbnail ?? null;
  }

  private async fromWikidata(qid: string): Promise<string | null> {
    if (!/^Q\d+$/.test(qid)) return null;

    const response = await firstValueFrom(
      this.httpService.get<WikidataResponse>(
        'https://www.wikidata.org/w/api.php',
        {
          timeout: this.timeoutMs,
          headers: this.headers,
          params: {
            action: 'wbgetclaims',
            entity: qid,
            property: 'P18',
            format: 'json',
          },
        },
      ),
    );

    const file = response.data?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!file) return null;

    const url = commonsFilePath(file);

    return this.isPlacePhoto(url) ? url : null;
  }

  private async fromCommonsCategory(category: string): Promise<string | null> {
    const response = await firstValueFrom(
      this.httpService.get<CommonsResponse>(
        'https://commons.wikimedia.org/w/api.php',
        {
          timeout: this.timeoutMs,
          headers: this.headers,
          params: {
            action: 'query',
            generator: 'categorymembers',
            gcmtitle: category,
            gcmtype: 'file',
            gcmlimit: 5,
            prop: 'imageinfo',
            iiprop: 'url|mime',
            iiurlwidth: 480,
            format: 'json',
          },
        },
      ),
    );

    const pages = Object.values(response.data?.query?.pages ?? {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (info.mime && !/^image\/(jpeg|png|webp)/i.test(info.mime)) continue;
      const url = info.thumburl || info.url;
      if (url && this.isPlacePhoto(url)) return url;
    }

    return null;
  }
}
