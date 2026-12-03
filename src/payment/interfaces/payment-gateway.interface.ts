export const PAYMENT_GATEWAY = 'PAYMENT_GATEWAY';

export type BillingCycle =
  'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUALLY' | 'ANNUALLY';

export interface PaymentProduct {
  id: string;
  externalId: string;
  name?: string;
  price?: number;
  cycle?: BillingCycle | null;
  trialDays?: number | null;
}

export interface PaymentCustomer {
  id: string;
  email: string;
  name?: string | null;
}

export interface CheckoutResult {
  id: string;
  url: string;
  externalId?: string | null;
  amount?: number;
  status?: string;
}

export interface CreateProductOptions {
  cycle?: BillingCycle;
  trialDays?: number;
  description?: string;
}

export interface CreateCustomerInput {
  email: string;
  name?: string;
  taxId?: string;
  cellphone?: string;
}

export interface CreateSubscriptionCheckoutInput {
  productId: string;
  customerId?: string;
  externalId: string;
  returnUrl: string;
  completionUrl: string;
  metadata?: Record<string, unknown>;
  retryPolicy?: { maxRetry: number; retryEvery: number };
}

export type ProviderSubscriptionStatus = 'PENDING' | 'ACTIVE' | 'CANCELLED';

export interface ProviderSubscription {
  id: string;
  checkoutId?: string | null;
  customerId: string;
  amount: number;
  status: ProviderSubscriptionStatus;
  method?: 'PIX' | 'CARD';
  trialDays?: number | null;
  trialEndsAt?: string | null;
  createdAt: string;
  updatedAt: string;
  canceledAt?: string | null;
  cancelPolicy?: 'NOW' | 'NEXT_CYCLE' | null;
  cancelledDueTo?: string | null;
}

export interface GetSubscriptionFilter {
  id?: string;
  externalId?: string;
  customerId?: string;
}

export interface VerifyWebhookInput {
  secret?: string;
  signature?: string;
  rawBody: string;
}

export interface IPaymentGateway {
  createProduct(
    externalId: string,
    name: string,
    price: number,
    options?: CreateProductOptions,
  ): Promise<PaymentProduct>;
  findProductByExternalId(externalId: string): Promise<PaymentProduct | null>;
  createCustomer(input: CreateCustomerInput): Promise<PaymentCustomer>;
  createSubscriptionCheckout(
    input: CreateSubscriptionCheckoutInput,
  ): Promise<CheckoutResult>;
  getSubscription(
    filter: GetSubscriptionFilter,
  ): Promise<ProviderSubscription | null>;
  cancelSubscription(id: string): Promise<ProviderSubscription | null>;
  verifyWebhook(input: VerifyWebhookInput): boolean;
}
