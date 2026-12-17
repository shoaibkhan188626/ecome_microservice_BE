import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import crypto from 'crypto';
import { JWTHelper } from '@ecommerce/common';

const JWT_SECRET = 'payment-test-jwt-secret-12345';
const SERVICE_KEY = 'payment-test-service-key-1234';
const WEBHOOK_SECRET = 'razorpay-webhook-test-secret';

const idempotencyCalls = [];
const paymentServiceMock = {
  createPayment: vi.fn(async (args) => ({
    payment: { _id: 'pay1', userId: args.userId, orderId: args.orderId },
    clientData: {},
  })),
  getPaymentById: vi.fn(async () => ({
    _id: 'pay1',
    userId: 'owner-1',
    orderId: 'order-1',
    status: 'succeeded',
  })),
  getPaymentsByOrder: vi.fn(async () => [{ _id: 'pay1', userId: 'owner-1', orderId: 'order-1' }]),
  getPaymentStatus: vi.fn(async () => ({
    status: 'succeeded',
    providerStatus: 'captured',
    amount: 100,
    currency: 'INR',
  })),
  getUserPayments: vi.fn(async () => ({
    payments: [],
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  })),
  capturePayment: vi.fn(async () => ({ id: 'cap1', amount: 100, status: 'captured' })),
  refundPayment: vi.fn(async () => ({
    id: 'ref1',
    paymentId: 'pay1',
    amount: 100,
    currency: 'INR',
    status: 'refunded',
  })),
  handleRazorpayWebhook: vi.fn(async () => ({
    orderId: 'order-1',
    paymentId: 'pay1',
    status: 'succeeded',
  })),
  handleStripeWebhook: vi.fn(async () => ({
    orderId: 'order-1',
    paymentId: 'pay1',
    status: 'succeeded',
  })),
};

vi.mock('../../../src/config/index.js', () => ({
  default: {
    logLevel: 'info',
    isProduction: false,
    isDevelopment: true,
    defaultCurrency: 'INR',
    defaultProvider: 'razorpay',
    allowMockPayments: false,
    razorPay: {
      keyId: 'rzp_test_key',
      keySecret: 'rzp_test_secret',
      webhookSecret: WEBHOOK_SECRET,
    },
    stripe: { secretKey: 'sk_test_dummy', webhookSecret: 'whsec_stripe_test' },
  },
}));

vi.mock('../../../src/domain/services/payment-service.js', () => ({
  default: paymentServiceMock,
}));

// Stripe SDK stub: constructEvent only accepts the "valid" signature.
vi.mock('../../../src/domain/services/gateways/stripe-gateway.js', () => ({
  StripeGateway: class {
    constructor() {
      this.webhookSecret = 'whsec_stripe_test';
      this.client = {
        webhooks: {
          constructEvent: (rawBody, signature) => {
            if (signature !== 'valid-stripe-signature') {
              throw new Error('bad signature');
            }
            return JSON.parse(rawBody.toString());
          },
        },
      };
    }
  },
}));

vi.mock('@ecommerce/common', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createLogger: () => ({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    }),
    WebhookEvent: {
      findByIdAndUpdate: vi.fn(async () => ({})),
      findOne: vi.fn(async () => null),
      find: vi.fn(() => ({
        sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => [] }) }) }),
      })),
      countDocuments: vi.fn(async () => 0),
    },
    // Spy standing in for persistence: records whether signature
    // verification had already happened and which event id was claimed.
    webhookIdempotency: (options) => (req, res, next) => {
      idempotencyCalls.push({
        provider: options.provider,
        verifiedBeforeIdempotency: req.webhookVerified === true,
        eventId: options.getEventId(req),
      });
      req.webhookEvent = { _id: 'evt-record', providerEventId: options.getEventId(req) };
      next();
    },
  };
});

const { default: paymentRoutes } = await import('../../../src/api/routes/payment-routes.js');

const helper = new JWTHelper(JWT_SECRET, JWT_SECRET);
const bearer = (role, sub = 'owner-1') => ({
  authorization: `Bearer ${helper.generateAccessToken({ sub, role })}`,
});
const service = { 'x-service-api-key': SERVICE_KEY };

describe('payment authorization', () => {
  let server;
  let base;
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = JWT_SECRET;
    process.env.SERVICE_API_KEY = SERVICE_KEY;
    const app = express();
    app.use(
      express.json({
        verify: (req, res, buf) => {
          if (req.originalUrl.startsWith('/api/payments/webhooks')) {
            req.rawBody = buf;
          }
        },
      }),
    );
    app.use('/api/payments', paymentRoutes);
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => {
    idempotencyCalls.length = 0;
    vi.clearAllMocks();
  });

  const call = async (method, path, headers = {}, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  it('create requires auth and binds payments to the token owner', async () => {
    const payload = { orderId: 'order-1', amount: 100, provider: 'razorpay' };
    expect((await call('POST', '/api/payments', {}, payload)).status).toBe(401);
    expect(
      (
        await call('POST', '/api/payments', bearer('customer'), {
          ...payload,
          userId: 'someone-else',
        })
      ).status,
    ).toBe(403);
    expect((await call('POST', '/api/payments', bearer('customer'), payload)).status).toBe(201);
    expect(paymentServiceMock.createPayment).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'owner-1' }),
    );
    expect(
      (
        await call('POST', '/api/payments', service, {
          ...payload,
          userId: 'any-user',
        })
      ).status,
    ).toBe(201);
  });

  it('read/status/order/user are owner, admin or service only', async () => {
    expect((await call('GET', '/api/payments/pay1')).status).toBe(401);
    expect((await call('GET', '/api/payments/pay1', bearer('customer'))).status).toBe(200);
    expect((await call('GET', '/api/payments/pay1', bearer('customer', 'other'))).status).toBe(403);
    expect((await call('GET', '/api/payments/pay1/status', bearer('admin', 'a'))).status).toBe(200);
    expect((await call('GET', '/api/payments/pay1', service)).status).toBe(200);
    expect(
      (await call('GET', '/api/payments/user/owner-1', bearer('customer', 'other'))).status,
    ).toBe(403);
    expect(
      (await call('GET', '/api/payments/order/order-1', bearer('customer', 'other'))).status,
    ).toBe(403);
    expect((await call('GET', '/api/payments/order/order-1', bearer('customer'))).status).toBe(200);
  });

  it('capture and refund are admin/service only', async () => {
    expect((await call('POST', '/api/payments/pay1/capture', bearer('customer'), {})).status).toBe(
      403,
    );
    expect((await call('POST', '/api/payments/pay1/refund', bearer('customer'), {})).status).toBe(
      403,
    );
    expect(
      (await call('POST', '/api/payments/pay1/capture', bearer('admin', 'a'), {})).status,
    ).toBe(200);
    expect((await call('POST', '/api/payments/pay1/refund', service, {})).status).toBe(201);
  });

  it('webhook debug routes are admin-only', async () => {
    expect((await call('GET', '/api/payments/webhooks/list')).status).toBe(401);
    expect((await call('GET', '/api/payments/webhooks/list', bearer('customer'))).status).toBe(403);
    expect((await call('GET', '/api/payments/webhooks/list', service)).status).toBe(403);
    expect((await call('GET', '/api/payments/webhooks/list', bearer('admin', 'a'))).status).toBe(
      200,
    );
  });

  it('razorpay webhook: bad signature never reaches idempotency', async () => {
    const payload = { event: 'payment.captured', payload: {} };
    const res = await call(
      'POST',
      '/api/payments/webhooks/razorpay',
      { 'x-razorpay-signature': 'deadbeef', 'x-razorpay-event-id': 'evt_bad' },
      payload,
    );
    expect(res.status).toBe(400);
    expect(idempotencyCalls).toHaveLength(0);
    expect(paymentServiceMock.handleRazorpayWebhook).not.toHaveBeenCalled();
  });

  it('razorpay webhook: valid signature is verified before idempotency', async () => {
    const payload = { event: 'payment.captured', payload: {} };
    const raw = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
    const res = await fetch(`${base}/api/payments/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': signature,
        'x-razorpay-event-id': 'evt_good',
      },
      body: raw,
    });
    expect(res.status).toBe(200);
    expect(idempotencyCalls).toEqual([
      { provider: 'razorpay', verifiedBeforeIdempotency: true, eventId: 'evt_good' },
    ]);
  });

  it('stripe webhook: idempotency key is the payload event id', async () => {
    const payload = {
      id: 'evt_stripe_123',
      type: 'payment_intent.succeeded',
      data: { object: {} },
    };
    const bad = await call(
      'POST',
      '/api/payments/webhooks/stripe',
      { 'stripe-signature': 'nope' },
      payload,
    );
    expect(bad.status).toBe(400);
    expect(idempotencyCalls).toHaveLength(0);

    const good = await call(
      'POST',
      '/api/payments/webhooks/stripe',
      { 'stripe-signature': 'valid-stripe-signature' },
      payload,
    );
    expect(good.status).toBe(200);
    expect(idempotencyCalls).toEqual([
      {
        provider: 'stripe',
        verifiedBeforeIdempotency: true,
        eventId: 'evt_stripe_123',
      },
    ]);
  });
});
