jest.mock('@nestjs/bullmq', () => {
  const { Inject } =
    jest.requireActual<typeof import('@nestjs/common')>('@nestjs/common');
  return {
    InjectQueue: () => Inject('MAIL_QUEUE'),
    getQueueToken: () => 'MAIL_QUEUE',
  };
});
jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;

  const add = jest.fn<Promise<unknown>, [string, unknown, unknown]>();

  beforeEach(async () => {
    add.mockReset().mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: getQueueToken('mail'),
          useValue: { add },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config: Record<string, string> = {
                FRONTEND_URL: 'http://localhost:3000',
                FRONTEND_PASSWORD_RESET_PATH: '/auth/reset-password',
              };
              return config[key];
            }),
          },
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('should add welcome email to queue', async () => {
    const email = 'test@example.com';
    const alias = 'testuser';

    await service.sendWelcomeEmail(email, alias);

    expect(add).toHaveBeenCalledWith(
      'welcome',
      {
        to: email,
        subject: 'Bem-vindo ao Nosso Sistema!',
        template: 'welcome',
        context: { alias },
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      },
    );
  });

  it('should enqueue the password reset email with a link to the frontend', async () => {
    await service.sendPasswordResetEmail('user@example.com', 'reset-token');

    expect(add).toHaveBeenCalledWith(
      'password-reset',
      {
        to: 'user@example.com',
        subject: 'Redefinição de Senha',
        template: 'password-reset',
        context: {
          token: 'reset-token',
          resetUrl:
            'http://localhost:3000/auth/reset-password?token=reset-token',
          expirationTime: '1 hora',
        },
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      },
    );
  });
});
