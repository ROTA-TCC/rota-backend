import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Put,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserId } from '../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { SettingsService } from './settings.service';
import { MergeSettingsDto, SETTING_KEY_PATTERN, SetSettingDto } from './dto/settings.dto';

@ApiTags('Configurações')
@ApiBearerAuth()
@Controller('settings')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Todas as configurações do usuário (mapa chave→valor)' })
  async getAll(@UserId() userId: string) {
    return this.settings.getAll(userId);
  }

  @Patch()
  @ApiOperation({ summary: 'Mescla um patch de configurações (chave→valor)' })
  async merge(@UserId() userId: string, @Body() dto: MergeSettingsDto) {
    return this.settings.merge(userId, dto?.settings ?? {});
  }

  @Get(':key')
  @ApiOperation({ summary: 'Lê uma configuração por chave' })
  async getKey(@UserId() userId: string, @Param('key') key: string) {
    this.assertKey(key);
    return this.settings.getKey(userId, key);
  }

  @Put(':key')
  @ApiOperation({ summary: 'Define uma configuração por chave (valor JSON)' })
  async setKey(@UserId() userId: string, @Param('key') key: string, @Body() dto: SetSettingDto) {
    this.assertKey(key);
    if (dto?.key !== undefined && dto.key !== key) {
      throw new BadRequestException('Chave do corpo não corresponde à chave da rota');
    }
    return this.settings.setKey(userId, key, dto?.value ?? null);
  }

  @Delete(':key')
  @ApiOperation({ summary: 'Remove uma configuração por chave' })
  async removeKey(@UserId() userId: string, @Param('key') key: string) {
    this.assertKey(key);
    return this.settings.removeKey(userId, key);
  }

  private assertKey(key: string) {
    if (!key || !SETTING_KEY_PATTERN.test(key)) {
      throw new BadRequestException('Chave de configuração inválida');
    }
  }
}
