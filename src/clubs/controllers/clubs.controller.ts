import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { ClubsService } from '../services/clubs.service';
import { CreateClubDto } from '../dtos/create-club.dto';
import { CreateClubChallengeDto } from '../dtos/create-club-challenge.dto';
import { CreateClubEventDto } from '../dtos/create-club-event.dto';
import type { UploadedClubImage } from '../services/clubs.service';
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

  @Post(':clubId/challenges')
  @ApiOperation({ summary: 'Adiciona um novo desafio coletivo (máx. 5, somente o fundador)' })
  addChallenge(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Body() dto: CreateClubChallengeDto,
  ) {
    return this.clubsService.addChallenge(clubId, userId, dto);
  }

  @Post(':clubId/challenge')
  @ApiOperation({
    summary: 'Cria/atualiza o desafio coletivo do clube (somente o fundador)',
  })
  setChallenge(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Body() dto: CreateClubChallengeDto,
  ) {
    return this.clubsService.setChallenge(clubId, userId, dto);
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

  @Post(':clubId/logo')
  @ApiOperation({ summary: 'Envia a foto de perfil (logo) do clube (multipart "file", somente fundador)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadLogo(@UserId() userId: string, @Param('clubId') clubId: string, @UploadedFile() file: UploadedClubImage) {
    return this.clubsService.setClubImage(clubId, userId, 'logo', file);
  }

  @Post(':clubId/cover')
  @ApiOperation({ summary: 'Envia o banner (capa) do clube (multipart "file", somente fundador)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadCover(@UserId() userId: string, @Param('clubId') clubId: string, @UploadedFile() file: UploadedClubImage) {
    return this.clubsService.setClubImage(clubId, userId, 'cover', file);
  }

  @Post(':clubId/invite')
  @ApiOperation({ summary: 'Gera link e texto para convidar amigos' })
  invite(@UserId() userId: string, @Param('clubId') clubId: string) {
    return this.clubsService.invite(clubId, userId);
  }

  @Get(':clubId/events')
  @ApiOperation({ summary: 'Agenda de treinos e eventos do clube' })
  listEvents(
    @UserId() viewerId: string,
    @Param('clubId') clubId: string,
    @Query() query: EventsQueryDto,
  ) {
    return this.clubsService.listEvents(clubId, query, viewerId);
  }

  @Post(':clubId/events')
  @ApiOperation({ summary: 'Cria um treino/evento (somente o fundador)' })
  createEvent(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Body() dto: CreateClubEventDto,
  ) {
    return this.clubsService.createEvent(clubId, userId, dto);
  }

  @Post(':clubId/events/:eventId/attendance')
  @ApiOperation({ summary: 'Confirma presença em um treino/evento' })
  joinEvent(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.clubsService.joinEvent(clubId, eventId, userId);
  }

  @Delete(':clubId/events/:eventId/attendance')
  @ApiOperation({ summary: 'Cancela a presença em um treino/evento' })
  leaveEvent(
    @UserId() userId: string,
    @Param('clubId') clubId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.clubsService.leaveEvent(clubId, eventId, userId);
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
