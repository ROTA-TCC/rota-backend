import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, desc, eq, ne } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';
import type { Plan } from '../../drizzle/schema';
import { PAYMENT_GATEWAY } from '../interfaces/payment-gateway.interface';
import type {
  IPaymentGateway,
  ProviderSubscription,
} from '../interfaces/payment-gateway.interface';
import {
  addDays,
  addMonths,
  BILLING_INTERVAL,
  buildPaidPlanDefinition,
  buildPlanCatalog,
  DEFAULT_PRO_PRICE_CENTS,
  DEFAULT_PRO_PRODUCT_EXTERNAL_ID,
  DEFAULT_PRO_TRIAL_DAYS,
  formatCentsToBRL,
} from '../plans/plan-catalog';

type SubscriptionRow = typeof schema.subscriptions.$inferSelect;
type TransactionRow = typeof schema.transaction.$inferSelect;
type SubscriptionPatch = Partial<typeof schema.subscriptions.$inferInsert>;

interface AbacateWebhookSubscription {
  id?: string;
  amount?: number;
  trialDays?: number | null;
  trialEndsAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  cancelPolicy?: string | null;
  canceledAt?: string | null;
  cancelledDueTo?: string | null;
}

interface AbacateWebhookCheckout {
  id?: string;
  externalId?: string;
}

interface AbacateWebhookPayment {
  id?: string;
  amount?: number;
  paidAmount?: number;
  createdAt?: string;
  updatedAt?: string;
  methods?: string[];
  receiptUrl?: string | null;
}

interface AbacateWebhookCustomer {
  id?: string;
}

interface AbacateWebhookData {
  subscription?: AbacateWebhookSubscription;
  checkout?: AbacateWebhookCheckout;
  payment?: AbacateWebhookPayment;
  customer?: AbacateWebhookCustomer;
  pendingUpdateId?: string | null;
}

interface AbacateWebhookPayload {
  id?: string;
  event?: string;
  data?: AbacateWebhookData;
}

const SUBSCRIPTION_TRIAL_DAYS_MAX = 90;
const PENDING_CHECKOUT_REUSE_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: IPaymentGateway,
    private readonly configService: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // Configuração / catálogo
  // ---------------------------------------------------------------------------

  private get proPriceCents(): number {
    const parsed = Number(
      this.configService.get<string>('ABACATEPAY_PLAN_PRO_PRICE_CENTS'),
    );
    return Number.isInteger(parsed) && parsed > 0
      ? parsed
      : DEFAULT_PRO_PRICE_CENTS;
  }

  private get proTrialDays(): number {
    const raw = this.configService.get<string>(
      'ABACATEPAY_PLAN_PRO_TRIAL_DAYS',
    );
    if (raw === undefined || raw === null || raw === '') {
      return DEFAULT_PRO_TRIAL_DAYS;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) return DEFAULT_PRO_TRIAL_DAYS;
    return Math.min(parsed, SUBSCRIPTION_TRIAL_DAYS_MAX);
  }

  private get productExternalId(): string {
    return (
      this.configService.get<string>(
        'ABACATEPAY_PLAN_PRO_PRODUCT_EXTERNAL_ID',
      ) || DEFAULT_PRO_PRODUCT_EXTERNAL_ID
    );
  }

  getCatalog() {
    return {
      currency: 'BRL',
      interval: BILLING_INTERVAL,
      plans: buildPlanCatalog({
        proPriceCents: this.proPriceCents,
        trialDays: this.proTrialDays,
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // Leitura / estado efetivo
  // ---------------------------------------------------------------------------

  async getOverview(userId: string) {
    const subscription = await this.refreshLocalState(userId);
    const plan = await this.resolveAndApplyPlan(userId, subscription);
    const transactions = await this.listTransactionRows(userId, 5, 0);

    return {
      plan,
      subscription: subscription
        ? this.toSubscriptionSummary(subscription)
        : null,
      transactions: transactions.map((transaction) =>
        this.toTransactionSummary(transaction),
      ),
    };
  }

  async getEffectivePlan(userId: string): Promise<Plan> {
    const subscription = await this.refreshLocalState(userId);
    return this.resolveAndApplyPlan(userId, subscription);
  }

  async listTransactions(userId: string, limit = 20, offset = 0) {
    const transactions = await this.listTransactionRows(
      userId,
      Math.min(Math.max(limit, 1), 100),
      Math.max(offset, 0),
    );
    return {
      items: transactions.map((transaction) =>
        this.toTransactionSummary(transaction),
      ),
    };
  }

  private async listTransactionRows(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<TransactionRow[]> {
    return this.db
      .select()
      .from(schema.transaction)
      .where(eq(schema.transaction.userId, userId))
      .orderBy(desc(schema.transaction.createdAt))
      .limit(limit)
      .offset(offset);
  }

  private async findLatestSubscription(
    userId: string,
  ): Promise<SubscriptionRow | null> {
    const [subscription] = await this.db
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.userId, userId))
      .orderBy(desc(schema.subscriptions.createdAt))
      .limit(1);
    return subscription ?? null;
  }

  /** Marca como EXPIRED uma assinatura ativa cujo período já terminou. */
  private async refreshLocalState(
    userId: string,
  ): Promise<SubscriptionRow | null> {
    const subscription = await this.findLatestSubscription(userId);
    if (!subscription) return null;

    const now = new Date();
    const periodEnded =
      subscription.currentPeriodEnd &&
      subscription.currentPeriodEnd.getTime() <= now.getTime();

    if (subscription.status === 'ACTIVE' && periodEnded) {
      const [updated] = await this.db
        .update(schema.subscriptions)
        .set({ status: 'EXPIRED', updatedAt: now })
        .where(
          and(
            eq(schema.subscriptions.id, subscription.id),
            eq(schema.subscriptions.status, 'ACTIVE'),
          ),
        )
        .returning();
      return updated ?? { ...subscription, status: 'EXPIRED' };
    }

    return subscription;
  }

  private effectivePlan(
    subscription: SubscriptionRow | null,
    now = new Date(),
  ): Plan {
    if (!subscription) return 'GRATIS';

    const within = (date: Date | null) =>
      Boolean(date && date.getTime() > now.getTime());

    if (subscription.status === 'ACTIVE') {
      if (subscription.currentPeriodEnd) {
        return within(subscription.currentPeriodEnd)
          ? subscription.plan
          : 'GRATIS';
      }
      if (subscription.trialEndsAt) {
        return within(subscription.trialEndsAt) ? subscription.plan : 'GRATIS';
      }
      return subscription.plan;
    }

    if (
      subscription.status === 'CANCELLED' &&
      subscription.cancelPolicy === 'NEXT_CYCLE'
    ) {
      const accessUntil =
        subscription.currentPeriodEnd ?? subscription.trialEndsAt;
      return within(accessUntil) ? subscription.plan : 'GRATIS';
    }

    return 'GRATIS';
  }

  private async resolveAndApplyPlan(
    userId: string,
    subscription: SubscriptionRow | null,
  ): Promise<Plan> {
    const plan = this.effectivePlan(subscription);
    await this.applyUserPlan(userId, plan);
    return plan;
  }

  private async applyUserPlan(userId: string, plan: Plan): Promise<void> {
    const [user] = await this.db
      .select({ id: schema.users.id, plan: schema.users.plan })
      .from(schema.users)
      .where(eq(schema.users.id, userId));

    if (!user) throw new NotFoundException('Usuário não encontrado');
    if (user.plan === plan) return;

    await this.db
      .update(schema.users)
      .set({ plan })
      .where(eq(schema.users.id, userId));
  }

  // ---------------------------------------------------------------------------
  // Checkout
  // ---------------------------------------------------------------------------

  async createCheckout(userId: string, planId: 'PRO') {
    if (planId !== 'PRO') {
      throw new BadRequestException('Plano inválido para assinatura');
    }

    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId));

    if (!user) throw new NotFoundException('Usuário não encontrado');

    let current = await this.findLatestSubscription(userId);
    if (current?.status === 'PENDING' || current?.status === 'ACTIVE') {
      try {
        await this.syncFromProvider(userId);
        current = await this.findLatestSubscription(userId);
      } catch (error) {
        this.logger.warn(
          `Não foi possível sincronizar antes do checkout: ${
            (error as Error)?.message ?? 'erro desconhecido'
          }`,
        );
      }
    }

    if (
      current &&
      this.effectivePlan(current) === 'PRO' &&
      current.status === 'ACTIVE'
    ) {
      throw new BadRequestException('Você já possui uma assinatura PRO ativa.');
    }

    if (
      current?.status === 'PENDING' &&
      current.checkoutUrl &&
      Date.now() - current.createdAt.getTime() < PENDING_CHECKOUT_REUSE_MS
    ) {
      return {
        url: current.checkoutUrl,
        checkoutId: current.providerCheckoutId,
        externalId: current.externalId,
        reused: true,
      };
    }

    // Uma assinatura ativa de outro ciclo de vida não pode coexistir com a nova.
    if (current?.status === 'ACTIVE') {
      await this.db
        .update(schema.subscriptions)
        .set({ status: 'EXPIRED', updatedAt: new Date() })
        .where(eq(schema.subscriptions.id, current.id));
    }

    const customerId = await this.ensureCustomer(user);
    const product = await this.ensureProduct();
    const urls = this.buildReturnUrls();
    const externalId = `rota-${userId}-${randomUUID()}`;

    const checkout = await this.gateway.createSubscriptionCheckout({
      productId: product.id,
      customerId,
      externalId,
      returnUrl: urls.returnUrl,
      completionUrl: urls.completionUrl,
      metadata: { userId, plan: 'PRO' },
      retryPolicy: { maxRetry: 3, retryEvery: 2 },
    });

    if (!checkout?.id || !checkout?.url) {
      throw new ServiceUnavailableException(
        'Não foi possível criar o checkout de assinatura.',
      );
    }

    const [created] = await this.db
      .insert(schema.subscriptions)
      .values({
        userId,
        plan: 'PRO',
        status: 'PENDING',
        provider: 'ABACATEPAY',
        externalId,
        providerCheckoutId: checkout.id,
        providerCustomerId: customerId,
        amount: this.proPriceCents,
        currency: 'BRL',
        interval: BILLING_INTERVAL,
        trialDays: this.proTrialDays,
        checkoutUrl: checkout.url,
        updatedAt: new Date(),
      })
      .returning();

    return {
      url: created.checkoutUrl,
      checkoutId: created.providerCheckoutId,
      externalId: created.externalId,
      reused: false,
    };
  }

  private async ensureCustomer(user: {
    id: string;
    email: string;
    alias: string;
    billingCustomerId: string | null;
  }): Promise<string> {
    if (user.billingCustomerId) return user.billingCustomerId;

    const customer = await this.gateway.createCustomer({
      email: user.email,
      name: user.alias,
    });

    if (!customer?.id) {
      throw new ServiceUnavailableException(
        'Não foi possível cadastrar o cliente no provedor de pagamentos.',
      );
    }

    await this.db
      .update(schema.users)
      .set({ billingCustomerId: customer.id })
      .where(eq(schema.users.id, user.id));

    return customer.id;
  }

  private async ensureProduct() {
    const definition = buildPaidPlanDefinition({
      amount: this.proPriceCents,
      trialDays: this.proTrialDays,
      productExternalId: this.productExternalId,
    });

    const product = await this.gateway.createProduct(
      definition.productExternalId,
      definition.productName,
      definition.amount,
      {
        cycle: 'MONTHLY',
        ...(definition.trialDays > 0
          ? { trialDays: definition.trialDays }
          : {}),
        description: definition.productDescription,
      },
    );

    if (!product?.id) {
      throw new ServiceUnavailableException(
        'Não foi possível preparar o produto de assinatura.',
      );
    }

    return product;
  }

  private buildReturnUrls(): {
    returnUrl: string;
    completionUrl: string;
  } {
    const publicUrl = this.configService
      .get<string>('API_PUBLIC_URL')
      ?.replace(/\/+$/, '');

    const returnUrl = publicUrl
      ? `${publicUrl}/payment/return?status=cancelled`
      : this.configService.get<string>('APP_RETURN_URL');
    const completionUrl = publicUrl
      ? `${publicUrl}/payment/return?status=success`
      : this.configService.get<string>('APP_COMPLETION_URL');

    if (!returnUrl || !completionUrl) {
      throw new ServiceUnavailableException(
        'API_PUBLIC_URL (ou APP_RETURN_URL/APP_COMPLETION_URL) não configurada.',
      );
    }

    return { returnUrl, completionUrl };
  }

  // ---------------------------------------------------------------------------
  // Sincronização manual (retorno do checkout)
  // ---------------------------------------------------------------------------

  async sync(userId: string) {
    await this.syncFromProvider(userId);
    return this.getOverview(userId);
  }

  private async syncFromProvider(userId: string): Promise<void> {
    const subscription = await this.findLatestSubscription(userId);
    if (!subscription) return;

    let provider: ProviderSubscription | null = null;

    if (subscription.providerSubscriptionId) {
      provider = await this.gateway.getSubscription({
        id: subscription.providerSubscriptionId,
      });
    }

    if (!provider) {
      provider = await this.gateway.getSubscription({
        externalId: subscription.externalId,
      });
    }

    if (!provider && subscription.providerCustomerId) {
      provider = await this.gateway.getSubscription({
        customerId: subscription.providerCustomerId,
      });
    }

    if (!provider) return;

    await this.applyProviderSubscription(subscription, provider);
  }

  private async applyProviderSubscription(
    subscription: SubscriptionRow,
    provider: ProviderSubscription,
  ): Promise<void> {
    const now = new Date();
    const patch: SubscriptionPatch = {
      providerSubscriptionId: provider.id,
      providerCustomerId:
        provider.customerId ?? subscription.providerCustomerId,
      amount: provider.amount ?? subscription.amount,
      updatedAt: now,
    };

    if (provider.status === 'PENDING') {
      patch.status = 'PENDING';
    } else if (provider.status === 'CANCELLED') {
      patch.status = 'CANCELLED';
      patch.cancelPolicy = provider.cancelPolicy ?? 'NOW';
      patch.cancelAtPeriodEnd =
        (provider.cancelPolicy ?? 'NOW') === 'NEXT_CYCLE';
      patch.canceledAt = this.parseDate(provider.canceledAt) ?? now;
      patch.cancelledDueTo =
        provider.cancelledDueTo ?? subscription.cancelledDueTo;
    } else {
      patch.status = 'ACTIVE';

      const trialDays =
        provider.trialDays ?? subscription.trialDays ?? this.proTrialDays;
      const trialEndsAt =
        this.parseDate(provider.trialEndsAt) ??
        (trialDays > 0
          ? addDays(this.parseDate(provider.createdAt) ?? now, trialDays)
          : null);

      if (trialEndsAt && trialEndsAt.getTime() > now.getTime()) {
        patch.trialDays = trialDays;
        patch.trialEndsAt = trialEndsAt;
        patch.currentPeriodStart = this.parseDate(provider.createdAt) ?? now;
        patch.currentPeriodEnd = trialEndsAt;
        patch.nextChargeAt = trialEndsAt;
        patch.cancelPolicy = null;
        patch.cancelAtPeriodEnd = false;
        patch.canceledAt = null;
        patch.cancelledDueTo = null;
      } else {
        const periodEnd = subscription.currentPeriodEnd;
        if (!periodEnd || periodEnd.getTime() <= now.getTime()) {
          const periodStart =
            trialEndsAt && trialEndsAt.getTime() <= now.getTime()
              ? trialEndsAt
              : (this.parseDate(provider.createdAt) ?? now);
          const end = addMonths(periodStart, 1);
          patch.currentPeriodStart = periodStart;
          patch.currentPeriodEnd = end;
          patch.nextChargeAt = end;
        }
        patch.cancelPolicy = null;
        patch.cancelAtPeriodEnd = false;
        patch.canceledAt = null;
        patch.cancelledDueTo = null;
      }
    }

    const [updated] = await this.db
      .update(schema.subscriptions)
      .set(patch)
      .where(eq(schema.subscriptions.id, subscription.id))
      .returning();

    if (!updated) return;

    await this.applyUserPlan(subscription.userId, this.effectivePlan(updated));
  }

  // ---------------------------------------------------------------------------
  // Cancelamento
  // ---------------------------------------------------------------------------

  async cancel(userId: string, reason?: string) {
    const subscription = await this.refreshLocalState(userId);
    if (
      !subscription ||
      (subscription.status !== 'ACTIVE' && subscription.status !== 'PENDING')
    ) {
      throw new BadRequestException('Nenhuma assinatura ativa encontrada.');
    }

    if (
      subscription.status === 'ACTIVE' &&
      subscription.providerSubscriptionId
    ) {
      await this.gateway.cancelSubscription(
        subscription.providerSubscriptionId,
      );
    }

    const now = new Date();
    await this.db
      .update(schema.subscriptions)
      .set({
        status: 'CANCELLED',
        cancelPolicy: 'NOW',
        cancelAtPeriodEnd: false,
        canceledAt: now,
        cancelledDueTo:
          reason?.trim() || 'Cancelada pelo usuário no aplicativo',
        updatedAt: now,
      })
      .where(eq(schema.subscriptions.id, subscription.id));

    await this.applyUserPlan(userId, 'GRATIS');

    return this.getOverview(userId);
  }

  // ---------------------------------------------------------------------------
  // Webhook
  // ---------------------------------------------------------------------------

  async handleWebhook(input: {
    secret?: string;
    signature?: string;
    rawBody: string;
  }) {
    if (
      !this.gateway.verifyWebhook({
        secret: input.secret,
        signature: input.signature,
        rawBody: input.rawBody,
      })
    ) {
      this.logger.warn('Webhook rejeitado: secret ou assinatura inválidos');
      throw new UnauthorizedException('Webhook não autorizado');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(input.rawBody) as unknown;
    } catch {
      throw new BadRequestException('Payload de webhook inválido');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestException('Payload de webhook inválido');
    }

    const payload = parsed as AbacateWebhookPayload;
    const event = typeof payload.event === 'string' ? payload.event : undefined;
    const data: AbacateWebhookData =
      payload.data &&
      typeof payload.data === 'object' &&
      !Array.isArray(payload.data)
        ? payload.data
        : {};
    if (!event) {
      throw new BadRequestException('Evento de webhook sem tipo');
    }

    const eventId: string =
      (typeof payload.id === 'string' && payload.id ? payload.id : null) ??
      `${event}:${data.subscription?.id ?? data.checkout?.id ?? 'unknown'}:${
        data.payment?.id ?? ''
      }`;

    const [existing] = await this.db
      .select()
      .from(schema.paymentEvents)
      .where(eq(schema.paymentEvents.id, eventId));

    if (existing?.processedAt) {
      return { received: true, duplicate: true };
    }

    if (!existing) {
      await this.db
        .insert(schema.paymentEvents)
        .values({
          id: eventId,
          type: event,
          provider: 'ABACATEPAY',
          payload,
        })
        .onConflictDoNothing();
    }

    try {
      await this.processEvent(event, data);
      await this.db
        .update(schema.paymentEvents)
        .set({ processedAt: new Date() })
        .where(eq(schema.paymentEvents.id, eventId));
    } catch (error) {
      this.logger.error(
        `Falha ao processar webhook ${event} (${eventId}): ${
          (error as Error)?.message ?? 'erro desconhecido'
        }`,
      );
      // 5xx permite que a AbacatePay retente o evento.
      throw new ServiceUnavailableException(
        'Falha ao processar o webhook; o evento será reprocessado.',
      );
    }

    return { received: true, duplicate: false };
  }

  private async processEvent(
    event: string,
    data: AbacateWebhookData,
  ): Promise<void> {
    if (
      event === 'subscription.trial_started' ||
      event === 'subscription.completed'
    ) {
      await this.handleActivation(event, data);
      return;
    }

    if (event === 'subscription.renewed') {
      await this.handleRenewal(data);
      return;
    }

    if (event === 'subscription.payment_failed') {
      await this.handlePaymentFailure(data);
      return;
    }

    if (event === 'subscription.cancelled') {
      await this.handleCancellation(data);
      return;
    }

    if (event === 'subscription.plan_changed') {
      await this.handlePlanChanged(data);
      return;
    }

    if (event === 'checkout.refunded') {
      await this.handleRefund(data);
      return;
    }

    // checkout.completed de assinatura é duplicado de subscription.*; o acesso
    // é liberado apenas pelos eventos de assinatura.
    if (event === 'checkout.completed') {
      return;
    }

    this.logger.log(`Webhook ignorado (evento não tratado): ${event}`);
  }

  private async findLocalSubscription(
    data: AbacateWebhookData,
  ): Promise<SubscriptionRow | null> {
    const externalId = data?.checkout?.externalId;
    const checkoutId = data?.checkout?.id;
    const providerSubscriptionId = data?.subscription?.id;

    if (externalId) {
      const [byExternalId] = await this.db
        .select()
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.externalId, externalId));
      if (byExternalId) return byExternalId;
    }

    if (checkoutId) {
      const [byCheckout] = await this.db
        .select()
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.providerCheckoutId, checkoutId));
      if (byCheckout) return byCheckout;
    }

    if (providerSubscriptionId) {
      const [bySubscription] = await this.db
        .select()
        .from(schema.subscriptions)
        .where(
          eq(
            schema.subscriptions.providerSubscriptionId,
            providerSubscriptionId,
          ),
        );
      if (bySubscription) return bySubscription;
    }

    return null;
  }

  private async handleActivation(
    event: string,
    data: AbacateWebhookData,
  ): Promise<void> {
    const subscription = await this.findLocalSubscription(data);
    if (!subscription) {
      this.logger.warn(
        `Assinatura local não encontrada para ${event} (checkout ${data?.checkout?.id ?? 'desconhecido'})`,
      );
      return;
    }

    const now = new Date();
    const isTrial =
      event === 'subscription.trial_started' ||
      Number(data?.subscription?.trialDays ?? 0) > 0;

    const trialDays = subscription.trialDays ?? this.proTrialDays;
    const createdAt = this.parseDate(data?.subscription?.createdAt) ?? now;
    const trialEndsAt = isTrial
      ? (this.parseDate(data?.subscription?.trialEndsAt) ??
        addDays(createdAt, trialDays))
      : null;
    const paymentDate = this.parseDate(data?.payment?.createdAt) ?? createdAt;
    const periodStart = isTrial ? createdAt : paymentDate;
    const periodEnd = isTrial ? trialEndsAt : addMonths(periodStart, 1);

    await this.expireOtherActive(subscription.userId, subscription.id);

    await this.db
      .update(schema.subscriptions)
      .set({
        status: 'ACTIVE',
        providerSubscriptionId:
          data?.subscription?.id ?? subscription.providerSubscriptionId,
        providerCustomerId:
          data?.customer?.id ?? subscription.providerCustomerId,
        providerCheckoutId:
          data?.checkout?.id ?? subscription.providerCheckoutId,
        amount: Number(data?.subscription?.amount ?? subscription.amount),
        trialDays: isTrial ? trialDays : subscription.trialDays,
        trialEndsAt,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        nextChargeAt: periodEnd,
        cancelAtPeriodEnd: false,
        cancelPolicy: null,
        canceledAt: null,
        cancelledDueTo: null,
        updatedAt: now,
      })
      .where(eq(schema.subscriptions.id, subscription.id));

    await this.applyUserPlan(subscription.userId, 'PRO');
    await this.recordPayment(subscription, data, 'PAID', event);
  }

  private async handleRenewal(data: AbacateWebhookData): Promise<void> {
    const subscription = await this.findLocalSubscription(data);
    if (!subscription) {
      this.logger.warn(
        `Assinatura local não encontrada para renovação ${data?.subscription?.id ?? ''}`,
      );
      return;
    }

    const now = new Date();
    const periodStart =
      this.parseDate(data?.payment?.createdAt) ??
      this.parseDate(data?.subscription?.updatedAt) ??
      now;
    const periodEnd = addMonths(periodStart, 1);

    await this.db
      .update(schema.subscriptions)
      .set({
        status: 'ACTIVE',
        providerSubscriptionId:
          data?.subscription?.id ?? subscription.providerSubscriptionId,
        providerCustomerId:
          data?.customer?.id ?? subscription.providerCustomerId,
        amount: Number(data?.subscription?.amount ?? subscription.amount),
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        nextChargeAt: periodEnd,
        cancelAtPeriodEnd: false,
        cancelPolicy: null,
        canceledAt: null,
        cancelledDueTo: null,
        updatedAt: now,
      })
      .where(eq(schema.subscriptions.id, subscription.id));

    await this.applyUserPlan(subscription.userId, 'PRO');
    await this.recordPayment(
      subscription,
      data,
      'PAID',
      'subscription.renewed',
    );
  }

  private async handlePaymentFailure(data: AbacateWebhookData): Promise<void> {
    const subscription = await this.findLocalSubscription(data);
    if (!subscription) return;

    const now = new Date();
    await this.db
      .update(schema.subscriptions)
      .set({ lastPaymentFailedAt: now, updatedAt: now })
      .where(eq(schema.subscriptions.id, subscription.id));

    await this.recordPayment(
      subscription,
      data,
      'FAILED',
      'subscription.payment_failed',
    );
  }

  private async handleCancellation(data: AbacateWebhookData): Promise<void> {
    const subscription = await this.findLocalSubscription(data);
    if (!subscription) {
      this.logger.warn(
        `Assinatura local não encontrada para cancelamento ${data?.subscription?.id ?? ''}`,
      );
      return;
    }

    const now = new Date();
    const cancelPolicy =
      data?.subscription?.cancelPolicy === 'NEXT_CYCLE' ? 'NEXT_CYCLE' : 'NOW';
    const canceledAt = this.parseDate(data?.subscription?.canceledAt) ?? now;

    const [updated] = await this.db
      .update(schema.subscriptions)
      .set({
        status: 'CANCELLED',
        cancelPolicy,
        cancelAtPeriodEnd: cancelPolicy === 'NEXT_CYCLE',
        canceledAt,
        cancelledDueTo:
          data?.subscription?.cancelledDueTo ?? subscription.cancelledDueTo,
        updatedAt: now,
      })
      .where(eq(schema.subscriptions.id, subscription.id))
      .returning();

    if (updated) {
      await this.applyUserPlan(
        subscription.userId,
        this.effectivePlan(updated),
      );
    }
  }

  private async handlePlanChanged(data: AbacateWebhookData): Promise<void> {
    const subscription = await this.findLocalSubscription(data);
    if (!subscription) return;

    const patch: SubscriptionPatch = {
      amount: Number(data?.subscription?.amount ?? subscription.amount),
      updatedAt: new Date(),
    };

    // Sem `pendingUpdateId` o novo plano já foi aplicado na cobrança.
    if (!data?.pendingUpdateId && data?.payment?.id) {
      const periodStart =
        this.parseDate(data?.payment?.createdAt) ?? new Date();
      patch.currentPeriodStart = periodStart;
      patch.currentPeriodEnd = addMonths(periodStart, 1);
      patch.nextChargeAt = patch.currentPeriodEnd;
    }

    const [updated] = await this.db
      .update(schema.subscriptions)
      .set(patch)
      .where(eq(schema.subscriptions.id, subscription.id))
      .returning();

    if (!data?.pendingUpdateId) {
      await this.recordPayment(
        subscription,
        data,
        'PAID',
        'subscription.plan_changed',
      );
    }

    if (updated) {
      await this.applyUserPlan(
        subscription.userId,
        this.effectivePlan(updated),
      );
    }
  }

  private async handleRefund(data: AbacateWebhookData): Promise<void> {
    const paymentId = data?.payment?.id;
    if (!paymentId) return;

    await this.db
      .update(schema.transaction)
      .set({ status: 'REFUNDED', updatedAt: new Date() })
      .where(eq(schema.transaction.providerPaymentId, paymentId));
  }

  private async recordPayment(
    subscription: SubscriptionRow,
    data: AbacateWebhookData,
    status: 'PAID' | 'FAILED',
    sourceEvent: string,
  ): Promise<void> {
    const paymentId = data?.payment?.id;
    if (!paymentId) return;

    const now = new Date();
    const amount = Number(
      data?.payment?.amount ??
        data?.subscription?.amount ??
        subscription.amount,
    );
    const paidAmount = Number(data?.payment?.paidAmount ?? amount);
    const paidAt =
      status === 'PAID'
        ? (this.parseDate(data?.payment?.updatedAt) ??
          this.parseDate(data?.payment?.createdAt) ??
          now)
        : null;

    await this.db
      .insert(schema.transaction)
      .values({
        externalId: paymentId,
        userId: subscription.userId,
        subscriptionId: subscription.id,
        provider: 'ABACATEPAY',
        providerPaymentId: paymentId,
        amount: status === 'PAID' ? paidAmount : amount,
        status,
        type: 'PLAN_SUBSCRIPTION',
        metadata: {
          plan: subscription.plan,
          event: sourceEvent,
          trial: status === 'PAID' && amount === 0,
          method: data?.payment?.methods?.[0] ?? null,
        },
        paidAt,
        receiptUrl: data?.payment?.receiptUrl ?? null,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  private async expireOtherActive(
    userId: string,
    exceptId: string,
  ): Promise<void> {
    await this.db
      .update(schema.subscriptions)
      .set({ status: 'EXPIRED', updatedAt: new Date() })
      .where(
        and(
          eq(schema.subscriptions.userId, userId),
          eq(schema.subscriptions.status, 'ACTIVE'),
          ne(schema.subscriptions.id, exceptId),
        ),
      );
  }

  private parseDate(value: unknown): Date | null {
    if (!value) return null;
    if (typeof value !== 'string' && typeof value !== 'number') return null;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private toSubscriptionSummary(subscription: SubscriptionRow) {
    const now = new Date();
    const trialEndsAt = subscription.trialEndsAt;
    const periodEnd = subscription.currentPeriodEnd;
    const isTrial = Boolean(
      trialEndsAt &&
      trialEndsAt.getTime() > now.getTime() &&
      (!periodEnd ||
        Math.abs(periodEnd.getTime() - trialEndsAt.getTime()) < 60_000),
    );

    return {
      id: subscription.id,
      plan: subscription.plan,
      effectivePlan: this.effectivePlan(subscription),
      status: subscription.status,
      provider: subscription.provider,
      amountCents: subscription.amount,
      amountLabel: formatCentsToBRL(subscription.amount),
      currency: subscription.currency,
      interval: subscription.interval,
      trialDays: subscription.trialDays,
      isTrial,
      trialEndsAt: trialEndsAt?.toISOString() ?? null,
      currentPeriodStart:
        subscription.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: periodEnd?.toISOString() ?? null,
      nextChargeAt: subscription.nextChargeAt?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      canceledAt: subscription.canceledAt?.toISOString() ?? null,
      cancelledDueTo: subscription.cancelledDueTo,
      cancelPolicy: subscription.cancelPolicy,
      canCancel:
        subscription.status === 'ACTIVE' || subscription.status === 'PENDING',
    };
  }

  private toTransactionSummary(transaction: TransactionRow) {
    const metadata = (transaction.metadata ?? {}) as Record<string, unknown>;
    return {
      id: transaction.id,
      amountCents: transaction.amount,
      amountLabel: formatCentsToBRL(transaction.amount),
      status: transaction.status,
      event: typeof metadata.event === 'string' ? metadata.event : null,
      trial: metadata.trial === true,
      paidAt: transaction.paidAt?.toISOString() ?? null,
      createdAt: transaction.createdAt.toISOString(),
      receiptUrl: transaction.receiptUrl,
    };
  }
}
