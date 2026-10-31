import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRepository } from '../../users/repositories/user.repository';
import { TwoFactorStrategyRegistry } from './two-factor-strategy.registry';
import { DeviceMonitorService } from './device-monitor.service';
import {
  TWO_FACTOR_TOKEN_AUDIENCE,
  TWO_FACTOR_TOKEN_EXPIRES_IN,
  TWO_FACTOR_TOKEN_TYPE,
} from '../constants/auth-token.constants';

@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly strategyRegistry: TwoFactorStrategyRegistry,
    private readonly deviceMonitor: DeviceMonitorService,
    private readonly jwtService: JwtService,
  ) {}

  createPartialToken(userId: string): string {
    return this.jwtService.sign(
      { sub: userId, typ: TWO_FACTOR_TOKEN_TYPE },
      {
        expiresIn: TWO_FACTOR_TOKEN_EXPIRES_IN,
        audience: TWO_FACTOR_TOKEN_AUDIENCE,
      },
    );
  }

  async verifyPartialToken(partialToken: string) {
    try {
      const payload = this.jwtService.verify<{
        sub: string;
        typ?: string;
        aud?: string | string[];
      }>(partialToken, { audience: TWO_FACTOR_TOKEN_AUDIENCE });

      if (payload.typ !== TWO_FACTOR_TOKEN_TYPE) {
        throw new UnauthorizedException('Invalid or expired 2FA token');
      }

      const user = await this.findUser(payload.sub);

      if (!user) {
        throw new UnauthorizedException('Invalid or expired 2FA token');
      }

      return user;
    } catch {
      throw new UnauthorizedException('Invalid or expired 2FA token');
    }
  }

  async validateCode(userId: string, code: string) {
    const user = await this.findUser(userId);

    if (!user || !this.verifyCode(user, code)) {
      throw new UnauthorizedException('Invalid or expired 2FA code');
    }

    await this.clear2faCode(userId);
    return user;
  }

  async generateAndSendCode(
    user: { id: string; email: string },
    strategyName = 'email',
  ): Promise<void> {
    const strategy = this.strategyRegistry.getStrategy(strategyName);
    const code = await strategy.generateCode(user.id);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutos

    await this.userRepository.update2faCode(user.id, code, expiresAt);
    await strategy.sendCode(user.email, code);

    this.logger.log(`2FA code sent via ${strategyName} to ${user.email}`);
  }

  verifyCode(
    user: {
      id: string;
      twoFactorCode: string | null;
      twoFactorExpiresAt: Date | null;
    },
    code: string,
    strategyName = 'email',
  ): boolean {
    if (!user.twoFactorCode || !user.twoFactorExpiresAt) return false;
    if (user.twoFactorExpiresAt < new Date()) return false;

    const strategy = this.strategyRegistry.getStrategy(strategyName);
    return strategy.verifyCode(code, user.twoFactorCode);
  }

  async isNewDevice(userId: string, userAgent: string): Promise<boolean> {
    return this.deviceMonitor.isNewDevice(userId, userAgent);
  }

  async logDevice(userId: string, userAgent: string): Promise<void> {
    return this.deviceMonitor.logDevice(userId, userAgent);
  }

  async clear2faCode(userId: string): Promise<void> {
    await this.userRepository.clear2faCode(userId);
  }

  async enable(userId: string): Promise<void> {
    await this.userRepository.update(userId, { is2faEnabled: true });
  }

  async disable(userId: string): Promise<void> {
    await this.userRepository.update(userId, { is2faEnabled: false });
  }

  async findUser(userId: string) {
    return this.userRepository.findById(userId);
  }
}
