export interface JwtPayload {
  sub: string;
  role: string;
  isVerified: boolean;
  sessionId?: string;
  typ?: string;
  aud?: string | string[];
}

declare module 'express' {
  interface Request {
    user: JwtPayload;
  }
}
