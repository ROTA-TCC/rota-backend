import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';
import { OnEvent } from '@nestjs/event-emitter';
import { RANKING_POINTS_AWARDED } from '../ranking.events';

const GENERATION_KEY = 'ranking:v1:generation';
/** TTL longo: se a chave expirar a geração volta a 0 e o pior caso é o TTL do cache. */
const GENERATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_TTL_MS = 60 * 1000;

/**
 * Cache do ranking em Redis (via CacheModule global).
 *
 * - As chaves carregam a geração atual, então invalidar = incrementar a geração
 *   (sem varrer chaves).
 * - O cache é sempre opcional: qualquer falha do Redis cai para o Postgres.
 */
@Injectable()
export class RankingCacheService {
  private readonly logger = new Logger(RankingCacheService.name);

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  private get enabled(): boolean {
    return process.env.RANKING_CACHE_ENABLED !== 'false';
  }

  private get ttlMs(): number {
    const seconds = Number(process.env.RANKING_CACHE_TTL_SECONDS);
    return Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : DEFAULT_TTL_MS;
  }

  async generation(): Promise<number> {
    const value = await this.cache.get<number>(GENERATION_KEY);
    return Number(value ?? 0);
  }

  /** Invalida todo o namespace do ranking incrementando a geração. */
  async bumpGeneration(): Promise<void> {
    try {
      const current = await this.generation();
      await this.cache.set(GENERATION_KEY, current + 1, GENERATION_TTL_MS);
    } catch (error) {
      this.logger.warn(
        `Falha ao invalidar o cache do ranking: ${(error as Error)?.message}`,
      );
    }
  }

  /**
   * Cache-aside: devolve do Redis quando possível; em miss (ou erro) executa
   * `compute` e guarda o resultado. Erros de `compute` nunca são engolidos.
   */
  async wrap<T>(
    parts: (string | number | undefined | null)[],
    compute: () => Promise<T>,
    ttlMs: number = this.ttlMs,
  ): Promise<T> {
    if (!this.enabled) return compute();

    let key: string | null = null;
    try {
      const generation = await this.generation();
      key = `ranking:v1:g${generation}:${parts
        .map((part) => encodeURIComponent(String(part ?? '-')))
        .join(':')}`;
      const cached = await this.cache.get<T>(key);
      if (cached !== undefined && cached !== null) return cached;
    } catch (error) {
      this.logger.warn(
        `Cache do ranking indisponível (leitura): ${(error as Error)?.message}`,
      );
      key = null;
    }

    const value = await compute();

    if (key) {
      try {
        await this.cache.set(key, value, ttlMs);
      } catch (error) {
        this.logger.warn(
          `Cache do ranking indisponível (escrita): ${(error as Error)?.message}`,
        );
      }
    }

    return value;
  }

  @OnEvent(RANKING_POINTS_AWARDED)
  async handlePointsAwarded(): Promise<void> {
    await this.bumpGeneration();
  }
}
