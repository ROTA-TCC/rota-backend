import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { ProfileViewService } from './profile-view.service';

describe('ProfileViewService', () => {
  let repository: any;
  let profileRepository: any;
  let service: ProfileViewService;

  beforeEach(() => {
    repository = {
      findUserById: jest
        .fn()
        .mockResolvedValue({
          id: 'user-1',
          alias: 'runner',
          email: 'runner@rota.test',
          plan: 'PRO',
          createdAt: new Date(),
        }),
      getUserStats: jest.fn().mockResolvedValue({
        posts: 4,
        runs: 9,
        followers: 12,
        following: 3,
        likesReceived: 80,
      }),
      findFollow: jest.fn().mockResolvedValue(null),
    };
    profileRepository = {
      findByUserId: jest.fn().mockResolvedValue({
        avatarUrl: 'https://cdn/avatar.png',
        bio: 'Corredor de fim de semana',
        fullName: 'Runner da Silva',
        phone: '11999999999',
        peso: 70,
        latitude: null,
      }),
    };
    service = new ProfileViewService(repository, profileRepository);
  });

  it('devolve perfil público com estatísticas e relação com o visitante', async () => {
    const result = await service.getPublicProfile('viewer', 'user-1');

    expect(result).toMatchObject({
      user: { alias: 'runner', plan: 'PRO' },
      profile: {
        avatarUrl: 'https://cdn/avatar.png',
        bio: 'Corredor de fim de semana',
        peso: 70,
        altura: null,
        latitude: null,
      },
      stats: {
        posts: 4,
        runs: 9,
        followers: 12,
        following: 3,
        likesReceived: 80,
      },
      viewer: { isOwnProfile: false, isFollowing: false },
    });
  });

  it('expõe e-mail, nome completo e telefone apenas no próprio perfil', async () => {
    const me = await service.getMe('user-1');
    expect(me.user.email).toBe('runner@rota.test');
    expect(me.profile).toMatchObject({
      fullName: 'Runner da Silva',
      phone: '11999999999',
    });

    const publicProfile = await service.getPublicProfile('viewer', 'user-1');
    expect(publicProfile.user).not.toHaveProperty('email');
    expect(publicProfile.profile).not.toHaveProperty('fullName');
    expect(publicProfile.profile).not.toHaveProperty('phone');
  });

  it('marca o próprio perfil e seguidores', async () => {
    repository.findFollow.mockResolvedValueOnce({ id: 'follow-1' });
    const result = await service.getPublicProfile('user-1', 'user-1');
    expect(result.viewer).toEqual({ isOwnProfile: true, isFollowing: true });
  });

  it('usa valores nulos quando o perfil ainda não foi preenchido', async () => {
    profileRepository.findByUserId.mockResolvedValueOnce(null);
    const result = await service.getMe('user-1');
    expect(result.profile).toMatchObject({
      avatarUrl: null,
      bio: null,
      latitude: null,
      hideoutRadius: null,
    });
  });

  it('falha com 404 quando o usuário não existe', async () => {
    repository.findUserById.mockResolvedValueOnce(null);
    await expect(service.getMe('missing')).rejects.toThrow(EntityNotFoundError);
  });
});
