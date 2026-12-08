import { BadRequestException, Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { getUploadsDirectory } from '../../common/storage/uploads.storage';

export interface UploadedPostImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export const MAX_POST_IMAGES = 4;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const VIDEO_EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const EXTENSIONS: Record<string, string> = {
  ...IMAGE_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
};

@Injectable()
export class PostImagesService {
  /**
   * Salva as mídias enviadas em uploads/posts e devolve as URLs públicas.
   * O nome é gerado no servidor para evitar path traversal. Todas as mídias
   * são validadas antes de qualquer gravação em disco.
   */
  upload(files: UploadedPostImage[]) {
    if (!files?.length) {
      throw new BadRequestException('Nenhuma imagem foi enviada');
    }

    if (files.length > MAX_POST_IMAGES) {
      throw new BadRequestException(
        `Envie no máximo ${MAX_POST_IMAGES} imagens por publicação`,
      );
    }

    const extensions = files.map((file) => {
      const extension = EXTENSIONS[file.mimetype];
      if (!extension) {
        throw new BadRequestException(
          'Formato inválido. Use JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM.',
        );
      }

      const isVideo = Boolean(VIDEO_EXTENSIONS[file.mimetype]);
      const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.size > maxBytes) {
        throw new BadRequestException(
          isVideo
            ? 'Cada vídeo deve ter no máximo 30 MB'
            : 'Cada imagem deve ter no máximo 5 MB',
        );
      }

      return extension;
    });

    const directory = getUploadsDirectory('posts');
    mkdirSync(directory, { recursive: true });

    const urls = files.map((file, index) => {
      const filename = `${randomUUID()}.${extensions[index]}`;
      writeFileSync(join(directory, filename), file.buffer);
      return `/uploads/posts/${filename}`;
    });

    return { urls };
  }
}
