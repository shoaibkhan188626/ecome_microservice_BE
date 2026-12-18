import { ResponseHandler, createLogger } from '@ecommerce/common';
import vendorService from '../../domain/services/vendor-service.js';
import config from '../../config/index.js';

const logger = createLogger('auth-service', config.logLevel, config.isProduction);

function handle(res, error, fallbackCode) {
  if (error.statusCode) {
    return ResponseHandler.error(res, error.code || fallbackCode, error.message, error.statusCode);
  }
  logger.error('Vendor controller error:', error);
  return ResponseHandler.error(res, fallbackCode, error.message, 400);
}

class VendorController {
  async apply(req, res) {
    try {
      const vendor = await vendorService.apply(req.user._id || req.user.id, req.body || {});
      return ResponseHandler.success(res, vendor, 201);
    } catch (error) {
      return handle(res, error, 'VENDOR_APPLY_FAILED');
    }
  }

  async getMine(req, res) {
    try {
      const vendor = await vendorService.getMine(req.user._id || req.user.id);
      return ResponseHandler.success(res, vendor);
    } catch (error) {
      return handle(res, error, 'VENDOR_FETCH_FAILED');
    }
  }

  async list(req, res) {
    try {
      const vendors = await vendorService.list({ status: req.query.status });
      return ResponseHandler.success(res, vendors);
    } catch (error) {
      return handle(res, error, 'VENDOR_LIST_FAILED');
    }
  }

  async approve(req, res) {
    try {
      const vendor = await vendorService.transition(req.params.vendorId, 'approved', {
        adminId: req.user._id || req.user.id,
      });
      return ResponseHandler.success(res, vendor);
    } catch (error) {
      return handle(res, error, 'VENDOR_APPROVE_FAILED');
    }
  }

  async reject(req, res) {
    try {
      const vendor = await vendorService.transition(req.params.vendorId, 'rejected', {
        adminId: req.user._id || req.user.id,
        reason: req.body?.reason,
      });
      return ResponseHandler.success(res, vendor);
    } catch (error) {
      return handle(res, error, 'VENDOR_REJECT_FAILED');
    }
  }

  async suspend(req, res) {
    try {
      const vendor = await vendorService.transition(req.params.vendorId, 'suspended', {
        adminId: req.user._id || req.user.id,
      });
      return ResponseHandler.success(res, vendor);
    } catch (error) {
      return handle(res, error, 'VENDOR_SUSPEND_FAILED');
    }
  }
}

export default new VendorController();
