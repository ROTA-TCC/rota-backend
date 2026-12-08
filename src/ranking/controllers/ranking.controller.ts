import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import {
  RankingChangesQueryDto,
  RankingEvolutionQueryDto,
  RankingLeaderboardQueryDto,
  RankingQueryDto,
} from '../dtos/ranking-queries.dto';
import { RankingService } from '../services/ranking.service';

@ApiTags('Ranking')
@ApiBearerAuth()
@Controller('ranking')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class RankingController {
  constructor(private readonly rankingService: RankingService) {}

  @Get()
  @ApiOperation({
    summary:
      'Ranking global de pontos com variação de posição (avançou/perdeu) e filtros',
  })
  leaderboard(
    @UserId() userId: string,
    @Query() query: RankingLeaderboardQueryDto,
  ) {
    return this.rankingService.leaderboard(query, query, userId);
  }

  @Get('changes')
  @ApiOperation({
    summary: 'Quem mais avançou e quem mais perdeu posições no período',
  })
  changes(@Query() query: RankingChangesQueryDto) {
    return this.rankingService.changes(query);
  }

  @Get('evolution')
  @ApiOperation({ summary: 'Tela completa de evolução no ranking' })
  evolution(
    @UserId() userId: string,
    @Query() query: RankingEvolutionQueryDto,
  ) {
    return this.rankingService.evolution(userId, query);
  }

  @Get('me')
  @ApiOperation({ summary: 'Posição do usuário e rivais próximos' })
  me(@UserId() userId: string, @Query() query: RankingQueryDto) {
    return this.rankingService.me(userId, query);
  }

  @Get('history')
  @ApiOperation({ summary: 'Histórico de posição (4 semanas ou 3 meses)' })
  history(@UserId() userId: string, @Query('range') range: '4w' | '3m' = '4w') {
    return this.rankingService.history(userId, range === '3m' ? '3m' : '4w');
  }

  @Get('suggestions')
  @ApiOperation({ summary: 'Sugestões para ultrapassar o rival da frente' })
  suggestions(@UserId() userId: string, @Query() query: RankingQueryDto) {
    return this.rankingService.suggestions(userId, query);
  }

  @Get('points')
  @ApiOperation({ summary: 'Extrato de pontos do usuário' })
  points(@UserId() userId: string, @Query() pagination: PaginationDto) {
    return this.rankingService.statement(userId, pagination);
  }
}
