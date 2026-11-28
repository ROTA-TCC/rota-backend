import { Controller, Post, Get, Body, UseInterceptors } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthFacade } from '../services/auth.facade';
import { AccountFacade } from '../services/account.facade';
import { LoginDto, RegisterDto, TwoFactorVerifyDto } from '../dtos/auth.dto';
import { SetCookieInterceptor } from '../interceptors/set-cookie.interceptor';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { RefreshToken } from '../decorators/refresh-token.decorator';
import { DeviceId } from '../decorators/device-id.decorator';
import { IpAddress } from '../decorators/ip-address.decorator';
import { UserAgent } from '../decorators/user-agent.decorator';
import { RefreshTokenDto } from '../dtos/refresh-token.dto';
import {
  ApiTags,
  ApiOperation,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiTooManyRequestsResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
  ApiHeader,
  ApiBody,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

@ApiTags('Autenticação')
@ApiHeader({
  name: 'X-Client-Type',
  required: false,
  description:
    'Tipo do cliente. Use "mobile" para receber o refresh token no corpo.',
  enum: ['web', 'mobile'],
})
@ApiHeader({
  name: 'X-Device-Id',
  required: false,
  description:
    'Identificador estável do dispositivo, usado na validação da sessão.',
})
@Controller('auth')
@UseInterceptors(TransformInterceptor, SetCookieInterceptor)
export class AuthController {
  constructor(
    private readonly authFacade: AuthFacade,
    private readonly accountFacade: AccountFacade,
    private readonly configService: ConfigService,
  ) {}

  @Get('oauth/providers')
  @ApiOperation({ summary: 'Provedores de login social disponíveis' })
  oauthProviders() {
    const googleEnabled =
      this.configService.get<string>('OAUTH_GOOGLE_ENABLED') === 'true' &&
      Boolean(this.configService.get<string>('GOOGLE_CLIENT_ID'));
    const facebookEnabled =
      this.configService.get<string>('OAUTH_FACEBOOK_ENABLED') === 'true' &&
      Boolean(this.configService.get<string>('FACEBOOK_APP_ID'));

    return { google: googleEnabled, facebook: facebookEnabled };
  }

  @Post('register')
  @ApiOperation({
    summary: 'Registrar novo usuário',
    description: 'Cria uma conta de usuário com alias único, e-mail e senha.',
  })
  @ApiCreatedResponse({ description: 'Usuário criado com sucesso.' })
  @ApiBadRequestResponse({
    description: 'Dados inválidos ou alias/e-mail já em uso.',
  })
  async register(@Body() registrationData: RegisterDto) {
    return this.accountFacade.register(registrationData);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  @ApiOperation({
    summary: 'Autenticar usuário',
    description:
      'Valida credenciais. Se o 2FA estiver ativo, retorna 202 com partialToken.',
  })
  @ApiOkResponse({ description: 'Login bem sucedido.' })
  @ApiResponse({
    status: 202,
    description: '2FA necessário.',
  })
  @ApiUnauthorizedResponse({ description: 'E-mail ou senha incorretos.' })
  @ApiTooManyRequestsResponse({
    description: 'Muitas tentativas. Tente novamente em 1 minuto.',
  })
  async login(
    @Body() credentials: LoginDto,
    @IpAddress() ipAddress: string,
    @UserAgent() userAgent: string,
    @DeviceId() deviceId?: string,
  ) {
    return this.authFacade.login(credentials, ipAddress, userAgent, deviceId);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Atualizar token de acesso' })
  @ApiCookieAuth('refreshToken')
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiOkResponse({ description: 'Token atualizado com sucesso.' })
  @ApiUnauthorizedResponse({
    description: 'Refresh Token inválido ou expirado.',
  })
  async refresh(
    @Body() body: RefreshTokenDto,
    @RefreshToken() token: string | undefined,
    @UserAgent() userAgent: string,
    @DeviceId() deviceId?: string,
  ) {
    return this.authFacade.refresh(
      token ?? body?.refreshToken,
      userAgent,
      deviceId,
    );
  }

  @Post('logout')
  @ApiOperation({ summary: 'Encerrar sessão' })
  @ApiCookieAuth('refreshToken')
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiOkResponse({ description: 'Logout realizado com sucesso.' })
  async logout(@Body() body: RefreshTokenDto, @RefreshToken() token?: string) {
    return this.authFacade.logout(token ?? body?.refreshToken);
  }

  @Post('verify-2fa')
  @ApiOperation({ summary: 'Verificar código 2FA' })
  @ApiOkResponse({
    description: '2FA verificado. Sessão iniciada.',
  })
  @ApiUnauthorizedResponse({
    description: 'Código inválido ou token parcial expirado.',
  })
  async verify2fa(
    @Body() verifyDto: TwoFactorVerifyDto,
    @IpAddress() ipAddress: string,
    @UserAgent() userAgent: string,
    @DeviceId() deviceId?: string,
  ) {
    return this.authFacade.verify2fa(
      verifyDto.partialToken,
      verifyDto.code,
      ipAddress,
      userAgent,
      deviceId,
    );
  }
}
