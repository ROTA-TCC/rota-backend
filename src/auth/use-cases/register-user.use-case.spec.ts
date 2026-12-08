import { EventEmitter2 } from '@nestjs/event-emitter';
import { UsersService } from '../../users/services/users.service';
import { SecurityService } from '../services/security.service';
import { RegisterUserUseCase } from './register-user.use-case';

describe('RegisterUserUseCase', () => {
  let useCase: RegisterUserUseCase;
  let userService: { create: jest.Mock };
  let securityService: { hashPassword: jest.Mock };
  let eventEmitter: { emit: jest.Mock };

  beforeEach(() => {
    userService = {
      create: jest.fn(),
    };
    securityService = {
      hashPassword: jest.fn().mockResolvedValue('hashed_password'),
    };
    eventEmitter = { emit: jest.fn() };

    useCase = new RegisterUserUseCase(
      userService as unknown as UsersService,
      securityService as unknown as SecurityService,
      eventEmitter as unknown as EventEmitter2,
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
      verificationToken: expect.any(String),
    });
  });

  it('persiste um verificationToken e emite user.created para envio de e-mail', async () => {
    const dto = {
      email: 'test@example.com',
      password: 'password123',
      alias: 'tester',
    };
    userService.create.mockResolvedValue({
      id: '1',
      email: dto.email,
      alias: dto.alias,
    });

    await useCase.execute(dto);

    const inserted = userService.create.mock.calls[0][0];
    expect(typeof inserted.verificationToken).toBe('string');
    expect(inserted.verificationToken.length).toBeGreaterThan(0);

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'user.created',
      expect.objectContaining({
        email: dto.email,
        verificationToken: inserted.verificationToken,
      }),
    );
  });
});
