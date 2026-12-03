import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  @IsOptional()
  @IsString()
  runId?: string;

  /** Substitui a lista de imagens e GIFs da publicação. */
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

  /** Substitui a lista de vídeos da publicação. */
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
