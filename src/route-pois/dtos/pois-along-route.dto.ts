import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class LatLonDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lon: number;
}

export class RouteGeometryDto {
  @IsString()
  type: 'LineString';

  @IsArray()
  coordinates: number[][];
}

export class PoisAlongRouteDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => RouteGeometryDto)
  route?: RouteGeometryDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => LatLonDto)
  start?: LatLonDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => LatLonDto)
  end?: LatLonDto;

  @IsOptional()
  @IsEnum(['bike', 'foot', 'car'])
  profile?: 'bike' | 'foot' | 'car';

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(2000)
  radius_m?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(500)
  max_results?: number;

  @IsOptional()
  @IsBoolean()
  include_route?: boolean;
}
