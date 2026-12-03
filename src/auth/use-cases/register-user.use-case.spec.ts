import { UsersService } from '../../users/services/users.service';
import { SecurityService } from '../services/security.service';
import { RegisterUserUseCase } from './register-user.use-case';

describe('RegisterUserUseCase', () => {
  let useCase: RegisterUserUseCase;
  let userService: { create: jest.Mock };
  let securityService: { hashPassword: jest.Mock };

  beforeEach(() => {
    userService = {
      create: jest.fn(),
    };
    securityService = {
      hashPassword: jest.fn().mockResolvedValue('hashed_password'),
    };

    useCase = new RegisterUserUseCase(
      userService as unknown as UsersService,
      securityService as unknown as SecurityService,
    );
  });

  it('registra um usuário com a senha hasheada', async () => {
    const dto = {
      email: 'test@example.com',
      password: 'password123',
      alias: 'tester',
    };
    const created = { id: '1', email: dto.email, alias: dto.alias };
    userService.create.mockResolvedValue(created);

    await expect(useCase.execute(dto)).resolves.toEqual(created);
    expect(securityService.hashPassword).toHaveBeenCalledWith('password123');
    expect(userService.create).toHaveBeenCalledWith({
      ...dto,
      password: 'hashed_password',
    });
  });
});
