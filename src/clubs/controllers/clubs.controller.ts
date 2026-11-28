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
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { ClubsService } from '../services/clubs.service';
import { CreateClubDto } from '../dtos/create-club.dto';
import { CreateClubEventDto } from '../dtos/create-club-event.dto';
import { CreateClubPostDto } from '../dtos/create-club-post.dto';
import { EventsQueryDto, LeaderboardQueryDto } from '../dtos/club-queries.dto';

@ApiTags('Clubes')
@ApiBearerAuth()
@Controller('clubs')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class ClubsController {
  constructor(private readonly clubsService: ClubsService) {}

  @Post()
  @ApiOperation({ summary: 'Cria um clube e adiciona o autor como fundador' })
  create(@UserId() userId: string, @Body() dto: CreateClubDto) {
    return this.clubsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista clubes' })
  list(@Query() pagination: PaginationDto) {
    return this.clubsService.list(pagination);
  }

  @Get(':clubId')
  @ApiOperation({
    summary:
      'Detalhe do clube com capa, logo, membros, desafio coletivo e vínculo do visitante',
  })
  getClub(@UserId() viewerId: string, @Param('clubId') clubId: string) {
    return this.clubsService.getClub(clubId, viewerId);
  }

  @Post(':clubId/join')
  @ApiOperation({ summary: 'Aderir ao clube (idempotente)' })
  join(@UserId() userId: string, @Param('clubId') clubId: string) {
    return this.clubsService.join(clubId, userId);
  }

  @Delete(':clubId/join')
  @ApiOperation({ summary: 'Sair do clube' })
  leave(@UserId() userId: string, @Param('clubId') clubId: string) {
    return this.clubsService.leave(clubId, userId);
  }

  @Post(':clubId/invite')
  @ApiOperation({ summary: 'Gera link e texto para convidar amigos' })
  invite(@UserId() userId: string, @Param('clubId') clubId: string) {
    return this.clubsService.invite(clubId, userId);
  }

  @Get(':clubId/events')
  @ApiOperation({ summary: 'Agenda de treinos e eventos do clube' })
  listEvents(@Param('clubId') clubId: string, @Query() query: EventsQueryDto) {
    return this.clubsService.listEvents(clubId, query);
  }

  @Post(':clubId/events')
  @ApiOperation({ summary: 'Cria um treino/evento (somente membros)' })
  createEvent(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Body() dto: CreateClubEventDto,
  ) {
    return this.clubsService.createEvent(clubId, userId, dto);
  }

  @Get(':clubId/leaderboard')
  @ApiOperation({ summary: 'Ranking de distância dos membros' })
  leaderboard(
    @Param('clubId') clubId: string,
    @Query() query: LeaderboardQueryDto,
  ) {
    return this.clubsService.leaderboard(clubId, query);
  }

  @Get(':clubId/feed')
  @ApiOperation({ summary: 'Feed de atividades do clube' })
  feed(
    @UserId() viewerId: string,
    @Param('clubId') clubId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.clubsService.getFeed(clubId, viewerId, pagination);
  }

  @Post(':clubId/posts')
  @ApiOperation({ summary: 'Publica texto e/ou corrida no feed do clube' })
  createPost(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Body() dto: CreateClubPostDto,
  ) {
    return this.clubsService.createPost(clubId, userId, dto);
  }
}
