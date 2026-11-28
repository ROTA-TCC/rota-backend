import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';

export class CreateActivityDto {
  @IsDateString()
  startTime: string;

  @IsDateString()
  endTime: string;

  @IsInt()
  @Min(1)
  durationSeconds: number;

  @IsNumber()
  @Min(0)
  distanceMeters: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  calories?: number;
}

export class CreateRunActivityDto extends CreateActivityDto {}

export class CreateCyclingActivityDto extends CreateActivityDto {}
