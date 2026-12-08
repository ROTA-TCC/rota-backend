import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  /** Id de uma corrida já registrada; gera um card de atividade no feed. */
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

  @IsOptional()
  @IsIn(['public', 'friends', 'private'])
  visibility?: 'public' | 'friends' | 'private';
}
