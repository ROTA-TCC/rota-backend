import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PlannedRoutesService } from '../services/planned-routes.service';
import { SnapRouteDto } from '../dtos/snap-route.dto';
import {
  CreatePlannedRouteDto,
  ListPlannedRoutesDto,
} from '../dtos/create-planned-route.dto';

@ApiTags('Rotas planejadas')
@ApiBearerAuth()
@Controller('routes')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class PlannedRoutesController {
  constructor(private readonly plannedRoutesService: PlannedRoutesService) {}

  @Post('snap')
  @ApiOperation({
    summary: 'Ajusta um traçado desenhado às ruas (Google Directions/OSRM)',
  })
  snap(@Body() dto: SnapRouteDto) {
    return this.plannedRoutesService.snap(dto);
  }

  @Post()
  @ApiOperation({ summary: 'Salva uma rota planejada' })
  create(@UserId() userId: string, @Body() dto: CreatePlannedRouteDto) {
    return this.plannedRoutesService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista as rotas planejadas do usuário' })
  list(@UserId() userId: string, @Query() query: ListPlannedRoutesDto) {
    return this.plannedRoutesService.list(
      userId,
      query.limit ?? 20,
      query.offset ?? 0,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalha uma rota planejada' })
  findOne(@UserId() userId: string, @Param('id') routeId: string) {
    return this.plannedRoutesService.findOne(userId, routeId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove uma rota planejada' })
  remove(@UserId() userId: string, @Param('id') routeId: string) {
    return this.plannedRoutesService.remove(userId, routeId);
  }
}
