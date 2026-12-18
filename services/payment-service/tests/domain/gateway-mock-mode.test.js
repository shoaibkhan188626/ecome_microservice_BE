import { describe, it, expect, vi } from 'vitest';

const configMock = {
  logLevel: 'info',
  isProduction: true,
  defaultCurrency: 'INR',
  allowMockPayments: false,
  razorPay: {},
  stripe: {},
};
vi.mock('../../src/config/index.js', () => ({ default: configMock }));
vi.mock('@ecommerce/common', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createLogger: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }),
  };
});

const { RazorpayGateway } = await import('../../src/domain/services/gateways/razorpay-gateway.js');
const { StripeGateway } = await import('../../src/domain/services/gateways/stripe-gateway.js');

describe('gateway mock mode fails closed', () => {
  it('razorpay without credentials rejects instead of mocking success', async () => {
    const gateway = new RazorpayGateway();
    await expect(gateway.createPaymentIntent({ amount: 100, currency: 'INR' })).rejects.toThrow(
      /not configured/,
    );
    await expect(gateway.getPaymentStatus('pay_1')).rejects.toThrow(/not configured/);
    await expect(
      gateway.capturePayment({ providerPaymentId: 'pay_1', amount: 100 }),
    ).rejects.toThrow(/not configured/);
    await expect(
      gateway.refundPayment({ providerPaymentId: 'pay_1', amount: 100 }),
    ).rejects.toThrow(/not configured/);
  });

  it('stripe without credentials rejects instead of mocking success', async () => {
    const gateway = new StripeGateway();
    await expect(gateway.createPaymentIntent({ amount: 100, currency: 'USD' })).rejects.toThrow(
      /not configured/,
    );
    await expect(gateway.refundPayment({ providerPaymentId: 'pi_1', amount: 100 })).rejects.toThrow(
      /not configured/,
    );
  });

  it('mock mode works only with the explicit non-production flag', async () => {
    configMock.allowMockPayments = true;
    try {
      const gateway = new RazorpayGateway();
      const result = await gateway.createPaymentIntent({ amount: 100, currency: 'INR' });
      expect(result.provider).toBe('razorpay');
    } finally {
      configMock.allowMockPayments = false;
    }
  });

  it('mock mode wins over configured credentials', async () => {
    configMock.allowMockPayments = true;
    configMock.razorPay = { keyId: 'rzp_test_placeholder', keySecret: 'placeholder' };
    configMock.stripe = { secretKey: 'sk_test_placeholder' };
    try {
      const razorpay = new RazorpayGateway();
      expect(razorpay.client).toBeNull();
      const result = await razorpay.createPaymentIntent({ amount: 100, currency: 'INR' });
      expect(result.providerOrderId).toMatch(/^order_/);

      const stripe = new StripeGateway();
      expect(stripe.client).toBeNull();
    } finally {
      configMock.allowMockPayments = false;
      configMock.razorPay = {};
      configMock.stripe = {};
    }
  });

  it('razorpay verifySignature is safe on missing/short signatures', () => {
    const gateway = new RazorpayGateway();
    gateway.webhookSecret = 'whsec';
    expect(gateway.verifySignature(Buffer.from('{}'), undefined)).toBe(false);
    expect(gateway.verifySignature(Buffer.from('{}'), 'abc')).toBe(false);
  });
});
