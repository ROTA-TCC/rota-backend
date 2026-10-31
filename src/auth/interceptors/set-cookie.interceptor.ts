import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { CookieOptions, Request, Response } from 'express';

interface AuthData {
  clearCookie?: boolean;
  refreshToken?: string;
  expiresAt?: Date;
  [key: string]: any;
}

const REFRESH_TOKEN_COOKIE = 'refreshToken';

@Injectable()
export class SetCookieInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const isMobile = this.isMobileClient(request);

    return next.handle().pipe(
      map((data: AuthData) => {
        if (!data || typeof data !== 'object') {
          return data;
        }

        if (data.clearCookie) {
          if (!isMobile) {
            response.clearCookie(
              REFRESH_TOKEN_COOKIE,
              this.cookieOptions(request),
            );
          }
          delete data.clearCookie;
        }

        if (data.refreshToken) {
          if (isMobile) {
            // Clientes mobile gerenciam o refresh token no corpo da resposta.
            delete data.expiresAt;
          } else {
            response.cookie(REFRESH_TOKEN_COOKIE, data.refreshToken, {
              ...this.cookieOptions(request),
              expires: data.expiresAt,
            });

            delete data.refreshToken;
            delete data.expiresAt;
          }
        }

        return data;
      }),
    );
  }

  private cookieOptions(request: Request): CookieOptions {
    return {
      httpOnly: true,
      secure: this.isSecureRequest(request),
      sameSite: 'lax',
      path: '/',
    };
  }

  private isMobileClient(request: Request): boolean {
    const header = request.headers['x-client-type'];
    const clientType = Array.isArray(header) ? header[0] : header;

    return clientType?.trim().toLowerCase() === 'mobile';
  }

  private isSecureRequest(request: Request): boolean {
    if (request.secure) {
      return true;
    }

    const forwardedProto = request.headers['x-forwarded-proto'];
    const proto = Array.isArray(forwardedProto)
      ? forwardedProto[0]
      : forwardedProto;

    if (proto?.split(',')[0]?.trim().toLowerCase() === 'https') {
      return true;
    }

    return process.env.NODE_ENV === 'production';
  }
}
