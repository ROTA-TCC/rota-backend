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
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { ActivitiesService } from '../services/activities.service';
import {
  CreateCyclingActivityDto,
  CreateRunActivityDto,
} from '../dtos/create-activity.dto';

@ApiTags('Atividades')
@ApiBearerAuth()
@Controller('activities')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Resumo da tela Gravar: meta e última atividade por esporte',
  })
  summary(@UserId() userId: string) {
    return this.activitiesService.getSummary(userId);
  }

  @Get('daily')
  @ApiOperation({
    summary: 'Resumo diário: passos, calorias e batimentos estimados',
  })
  daily(@UserId() userId: string) {
    return this.activitiesService.getDailySummary(userId);
  }

  @Get('runs')
  listRuns(@UserId() userId: string, @Query() pagination: PaginationDto) {
    return this.activitiesService.listRuns(userId, pagination);
  }

  @Get('runs/latest')
  latestRun(@UserId() userId: string) {
    return this.activitiesService.getLatestRun(userId);
  }

  @Post('runs')
  createRun(@UserId() userId: string, @Body() dto: CreateRunActivityDto) {
    return this.activitiesService.createRun(userId, dto);
  }

  @Get('cycling')
  listCycling(@UserId() userId: string, @Query() pagination: PaginationDto) {
    return this.activitiesService.listCycling(userId, pagination);
  }

  @Get('cycling/latest')
  latestCycling(@UserId() userId: string) {
    return this.activitiesService.getLatestCycling(userId);
  }

  @Post('cycling')
  createCycling(
    @UserId() userId: string,
    @Body() dto: CreateCyclingActivityDto,
  ) {
    return this.activitiesService.createCycling(userId, dto);
  }
}
