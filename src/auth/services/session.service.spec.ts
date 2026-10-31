jest.mock('@nestjs/jwt', () => ({ JwtService: class JwtService {} }));

import { Test, TestingModule } from '@nestjs/testing';
import { SessionService } from './session.service';
import { SessionRepository } from '../repositories/session.repository';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';

describe('SessionService', () => {
  let service: SessionService;
  let repository: jest.Mocked<SessionRepository>;
  let jwtService: jest.Mocked<JwtService>;

  const buildSession = (overrides: Record<string, any> = {}) => ({
    id: 's1',
    userId: 'u1',
    userAgent: 'Mozilla/5.0',
    deviceId: 'device-1',
    expiresAt: new Date(Date.now() + 100000),
    user: { role: 'USER', isVerified: true },
    ...overrides,
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionService,
        {
          provide: SessionRepository,
          useValue: {
            create: jest.fn(),
            findUniqueWithUser: jest.fn(),
            update: jest.fn(),
            deleteManyByToken: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mockAccessToken'),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('test-secret'),
          },
        },
      ],
    }).compile();

    service = module.get<SessionService>(SessionService);
    repository = module.get(SessionRepository);
    jwtService = module.get(JwtService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a session successfully', async () => {
      const userId = 'user-1';
      const ipAddress = '127.0.0.1';
      const userAgent = 'Mozilla/5.0';

      const result = await service.create(
        userId,
        ipAddress,
        userAgent,
        false,
        'USER',
        true,
        'device-1',
      );

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          userAgent,
          deviceId: 'device-1',
        }),
      );
      expect(jwtService.sign).toHaveBeenCalled();
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
    });

    it('should persist a null deviceId when the client does not send one', async () => {
      await service.create('u1', '127.0.0.1', 'ua', false, 'USER', true);

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ deviceId: null }),
      );
    });

    it('should throw BadRequestException for invalid IP', async () => {
      await expect(
        service.create('u1', 'invalid-ip', 'ua', false, 'USER', true),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('refresh', () => {
    it('should rotate the refresh token for a matching device', async () => {
      const oldToken = 'old-refresh-token';
      const mockSession = buildSession();

      repository.findUniqueWithUser.mockResolvedValue(mockSession as any);
      repository.update.mockResolvedValue({ userId: 'u1' } as any);

      const result = await service.refresh(
        oldToken,
        'Another Browser',
        'device-1',
      );

      expect(repository.update).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({
          refreshToken: expect.any(String),
          expiresAt: expect.any(Date),
        }),
      );
      expect(result.refreshToken).not.toBe(oldToken);
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
    });

    it('should reject a refresh when the device id does not match', async () => {
      repository.findUniqueWithUser.mockResolvedValue(
        buildSession({ deviceId: 'device-1' }) as any,
      );

      await expect(
        service.refresh('token', 'Mozilla/5.0', 'device-2'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should reject a refresh when the device id is missing for a bound session', async () => {
      repository.findUniqueWithUser.mockResolvedValue(
        buildSession({ deviceId: 'device-1' }) as any,
      );

      await expect(service.refresh('token', 'Mozilla/5.0')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should fall back to User-Agent for legacy sessions without deviceId', async () => {
      repository.findUniqueWithUser.mockResolvedValue(
        buildSession({ deviceId: null, userAgent: 'Legacy Browser' }) as any,
      );
      repository.update.mockResolvedValue({ userId: 'u1' } as any);

      await expect(
        service.refresh('token', 'Legacy Browser'),
      ).resolves.toHaveProperty('refreshToken');

      await expect(
        service.refresh('token', 'Different Browser'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if device changes in a legacy session', async () => {
      const mockSession = buildSession({
        deviceId: null,
        userAgent: 'Other Browser',
      });

      repository.findUniqueWithUser.mockResolvedValue(mockSession as any);

      await expect(service.refresh('token', 'My Browser')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('should revoke the session identified by the refresh token', async () => {
      await service.revokeByToken('refresh-token');

      expect(repository.deleteManyByToken).toHaveBeenCalledWith(
        'refresh-token',
      );
    });
  });
});
