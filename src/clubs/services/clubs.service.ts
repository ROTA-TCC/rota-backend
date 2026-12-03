import { ForbiddenException, Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { ClubsRepository } from '../repositories/clubs.repository';
import { SocialRepository } from '../../social/repositories/social.repository';
import { FeedService } from '../../social/services/feed.service';
import { CreateClubDto } from '../dtos/create-club.dto';
import { CreateClubEventDto } from '../dtos/create-club-event.dto';
import { CreateClubPostDto } from '../dtos/create-club-post.dto';
import { PaginationDto } from '../../social/dtos/pagination.dto';
import { EventsQueryDto, LeaderboardQueryDto } from '../dtos/club-queries.dto';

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
        coverUrl: dto.coverUrl ?? null,
        logoUrl: dto.logoUrl ?? null,
        challengeTitle: dto.challengeTitle?.trim() || null,
        challengeDescription: dto.challengeDescription?.trim() || null,
        challengeTargetKm: dto.challengeTargetKm ?? null,
        challengeStartsAt: dto.challengeStartsAt
          ? new Date(dto.challengeStartsAt)
          : null,
        challengeEndsAt: dto.challengeEndsAt
          ? new Date(dto.challengeEndsAt)
          : null,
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
    return clubs.map((club) => ({
      id: club.id,
      name: club.name,
      location: club.location,
      coverUrl: club.coverUrl,
      logoUrl: club.logoUrl,
      members: Number(club.members ?? 0),
      challengeTargetKm: club.challengeTargetKm,
      createdAt: club.createdAt,
    }));
  }

  async getClub(clubId: string, viewerId: string) {
    const club = await this.requireClub(clubId);
    const [members, membership] = await Promise.all([
      this.repository.countMembers(clubId),
      this.repository.findMembership(clubId, viewerId),
    ]);

    return {
      id: club.id,
      name: club.name,
      description: club.description,
      location: club.location,
      coverUrl: club.coverUrl,
      logoUrl: club.logoUrl,
      creator: club.creator,
      createdAt: club.createdAt,
      stats: { members },
      challenge: await this.toChallenge(club),
      viewer: {
        isMember: Boolean(membership),
        role: membership?.role ?? null,
        isOwner: club.creator.id === viewerId,
      },
    };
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

  async listEvents(clubId: string, query: EventsQueryDto) {
    await this.requireClub(clubId);
    const events = await this.repository.listEvents(
      clubId,
      query.status ?? 'upcoming',
      query.limit ?? 20,
      query.offset ?? 0,
    );
    return events.map((event) => this.toEvent(event));
  }

  async createEvent(clubId: string, userId: string, dto: CreateClubEventDto) {
    await this.requireClub(clubId);
    await this.requireMembership(clubId, userId);

    const event = await this.repository.createEvent({
      clubId,
      title: dto.title.trim(),
      description: dto.description?.trim() || null,
      startsAt: new Date(dto.startsAt),
      location: dto.location?.trim() || null,
      distanceLabel: dto.distanceLabel?.trim() || null,
    });

    return this.toEvent(event);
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
    };
  }
}
