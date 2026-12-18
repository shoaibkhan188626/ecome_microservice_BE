import Payment from '../entities/payment.js';
import { RazorpayGateway } from './gateways/razorpay-gateway.js';
import { StripeGateway } from './gateways/stripe-gateway.js';
import { createLogger } from '@ecommerce/common';
import config from '../../config/index.js';
import { PaymentGatewayError, PaymentNotFoundError } from '../../errors/payment-errors.js';

const logger = createLogger('payment-service', config.logLevel, config.isProduction);

/**
 * PaymentService
 * Orchestration between DB + Gateways
 */
export class PaymentService {
  // Dependencies are injectable for tests; gateways are created lazily so
  // importing this module never constructs provider clients.
  constructor({ paymentModel = Payment, gateways = {} } = {}) {
    this.paymentModel = paymentModel;
    this.gateways = { ...gateways };
  }

  getGateway(provider) {
    const name = (provider || '').toLowerCase();
    if (!this.gateways[name]) {
      if (name === 'razorpay') this.gateways[name] = new RazorpayGateway();
      else if (name === 'stripe') this.gateways[name] = new StripeGateway();
      else throw new Error(`Unsupported Payment provider: ${provider}`);
    }
    return this.gateways[name];
  }

  /**
   * Create a Payment intent for an order
   */
  async createPayment({
    orderId,
    userId,
    amount,
    currency,
    provider,
    idempotencyKey,
    metadata,
    tenantId = null,
  }) {
    // Idempotency check
    if (idempotencyKey) {
      const existing = await this.paymentModel.findOne({ idempotencyKey });
      if (existing) {
        logger.info(`Idempotency payment reused: ${existing._id}`);
        return {
          payment: existing,
          clientData: existing.providerMetadata?.clientData || null,
        };
      }
    }

    const gateway = this.getGateway(provider);

    // Ask gateway to create provider-side object
    let providerResult;
    try {
      providerResult = await gateway.createPaymentIntent({
        orderId,
        userId,
        amount,
        currency,
        metadata,
      });
    } catch (error) {
      throw new PaymentGatewayError('Failed to create payment with provider', error);
    }

    // Persist in DB
    const payment = new this.paymentModel({
      tenantId,
      orderId,
      userId,
      amount: providerResult.amount,
      currency: providerResult.currency,
      provider: providerResult.provider,
      providerPaymentId: providerResult.providerPaymentId,
      providerOrderId: providerResult.providerOrderId,
      providerMetadata: providerResult,
      status: 'pending',
      idempotencyKey: idempotencyKey || null,
      createdAtProvider: new Date(),
    });
    payment.addLog('created', { providerResult });

    await payment.save();

    return {
      payment,
      clientData: providerResult.clientData || null,
    };
  }

  /**
   * Get payment by ID
   */
  async getPaymentById(paymentId) {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) throw new PaymentNotFoundError(paymentId);
    return payment;
  }

  /**
   * Get payments by order
   */
  async getPaymentsByOrder(orderId) {
    return this.paymentModel.find({ orderId }).sort({ createdAt: -1 });
  }

  /**
   * Get real-time payment status from provider
   */
  async getPaymentStatus(paymentId) {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) throw new PaymentNotFoundError(paymentId);

    const gateway = this.getGateway(payment.provider);

    // Fetch fresh status from provider
    const providerStatus = await gateway.getPaymentStatus(payment.providerPaymentId);

    return {
      paymentId: payment._id,
      status: payment.status,
      providerStatus: providerStatus.status,
      amount: payment.amount,
      currency: payment.currency,
      paidAt: payment.succeededAt,
      metadata: payment.providerMetadata,
    };
  }

  /**
   * Capture an authorized payment
   */
  async capturePayment({ paymentId, amount }) {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) throw new PaymentNotFoundError(paymentId);

    // FIX: Allow both "authorized" and "pending" status for capture
    if (!['authorized', 'pending', 'succeeded'].includes(payment.status)) {
      throw new Error(`Cannot capture payment in ${payment.status} status`);
    }

    const gateway = this.getGateway(payment.provider);

    const result = await gateway.capturePayment({
      providerPaymentId: payment.providerPaymentId,
      amount: amount || payment.amount,
    });

    payment.status = 'captured';
    payment.capturedAt = new Date();
    payment.capturedAmount = amount || payment.amount;
    payment.addLog('captured', { result });

    await payment.save();

    return {
      id: result.id || payment._id,
      paymentId: payment._id,
      amount: payment.capturedAmount,
      status: payment.status,
      capturedAt: payment.capturedAt,
    };
  }

  /**
   * Refund a payment
   */
  async refundPayment({ paymentId, amount, reason }) {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) throw new PaymentNotFoundError(paymentId);

    if (!['succeeded', 'captured'].includes(payment.status)) {
      throw new Error(`Cannot refund payment in ${payment.status} status`);
    }

    const gateway = this.getGateway(payment.provider);

    const result = await gateway.refundPayment({
      providerPaymentId: payment.providerPaymentId,
      amount: amount, // null = full refund
      reason: reason || 'Customer request',
    });

    // Update payment status
    if (amount && amount < payment.amount) {
      payment.status = 'partially_refunded';
    } else {
      payment.status = 'refunded';
    }

    payment.refundedAt = new Date();
    payment.refundedAmount = (payment.refundedAmount || 0) + (amount || payment.amount);
    payment.addLog('refunded', { result, amount, reason });

    await payment.save();

    return {
      id: result.id || `refund_${Date.now()}`,
      paymentId: payment._id,
      amount: amount || payment.amount,
      currency: payment.currency,
      status: payment.status,
      reason: reason || 'Customer request',
      createdAt: payment.refundedAt,
    };
  }

  /**
   * Get all payments for a user with pagination
   */
  async getUserPayments({ userId, page = 1, limit = 20, status }) {
    const query = { userId };
    if (status) query.status = status;

    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      this.paymentModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.paymentModel.countDocuments(query),
    ]);

    return {
      payments,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Handle Razorpay webhook
   */
  async handleRazorpayWebhook(rawBody, headers) {
    const gateway = this.getGateway('razorpay');
    const result = await gateway.handleWebhook(rawBody, headers);

    // Find payment by providerOrderId or providerPaymentId
    let payment = await this.paymentModel.findOne({
      provider: 'razorpay',
      $or: [
        { providerOrderId: result.providerOrderId },
        { providerPaymentId: result.providerOrderId },
      ],
    });

    if (!payment) {
      logger.warn('Razorpay webhook with no matching payment', { result });
      return null;
    }

    payment.status = result.status;

    if (result.status === 'succeeded') {
      payment.succeededAt = new Date();
    } else if (result.status === 'failed') {
      payment.failedAt = new Date();
      payment.errorMessage = 'Payment failed via webhook';
    }

    payment.addLog('webhook', result);
    await payment.save();

    return payment;
  }

  /**
   * Handle Stripe webhook
   */
  async handleStripeWebhook(rawBody, headers) {
    const gateway = this.getGateway('stripe');
    const result = await gateway.handleWebhook(rawBody, headers);

    let payment = await this.paymentModel.findOne({
      provider: 'stripe',
      providerPaymentId: result.providerPaymentId,
    });

    if (!payment) {
      logger.warn('Stripe webhook no matching payment', { result });
      return null;
    }

    payment.status = result.status;
    if (result.status === 'succeeded') {
      payment.succeededAt = new Date();
    } else if (result.status === 'failed') {
      payment.failedAt = new Date();
      payment.errorMessage = 'Payment failed via webhook';
    }

    payment.addLog('webhook', result);
    await payment.save();
    return payment;
  }
}

export default new PaymentService();
