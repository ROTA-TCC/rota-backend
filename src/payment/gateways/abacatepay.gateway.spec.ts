import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import * as crypto from 'crypto';
import { AbacatePayGateway } from './abacatepay.gateway';
import { DEFAULT_PRO_PRODUCT_EXTERNAL_ID } from '../plans/plan-catalog';

const PUBLIC_KEY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9';

describe('AbacatePayGateway', () => {
  let gateway: AbacatePayGateway;
  let httpService: {
    request: jest.Mock;
    get: jest.Mock;
  };
  const config: Record<string, string> = {
    ABACATEPAY_API_KEY: 'abc_v2_test',
    ABACATEPAY_WEBHOOK_SECRET: 'whsec_test_secret',
  };

  beforeEach(async () => {
    httpService = {
      request: jest.fn(),
      get: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AbacatePayGateway,
        { provide: HttpService, useValue: httpService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => config[key]),
          },
        },
      ],
    }).compile();

    gateway = module.get(AbacatePayGateway);
  });

  it('cria produto de assinatura com ciclo, trial e descrição', async () => {
    httpService.request.mockReturnValue(
      of({ data: { success: true, data: { id: 'prod-1' } } }),
    );

    const product = await gateway.createProduct(
      DEFAULT_PRO_PRODUCT_EXTERNAL_ID,
      'Rota PRO',
      4990,
      { cycle: 'MONTHLY', trialDays: 7, description: 'Plano mensal' },
    );

    expect(product.id).toBe('prod-1');
    expect(httpService.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: 'https://api.abacatepay.com/v2/products/create',
      }),
    );
    const calls = httpService.request.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(calls[0]?.[0].data).toEqual(
      expect.objectContaining({
        externalId: DEFAULT_PRO_PRODUCT_EXTERNAL_ID,
        price: 4990,
        cycle: 'MONTHLY',
        trialDays: 7,
      }),
    );
  });

  it('reaproveita produto existente pelo externalId', async () => {
    httpService.request
      .mockReturnValueOnce(
        throwError(() => ({
          response: {
            data: { error: 'Product with externalId already exists' },
          },
        })),
      )
      .mockReturnValueOnce(
        of({
          data: {
            success: true,
            data: [{ id: 'prod-existing', externalId: 'rota-pro' }],
          },
        }),
      );

    const product = await gateway.createProduct('rota-pro', 'Rota PRO', 4990);

    expect(product.id).toBe('prod-existing');
    expect(httpService.request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: 'https://api.abacatepay.com/v2/products/list',
      }),
    );
  });

  it('envia customerId e apenas cartão no checkout de assinatura', async () => {
    httpService.request.mockReturnValue(
      of({
        data: {
          success: true,
          data: { id: 'bill_1', url: 'https://pay.example/bill_1' },
        },
      }),
    );

    const checkout = await gateway.createSubscriptionCheckout({
      productId: 'prod-1',
      customerId: 'cust_1',
      externalId: 'rota-1',
      returnUrl: 'https://api.example/payment/return?status=cancelled',
      completionUrl: 'https://api.example/payment/return?status=success',
      retryPolicy: { maxRetry: 3, retryEvery: 2 },
      metadata: { userId: 'u1', plan: 'PRO' },
    });

    expect(checkout.id).toBe('bill_1');
    const calls = httpService.request.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >;
    const request = calls[0]?.[0];
    expect(request.data).toEqual(
      expect.objectContaining({
        items: [{ id: 'prod-1', quantity: 1 }],
        customerId: 'cust_1',
        externalId: 'rota-1',
        methods: ['CARD'],
        retryPolicy: { maxRetry: 3, retryEvery: 2 },
      }),
    );
    expect(request.data.customer).toBeUndefined();
  });

  describe('verifyWebhook', () => {
    const rawBody = JSON.stringify({
      id: 'log_1',
      event: 'subscription.renewed',
    });
    const signature = crypto
      .createHmac('sha256', PUBLIC_KEY)
      .update(rawBody)
      .digest('base64');

    it('aceita secret e assinatura HMAC válidos', () => {
      expect(
        gateway.verifyWebhook({
          secret: 'whsec_test_secret',
          signature,
          rawBody,
        }),
      ).toBe(true);
    });

    it('rejeita secret incorreto', () => {
      expect(
        gateway.verifyWebhook({
          secret: 'outro-secret',
          signature,
          rawBody,
        }),
      ).toBe(false);
    });

    it('rejeita corpo alterado', () => {
      expect(
        gateway.verifyWebhook({
          secret: 'whsec_test_secret',
          signature,
          rawBody: rawBody.replace('renewed', 'completed'),
        }),
      ).toBe(false);
    });

    it('rejeita quando a assinatura não é enviada', () => {
      expect(
        gateway.verifyWebhook({
          secret: 'whsec_test_secret',
          rawBody,
        }),
      ).toBe(false);
    });
  });
});
