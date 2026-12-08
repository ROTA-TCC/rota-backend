import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../../users/services/users.service';
import { SecurityService } from '../services/security.service';
import { TwoFactorService } from '../services/two-factor.service';
import type { LoginDto } from '@ROTA-TCC/types';
import { Password } from '../../common/domain/value-objects/password.vo';

@Injectable()
export class LoginUserUseCase {
  constructor(
    private readonly userService: UsersService,
    private readonly securityService: SecurityService,
    private readonly twoFactorService: TwoFactorService,
  ) {}

  async execute(
    credentials: LoginDto,
    ipAddress: string,
    userAgent: string,
    deviceId?: string,
  ) {
    const identifier = credentials.email.trim();
    const password = new Password(credentials.password);

    // Login aceita e-mail ou nome de usuário (alias).
    const user = await this.userService.findFirstByEmailOrAlias(
      identifier.toLowerCase(),
      identifier,
    );

    if (
      !user ||
      !user.password ||
      !(await this.securityService.comparePassword(
        password.toString(),
        user.password,
      ))
    ) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.is2faEnabled) {
      await this.twoFactorService.generateAndSendCode(user);
      return {
        requires2fa: true,
        partialToken: this.twoFactorService.createPartialToken(user.id),
      };
    }

    const deviceIdentifier = deviceId?.trim() || userAgent;
    const isNewDevice = await this.twoFactorService.isNewDevice(
      user.id,
      deviceIdentifier,
    );

    if (isNewDevice) {
      await this.twoFactorService.logDevice(user.id, deviceIdentifier);
    }

    return {
      requires2fa: false,
    };
  }
}
