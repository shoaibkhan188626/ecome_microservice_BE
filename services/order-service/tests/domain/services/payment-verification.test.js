import { describe, it, expect, vi } from 'vitest';
import {
  validatePaymentForOrder,
  fetchAndVerifyPayment,
} from '../../../src/domain/services/payment-verification.js';

const order = { _id: 'order-1', userId: 'user-1', total: 499.5, currency: 'INR' };
const goodPayment = {
  _id: 'pay-1',
  orderId: 'order-1',
  userId: 'user-1',
  amount: 499.5,
  currency: 'INR',
  status: 'captured',
};

describe('validatePaymentForOrder', () => {
  it('accepts a captured/succeeded payment matching order, user, amount, currency', () => {
    expect(validatePaymentForOrder(order, goodPayment).ok).toBe(true);
    expect(validatePaymentForOrder(order, { ...goodPayment, status: 'succeeded' }).ok).toBe(true);
  });

  it.each([
    ['missing payment', null],
    ['wrong order', { ...goodPayment, orderId: 'order-2' }],
    ['wrong user', { ...goodPayment, userId: 'user-2' }],
    ['still pending', { ...goodPayment, status: 'pending' }],
    ['failed', { ...goodPayment, status: 'failed' }],
    ['amount mismatch', { ...goodPayment, amount: 1 }],
    ['currency mismatch', { ...goodPayment, currency: 'USD' }],
  ])('rejects %s', (_label, payment) => {
    expect(validatePaymentForOrder(order, payment).ok).toBe(false);
  });
});

describe('fetchAndVerifyPayment (mocked payment client)', () => {
  it('fetches via the internal client and returns the verified payment', async () => {
    const client = { get: vi.fn(async () => ({ success: true, data: goodPayment })) };
    await expect(fetchAndVerifyPayment(client, order, 'pay-1')).resolves.toEqual(goodPayment);
    expect(client.get).toHaveBeenCalledWith('/api/payments/pay-1');
  });

  it('fails closed with 402 on a mismatched payment', async () => {
    const client = {
      get: vi.fn(async () => ({
        success: true,
        data: { ...goodPayment, status: 'pending' },
      })),
    };
    await expect(fetchAndVerifyPayment(client, order, 'pay-1')).rejects.toMatchObject({
      status: 402,
    });
  });

  it('fails closed with 502 when payment-service is unreachable', async () => {
    const client = {
      get: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    };
    await expect(fetchAndVerifyPayment(client, order, 'pay-1')).rejects.toMatchObject({
      status: 502,
    });
  });

  it('fails closed when no paymentId is supplied', async () => {
    const client = { get: vi.fn() };
    await expect(fetchAndVerifyPayment(client, order, undefined)).rejects.toMatchObject({
      status: 402,
    });
    expect(client.get).not.toHaveBeenCalled();
  });
});
