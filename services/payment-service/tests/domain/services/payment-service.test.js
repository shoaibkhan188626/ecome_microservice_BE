import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PaymentService } from '../../../src/domain/services/payment-service.js';
import { createTestPayment } from '@ecommerce/testing';
import { ErrorCodes } from '@ecommerce/common';

describe('PaymentService', () => {
  let paymentService;
  let mockGateway;
  let savedPayments;

  beforeEach(() => {
    mockGateway = {
      createPaymentIntent: vi.fn(),
      getPaymentStatus: vi.fn(),
      capturePayment: vi.fn(),
      refundPayment: vi.fn(),
    };
    savedPayments = [];

    // In-memory stand-in for the Mongoose Payment model.
    class FakePayment {
      constructor(data) {
        Object.assign(this, createTestPayment(), data);
      }
      addLog() {}
      async save() {
        savedPayments.push(this);
        return this;
      }
      static findOne = vi.fn().mockResolvedValue(null);
      static findById = vi.fn();
    }

    paymentService = new PaymentService({
      paymentModel: FakePayment,
      gateways: { razorpay: mockGateway },
    });
  });

  describe('createPayment', () => {
    it('creates a provider intent and persists a pending payment', async () => {
      mockGateway.createPaymentIntent.mockResolvedValue({
        provider: 'razorpay',
        providerPaymentId: null,
        providerOrderId: 'order_123',
        amount: 1000,
        currency: 'INR',
        clientData: { orderId: 'order_123' },
      });

      const result = await paymentService.createPayment({
        orderId: 'order-123',
        userId: 'user-123',
        amount: 1000,
        currency: 'INR',
        provider: 'razorpay',
      });

      expect(mockGateway.createPaymentIntent).toHaveBeenCalledWith({
        orderId: 'order-123',
        userId: 'user-123',
        amount: 1000,
        currency: 'INR',
        metadata: undefined,
      });
      expect(result.payment.orderId).toBe('order-123');
      expect(result.payment.amount).toBe(1000);
      expect(result.payment.status).toBe('pending');
      expect(result.clientData).toEqual({ orderId: 'order_123' });
      expect(savedPayments).toHaveLength(1);
    });

    it('wraps gateway failures in a PaymentGatewayError', async () => {
      mockGateway.createPaymentIntent.mockRejectedValue(new Error('Gateway error'));

      await expect(
        paymentService.createPayment({
          orderId: 'order-123',
          userId: 'user-123',
          amount: 1000,
          currency: 'INR',
          provider: 'razorpay',
        }),
      ).rejects.toMatchObject({
        code: ErrorCodes.PAYMENT_GATEWAY_ERROR,
        statusCode: 502,
      });
      expect(savedPayments).toHaveLength(0);
    });

    it('rejects unsupported providers', async () => {
      await expect(
        paymentService.createPayment({
          orderId: 'order-123',
          userId: 'user-123',
          amount: 1000,
          provider: 'unknown-provider',
        }),
      ).rejects.toThrow(/Unsupported Payment provider/);
    });
  });

  describe('getPaymentById', () => {
    it('throws PaymentNotFoundError when missing', async () => {
      paymentService.paymentModel.findById.mockResolvedValue(null);
      await expect(paymentService.getPaymentById('pay_missing')).rejects.toMatchObject({
        code: ErrorCodes.PAYMENT_NOT_FOUND,
        statusCode: 404,
      });
    });
  });
});
