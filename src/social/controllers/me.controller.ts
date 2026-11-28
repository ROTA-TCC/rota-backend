import { Controller, Get, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { ProfileViewService } from '../services/profile-view.service';

/** Complementa o PATCH /profile existente com a leitura do perfil do usuário. */
@ApiTags('Perfil')
@ApiBearerAuth()
@Controller('profile')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class MeController {
  constructor(private readonly profileViewService: ProfileViewService) {}

  @Get()
  @ApiOperation({ summary: 'Perfil do usuário autenticado e estatísticas' })
  getMe(@UserId() userId: string) {
    return this.profileViewService.getMe(userId);
  }
}
