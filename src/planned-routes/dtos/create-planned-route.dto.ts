import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { RoutePointDto } from './snap-route.dto';

export class CreatePlannedRouteDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20000)
  @ValidateNested({ each: true })
  @Type(() => RoutePointDto)
  points: RoutePointDto[];

  @IsOptional()
  @IsBoolean()
  snapped?: boolean;

  @IsOptional()
  @IsIn(['google', 'osrm', 'manual', 'fallback'])
  provider?: 'google' | 'osrm' | 'manual' | 'fallback';

  @IsOptional()
  @IsNumber()
  @Min(1)
  distanceMeters?: number;
}

export class ListPlannedRoutesDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;
}
