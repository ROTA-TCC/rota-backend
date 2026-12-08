import { Allow, IsNotEmpty, IsObject, IsString, Matches } from 'class-validator';

/** Chave estável de configuração; ex.: `units.system`, `audio.frequency`, `privacy.hideStartEnd`. */
export const SETTING_KEY_PATTERN = /^[a-zA-Z0-9._-]+$/;

export class SetSettingDto {
  @IsNotEmpty()
  @IsString()
  @Matches(SETTING_KEY_PATTERN, { message: 'Chave de configuração inválida' })
  key!: string;

  /** Valor JSON arbitrário (string, number, boolean, object, array ou null). */
  @Allow()
  value!: unknown;
}

export class MergeSettingsDto {
  /** Mapa chave→valor a mesclar no objeto de configurações do usuário. */
  @IsObject()
  settings!: Record<string, unknown>;
}
