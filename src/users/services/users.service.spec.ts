import { UsersService } from './users.service';
import { UserRepository } from '../repositories/user.repository';

describe('UsersService', () => {
  let service: UsersService;
  let repository: {
    create: jest.Mock;
    findByToken: jest.Mock;
    findUniqueByEmail: jest.Mock;
    findFirstByEmailOrAlias: jest.Mock;
    update: jest.Mock;
    verifyEmail: jest.Mock;
  };

  beforeEach(() => {
    repository = {
      create: jest.fn(),
      findByToken: jest.fn(),
      findUniqueByEmail: jest.fn(),
      findFirstByEmailOrAlias: jest.fn(),
      update: jest.fn(),
      verifyEmail: jest.fn(),
    };

    service = new UsersService(repository as unknown as UserRepository);
  });

  it('cria um usuário através do repositório', async () => {
    const data = {
      email: 'new@example.com',
      alias: 'newuser',
      password: 'hashedPassword',
    };
    const created = { id: '1', email: data.email, alias: data.alias };
    repository.create.mockResolvedValue(created);

    await expect(service.create(data)).resolves.toEqual(created);
    expect(repository.create).toHaveBeenCalledWith(data);
  });

  it('busca usuário por e-mail', async () => {
    const user = { id: '1', email: 'test@example.com' };
    repository.findUniqueByEmail.mockResolvedValue(user);

    await expect(service.findByEmail(user.email)).resolves.toEqual(user);
    expect(repository.findUniqueByEmail).toHaveBeenCalledWith(user.email);
  });

  it('busca usuário por e-mail ou alias', async () => {
    const user = { id: '1', email: 'test@example.com', alias: 'test' };
    repository.findFirstByEmailOrAlias.mockResolvedValue(user);

    await expect(
      service.findFirstByEmailOrAlias(user.email, user.alias),
    ).resolves.toEqual(user);
    expect(repository.findFirstByEmailOrAlias).toHaveBeenCalledWith(
      user.email,
      user.alias,
    );
  });

  it('busca usuário pelo token de verificação', async () => {
    const user = { id: '1', verificationToken: 'token' };
    repository.findByToken.mockResolvedValue(user);

    await expect(service.findByToken('token')).resolves.toEqual(user);
    expect(repository.findByToken).toHaveBeenCalledWith('token');
  });

  it('atualiza a senha do usuário', async () => {
    repository.update.mockResolvedValue({ id: '1' });

    await service.updatePassword('1', 'new-hash');

    expect(repository.update).toHaveBeenCalledWith('1', {
      password: 'new-hash',
    });
  });

  it('verifica o e-mail pelo token', async () => {
    const verified = { id: '1', isVerified: true };
    repository.verifyEmail.mockResolvedValue(verified);

    await expect(service.verifyEmail('token')).resolves.toEqual(verified);
    expect(repository.verifyEmail).toHaveBeenCalledWith('token');
  });
});
