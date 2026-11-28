import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { MailOptions } from '../mail.interfaces';

@Injectable()
export class MailService {
  constructor(
    @InjectQueue('mail') private mailQueue: Queue,
    private readonly configService: ConfigService,
  ) {}

  async sendWelcomeEmail(to: string, alias: string, requestId?: string) {
    const options: MailOptions = {
      to,
      subject: 'Bem-vindo ao Nosso Sistema!',
      template: 'welcome',
      context: { alias },
      requestId,
    };

    await this.mailQueue.add('welcome', options, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000,
      },
    });
  }

  async sendVerificationEmail(to: string, token: string, requestId?: string) {
    const options: MailOptions = {
      to,
      subject: 'Verifique seu e-mail',
      template: 'verify-email',
      context: { token },
      requestId,
    };

    await this.mailQueue.add('verify-email', options, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
  }

  async sendPasswordResetEmail(to: string, token: string, requestId?: string) {
    const options: MailOptions = {
      to,
      subject: 'Redefinição de Senha',
      template: 'password-reset',
      context: {
        token,
        resetUrl: this.buildPasswordResetUrl(token),
        expirationTime: '1 hora',
      },
      requestId,
    };

    await this.mailQueue.add('password-reset', options, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
  }

  private buildPasswordResetUrl(token: string): string {
    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL')?.split(',')[0].trim() ||
      'http://localhost:3000';
    const resetPath =
      this.configService.get<string>('FRONTEND_PASSWORD_RESET_PATH') ||
      '/auth/reset-password';

    const url = new URL(resetPath, frontendUrl);
    url.searchParams.set('token', token);
    return url.toString();
  }

  async send2faCode(to: string, code: string, requestId?: string) {
    const options: MailOptions = {
      to,
      subject: 'Seu código de verificação 2FA',
      template: 'two-factor-code',
      context: { code },
      requestId,
    };

    await this.mailQueue.add('two-factor-code', options, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
  }

  async sendSecurityAlert(to: string, alertType: string, requestId?: string) {
    const options: MailOptions = {
      to,
      subject: 'Alerta de Segurança',
      template: 'security-alert',
      context: { alertType },
      requestId,
    };

    await this.mailQueue.add('security-alert', options, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
  }
}
