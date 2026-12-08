import { BadRequestException } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

function makeController() {
  const service = {
    getAll: jest.fn().mockResolvedValue({ settings: { a: 1 } }),
    getKey: jest.fn().mockResolvedValue({ key: 'a', value: 1, found: true }),
    setKey: jest.fn().mockResolvedValue({ settings: { a: 2 } }),
    merge: jest.fn().mockResolvedValue({ settings: { a: 1, b: 2 } }),
    removeKey: jest.fn().mockResolvedValue({ settings: {} }),
  } as unknown as SettingsService;
  return { controller: new SettingsController(service), service };
}

describe('SettingsController', () => {
  const userId = 'u1';

  it('GET /settings retorna tudo', async () => {
    const { controller, service } = makeController();
    await expect(controller.getAll(userId)).resolves.toEqual({ settings: { a: 1 } });
    expect(service.getAll).toHaveBeenCalledWith(userId);
  });

  it('GET /settings/:key valida chave', async () => {
    const { controller, service } = makeController();
    await expect(controller.getKey(userId, 'a')).resolves.toEqual({ key: 'a', value: 1, found: true });
    expect(service.getKey).toHaveBeenCalledWith(userId, 'a');
    await expect(controller.getKey(userId, 'bad key!')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PUT /settings/:key define valor e rejeita chave divergente', async () => {
    const { controller, service } = makeController();
    await controller.setKey(userId, 'a', { key: 'a', value: 2 });
    expect(service.setKey).toHaveBeenCalledWith(userId, 'a', 2);
    await expect(controller.setKey(userId, 'a', { key: 'other', value: 2 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('PATCH /settings mescla', async () => {
    const { controller, service } = makeController();
    await controller.merge(userId, { settings: { b: 2 } });
    expect(service.merge).toHaveBeenCalledWith(userId, { b: 2 });
  });

  it('DELETE /settings/:key remove', async () => {
    const { controller, service } = makeController();
    await controller.removeKey(userId, 'a');
    expect(service.removeKey).toHaveBeenCalledWith(userId, 'a');
  });
});
