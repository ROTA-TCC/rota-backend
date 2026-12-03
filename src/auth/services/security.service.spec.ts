import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../drizzle/schema';
import { SecurityService } from './security.service';

describe('SecurityService', () => {
  const service = new SecurityService({} as NodePgDatabase<typeof schema>);

  it('deve gerar hash e comparar senhas corretamente', async () => {
    const password = 'mySecretPassword';
    const hash = await service.hashPassword(password);

    expect(hash).toBeDefined();
    expect(hash).not.toBe(password);

    await expect(service.comparePassword(password, hash)).resolves.toBe(true);
    await expect(service.comparePassword('wrongPassword', hash)).resolves.toBe(
      false,
    );
  }, 10000);

  it('compara strings de forma segura', () => {
    expect(service.safeCompare('abc', 'abc')).toBe(true);
    expect(service.safeCompare('abc', 'abd')).toBe(false);
    expect(service.safeCompare('abc', 'abcd')).toBe(false);
  });

  it('gera tokens aleatórios com o tamanho solicitado', () => {
    expect(service.generateRandomToken(16)).toHaveLength(32);
    expect(service.generateRandomToken(16)).not.toBe(
      service.generateRandomToken(16),
    );
  });
});
