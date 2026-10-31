import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

function firstHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  const trimmed = candidate?.trim();
  return trimmed || undefined;
}

export function extractRefreshToken(request: Request): string | undefined {
  const bodyToken = (request.body as { refreshToken?: unknown } | undefined)
    ?.refreshToken;
  if (typeof bodyToken === 'string' && bodyToken.trim()) {
    return bodyToken.trim();
  }

  const cookieToken = (
    request.cookies as Record<string, unknown> | undefined
  )?.['refreshToken'];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  return firstHeaderValue(request.headers['x-refresh-token']);
}

export const RefreshToken = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    return extractRefreshToken(ctx.switchToHttp().getRequest<Request>());
  },
);
