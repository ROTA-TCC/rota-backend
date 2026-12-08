import { SetMetadata } from '@nestjs/common';
import type { Plan } from '../../drizzle/schema';

export const REQUIRE_PLAN_KEY = 'require-plan';

/** Restringe um endpoint a usuários com o plano efetivo informado. */
export const RequirePlan = (plan: Plan) => SetMetadata(REQUIRE_PLAN_KEY, plan);
