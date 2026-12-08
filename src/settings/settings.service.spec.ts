import { SettingsService } from './settings.service';
import { SettingsRepository } from './settings.repository';

function makeService() {
  const store = new Map<string, Record<string, unknown>>();
  const repo = {
    async getAll(userId: string) {
      return { ...(store.get(userId) ?? {}) };
    },
    async merge(userId: string, patch: Record<string, unknown>) {
      const merged = { ...(store.get(userId) ?? {}), ...(patch ?? {}) };
      store.set(userId, merged);
      return { ...merged };
    },
    async removeKey(userId: string, key: string) {
      const current = { ...(store.get(userId) ?? {}) };
      delete current[key];
      store.set(userId, current);
      return { ...current };
    },
  } as unknown as SettingsRepository;
  return { service: new SettingsService(repo), store };
}

describe('SettingsService', () => {
  const userId = 'u1';

  it('retorna mapa vazio quando nada foi salvo', async () => {
    const { service } = makeService();
    await expect(service.getAll(userId)).resolves.toEqual({ settings: {} });
  });

  it('define e lê uma chave', async () => {
    const { service } = makeService();
    await service.setKey(userId, 'units.system', 'imperial');
    await expect(service.getKey(userId, 'units.system')).resolves.toEqual({
      key: 'units.system',
      value: 'imperial',
      found: true,
    });
  });

  it('getKey informa quando a chave não existe', async () => {
    const { service } = makeService();
    await expect(service.getKey(userId, 'nope')).resolves.toEqual({
      key: 'nope',
      value: null,
      found: false,
    });
  });

  it('mescla patch sem apagar chaves existentes', async () => {
    const { service } = makeService();
    await service.setKey(userId, 'a', 1);
    await service.merge(userId, { b: 2, c: 3 });
    const { settings } = await service.getAll(userId);
    expect(settings).toEqual({ a: 1, b: 2, c: 3 });
  });

  it('remove uma chave', async () => {
    const { service } = makeService();
    await service.merge(userId, { a: 1, b: 2 });
    await service.removeKey(userId, 'a');
    const { settings } = await service.getAll(userId);
    expect(settings).toEqual({ b: 2 });
  });
});
