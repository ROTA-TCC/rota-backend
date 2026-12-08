import { Injectable } from '@nestjs/common';
import { SettingsRepository } from './settings.repository';

@Injectable()
export class SettingsService {
  constructor(private readonly repo: SettingsRepository) {}

  async getAll(userId: string): Promise<{ settings: Record<string, unknown> }> {
    return { settings: await this.repo.getAll(userId) };
  }

  async getKey(
    userId: string,
    key: string,
  ): Promise<{ key: string; value: unknown; found: boolean }> {
    const settings = await this.repo.getAll(userId);
    const found = Object.prototype.hasOwnProperty.call(settings, key);
    return { key, value: found ? settings[key] : null, found };
  }

  async setKey(
    userId: string,
    key: string,
    value: unknown,
  ): Promise<{ settings: Record<string, unknown> }> {
    const settings = await this.repo.merge(userId, { [key]: value });
    return { settings };
  }

  async merge(
    userId: string,
    patch: Record<string, unknown>,
  ): Promise<{ settings: Record<string, unknown> }> {
    const settings = await this.repo.merge(userId, patch ?? {});
    return { settings };
  }

  async removeKey(
    userId: string,
    key: string,
  ): Promise<{ settings: Record<string, unknown> }> {
    const settings = await this.repo.removeKey(userId, key);
    return { settings };
  }
}
