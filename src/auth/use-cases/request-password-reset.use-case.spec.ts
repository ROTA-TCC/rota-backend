jest.mock('nanoid', () => ({ nanoid: jest.fn(() => 'a'.repeat(32)) }));
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { RequestPasswordResetUseCase } from './request-password-reset.use-case';
import { UsersService } from '../../users/services/users.service';
import { PasswordResetRepository } from '../repositories/password-reset.repository';
import { PasswordResetRequestedEvent } from '../events/password-reset-requested.event';

describe('RequestPasswordResetUseCase', () => {
  let useCase: RequestPasswordResetUseCase;

  const findByEmail = jest.fn<Promise<unknown>, [string]>();
  const invalidateAllForUser = jest.fn<Promise<unknown[]>, [string]>();
  const create = jest.fn<Promise<unknown>, [string, string, Date]>();
  const emit = jest.fn<void, [string, PasswordResetRequestedEvent]>();

  beforeEach(async () => {
    findByEmail.mockReset();
    invalidateAllForUser.mockReset().mockResolvedValue([]);
    create.mockReset().mockResolvedValue({});
    emit.mockReset();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RequestPasswordResetUseCase,
        {
          provide: UsersService,
          useValue: { findByEmail },
        },
        {
          provide: PasswordResetRepository,
          useValue: { invalidateAllForUser, create },
        },
        {
          provide: EventEmitter2,
          useValue: { emit },
        },
      ],
    }).compile();

    useCase = module.get<RequestPasswordResetUseCase>(
      RequestPasswordResetUseCase,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('invalidates previous tokens, stores a new one and emits the email event', async () => {
    const user = { id: 'user-1', email: 'user@example.com' };
    findByEmail.mockResolvedValue(user);

    await useCase.execute(user.email, 'request-1');

    expect(invalidateAllForUser).toHaveBeenCalledWith(user.id);
    expect(create).toHaveBeenCalledWith(
      user.id,
      expect.any(String),
      expect.any(Date),
    );

    const [, token, expiresAt] = create.mock.calls[0];
    expect(token).toHaveLength(32);
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(3_590_000);
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);

    expect(emit).toHaveBeenCalledWith(
      'password.reset.requested',
      expect.any(PasswordResetRequestedEvent),
    );
    const event = emit.mock.calls[0][1];
    expect(event).toMatchObject({
      email: user.email,
      token,
      requestId: 'request-1',
    });

    expect(invalidateAllForUser.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0],
    );
  });

  it('does not reveal whether an unknown email is registered', async () => {
    findByEmail.mockResolvedValue(null);

    await expect(
      useCase.execute('unknown@example.com', 'request-2'),
    ).resolves.toBeUndefined();

    expect(invalidateAllForUser).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});
