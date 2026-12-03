import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateClubPostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  /** Corrida própria do autor; gera um card de atividade no feed do clube. */
  @IsOptional()
  @IsString()
  runId?: string;

  /** URLs das imagens e GIFs anexados; use POST /posts/images antes de publicar. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(2048, { each: true })
  @Matches(/^(https?:\/\/|\/uploads\/)/i, {
    each: true,
    message: 'imageUrls deve conter URLs de imagem válidas',
  })
  imageUrls?: string[];

  /** URLs dos vídeos anexados; use POST /posts/videos antes de publicar. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(2048, { each: true })
  @Matches(/^(https?:\/\/|\/uploads\/)/i, {
    each: true,
    message: 'videoUrls deve conter URLs de vídeo válidas',
  })
  videoUrls?: string[];
}
