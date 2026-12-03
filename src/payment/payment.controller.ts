import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { CreatePlanCheckoutDto } from './dtos/create-plan-checkout.dto';
import { CancelSubscriptionDto } from './dtos/cancel-subscription.dto';
import { SubscriptionService } from './services/subscription.service';

@ApiTags('Pagamentos')
@Controller('payment')
export class PaymentController {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly configService: ConfigService,
  ) {}

  @ApiOperation({ summary: 'Catálogo público de planos' })
  @Get('plans')
  @SkipThrottle()
  getPlans() {
    return this.subscriptionService.getCatalog();
  }

  @ApiOperation({
    summary: 'Redireciona o checkout para o deep link do aplicativo',
  })
  @Get('return')
  @SkipThrottle()
  redirectToApp(
    @Query('status') status: string | undefined,
    @Res() response: Response,
  ) {
    const deepLink =
      this.configService.get<string>('APP_DEEP_LINK') ?? 'rotafrontend://plans';
    const separator = deepLink.includes('?') ? '&' : '?';
    const target = `${deepLink}${separator}status=${encodeURIComponent(
      status ?? 'unknown',
    )}`;

    return response.redirect(302, target);
  }

  @ApiOperation({ summary: 'Plano atual, assinatura e últimas cobranças' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('subscription')
  getSubscription(@CurrentUser('sub') userId: string) {
    return this.subscriptionService.getOverview(userId);
  }

  @ApiOperation({ summary: 'Cria o checkout da assinatura PRO' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('checkout')
  createCheckout(
    @CurrentUser('sub') userId: string,
    @Body() dto: CreatePlanCheckoutDto,
  ) {
    return this.subscriptionService.createCheckout(userId, dto.plan);
  }

  @ApiOperation({
    summary: 'Reconcilia a assinatura com a AbacatePay após o checkout',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('subscription/sync')
  syncSubscription(@CurrentUser('sub') userId: string) {
    return this.subscriptionService.sync(userId);
  }

  @ApiOperation({ summary: 'Cancela a assinatura ativa do usuário' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('subscription/cancel')
  cancelSubscription(
    @CurrentUser('sub') userId: string,
    @Body() dto: CancelSubscriptionDto,
  ) {
    return this.subscriptionService.cancel(userId, dto?.reason);
  }

  @ApiOperation({ summary: 'Histórico paginado de cobranças' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('transactions')
  listTransactions(
    @CurrentUser('sub') userId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const parsedLimit = Number(limit);
    const parsedOffset = Number(offset);
    return this.subscriptionService.listTransactions(
      userId,
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 20,
      Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0,
    );
  }

  @ApiOperation({
    summary: 'Webhook de notificações da AbacatePay (secret + HMAC)',
  })
  @Post('webhook')
  @SkipThrottle()
  handleWebhook(
    @Headers('x-webhook-secret') headerSecret: string | undefined,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Query('webhookSecret') querySecret: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    if (!request.rawBody) {
      throw new BadRequestException(
        'Raw body não disponível. Verifique o bootstrap da aplicação.',
      );
    }

    return this.subscriptionService.handleWebhook({
      secret: headerSecret || querySecret,
      signature,
      rawBody: request.rawBody.toString('utf8'),
    });
  }
}
