import { ResponseHandler, createLogger } from '@ecommerce/common';
import Payout, { calculatePayout } from '../../domain/entities/payout.js';
import config from '../../config/index.js';

const logger = createLogger('payment-service', config.logLevel, config.isProduction);

class PayoutController {
  async create(req, res) {
    try {
      const { vendorId, orderId, paymentId, currency, grossAmount, commissionRate } =
        req.body || {};
      if (!vendorId || !orderId) {
        return ResponseHandler.error(
          res,
          'VALIDATION_ERROR',
          'vendorId and orderId are required',
          400,
        );
      }
      const amounts = calculatePayout(grossAmount, commissionRate ?? 10);
      const payout = await Payout.create({
        tenantId: req.tenantId ?? null,
        vendorId,
        orderId,
        paymentId: paymentId || '',
        currency: currency || 'INR',
        ...amounts,
      });
      return ResponseHandler.success(res, payout, 201);
    } catch (error) {
      if (error.code === 11000) {
        return ResponseHandler.error(
          res,
          'PAYOUT_EXISTS',
          'Payout already exists for this vendor and order',
          409,
        );
      }
      logger.error('Payout create error:', error);
      return ResponseHandler.error(res, 'PAYOUT_CREATE_FAILED', error.message, 400);
    }
  }

  async list(req, res) {
    try {
      const filter = {};
      if (req.query.vendorId) filter.vendorId = req.query.vendorId;
      if (req.query.status) filter.status = req.query.status;
      if (req.user?.role === 'vendor') filter.vendorId = req.user.id;
      if (req.tenantId) filter.tenantId = req.tenantId;
      const payouts = await Payout.find(filter).sort({ createdAt: -1 }).limit(100);
      return ResponseHandler.success(res, payouts);
    } catch (error) {
      return ResponseHandler.error(res, 'PAYOUT_LIST_FAILED', error.message, 400);
    }
  }

  async markPaid(req, res) {
    try {
      const payout = await Payout.findById(req.params.payoutId);
      if (!payout) return ResponseHandler.notFound(res, 'Payout');
      if (payout.status !== 'pending') {
        return ResponseHandler.error(res, 'INVALID_STATE', `Payout is ${payout.status}`, 409);
      }
      payout.status = 'paid';
      payout.paidAt = new Date();
      payout.reference = req.body?.reference || '';
      await payout.save();
      return ResponseHandler.success(res, payout);
    } catch (error) {
      return ResponseHandler.error(res, 'PAYOUT_UPDATE_FAILED', error.message, 400);
    }
  }
}

export default new PayoutController();
