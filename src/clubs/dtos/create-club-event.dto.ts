import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateClubEventDto {
  @IsString()
  @MaxLength(120)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /** Data/hora em ISO 8601; use UTC para o badge de dia/mês do frontend. */
  @IsDateString()
  startsAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  /** Ex.: "15 km / 21 km". */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  distanceLabel?: string;

  /** Duração do treino em minutos. */
  @IsOptional()
  @IsInt()
  @Min(1)
  durationMin?: number;
}
