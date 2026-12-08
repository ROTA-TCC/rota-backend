import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateStoryDto {
  @IsString()
  @MaxLength(2048)
  @Matches(/^(https?:\/\/|\/uploads\/)/i, {
    message: 'imageUrl deve ser uma URL de mídia válida',
  })
  imageUrl: string;

  @IsOptional()
  @IsString()
  @IsIn(['IMAGE', 'VIDEO'])
  mediaType?: 'IMAGE' | 'VIDEO';

  @IsOptional()
  @IsString()
  @MaxLength(220)
  caption?: string;
}
