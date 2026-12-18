import { ResponseHandler, createLogger } from '@ecommerce/common';
import config from '../../config/index.js';
import Coupon, { validateCoupon } from '../../domain/entities/coupon.js';

const logger = createLogger('order-service:coupon', config.logLevel, config.isProduction);

class CouponController {
  //Admin: create a coupon in their tenant
  async create(req, res) {
    try {
      const { code, type, value, minSubtotal, maxDiscount, usageLimit, startsAt, expiresAt } =
        req.body;
      if (!code || !['percent', 'flat'].includes(type) || !(value > 0)) {
        return ResponseHandler.error(
          res,
          'code, type (percent|flat) and positive value are required',
          400,
          'VALIDATION_ERROR',
        );
      }

      if (type === 'percent' && value > 100) {
        return ResponseHandler.error(
          res,
          'Percent coupon cannot exceed 100',
          400,
          'VALIDATION_ERROR',
        );
      }

      const coupon = await Coupon.create({
        tenantId: req.tenantId ?? null,
        code,
        type,
        value,
        minSubtotal,
        maxDiscount,
        usageLimit,
        startsAt,
        expiresAt,
      });

      return ResponseHandler.success(res, coupon, 'Coupon created', 201);
    } catch (error) {
      if (error.code === 11000)
        return ResponseHandler.error(res, 'Coupon code already exists', 409, 'COUPON_EXISTS');
      logger.error('Create Coupon error:', error);
      return ResponseHandler.error(res, 'Failed to create coupon', 500, 'COUPON_CREATE_FAILED');
    }
  }

  async list(req, res) {
    const query = {};
    if (req.tenantId !== undefined) query.tenantId = req.tenantId;
    const coupons = (await Coupon.find(query)).sort({ createdAt: -1 }).limit(100);
    return ResponseHandler.success(res, coupons, 'Coupon fetched');
  }

  //Customer: preview a coupon against a subtotal before ordering

  async validate(req, res) {
    const { code, subtotal } = req.body;
    if (!code || !(subtotal >= 0)) {
      return ResponseHandler.error(res, 'code and subtotal are required', 400, 'VALIDATION_ERROR');
    }
    const coupon = await Coupon.findOne({
      code: code.toUpperCase(),
      tenantId: req.tenantId ?? null,
    });
    const result = validateCoupon(coupon, subtotal);
    return ResponseHandler.success(res, result, result.valid ? 'Coupon valid' : result.reason);
  }
}

export default new CouponController();
