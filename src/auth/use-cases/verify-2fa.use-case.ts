import { Injectable, UnauthorizedException } from '@nestjs/common';
import { TwoFactorService } from '../services/two-factor.service';

@Injectable()
export class VerifyTwoFactorUseCase {
  constructor(private readonly twoFactorService: TwoFactorService) {}

  async execute(partialToken: string, code: string) {
    try {
      const user = await this.twoFactorService.verifyPartialToken(partialToken);

      if (!this.twoFactorService.verifyCode(user, code)) {
        throw new UnauthorizedException('Invalid or expired 2FA code');
      }

      await this.twoFactorService.clear2faCode(user.id);
      return user;
    } catch {
      throw new UnauthorizedException('Invalid or expired 2FA token');
    }
  }
}
