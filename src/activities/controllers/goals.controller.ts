import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { ActivitiesService } from '../services/activities.service';
import { CreateGoalDto, GoalQueryDto } from '../dtos/goal.dto';

@ApiTags('Metas')
@ApiBearerAuth()
@Controller('goals')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class GoalsController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Post()
  @ApiOperation({ summary: 'Define ou atualiza a meta de treinos' })
  create(@UserId() userId: string, @Body() dto: CreateGoalDto) {
    return this.activitiesService.createGoal(userId, dto);
  }

  @Get('progress')
  @ApiOperation({ summary: 'Progresso da meta com treinos restantes' })
  progress(@UserId() userId: string, @Query() query: GoalQueryDto) {
    return this.activitiesService.getGoalProgress(userId, query);
  }
}
