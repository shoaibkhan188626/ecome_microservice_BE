import config from '../../config/index.js';
import { createLogger } from '@ecommerce/common';

const logger = createLogger('api-gateway', config.logLevel, config.isProduction);

/**
 * Tenant resolution (ADR 0002).
 *
 * Clients identify their store with `x-tenant-slug`. The gateway is the
 * only trusted resolver: it strips any inbound `x-tenant-id` (spoofing),
 * resolves slug -> tenant via auth-service (cached 60s), and forwards
 * `x-tenant-id` downstream. No slug = platform/default tenant context,
 * which keeps existing single-store clients working during rollout.
 * An unknown slug fails closed with 404 instead of silently serving
 * the wrong store's data.
 */
const cache = new Map();
const TTL_MS = 60_000;

export function clearTenantCache() {
  cache.clear();
}

async function resolveSlug(slug) {
  const hit = cache.get(slug);
  if (hit && hit.expiresAt > Date.now()) return hit.tenantId;
  const response = await globalThis.fetch(
    `${config.services.auth}/auth/tenants/resolve/${encodeURIComponent(slug)}`,
  );
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null);
  const tenantId = payload?.data?.id || null;
  if (tenantId) cache.set(slug, { tenantId, expiresAt: Date.now() + TTL_MS });
  return tenantId;
}

export async function tenantResolver(req, res, next) {
  delete req.headers['x-tenant-id'];
  const slug = req.headers['x-tenant-slug'] || 'default';
  try {
    const tenantId = await resolveSlug(String(slug).toLowerCase());
    if (!tenantId && req.headers['x-tenant-slug']) {
      return res.status(404).json({
        success: false,
        data: null,
        error: { code: 'TENANT_NOT_FOUND', message: 'Unknown tenant' },
      });
    }
    if (tenantId) req.headers['x-tenant-id'] = tenantId;
    return next();
  } catch (error) {
    logger.error('Tenant resolution failed:', error);
    return res.status(502).json({
      success: false,
      data: null,
      error: { code: 'TENANT_RESOLUTION_FAILED', message: 'Tenant resolution unavailable' },
    });
  }
}

export default tenantResolver;
