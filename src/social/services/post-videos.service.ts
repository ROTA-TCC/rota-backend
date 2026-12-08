import { BadRequestException, Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { getUploadsDirectory } from '../../common/storage/uploads.storage';

export interface UploadedPostVideo {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export const MAX_POST_VIDEOS = 4;

export const MAX_POST_VIDEO_BYTES = 50 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-m4v': 'm4v',
};

@Injectable()
export class PostVideosService {
  /**
   * Salva os vídeos enviados em uploads/posts e devolve as URLs públicas.
   * O nome é gerado no servidor para evitar path traversal. Todos os vídeos
   * são validados antes de qualquer gravação em disco.
   */
  upload(files: UploadedPostVideo[]) {
    if (!files?.length) {
      throw new BadRequestException('Nenhum vídeo foi enviado');
    }

    if (files.length > MAX_POST_VIDEOS) {
      throw new BadRequestException(
        `Envie no máximo ${MAX_POST_VIDEOS} vídeos por publicação`,
      );
    }

    const extensions = files.map((file) => {
      const extension = EXTENSIONS[file.mimetype];
      if (!extension) {
        throw new BadRequestException(
          'Formato inválido. Use MP4, MOV, WEBM ou M4V.',
        );
      }

      if (file.size > MAX_POST_VIDEO_BYTES) {
        throw new BadRequestException('Cada vídeo deve ter no máximo 50 MB');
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
