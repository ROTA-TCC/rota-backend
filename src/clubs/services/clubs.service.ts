import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { getUploadsDirectory } from '../../common/storage/uploads.storage';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { ClubsRepository, MAX_CLUB_CHALLENGES, type ClubChallengeRow } from '../repositories/clubs.repository';
import { SocialRepository } from '../../social/repositories/social.repository';
import { FeedService } from '../../social/services/feed.service';
import { CreateClubDto } from '../dtos/create-club.dto';
import { CreateClubChallengeDto } from '../dtos/create-club-challenge.dto';
import { CreateClubEventDto } from '../dtos/create-club-event.dto';
import { CreateClubPostDto } from '../dtos/create-club-post.dto';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { EventsQueryDto, LeaderboardQueryDto } from '../dtos/club-queries.dto';
import { DEFAULT_CLUB_COVER_PATH, DEFAULT_CLUB_LOGO_PATH, defaultClubCoverUrl, defaultClubLogoUrl, ensureClubImages } from '../club-image.defaults';

interface ClubRow {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  coverUrl: string | null;
  logoUrl: string | null;
  challengeTitle: string | null;
  challengeDescription: string | null;
  challengeTargetKm: number | null;
  challengeStartsAt: Date | null;
  challengeEndsAt: Date | null;
  createdAt: Date;
  creator: { id: string; alias: string };
}

interface ClubEventRow {
  id: string;
  title: string;
  description: string | null;
  startsAt: Date;
  location: string | null;
  distanceLabel: string | null;
  durationMin: number;
  attendeesCount?: number;
  isAttending?: boolean;
}

@Injectable()
export class ClubsService {
  constructor(
    private readonly repository: ClubsRepository,
    private readonly socialRepository: SocialRepository,
    private readonly feedService: FeedService,
  ) {}

  /* ------------------------------- Clubes ------------------------------ */

  async create(userId: string, dto: CreateClubDto) {
    const club = await this.repository.createWithOwner(
      {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        location: dto.location?.trim() || null,
        // Cria imagem padrão no backend quando o clube não tem capa/logo.
        coverUrl: dto.coverUrl?.trim() ? dto.coverUrl : DEFAULT_CLUB_COVER_PATH,
        logoUrl: dto.logoUrl?.trim() ? dto.logoUrl : DEFAULT_CLUB_LOGO_PATH,
        createdBy: userId,
      },
      userId,
    );

    return this.getClub(club.id, userId);
  }

  async list(pagination: PaginationDto) {
    const clubs = await this.repository.list(
      pagination.limit ?? 20,
      pagination.offset ?? 0,
    );
    return clubs.map((club) => {
      const { coverUrl, logoUrl } = ensureClubImages(club);
      return {
        id: club.id,
        name: club.name,
        description: club.description,
        location: club.location,
        coverUrl,
        logoUrl,
        members: Number(club.members ?? 0),
        challengeTargetKm: club.challengeTargetKm,
        createdAt: club.createdAt,
      };
    });
  }

  async getClub(clubId: string, viewerId: string) {
    const club = await this.requireClub(clubId);
    const [members, membership] = await Promise.all([
      this.repository.countMembers(clubId),
      this.repository.findMembership(clubId, viewerId),
    ]);

    const challenges = await this.listChallenges(clubId);
    const legacyChallenge = await this.toChallenge(club);
    const hasLegacyChallenge = legacyChallenge?.targetKm != null;
    return {
      id: club.id,
      name: club.name,
      description: club.description,
      location: club.location,
      coverUrl: club.coverUrl?.trim() ? club.coverUrl : defaultClubCoverUrl(),
      logoUrl: club.logoUrl?.trim() ? club.logoUrl : defaultClubLogoUrl(),
      creator: club.creator,
      createdAt: club.createdAt,
      stats: { members },
      challenge: challenges[0] ?? (hasLegacyChallenge ? legacyChallenge : null),
      // Múltiplos desafios por clube (até MAX_CLUB_CHALLENGES).
      challenges: challenges.length ? challenges : (hasLegacyChallenge ? [legacyChallenge] : []),
      viewer: {
        isMember: Boolean(membership),
        role: membership?.role ?? null,
        isOwner: club.creator.id === viewerId,
      },
    };
  }

  /* ------------------------------ Desafio ------------------------------ */

  /**
   * Cria/atualiza o desafio coletivo do clube. Ação separada da criação do
   * clube; somente o fundador (owner) pode definir.
   */
  async setChallenge(clubId: string, userId: string, dto: CreateClubChallengeDto) {
    const club = await this.requireClub(clubId);
    const membership = await this.requireMembership(clubId, userId);

    if (membership.role !== 'OWNER' && club.creator.id !== userId) {
      throw new ForbiddenException(
        'Somente o fundador pode criar o desafio do clube',
      );
    }

    await this.repository.updateChallenge(clubId, {
      challengeTitle: dto.title?.trim() || null,
      challengeDescription: dto.description?.trim() || null,
      challengeTargetKm: dto.targetKm,
      challengeStartsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      challengeEndsAt: dto.endsAt ? new Date(dto.endsAt) : null,
    });

    const updated = await this.requireClub(clubId);
    return this.toChallenge(updated);
  }

  /* --------------------------- Imagens do clube ----------------------- */

  /** Faz upload de capa ou logo do clube (somente o fundador). */
  async setClubImage(
    clubId: string,
    userId: string,
    kind: 'cover' | 'logo',
    file: UploadedClubImage,
  ): Promise<{ coverUrl?: string; logoUrl?: string }> {
    const club = await this.requireClub(clubId);
    const membership = await this.repository.findMembership(clubId, userId);

    if (membership?.role !== 'OWNER' && club.creator.id !== userId) {
      throw new ForbiddenException('Somente o fundador pode editar imagens do clube');
    }

    if (!file?.buffer) throw new BadRequestException('Nenhuma imagem foi enviada');

    const extension = CLUB_IMAGE_EXTENSIONS[file.mimetype];
    if (!extension) {
      throw new BadRequestException('Formato inválido. Use JPG, PNG, WEBP ou GIF.');
    }
    if (file.size > MAX_CLUB_IMAGE_BYTES) {
      throw new BadRequestException('A imagem deve ter no máximo 5 MB');
    }

    const directory = getUploadsDirectory('clubs');
    mkdirSync(directory, { recursive: true });
    const filename = `${randomUUID()}.${extension}`;
    writeFileSync(join(directory, filename), file.buffer);

    const url = `/uploads/clubs/${filename}`;
    if (kind === 'cover') {
      await this.repository.updateImages(clubId, { coverUrl: url });
      return { coverUrl: url };
    }
    await this.repository.updateImages(clubId, { logoUrl: url });
    return { logoUrl: url };
  }

  /** Adiciona um novo desafio coletivo (máx. 5 por clube, somente fundador). */
  async addChallenge(clubId: string, userId: string, dto: CreateClubChallengeDto) {
    const club = await this.requireClub(clubId);
    const membership = await this.repository.findMembership(clubId, userId);

    if (membership?.role !== 'OWNER' && club.creator.id !== userId) {
      throw new ForbiddenException('Somente o fundador pode criar desafios');
    }
    if (!dto.targetKm || dto.targetKm <= 0) {
      throw new BusinessRuleError('Meta em km deve ser maior que zero', 'INVALID_TARGET');
    }

    const count = await this.repository.countClubChallenges(clubId);
    if (count >= MAX_CLUB_CHALLENGES) {
      throw new BusinessRuleError(
        `Limite de ${MAX_CLUB_CHALLENGES} desafios por clube atingido`,
        'MAX_CHALLENGES',
      );
    }

    await this.repository.createClubChallenge({
      clubId,
      title: dto.title?.trim() || 'Desafio coletivo',
      description: dto.description?.trim() || null,
      targetKm: dto.targetKm,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
    });

    return this.getClub(clubId, userId);
  }

  async listChallenges(clubId: string) {
    const rows: ClubChallengeRow[] =
      (await this.repository.listClubChallenges?.(clubId)) ?? [];
    return Promise.all(rows.map((row) => this.toChallengeRow(clubId, row)));
  }

  /* ------------------------------- Membros ----------------------------- */

  async join(clubId: string, userId: string) {
    const club = await this.requireClub(clubId);
    const membership = await this.repository.findMembership(clubId, userId);

    if (!membership) {
      await this.repository.addMember(clubId, userId);
    }

    return {
      clubId,
      joined: true,
      alreadyMember: Boolean(membership),
      members: await this.repository.countMembers(club.id),
    };
  }

  async leave(clubId: string, userId: string) {
    await this.requireClub(clubId);
    const membership = await this.repository.findMembership(clubId, userId);

    if (!membership) {
      return {
        clubId,
        joined: false,
        members: await this.repository.countMembers(clubId),
      };
    }

    if (membership.role === 'OWNER') {
      throw new BusinessRuleError(
        'O fundador não pode sair do clube.',
        'CLUB_OWNER_LEAVE',
      );
    }

    await this.repository.removeMember(clubId, userId);
    return {
      clubId,
      joined: false,
      members: await this.repository.countMembers(clubId),
    };
  }

  async invite(clubId: string, userId: string) {
    const club = await this.requireClub(clubId);
    return {
      clubId,
      code: club.id,
      url: `/clubs/${club.id}?ref=${userId}`,
      shareText: `Venha correr com a gente no ${club.name}!`,
    };
  }

  /* ------------------------------- Eventos ----------------------------- */

  async listEvents(clubId: string, query: EventsQueryDto, viewerId?: string) {
    await this.requireClub(clubId);
    const events = await this.repository.listEvents(
      clubId,
      query.status ?? 'upcoming',
      query.limit ?? 20,
      query.offset ?? 0,
      viewerId,
    );
    return events.map((event) => this.toEvent(event));
  }

  async createEvent(clubId: string, userId: string, dto: CreateClubEventDto) {
    const club = await this.requireClub(clubId);
    const membership = await this.repository.findMembership(clubId, userId);

    // Somente o fundador pode agendar treinos/eventos.
    if (membership?.role !== 'OWNER' && club.creator.id !== userId) {
      throw new ForbiddenException('Somente o fundador pode agendar treinos');
    }

    const event = await this.repository.createEvent({
      clubId,
      title: dto.title.trim(),
      description: dto.description?.trim() || null,
      startsAt: new Date(dto.startsAt),
      location: dto.location?.trim() || null,
      distanceLabel: dto.distanceLabel?.trim() || null,
      durationMin: dto.durationMin ?? 60,
    });

    return this.toEvent(event);
  }

  async joinEvent(clubId: string, eventId: string, userId: string) {
    return this.setEventAttendance(clubId, eventId, userId, true);
  }

  async leaveEvent(clubId: string, eventId: string, userId: string) {
    return this.setEventAttendance(clubId, eventId, userId, false);
  }

  private async setEventAttendance(
    clubId: string,
    eventId: string,
    userId: string,
    attending: boolean,
  ) {
    await this.requireClub(clubId);
    await this.requireMembership(clubId, userId);

    const event = await this.repository.findEventById(clubId, eventId);
    if (!event) throw new EntityNotFoundError('Treino não encontrado');

    if (attending) await this.repository.addEventAttendee(eventId, userId);
    else await this.repository.removeEventAttendee(eventId, userId);

    return {
      eventId,
      attending,
      attendeesCount: await this.repository.countEventAttendees(eventId),
    };
  }

  /* ----------------------------- Ranking ------------------------------- */

  async leaderboard(clubId: string, query: LeaderboardQueryDto) {
    await this.requireClub(clubId);
    const period = query.period ?? 'week';
    const since = this.periodStart(period);
    const offset = query.offset ?? 0;
    const rows = await this.repository.leaderboard(
      clubId,
      since,
      query.limit ?? 20,
      offset,
    );

    return {
      period,
      since,
      members: rows.map((row, index) => ({
        rank: offset + index + 1,
        userId: row.userId,
        alias: row.alias,
        avatarUrl: row.avatarUrl,
        distanceKm: Number((Number(row.distanceMeters) / 1000).toFixed(1)),
        runs: Number(row.runs ?? 0),
      })),
    };
  }

  /* ------------------------------- Feed -------------------------------- */

  async getFeed(clubId: string, viewerId: string, pagination: PaginationDto) {
    await this.requireClub(clubId);
    return this.feedService.getByClub(viewerId, clubId, pagination);
  }

  async createPost(clubId: string, userId: string, dto: CreateClubPostDto) {
    await this.requireClub(clubId);
    await this.requireMembership(clubId, userId);

    const content = dto.content?.trim() || null;
    const imageUrls = dto.imageUrls ?? [];
    const videoUrls = dto.videoUrls ?? [];
    if (
      !content &&
      !dto.runId &&
      imageUrls.length === 0 &&
      videoUrls.length === 0
    ) {
      throw new BusinessRuleError(
        'A publicação precisa de um texto, uma mídia ou uma corrida.',
        'EMPTY_POST',
      );
    }

    if (dto.runId) {
      const run = await this.socialRepository.findRunById(dto.runId);
      if (!run) throw new EntityNotFoundError('Corrida não encontrada');
      if (run.userId !== userId) {
        throw new BusinessRuleError(
          'Só é possível publicar as próprias corridas.',
          'RUN_OWNERSHIP',
        );
      }
    }

    const post = await this.socialRepository.createPost({
      userId,
      clubId,
      runId: dto.runId ?? null,
      content,
      imageUrls,
      videoUrls,
    });

    return this.feedService.getPost(userId, post.id);
  }

  /* ----------------------------- Auxiliares ---------------------------- */

  private async requireClub(clubId: string): Promise<ClubRow> {
    const club = await this.repository.findById(clubId);
    if (!club) throw new EntityNotFoundError('Clube não encontrado');
    return club;
  }

  private async requireMembership(clubId: string, userId: string) {
    const membership = await this.repository.findMembership(clubId, userId);
    if (!membership) {
      throw new ForbiddenException('Você não é membro deste clube');
    }
    return membership;
  }

  private periodStart(period: 'week' | 'month' | 'all'): Date | null {
    const now = new Date();
    if (period === 'all') return null;
    if (period === 'month') {
      return new Date(now.getFullYear(), now.getMonth(), 1);
    }
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    return start;
  }

  private async toChallengeRow(clubId: string, row: ClubChallengeRow) {
    const now = new Date();
    const since = row.startsAt ?? new Date(now.getFullYear(), now.getMonth(), 1);
    const endsAt =
      row.endsAt ?? new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const until = endsAt > now ? now : endsAt;
    const distanceMeters = await this.repository.sumMemberDistance(clubId, since, until);
    const currentKm = Number((distanceMeters / 1000).toFixed(1));
    const progressPercent = row.targetKm
      ? Math.min(100, Math.round((currentKm / row.targetKm) * 100))
      : 0;

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      currentKm,
      targetKm: row.targetKm,
      progressPercent,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    };
  }

  private async toChallenge(club: ClubRow) {
    const now = new Date();
    const startsAt =
      club.challengeStartsAt ?? new Date(now.getFullYear(), now.getMonth(), 1);
    const endsAt =
      club.challengeEndsAt ??
      new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const meters = await this.repository.sumMemberDistance(
      club.id,
      startsAt,
      endsAt,
    );
    const currentKm = Number((meters / 1000).toFixed(1));
    const targetKm = club.challengeTargetKm ?? null;

    return {
      title: club.challengeTitle ?? 'Desafio do mês',
      description: club.challengeDescription,
      startsAt,
      endsAt,
      currentKm,
      targetKm,
      progressPercent: targetKm
        ? Math.min(100, Number(((currentKm / targetKm) * 100).toFixed(1)))
        : 0,
    };
  }

  private toEvent(event: ClubEventRow) {
    const startsAt = new Date(event.startsAt);
    const month = new Intl.DateTimeFormat('pt-BR', {
      month: 'short',
      timeZone: 'UTC',
    })
      .format(startsAt)
      .replace('.', '')
      .toUpperCase();

    return {
      id: event.id,
      title: event.title,
      description: event.description,
      startsAt,
      month,
      day: startsAt.getUTCDate(),
      time: `${String(startsAt.getUTCHours()).padStart(2, '0')}:${String(
        startsAt.getUTCMinutes(),
      ).padStart(2, '0')}`,
      location: event.location,
      distanceLabel: event.distanceLabel,
      durationMin: Number(event.durationMin ?? 60),
      attendeesCount: Number(event.attendeesCount ?? 0),
      isAttending: Boolean(event.isAttending),
    };
  }
}

export interface UploadedClubImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const MAX_CLUB_IMAGE_BYTES = 5 * 1024 * 1024;

const CLUB_IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
