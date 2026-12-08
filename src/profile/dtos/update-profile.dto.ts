import {
  IsOptional,
  IsNumber,
  IsString,
  ValidateNested,
  Matches,
  MaxLength,
  MinLength,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import type {
  UpdateProfileDto as UpdateProfileInterface,
  HideoutZoneDto as HideoutZoneInterface,
} from '@ROTA-TCC/types';
import { profileGenderEnum } from '../../drizzle/schema';

export class MapaOcultacaoDto implements HideoutZoneInterface {
  @IsNumber()
  latitude: number;

  @IsNumber()
  longitude: number;

  @IsNumber()
  radiusMetres: number;
}

export class UpdateProfileDto implements UpdateProfileInterface {
  @IsOptional()
  @IsNumber()
  peso?: number;

  @IsOptional()
  @IsNumber()
  altura?: number;

  @IsOptional()
  @IsNumber()
  idade?: number;

  /** Género declarado; usado nos filtros do ranking e no perfil. */
  @IsOptional()
  @IsIn(profileGenderEnum.enumValues)
  genero?: (typeof profileGenderEnum.enumValues)[number];

  @IsOptional()
  @IsString()
  nivelDificuldade?: string;

  /** Foto de perfil: URL http(s), data URL de imagem ou arquivo enviado via POST /profile/avatar. */
  @IsOptional()
  @IsString()
  @Matches(/^(https?:\/\/|data:image\/|\/uploads\/)/, {
    message: 'avatarUrl deve ser uma URL de imagem válida',
  })
  avatarUrl?: string;

  @IsOptional()
  @IsString()
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[0-9+()\-\s]+$/, {
    message: 'Número de telefone inválido',
  })
  phone?: string;

  /** Nome de usuário (@alias), único na plataforma. */
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9_.-]+$/, {
    message: 'Nome de usuário deve conter apenas letras, números, _, . ou -',
  })
  alias?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MapaOcultacaoDto)
  mapaOcultacao?: MapaOcultacaoDto;
}
