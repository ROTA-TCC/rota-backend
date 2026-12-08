import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Plan } from '../../drizzle/schema';
import { REQUIRE_PLAN_KEY } from '../decorators/require-plan.decorator';
import { SubscriptionService } from '../services/subscription.service';

interface AuthenticatedRequest {
  user?: { sub?: string };
}

@Injectable()
export class PlanGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPlan = this.reflector.getAllAndOverride<Plan | undefined>(
      REQUIRE_PLAN_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPlan) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = request.user?.sub;
    if (!userId) throw new ForbiddenException('Usuário não autenticado');

    const effectivePlan =
      await this.subscriptionService.getEffectivePlan(userId);

    if (requiredPlan === 'PRO' && effectivePlan !== 'PRO') {
      throw new ForbiddenException(
        'Este recurso está disponível apenas no plano PRO.',
      );
    }

    return true;
  }
}
