import { UnauthorizedException } from '@nestjs/common';
import { sessions, users } from '../../drizzle/schema';

type SessionWithUser =
  | (typeof sessions.$inferSelect & {
      user: typeof users.$inferSelect | null;
    })
  | null;

export class SessionValidatorPolicy {
  static validate(
    session: SessionWithUser,
    currentUserAgent: string,
    currentDeviceId?: string,
  ): void {
    if (!session) {
      throw new UnauthorizedException('Sessão inválida ou token já utilizado');
    }

    if (this.isExpired(session.expiresAt)) {
      throw new UnauthorizedException('Sessão expirada');
    }

    // Sessões novas são vinculadas ao device ID informado pelo cliente.
    if (session.deviceId) {
      if (!currentDeviceId || session.deviceId !== currentDeviceId) {
        throw new UnauthorizedException('Contexto de dispositivo inválido');
      }
      return;
    }

    // Compatibilidade: sessões antigas (sem deviceId) ainda são validadas
    // pelo User-Agent, que passa a ser usado apenas como fallback/auditoria.
    if (session.userAgent !== currentUserAgent) {
      throw new UnauthorizedException('Contexto de dispositivo inválido');
    }
  }

  private static isExpired(expiresAt: Date): boolean {
    return expiresAt < new Date();
  }
}
