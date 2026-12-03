import {
  Injectable,
  Logger,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { AxiosError, type AxiosRequestConfig } from 'axios';
import { firstValueFrom } from 'rxjs';
import * as crypto from 'crypto';
import {
  IPaymentGateway,
  PaymentProduct,
  PaymentCustomer,
  CheckoutResult,
  CreateProductOptions,
  CreateCustomerInput,
  CreateSubscriptionCheckoutInput,
  GetSubscriptionFilter,
  ProviderSubscription,
  VerifyWebhookInput,
} from '../interfaces/payment-gateway.interface';

/**
 * Chave pública da AbacatePay usada no HMAC de `X-Webhook-Signature`.
 * Não é segredo: serve apenas para provar que o corpo não foi alterado.
 * https://docs.abacatepay.com/pages/notificacoes/seguranca
 */
const ABACATEPAY_WEBHOOK_PUBLIC_KEY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9';

interface AbacateResponse<T> {
  data?: T;
  success?: boolean;
  error?: string | null;
}

interface AbacateErrorBody {
  error?: string;
}

@Injectable()
export class AbacatePayGateway implements IPaymentGateway {
  private readonly logger = new Logger(AbacatePayGateway.name);
  private readonly baseUrl = 'https://api.abacatepay.com/v2';

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  private get headers() {
    return {
      Authorization: `Bearer ${this.configService.get<string>(
        'ABACATEPAY_API_KEY',
      )}`,
      'Content-Type': 'application/json',
    };
  }

  private async request<T>(config: AxiosRequestConfig): Promise<T> {
    const response = await firstValueFrom(
      this.httpService.request<AbacateResponse<T>>({
        timeout: 10000,
        ...config,
      }),
    );

    const body = response.data;
    if (body?.success === false) {
      throw new BadRequestException(
        body?.error || 'A AbacatePay recusou a requisição.',
      );
    }

    return body?.data as T;
  }

  private async post<T>(path: string, data: unknown): Promise<T> {
    try {
      return await this.request<T>({
        url: `${this.baseUrl}${path}`,
        method: 'POST',
        data,
        headers: this.headers,
      });
    } catch (error) {
      throw this.toGatewayError(error);
    }
  }

  private async get<T>(
    path: string,
    params?: Record<string, string | undefined>,
  ): Promise<T> {
    try {
      return await this.request<T>({
        url: `${this.baseUrl}${path}`,
        method: 'GET',
        headers: this.headers,
        params,
      });
    } catch (error) {
      throw this.toGatewayError(error);
    }
  }

  private isAlreadyExists(error: unknown): boolean {
    const message = this.errorMessage(error).toLowerCase();
    return message.includes('already exists');
  }

  private errorMessage(error: unknown): string {
    if (error instanceof AxiosError) {
      const body = error.response?.data as AbacateErrorBody | undefined;
      if (typeof body?.error === 'string' && body.error) return body.error;
      return error.message ?? '';
    }
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    if (error === null || error === undefined) return '';

    try {
      return JSON.stringify(error) ?? '';
    } catch {
      return '';
    }
  }

  private errorStatus(error: unknown): number | undefined {
    if (error instanceof AxiosError) return error.response?.status;
    return undefined;
  }

  private toGatewayError(error: unknown): Error {
    if (
      error instanceof BadRequestException ||
      error instanceof ServiceUnavailableException
    ) {
      return error;
    }

    const status = this.errorStatus(error);
    const message = this.errorMessage(error);

    this.logger.error(`AbacatePay (${status ?? 'sem status'}): ${message}`);

    if (typeof status === 'number' && status >= 400 && status < 500) {
      return new BadRequestException(`Pagamento: ${message}`);
    }

    return new ServiceUnavailableException(
      'O serviço de pagamentos está indisponível no momento.',
    );
  }

  async createProduct(
    externalId: string,
    name: string,
    price: number,
    options: CreateProductOptions = {},
  ): Promise<PaymentProduct> {
    try {
      return await this.request<PaymentProduct>({
        url: `${this.baseUrl}/products/create`,
        method: 'POST',
        data: {
          externalId,
          name,
          price,
          currency: 'BRL',
          ...(options.description ? { description: options.description } : {}),
          ...(options.cycle ? { cycle: options.cycle } : {}),
          ...(options.trialDays ? { trialDays: options.trialDays } : {}),
        },
        headers: this.headers,
      });
    } catch (error) {
      if (this.isAlreadyExists(error)) {
        const existing = await this.findProductByExternalId(externalId);
        if (existing) return existing;
      }
      throw this.toGatewayError(error);
    }
  }

  async findProductByExternalId(
    externalId: string,
  ): Promise<PaymentProduct | null> {
    try {
      const products = await this.get<PaymentProduct[]>('/products/list');
      return (
        products?.find((product) => product.externalId === externalId) ?? null
      );
    } catch (error) {
      this.logger.warn(
        `Não foi possível listar produtos: ${this.errorMessage(error)}`,
      );
      return null;
    }
  }

  async createCustomer(input: CreateCustomerInput): Promise<PaymentCustomer> {
    return this.post<PaymentCustomer>('/customers/create', {
      email: input.email,
      ...(input.name ? { name: input.name } : {}),
      ...(input.taxId ? { taxId: input.taxId } : {}),
      ...(input.cellphone ? { cellphone: input.cellphone } : {}),
    });
  }

  async createSubscriptionCheckout(
    input: CreateSubscriptionCheckoutInput,
  ): Promise<CheckoutResult> {
    return this.post<CheckoutResult>('/subscriptions/create', {
      items: [{ id: input.productId, quantity: 1 }],
      ...(input.customerId ? { customerId: input.customerId } : {}),
      externalId: input.externalId,
      returnUrl: input.returnUrl,
      completionUrl: input.completionUrl,
      methods: ['CARD'],
      ...(input.retryPolicy ? { retryPolicy: input.retryPolicy } : {}),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    });
  }

  async getSubscription(
    filter: GetSubscriptionFilter,
  ): Promise<ProviderSubscription | null> {
    try {
      return await this.get<ProviderSubscription>('/subscriptions/get', {
        id: filter.id,
        externalId: filter.externalId,
        customerId: filter.customerId,
      });
    } catch (error) {
      if (this.errorStatus(error) === 404) return null;
      if (this.errorMessage(error).toLowerCase().includes('not found')) {
        return null;
      }
      throw this.toGatewayError(error);
    }
  }

  async cancelSubscription(id: string): Promise<ProviderSubscription | null> {
    try {
      return await this.post<ProviderSubscription>('/subscriptions/cancel', {
        id,
      });
    } catch (error) {
      const status = this.errorStatus(error);
      const message = this.errorMessage(error).toLowerCase();

      if (
        status === 404 ||
        message.includes('not found') ||
        message.includes("doesn't exists") ||
        message.includes('not active')
      ) {
        return null;
      }

      throw this.toGatewayError(error);
    }
  }

  verifyWebhook(input: VerifyWebhookInput): boolean {
    const expectedSecret = this.configService.get<string>(
      'ABACATEPAY_WEBHOOK_SECRET',
    );

    if (!expectedSecret || !input.secret) return false;
    if (!this.safeEqual(input.secret, expectedSecret)) return false;
    if (!input.signature) return false;

    const publicKey =
      this.configService.get<string>('ABACATEPAY_WEBHOOK_PUBLIC_KEY') ||
      ABACATEPAY_WEBHOOK_PUBLIC_KEY;

    const expectedSignature = crypto
      .createHmac('sha256', publicKey)
      .update(input.rawBody)
      .digest('base64');

    return this.safeEqual(input.signature, expectedSignature);
  }

  private safeEqual(received: string, expected: string): boolean {
    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}
