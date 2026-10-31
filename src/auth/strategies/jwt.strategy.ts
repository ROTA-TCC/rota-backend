import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_TYPE,
} from '../constants/auth-token.constants';
import { JwtPayload } from '../interfaces/express-request.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private configService: ConfigService) {
    const secret = configService.get<string>('JWT_SECRET');

    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  validate(payload: JwtPayload & { sid?: string }) {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid token');
    }

    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const isAccessToken =
      payload.typ === ACCESS_TOKEN_TYPE &&
      audiences.includes(ACCESS_TOKEN_AUDIENCE);

    const isLegacyAccessToken = !payload.typ && payload.role !== undefined;

    if (!isAccessToken && !isLegacyAccessToken) {
      throw new UnauthorizedException('Invalid token type');
    }

    return {
      sub: payload.sub,
      role: payload.role,
      isVerified: payload.isVerified,
      sessionId: payload.sid ?? payload.sessionId,
    };
  }
}
