import { Injectable } from '@nestjs/common';
import { AuthResponse, AuthUserResponse } from '@ROTA-TCC/types';
import { UserMapper } from '../../users/mappers/user.mapper';

type UserResponseSource = { id: string; email: string; alias: string };

// Tipo local até o pacote @ROTA-TCC/types expor o refresh token na resposta.
export type AuthResponseWithRefreshToken = AuthResponse & {
  refreshToken?: string;
};

@Injectable()
export class AuthMapper {
  constructor(private readonly userMapper: UserMapper) {}

  toAuthResponse(
    user: UserResponseSource,
    session: { accessToken: string; refreshToken?: string },
  ): AuthResponseWithRefreshToken {
    return {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: this.userMapper.toResponse(user),
    };
  }

  toUserResponse(user: UserResponseSource): AuthUserResponse {
    return this.userMapper.toResponse(user);
  }
}
