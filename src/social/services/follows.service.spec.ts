import { BusinessRuleError } from '../../common/domain/errors/business-rule.error';
import { FollowsService } from './follows.service';

describe('FollowsService', () => {
  let repository: any;
  let service: FollowsService;

  beforeEach(() => {
    repository = {
      findUserById: jest.fn().mockResolvedValue({ id: 'target' }),
      findFollow: jest.fn().mockResolvedValue(null),
      addFollow: jest.fn(),
      removeFollow: jest.fn(),
      getUserStats: jest.fn().mockResolvedValue({
        followers: 5,
        following: 2,
        posts: 3,
      }),
      listFollowers: jest.fn().mockResolvedValue([]),
      listFollowing: jest.fn().mockResolvedValue([]),
    };
    service = new FollowsService(repository, { emit: jest.fn() } as any);
  });

  it('segue um perfil e devolve o total de seguidores', async () => {
    await expect(service.toggle('viewer', 'target')).resolves.toEqual({
      following: true,
      userId: 'target',
      followers: 5,
    });
    expect(repository.addFollow).toHaveBeenCalledWith('viewer', 'target');
  });

  it('deixa de seguir quando já existe o relacionamento', async () => {
    repository.findFollow.mockResolvedValueOnce({ id: 'follow-1' });
    await expect(service.toggle('viewer', 'target')).resolves.toMatchObject({
      following: false,
    });
    expect(repository.removeFollow).toHaveBeenCalledWith('viewer', 'target');
  });

  it('não permite seguir a si mesmo', async () => {
    await expect(service.toggle('viewer', 'viewer')).rejects.toThrow(
      BusinessRuleError,
    );
    expect(repository.addFollow).not.toHaveBeenCalled();
  });

  it('remove o relacionamento explicitamente', async () => {
    await expect(service.unfollow('viewer', 'target')).resolves.toMatchObject({
      following: false,
    });
    expect(repository.removeFollow).toHaveBeenCalledWith('viewer', 'target');
  });
});
