import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export const DeviceId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const value = request.headers['x-device-id'];
    const candidate = Array.isArray(value) ? value[0] : value;
    return candidate?.trim() || undefined;
  },
);
