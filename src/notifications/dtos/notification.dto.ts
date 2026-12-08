import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SetPauseAllDto {
  @IsBoolean()
  pauseAll!: boolean;
}

export class SetPreferenceDto {
  @IsString()
  type!: string; // tipo ou '*'

  @IsOptional()
  @IsString()
  category?: string;

  @IsIn(['in_app', 'push'])
  channel!: 'in_app' | 'push';

  @IsBoolean()
  enabled!: boolean;
}

export class UpdatePreferencesDto {
  @IsOptional()
  @IsBoolean()
  pauseAll?: boolean;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SetPreferenceDto)
  preferences?: SetPreferenceDto[];
}

export class RegisterPushTokenDto {
  @IsString()
  token!: string;

  @IsIn(['ios', 'android'])
  platform!: 'ios' | 'android';

  @IsOptional()
  @IsString()
  deviceId?: string;

  @IsOptional()
  @IsString()
  appVersion?: string;
}
