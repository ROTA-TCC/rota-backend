jest.mock('@nestjs/jwt', () => ({ JwtService: class JwtService {} }));

import { Test, TestingModule } from '@nestjs/testing';
import { LoginUserUseCase } from './login-user.use-case';
import { UsersService } from '../../users/services/users.service';
import { SecurityService } from '../services/security.service';
import { TwoFactorService } from '../services/two-factor.service';

describe('LoginUserUseCase', () => {
  let useCase: LoginUserUseCase;
  let usersService: UsersService;
  let securityService: SecurityService;
  let twoFactorService: TwoFactorService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoginUserUseCase,
        {
          provide: UsersService,
          useValue: { findByEmail: jest.fn() },
        },
        {
          provide: SecurityService,
          useValue: { comparePassword: jest.fn().mockResolvedValue(true) },
        },
        {
          provide: TwoFactorService,
          useValue: {
            isNewDevice: jest.fn().mockResolvedValue(false),
            logDevice: jest.fn(),
            generateAndSendCode: jest.fn(),
            createPartialToken: jest.fn().mockReturnValue('partial-token'),
          },
        },
      ],
    }).compile();

    useCase = module.get<LoginUserUseCase>(LoginUserUseCase);
    usersService = module.get<UsersService>(UsersService);
    securityService = module.get<SecurityService>(SecurityService);
    twoFactorService = module.get<TwoFactorService>(TwoFactorService);
  });

  it('authenticates a user successfully', async () => {
    const credentials = { email: 'test@example.com', password: 'password123' };
    const user = {
      id: '1',
      email: 'test@example.com',
      password: 'hash',
      is2faEnabled: false,
    };
    (usersService.findByEmail as jest.Mock).mockResolvedValue(user);

    const comparePassword = jest.spyOn(securityService, 'comparePassword');

    const result = await useCase.execute(
      credentials,
      '127.0.0.1',
      'Mozilla/5.0',
    );

    expect(result).toEqual({ requires2fa: false });
    expect(comparePassword).toHaveBeenCalledWith(
      credentials.password,
      user.password,
    );
  });

  it('returns a partial token when 2FA is enabled', async () => {
    const user = {
      id: '1',
      email: 'test@example.com',
      password: 'hash',
      is2faEnabled: true,
    };
    (usersService.findByEmail as jest.Mock).mockResolvedValue(user);

    const generateAndSendCode = jest.spyOn(
      twoFactorService,
      'generateAndSendCode',
    );

    const result = await useCase.execute(
      { email: 'test@example.com', password: 'password123' },
      '127.0.0.1',
      'Mozilla/5.0',
    );

    expect(result).toEqual({
      requires2fa: true,
      partialToken: 'partial-token',
    });
    expect(generateAndSendCode).toHaveBeenCalledWith(user);
  });

  it('rejects a social-only account when password is null', async () => {
    const user = {
      id: '1',
      email: 'test@example.com',
      password: null,
      is2faEnabled: false,
    };
    (usersService.findByEmail as jest.Mock).mockResolvedValue(user);

    const comparePassword = jest.spyOn(securityService, 'comparePassword');

    await expect(
      useCase.execute(
        { email: 'test@example.com', password: 'password123' },
        '127.0.0.1',
        'Mozilla/5.0',
      ),
    ).rejects.toThrow('Invalid credentials');

    expect(comparePassword).not.toHaveBeenCalled();
  });
});
