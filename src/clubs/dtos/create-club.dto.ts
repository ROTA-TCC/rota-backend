import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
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

  @IsOptional()
  @IsString()
  @MaxLength(120)
  challengeTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  challengeDescription?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(1000000)
  challengeTargetKm?: number;

  @IsOptional()
  @IsDateString()
  challengeStartsAt?: string;

  @IsOptional()
  @IsDateString()
  challengeEndsAt?: string;
}
