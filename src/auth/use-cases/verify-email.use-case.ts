import { BadRequestException, Injectable } from '@nestjs/common';
import { UsersService } from '../../users/services/users.service';

@Injectable()
export class VerifyEmailUseCase {
  constructor(private readonly userService: UsersService) {}

  async execute(token: string) {
    const user = await this.userService.verifyEmail(token);
    if (!user) {
      // Token inexistente/já usado -> 400 limpo (não 500).
      throw new BadRequestException(
        'Token de verificação inválido ou expirado.',
      );
    }
    return user;
  }
}
