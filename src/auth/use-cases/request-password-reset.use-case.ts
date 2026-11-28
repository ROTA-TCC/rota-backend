import { Injectable, Logger } from '@nestjs/common';
import { UsersService } from '../../users/services/users.service';
import { PasswordResetRepository } from '../repositories/password-reset.repository';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PasswordResetRequestedEvent } from '../events/password-reset-requested.event';
import { nanoid } from 'nanoid';

@Injectable()
export class RequestPasswordResetUseCase {
  private readonly logger = new Logger(RequestPasswordResetUseCase.name);

  constructor(
    private readonly userService: UsersService,
    private readonly passwordResetRepository: PasswordResetRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async execute(email: string, requestId?: string) {
    const user = await this.userService.findByEmail(email);

    // Não revelar se o e-mail existe na base (enumeração de usuários).
    if (!user) {
      this.logger.warn(
        `Password reset requested for an unknown email [ID: ${requestId || 'N/A'}]`,
      );
      return;
    }

    // Um novo pedido invalida os tokens de recuperação ainda não utilizados.
    await this.passwordResetRepository.invalidateAllForUser(user.id);

    const token = nanoid(32);
    const expiresAt = new Date(Date.now() + 3600000); // 1 hora

    await this.passwordResetRepository.create(user.id, token, expiresAt);

    this.eventEmitter.emit(
      'password.reset.requested',
      new PasswordResetRequestedEvent(user.email, token, requestId),
    );
  }
}
