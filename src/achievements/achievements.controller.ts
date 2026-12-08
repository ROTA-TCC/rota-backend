import { Controller, Get, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserId } from '../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../common/interceptors/transform.interceptor';
import { AchievementsService } from './achievements.service';

@ApiTags('Conquistas')
@ApiBearerAuth()
@Controller('achievements')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class AchievementsController {
  constructor(private readonly service: AchievementsService) {}

  @Get('medals')
  @ApiOperation({ summary: 'Medalhas do usuário' })
  medals(@UserId() userId: string) {
    return this.service.getMedals(userId);
  }

  @Get('challenges')
  @ApiOperation({ summary: 'Desafios ativos (pessoais e de clubes)' })
  challenges(@UserId() userId: string) {
    return this.service.getChallenges(userId);
  }

  @Get('streak')
  @ApiOperation({ summary: 'Ofensiva de dias consecutivos com atividade' })
  streak(@UserId() userId: string) {
    return this.service.getStreak(userId);
  }
}