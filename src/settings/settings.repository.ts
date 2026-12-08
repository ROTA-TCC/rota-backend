import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../drizzle/drizzle.module';
import * as schema from '../drizzle/schema';
import { userSettings } from '../drizzle/schema';

type Db = NodePgDatabase<typeof schema>;

@Injectable()
export class SettingsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Mapa chave→valor completo do usuário (`{}` se não houver linha). */
  async getAll(userId: string): Promise<Record<string, unknown>> {
    const [row] = await this.db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return (row?.settings ?? {}) as Record<string, unknown>;
  }

  /** Mescla um patch (chave→valor) por cima do que já existe, criando a linha se necessário. */
  async merge(
    userId: string,
    patch: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const serialized = JSON.stringify(patch ?? {});
    await this.db
      .insert(userSettings)
      .values({ userId, settings: patch ?? {} })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          settings: sql`${userSettings.settings} || ${serialized}::jsonb`,
          updatedAt: new Date(),
        },
      });
    return this.getAll(userId);
  }

  /** Remove uma chave. Retorna o mapa atualizado. */
  async removeKey(userId: string, key: string): Promise<Record<string, unknown>> {
    await this.db
      .update(userSettings)
      .set({
        settings: sql`COALESCE(${userSettings.settings}, '{}'::jsonb) - ${key}`,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, userId));
    return this.getAll(userId);
  }
}
