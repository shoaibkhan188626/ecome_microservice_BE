import { ResponseHandler, createLogger } from '@ecommerce/common';
import Tenant from '../../domain/entities/tenant.js';
import config from '../../config/index.js';

const logger = createLogger('auth-service', config.logLevel, config.isProduction);

class TenantController {
  async create(req, res) {
    try {
      const { name, currency, settings } = req.body || {};
      if (!name?.trim()) {
        return ResponseHandler.error(res, 'VALIDATION_ERROR', 'name is required', 400);
      }
      const slug = Tenant.slugify(name);
      if (!slug) {
        return ResponseHandler.error(
          res,
          'VALIDATION_ERROR',
          'name must contain letters or numbers',
          400,
        );
      }
      const tenant = await Tenant.create({
        name: name.trim(),
        slug,
        currency: currency || 'INR',
        settings: settings || undefined,
      });
      return ResponseHandler.success(res, tenant, 201);
    } catch (error) {
      if (error.code === 11000) {
        return ResponseHandler.error(res, 'TENANT_EXISTS', 'Tenant slug already exists', 409);
      }
      logger.error('Tenant create error:', error);
      return ResponseHandler.error(res, 'TENANT_CREATE_FAILED', error.message, 400);
    }
  }

  async list(req, res) {
    try {
      const tenants = await Tenant.find({}).sort({ createdAt: -1 }).limit(100);
      return ResponseHandler.success(res, tenants);
    } catch (error) {
      return ResponseHandler.error(res, 'TENANT_LIST_FAILED', error.message, 400);
    }
  }

  async resolve(req, res) {
    try {
      const tenant = await Tenant.findOne({ slug: String(req.params.slug).toLowerCase() });
      if (!tenant || tenant.status !== 'active') return ResponseHandler.notFound(res, 'Tenant');
      return ResponseHandler.success(res, {
        id: tenant._id,
        name: tenant.name,
        slug: tenant.slug,
        currency: tenant.currency,
      });
    } catch (error) {
      return ResponseHandler.error(res, 'TENANT_RESOLVE_FAILED', error.message, 400);
    }
  }

  async setStatus(req, res) {
    try {
      const { status } = req.body || {};
      if (!['active', 'suspended'].includes(status)) {
        return ResponseHandler.error(
          res,
          'VALIDATION_ERROR',
          'status must be active or suspended',
          400,
        );
      }
      const tenant = await Tenant.findByIdAndUpdate(req.params.tenantId, { status }, { new: true });
      if (!tenant) return ResponseHandler.notFound(res, 'Tenant');
      return ResponseHandler.success(res, tenant);
    } catch (error) {
      return ResponseHandler.error(res, 'TENANT_UPDATE_FAILED', error.message, 400);
    }
  }
}

export default new TenantController();
