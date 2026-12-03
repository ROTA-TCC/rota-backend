import { BadRequestException, Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { getUploadsDirectory } from '../../common/storage/uploads.storage';
import { ProfileRepository } from '../repositories/profile.repository';

export interface UploadedAvatar {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

@Injectable()
export class AvatarService {
  constructor(private readonly repository: ProfileRepository) {}

  /**
   * Salva o arquivo enviado pelo botão de câmera e atualiza o perfil.
   * O nome é gerado no servidor para evitar path traversal.
   */
  async upload(userId: string, file: UploadedAvatar) {
    if (!file?.buffer) {
      throw new BadRequestException('Nenhuma imagem foi enviada');
    }

    const extension = EXTENSIONS[file.mimetype];
    if (!extension) {
      throw new BadRequestException(
        'Formato inválido. Use JPG, PNG, WEBP ou GIF.',
      );
    }

    if (file.size > MAX_AVATAR_BYTES) {
      throw new BadRequestException('A imagem deve ter no máximo 5 MB');
    }

    const directory = getUploadsDirectory('avatars');
    mkdirSync(directory, { recursive: true });

    const filename = `${randomUUID()}.${extension}`;
    writeFileSync(join(directory, filename), file.buffer);

    const avatarUrl = `/uploads/avatars/${filename}`;
    await this.repository.update(userId, { avatarUrl });

    return { avatarUrl };
  }
}
