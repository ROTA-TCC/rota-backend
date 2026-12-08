import {
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';
import {
  ACTIVITY_TYPES,
  type ActivityType,
} from '../../common/activity-types';

export class CreateActivityDto {
  @IsOptional()
  @IsIn(ACTIVITY_TYPES)
  type?: ActivityType;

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
