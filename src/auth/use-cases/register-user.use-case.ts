import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes } from 'crypto';
import { UsersService } from '../../users/services/users.service';
import { SecurityService } from '../services/security.service';
import type { RegisterDto } from '@ROTA-TCC/types';
import { Email } from '../../common/domain/value-objects/email.vo';
import { Password } from '../../common/domain/value-objects/password.vo';
import { UserCreatedEvent } from '../events/user-created.event';

@Injectable()
export class RegisterUserUseCase {
  constructor(
    private readonly userService: UsersService,
    private readonly securityService: SecurityService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async execute(registrationData: RegisterDto) {
    const email = new Email(registrationData.email);
    const password = new Password(registrationData.password);

    const hashedPassword = await this.securityService.hashPassword(
      password.toString(),
    );

    // Token de verificação de e-mail (cripto-aleatório, persistido no usuário).
    const verificationToken = randomBytes(32).toString('hex');

    const user = await this.userService.create({
      ...registrationData,
      email: email.toString(),
      password: hashedPassword,
      verificationToken,
    });

    // Emite 'user.created' -> AuthListener envia o e-mail de verificação.
    // O listener já captura/loga erros de envio; não derruba o cadastro.
    this.eventEmitter.emit(
      'user.created',
      new UserCreatedEvent(email.toString(), verificationToken),
    );

    return user;
  }
}
