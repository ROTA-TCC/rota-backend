import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { PaymentController } from './payment.controller';
import { AbacatePayGateway } from './gateways/abacatepay.gateway';
import { SubscriptionService } from './services/subscription.service';
import { PlanGuard } from './guards/plan.guard';
import { PAYMENT_GATEWAY } from './interfaces/payment-gateway.interface';

@Module({
  imports: [HttpModule],
  providers: [
    SubscriptionService,
    PlanGuard,
    {
      provide: PAYMENT_GATEWAY,
      useClass: AbacatePayGateway,
    },
  ],
  controllers: [PaymentController],
  exports: [SubscriptionService, PlanGuard],
})
export class PaymentModule {}
