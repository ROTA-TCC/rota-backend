import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsArray,
  IsString,
  MaxLength,
  ValidateNested,
  Min,
  IsIn,
  IsBoolean,
  ArrayMaxSize,
  Matches,
} from 'class-validator';
import { Type, Expose } from 'class-transformer';
import type {
  CreateRunDto as CreateRunInterface,
  TrackpointDto as TrackpointInterface,
} from '@ROTA-TCC/types';
import { ACTIVITY_TYPES, type ActivityType } from '../../common/activity-types';

export class TrackpointDto implements TrackpointInterface {
  @Expose({ name: 'latitude' })
  @IsNumber()
  latitude: number;

  @Expose({ name: 'longitude' })
  @IsNumber()
  longitude: number;

  @IsOptional()
  @Expose({ name: 'altitude' })
  @IsNumber()
  altitude?: number;

  @IsOptional()
  @Expose({ name: 'speed_mps' })
  @IsNumber()
  speedMps?: number;

  @Expose({ name: 'recorded_at' })
  @IsDateString()
  recordedAt: string;
}

export class CreateRunDto implements CreateRunInterface {
  /** Tipo da atividade a pé. Mantém `RUN` como padrão para clientes antigos. */
  @IsOptional()
  @IsIn(ACTIVITY_TYPES)
  type?: ActivityType;

  @Expose({ name: 'start_time' })
  @IsDateString()
  startTime: string;

  @Expose({ name: 'end_time' })
  @IsDateString()
  endTime: string;

  @Expose({ name: 'duration_seconds' })
  @IsNumber()
  @Min(1)
  durationSeconds: number;

  @Expose({ name: 'distance_meters' })
  @IsNumber()
  @Min(0)
  distanceMeters: number;

  @IsOptional()
  @Expose({ name: 'calories' })
  @IsNumber()
  @Min(0)
  calories?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  locationImageUrl?: string;

  @IsOptional()
  @Expose({ name: 'average_heart_rate' })
  @IsNumber()
  @Min(0)
  averageHeartRate?: number;

  @IsOptional()
  @Expose({ name: 'average_cadence' })
  @IsNumber()
  @Min(0)
  averageCadence?: number;

  @IsOptional()
  @Expose({ name: 'elevation_gain' })
  @IsNumber()
  @Min(0)
  elevationGain?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  muteActivity?: boolean;

  @IsOptional()
  @IsIn(['public', 'friends', 'private'])
  visibility?: 'public' | 'friends' | 'private';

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

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TrackpointDto)
  trackpoints: TrackpointDto[];
}
