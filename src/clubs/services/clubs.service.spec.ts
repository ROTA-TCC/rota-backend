import { ForbiddenException } from '@nestjs/common';
import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { ClubsService } from './clubs.service';

const club = {
  id: 'club-1',
  name: 'Running Rebels',
  description: 'Clube de corrida de São Paulo',
  location: 'São Paulo, BR',
  coverUrl: 'https://cdn/cover.png',
  logoUrl: 'https://cdn/logo.png',
  challengeTitle: 'Meta Coletiva de Outubro',
  challengeDescription: 'Acumular 5.000 km em conjunto',
  challengeTargetKm: 5000,
  challengeStartsAt: new Date('2026-10-01T00:00:00.000Z'),
  challengeEndsAt: new Date('2026-10-31T23:59:59.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  creator: { id: 'owner-1', alias: 'diego' },
};

describe('ClubsService', () => {
  let repository: any;
  let socialRepository: any;
  let feedService: any;
  let service: ClubsService;

  beforeEach(() => {
    repository = {
      findById: jest.fn().mockResolvedValue(club),
      createWithOwner: jest.fn().mockResolvedValue(club),
      list: jest.fn().mockResolvedValue([]),
      findMembership: jest.fn().mockResolvedValue({ role: 'MEMBER' }),
      addMember: jest.fn().mockResolvedValue(undefined),
      removeMember: jest.fn().mockResolvedValue(undefined),
      countMembers: jest.fn().mockResolvedValue(1223),
      sumMemberDistance: jest.fn().mockResolvedValue(3850000),
      listEvents: jest.fn().mockResolvedValue([
        {
          id: 'event-1',
          title: 'Longão de Sábado no Ibirapuera',
          description: null,
          startsAt: new Date('2026-10-12T06:30:00.000Z'),
          location: 'Ibirapuera',
          distanceLabel: '15 km / 21 km',
        },
      ]),
      createEvent: jest.fn().mockResolvedValue({
        id: 'event-2',
        title: 'Treino leve',
        description: null,
        startsAt: new Date('2026-10-20T06:30:00.000Z'),
        location: null,
        distanceLabel: null,
      }),
      leaderboard: jest.fn().mockResolvedValue([
        {
          userId: 'user-1',
          alias: 'samantha',
          avatarUrl: 'https://cdn/sam.png',
          distanceMeters: 62400,
          runs: 8,
        },
        {
          userId: 'user-2',
          alias: 'james',
          avatarUrl: null,
          distanceMeters: 58100,
          runs: 7,
        },
      ]),
    };
    socialRepository = {
      findRunById: jest.fn().mockResolvedValue({
        id: 'run-1',
        userId: 'user-1',
      }),
      createPost: jest.fn().mockResolvedValue({ id: 'post-1' }),
    };
    feedService = {
      getPost: jest.fn().mockResolvedValue({ id: 'post-1', clubId: 'club-1' }),
      getByClub: jest.fn().mockResolvedValue([{ id: 'post-1' }]),
    };
    service = new ClubsService(repository, socialRepository, feedService);
  });

  it('list inclui a descrição do clube', async () => {
    repository.list.mockResolvedValueOnce([
      {
        id: 'club-1',
        name: 'Running Rebels',
        description: 'Treinos para corredores avançados.',
        location: 'São Paulo, BR',
        coverUrl: null,
        logoUrl: null,
        members: 12,
        challengeTargetKm: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    const result = await service.list({ limit: 20, offset: 0 });

    expect(result[0]).toMatchObject({
      id: 'club-1',
      description: 'Treinos para corredores avançados.',
      members: 12,
    });
  });

  it('monta o detalhe com desafio coletivo e vínculo do visitante', async () => {
    const result = await service.getClub('club-1', 'user-1');

    expect(result).toMatchObject({
      id: 'club-1',
      name: 'Running Rebels',
      stats: { members: 1223 },
      challenge: {
        title: 'Meta Coletiva de Outubro',
        currentKm: 3850,
        targetKm: 5000,
        progressPercent: 77,
      },
      viewer: { isMember: true, role: 'MEMBER', isOwner: false },
    });
  });

  it('assegura que o fundador não pode sair do clube', async () => {
    repository.findMembership.mockResolvedValueOnce({ role: 'OWNER' });
    await expect(service.leave('club-1', 'owner-1')).rejects.toThrow(
      BusinessRuleError,
    );
    expect(repository.removeMember).not.toHaveBeenCalled();
  });

  it(' entrada é idempotente e saída remove a associação', async () => {
    repository.findMembership.mockResolvedValueOnce(null);
    const joined = await service.join('club-1', 'user-2');
    expect(joined).toMatchObject({ joined: true, alreadyMember: false });
    expect(repository.addMember).toHaveBeenCalledWith('club-1', 'user-2');

    await service.leave('club-1', 'user-2');
    expect(repository.removeMember).toHaveBeenCalledWith('club-1', 'user-2');
  });

  it('formata eventos com badge de dia/mês e horário UTC', async () => {
    const events = await service.listEvents('club-1', { status: 'upcoming' });

    expect(events[0]).toMatchObject({
      title: 'Longão de Sábado no Ibirapuera',
      month: 'OUT',
      day: 12,
      time: '06:30',
      distanceLabel: '15 km / 21 km',
      durationMin: 60,
    });
  });

  it('persiste a duração informada para novos treinos', async () => {
    repository.findMembership.mockResolvedValueOnce({ role: 'OWNER' });

    await service.createEvent('club-1', 'owner-1', {
      title: 'Treino técnico',
      startsAt: '2026-10-20T06:30:00.000Z',
      durationMin: 45,
    });

    expect(repository.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ durationMin: 45 }),
    );
  });

  it('confirma e cancela presença de membros em treinos', async () => {
    repository.findMembership.mockResolvedValue({ role: 'MEMBER' });
    repository.findEventById = jest.fn().mockResolvedValue({ id: 'event-1' });
    repository.addEventAttendee = jest.fn().mockResolvedValue(undefined);
    repository.removeEventAttendee = jest.fn().mockResolvedValue(undefined);
    repository.countEventAttendees = jest.fn().mockResolvedValue(1);

    await expect(service.joinEvent('club-1', 'event-1', 'user-1')).resolves.toMatchObject({
      attending: true,
      attendeesCount: 1,
    });
    expect(repository.addEventAttendee).toHaveBeenCalledWith('event-1', 'user-1');

    repository.countEventAttendees.mockResolvedValue(0);
    await expect(service.leaveEvent('club-1', 'event-1', 'user-1')).resolves.toMatchObject({
      attending: false,
      attendeesCount: 0,
    });
    expect(repository.removeEventAttendee).toHaveBeenCalledWith('event-1', 'user-1');
  });

  it('gera ranking com posição e distância em km', async () => {
    const result = await service.leaderboard('club-1', {
      period: 'week',
      limit: 20,
      offset: 0,
    });

    expect(result.members).toEqual([
      expect.objectContaining({ rank: 1, alias: 'samantha', distanceKm: 62.4 }),
      expect.objectContaining({ rank: 2, alias: 'james', distanceKm: 58.1 }),
    ]);
  });

  it('publica no feed do clube somente se o autor for membro', async () => {
    const card = await service.createPost('club-1', 'user-1', {
      content: ' Treino com a galera ',
      runId: 'run-1',
    });

    expect(socialRepository.createPost).toHaveBeenCalledWith({
      userId: 'user-1',
      clubId: 'club-1',
      runId: 'run-1',
      content: 'Treino com a galera',
      imageUrls: [],
      videoUrls: [],
    });
    expect(feedService.getPost).toHaveBeenCalledWith('user-1', 'post-1');
    expect(card).toMatchObject({ clubId: 'club-1' });

    repository.findMembership.mockResolvedValueOnce(null);
    await expect(
      service.createPost('club-1', 'outsider', { content: 'oi' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejeita publicação vazia e clube inexistente', async () => {
    await expect(service.createPost('club-1', 'user-1', {})).rejects.toThrow(
      BusinessRuleError,
    );

    repository.findById.mockResolvedValueOnce(null);
    await expect(service.getClub('missing', 'user-1')).rejects.toThrow(
      EntityNotFoundError,
    );
  });
});
