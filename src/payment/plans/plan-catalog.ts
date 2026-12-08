import type { Plan } from '../../drizzle/schema';

export const DEFAULT_PRO_PRICE_CENTS = 4990;
export const DEFAULT_PRO_TRIAL_DAYS = 7;
export const DEFAULT_PRO_PRODUCT_EXTERNAL_ID = 'rota-pro-monthly-trial7-v1';
export const BILLING_INTERVAL = 'MONTHLY';

export interface PlanCatalogItem {
  id: Plan;
  name: string;
  description: string;
  priceCents: number;
  priceLabel: string;
  currency: 'BRL';
  interval: typeof BILLING_INTERVAL | null;
  intervalLabel: string | null;
  trialDays: number;
  benefits: string[];
  highlighted: boolean;
  purchasable: boolean;
}

export interface PaidPlanDefinition {
  id: 'PRO';
  amount: number;
  productExternalId: string;
  productName: string;
  productDescription: string;
  interval: typeof BILLING_INTERVAL;
  trialDays: number;
}

export const PLAN_BENEFITS: Record<Plan, string[]> = {
  GRATIS: [
    'Registro de corridas e pedaladas',
    'Publicações no feed e nos clubes',
    'Metas e desafios essenciais',
  ],
  PRO: [
    'Tudo do plano Grátis',
    'Análises avançadas de desempenho',
    'Metas e desafios ilimitados',
    'Badge PRO no perfil',
    'Suporte prioritário',
  ],
};

export function formatCentsToBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

export function buildPlanCatalog(options: {
  proPriceCents: number;
  trialDays: number;
}): PlanCatalogItem[] {
  return [
    {
      id: 'GRATIS',
      name: 'Grátis',
      description: 'O essencial para começar a se movimentar.',
      priceCents: 0,
      priceLabel: 'R$ 0,00',
      currency: 'BRL',
      interval: null,
      intervalLabel: null,
      trialDays: 0,
      benefits: PLAN_BENEFITS.GRATIS,
      highlighted: false,
      purchasable: false,
    },
    {
      id: 'PRO',
      name: 'PRO',
      description: 'Evolua com análises e recursos exclusivos.',
      priceCents: options.proPriceCents,
      priceLabel: formatCentsToBRL(options.proPriceCents),
      currency: 'BRL',
      interval: BILLING_INTERVAL,
      intervalLabel: 'por mês',
      trialDays: options.trialDays,
      benefits: PLAN_BENEFITS.PRO,
      highlighted: true,
      purchasable: true,
    },
  ];
}

export function buildPaidPlanDefinition(options: {
  amount: number;
  trialDays: number;
  productExternalId: string;
}): PaidPlanDefinition {
  return {
    id: 'PRO',
    amount: options.amount,
    productExternalId: options.productExternalId,
    productName: 'Rota PRO — Plano mensal',
    productDescription: 'Assinatura mensal do Rota PRO',
    interval: BILLING_INTERVAL,
    trialDays: options.trialDays,
  };
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Soma meses preservando o dia, com clamp para meses mais curtos. */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0,
  ).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}
