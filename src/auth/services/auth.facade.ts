import { Injectable, UnauthorizedException } from '@nestjs/common';
import { LoginUserUseCase } from '../use-cases/login-user.use-case';
import { SessionService } from '../services/session.service';
import {
  AuthMapper,
  AuthResponseWithRefreshToken,
} from '../mappers/auth.mapper';
import { TwoFactorService } from '../services/two-factor.service';
import { UsersService } from '../../users/services/users.service';

import { LoginDto } from '@ROTA-TCC/types';

type AuthRefreshResponse = AuthResponseWithRefreshToken & {
  message: string;
};

@Injectable()
export class AuthFacade {
  constructor(
    private readonly loginUserUseCase: LoginUserUseCase,
    private readonly sessionService: SessionService,
    private readonly authMapper: AuthMapper,
    private readonly twoFactorService: TwoFactorService,
    private readonly userService: UsersService,
  ) {}

  async login(
    credentials: LoginDto,
    ipAddress: string,
    userAgent: string,
    deviceId?: string,
  ) {
    const authResult = await this.loginUserUseCase.execute(
      credentials,
      ipAddress,
      userAgent,
      deviceId,
    );

    if (authResult.requires2fa) {
      return {
        requires2fa: true,
        partialToken: authResult.partialToken,
      };
    }

    // Reusa a MESMA resolução de identidade do login (e-mail OU alias, case-insensitive em e-mail).
    const identifier = credentials.email.trim();
    const user = await this.userService.findFirstByEmailOrAlias(
      identifier.toLowerCase(),
      identifier,
    );
    if (!user) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    const session = await this.sessionService.create(
      user.id,
      ipAddress,
      userAgent,
      !!credentials.rememberMe,
      user.role,
      user.isVerified,
      deviceId,
    );

    const response = this.authMapper.toAuthResponse(user, session);

    return { ...response, message: 'Login successful' };
  }

  async refresh(
    token: string | undefined,
    userAgent: string,
    deviceId?: string,
  ): Promise<AuthRefreshResponse> {
    if (!token) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const response = await this.sessionService.refresh(
      token,
      userAgent,
      deviceId,
    );

    if (!response.user) {
      throw new UnauthorizedException('Sessão inválida ou token já utilizado');
    }

    return {
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
      user: this.authMapper.toUserResponse(response.user),
      message: 'Token refreshed successfully',
    };
  }

  async logout(token?: string) {
    if (token) {
      await this.sessionService.revokeByToken(token);
    }

    return {
      message: 'Logged out successfully',
      clearCookie: true,
    };
  }

  async verify2fa(
    partialToken: string,
    code: string,
    ipAddress: string,
    userAgent: string,
    deviceId?: string,
  ) {
    const user = await this.twoFactorService.verifyPartialToken(partialToken);
    await this.twoFactorService.validateCode(user.id, code);

    const session = await this.sessionService.create(
      user.id,
      ipAddress,
      userAgent,
      false,
      user.role,
      user.isVerified,
      deviceId,
    );

    const response = this.authMapper.toAuthResponse(user, session);

    return { ...response, message: '2FA verification successful' };
  }
}
