import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateClubDto {
  @IsString()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsOptional()
  @Matches(/^https?:\/\//, { message: 'coverUrl deve ser uma URL http(s)' })
  coverUrl?: string;

  @IsOptional()
  @Matches(/^https?:\/\//, { message: 'logoUrl deve ser uma URL http(s)' })
  logoUrl?: string;
}
