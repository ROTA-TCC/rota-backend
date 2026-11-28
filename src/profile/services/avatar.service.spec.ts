import { BadRequestException } from '@nestjs/common';
import { writeFileSync } from 'node:fs';
import { AvatarService } from './avatar.service';

jest.mock('node:fs', () => ({
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

describe('AvatarService', () => {
  let repository: any;
  let service: AvatarService;

  beforeEach(() => {
    jest.clearAllMocks();
    repository = { update: jest.fn().mockResolvedValue({}) };
    service = new AvatarService(repository);
  });

  it('salva a imagem e atualiza o avatarUrl do perfil', async () => {
    const result = await service.upload('user-1', {
      buffer: Buffer.from('imagem'),
      mimetype: 'image/png',
      size: 6,
    });

    expect(result.avatarUrl).toMatch(/^\/uploads\/avatars\/[a-f0-9-]+\.png$/);
    expect(writeFileSync).toHaveBeenCalledWith(
      expect.stringContaining(result.avatarUrl.replace('/uploads/', '')),
      expect.any(Buffer),
    );
    expect(repository.update).toHaveBeenCalledWith('user-1', {
      avatarUrl: result.avatarUrl,
    });
  });

  it('rejeita formatos que não são imagem', async () => {
    await expect(
      service.upload('user-1', {
        buffer: Buffer.from('x'),
        mimetype: 'application/pdf',
        size: 1,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('rejeita arquivos acima de 5 MB', async () => {
    await expect(
      service.upload('user-1', {
        buffer: Buffer.from('x'),
        mimetype: 'image/png',
        size: 6 * 1024 * 1024,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(writeFileSync).not.toHaveBeenCalled();
  });
});
