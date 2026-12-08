import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserId } from '../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { NotificationsService } from './notifications.service';
import {
  RegisterPushTokenDto,
  SetPauseAllDto,
  UpdatePreferencesDto,
} from './dtos/notification.dto';

@ApiTags('Notificações')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar notificações (paginação + filtros)' })
  list(
    @UserId() userId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('type') type?: string,
    @Query('grouped') grouped?: string,
  ) {
    return this.notifications.list(userId, {
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
      unreadOnly: unreadOnly === 'true' || unreadOnly === '1',
      type,
      grouped: grouped === 'true' || grouped === '1',
    });
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Contagem de não lidas (badge)' })
  unreadCount(@UserId() userId: string) {
    return this.notifications.unreadCount(userId);
  }

  @Post('seen')
  @ApiOperation({ summary: 'Marcar todas como vistas' })
  seen(@UserId() userId: string) {
    return this.notifications.markAllSeen(userId);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Marcar todas como lidas' })
  readAll(@UserId() userId: string, @Query('type') type?: string) {
    return this.notifications.markAllRead(userId, type);
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Marcar uma como lida' })
  read(@UserId() userId: string, @Param('id') id: string) {
    return this.notifications.markRead(userId, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remover uma notificação' })
  remove(@UserId() userId: string, @Param('id') id: string) {
    return this.notifications.remove(userId, id);
  }

  /* ---------------------------- Preferences ---------------------------- */

  @Get('preferences')
  @ApiOperation({ summary: 'Preferências + configurações' })
  preferences(@UserId() userId: string) {
    return this.notifications.getPreferences(userId);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Atualizar preferências (pausa + por tipo/canal)' })
  updatePreferences(
    @UserId() userId: string,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.applyPreferences(userId, dto);
  }

  @Put('preferences/pause-all')
  @ApiOperation({ summary: 'Pausar notificações' })
  pauseAll(@UserId() userId: string, @Body() dto: SetPauseAllDto) {
    return this.notifications.setPauseAll(userId, dto.pauseAll);
  }

  private async applyPreferences(userId: string, dto: UpdatePreferencesDto) {
    if (typeof dto.pauseAll === 'boolean') {
      await this.notifications.setPauseAll(userId, dto.pauseAll);
    }
    for (const pref of dto.preferences ?? []) {
      await this.notifications.setPreference({
        userId,
        type: pref.type,
        category: 'social',
        channel: pref.channel,
        enabled: pref.enabled,
      });
    }
    return this.notifications.getPreferences(userId);
  }

  /* ---------------------------- Push tokens ---------------------------- */

  @Post('push-tokens')
  @ApiOperation({ summary: 'Registrar token de push' })
  registerPushToken(
    @UserId() userId: string,
    @Body() dto: RegisterPushTokenDto,
  ) {
    return this.notifications.registerPushToken({
      userId,
      token: dto.token,
      platform: dto.platform,
      deviceId: dto.deviceId,
      appVersion: dto.appVersion,
    });
  }

  @Delete('push-tokens/:token')
  @ApiOperation({ summary: 'Remover token de push' })
  removePushToken(@UserId() userId: string, @Param('token') token: string) {
    return this.notifications.removePushToken(
      userId,
      decodeURIComponent(token),
    );
  }
}
