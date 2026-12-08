import { Injectable } from '@nestjs/common';
import { randomInt, timingSafeEqual } from 'crypto';
import { ITwoFactorStrategy } from '../../interfaces/two-factor-strategy.interface';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TwoFactorCodeGeneratedEvent } from '../../events/two-factor-code-generated.event';

@Injectable()
export class EmailTwoFactorStrategy implements ITwoFactorStrategy {
  readonly name = 'email';

  constructor(private readonly eventEmitter: EventEmitter2) {}

  async generateCode(): Promise<string> {
    // Código numérico de 6 dígitos CRIPTO-aleatório (não Math.random).
    return randomInt(100000, 1000000).toString();
  }

  async sendCode(userEmail: string, code: string): Promise<void> {
    this.eventEmitter.emit(
      'two.factor.code.generated',
      new TwoFactorCodeGeneratedEvent(userEmail, code),
    );
  }

  verifyCode(providedCode: string, storedCode: string): boolean {
    // Comparação em TEMPO CONSTANTE (evita timing attacks).
    const a = Buffer.from(String(providedCode));
    const b = Buffer.from(String(storedCode));
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
