jest.mock('../services/session.service', () => ({
  SessionService: class SessionService {},
}));

import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ResetPasswordUseCase } from './reset-password.use-case';
import { UsersService } from '../../users/services/users.service';
import { PasswordResetRepository } from '../repositories/password-reset.repository';
import { SecurityService } from '../services/security.service';
import { SessionService } from '../services/session.service';

type ResetRecord = {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
  user: { id: string; email: string };
};

describe('ResetPasswordUseCase', () => {
  let useCase: ResetPasswordUseCase;

  const validReset: ResetRecord = {
    id: 'reset-1',
    userId: 'user-1',
    token: 'valid-token',
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: null,
    createdAt: new Date(),
    user: { id: 'user-1', email: 'user@example.com' },
  };

  const findByToken = jest.fn<Promise<ResetRecord | null>, [string]>();
  const markAsUsed = jest.fn<Promise<unknown>, [string]>();
  const updatePassword = jest.fn<Promise<unknown>, [string, string]>();
  const hashPassword = jest.fn<Promise<string>, [string]>();
  const revokeAll = jest.fn<Promise<unknown>, [string]>();

  beforeEach(async () => {
    findByToken.mockReset().mockResolvedValue(validReset);
    markAsUsed.mockReset().mockResolvedValue({});
    updatePassword.mockReset().mockResolvedValue({});
    hashPassword.mockReset().mockResolvedValue('new-hash');
    revokeAll.mockReset().mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ResetPasswordUseCase,
        {
          provide: UsersService,
          useValue: { updatePassword },
        },
        {
          provide: PasswordResetRepository,
          useValue: { findByToken, markAsUsed },
        },
        {
          provide: SecurityService,
          useValue: { hashPassword },
        },
        {
          provide: SessionService,
          useValue: { revokeAll },
        },
      ],
    }).compile();

    useCase = module.get<ResetPasswordUseCase>(ResetPasswordUseCase);
  });

  it('updates the password, revokes open sessions and consumes the token', async () => {
    await useCase.execute('valid-token', 'newPassword123');

    expect(hashPassword).toHaveBeenCalledWith('newPassword123');
    expect(updatePassword).toHaveBeenCalledWith('user-1', 'new-hash');
    expect(revokeAll).toHaveBeenCalledWith('user-1');
    expect(markAsUsed).toHaveBeenCalledWith('reset-1');
  });

  it.each([
    ['missing token', null],
    ['already used token', { ...validReset, usedAt: new Date() }],
    [
      'expired token',
      { ...validReset, expiresAt: new Date(Date.now() - 1000) },
    ],
  ])('rejects a %s', async (_description, reset) => {
    findByToken.mockResolvedValue(reset);

    await expect(
      useCase.execute('invalid-token', 'newPassword123'),
    ).rejects.toThrow(UnauthorizedException);

    expect(hashPassword).not.toHaveBeenCalled();
    expect(updatePassword).not.toHaveBeenCalled();
    expect(revokeAll).not.toHaveBeenCalled();
    expect(markAsUsed).not.toHaveBeenCalled();
  });

  it('rejects a password shorter than 8 characters without side effects', async () => {
    await expect(useCase.execute('valid-token', 'short')).rejects.toThrow(
      BadRequestException,
    );

    expect(hashPassword).not.toHaveBeenCalled();
    expect(updatePassword).not.toHaveBeenCalled();
    expect(revokeAll).not.toHaveBeenCalled();
    expect(markAsUsed).not.toHaveBeenCalled();
  });
});
