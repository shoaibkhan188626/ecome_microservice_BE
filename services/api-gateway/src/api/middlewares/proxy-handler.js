import { createProxyMiddleware } from 'http-proxy-middleware';
import config from '../../config/index.js';
import { createLogger, SERVICE_API_KEY_HEADER } from '@ecommerce/common';

/**
 * Dynamic proxy handler for microservices.
 *
 * Downstream prefixes differ per service, so each gateway route carries
 * its own rewrite instead of one blanket rule:
 *   /api/auth/*          -> auth          /auth/*
 *   /api/catalog/*       -> catalog       /*        (e.g. /products)
 *   /api/categories/*    -> catalog       /categories/*
 *   /api/products/*      -> catalog       /products/*
 *   /api/inventory/*     -> inventory     /inventory/*
 *   /api/cart/*          -> cart          /cart/*
 *   /api/orders/*        -> order         /orders/*
 *   /api/payments/*      -> payment       /api/payments/* (unchanged:
 *                                          payment mounts /api/payments)
 *   /api/notifications/* -> notification  /notifications/*
 *
 * The gateway is the public edge: it strips X-Service-Api-Key from
 * inbound requests so a public caller can never present internal
 * service credentials through it. User Authorization is forwarded.
 */

const logger = createLogger('api-gateway', config.logLevel, config.isProduction);

export const GATEWAY_ROUTES = [
  { path: '/api/auth', service: 'auth', rewritePrefix: '/auth' },
  { path: '/api/catalog', service: 'catalog', rewritePrefix: '' },
  { path: '/api/categories', service: 'catalog', rewritePrefix: '/categories' },
  { path: '/api/products', service: 'catalog', rewritePrefix: '/products' },
  { path: '/api/inventory', service: 'inventory', rewritePrefix: '/inventory' },
  { path: '/api/cart', service: 'cart', rewritePrefix: '/cart' },
  { path: '/api/orders', service: 'order', rewritePrefix: '/orders' },
  { path: '/api/payments', service: 'payment', rewritePrefix: '/api/payments' },
  {
    path: '/api/notifications',
    service: 'notification',
    rewritePrefix: '/notifications',
  },
];

/** Rewrite a gateway path to the downstream path for a route. */
export function rewriteGatewayPath(route, urlPath) {
  const { path, rewritePrefix } = route;
  if (urlPath === path) return rewritePrefix || '/';
  if (urlPath.startsWith(`${path}/`)) {
    return `${rewritePrefix}${urlPath.slice(path.length)}`;
  }
  return urlPath;
}

class ProxyHandler {
  constructor() {
    this.services = config.services;
    this.failureCount = new Map();
    this.circuitBreakerThreshold = 5;
    this.resetTimeout = 60000;
  }

  isCircuitOpen(serviceName) {
    const failures = this.failureCount.get(serviceName) || 0;
    return failures >= this.circuitBreakerThreshold;
  }

  recordFailure(serviceName) {
    const current = this.failureCount.get(serviceName) || 0;
    this.failureCount.set(serviceName, current + 1);

    setTimeout(() => {
      this.failureCount.set(serviceName, 0);
      logger.info(`Circuit breaker reset for ${serviceName}`);
    }, this.resetTimeout);
  }

  createProxy(serviceName, pathPrefix) {
    const target = this.services[serviceName];
    const route = GATEWAY_ROUTES.find(
      (r) => r.path === pathPrefix && r.service === serviceName,
    ) || { path: pathPrefix, service: serviceName, rewritePrefix: pathPrefix };

    return createProxyMiddleware({
      target,
      changeOrigin: true,
      pathRewrite: (urlPath) => rewriteGatewayPath(route, urlPath),

      onProxyReq: (proxyReq, req, res) => {
        if (this.isCircuitOpen(serviceName)) {
          logger.error(`Circuit breaker OPEN for ${serviceName}`);
          res.status(503).json({
            success: false,
            error: {
              code: 'SERVICE_UNAVAILABLE',
              message: `${serviceName} service is temporarily unavailable`,
            },
          });
          return;
        }

        // Never forward internal service credentials from public traffic.
        proxyReq.removeHeader(SERVICE_API_KEY_HEADER);
        proxyReq.setHeader('X-Request-Id', res.locals.requestId);
        proxyReq.setHeader('X-Forwarded-For', req.ip);

        logger.debug(`Proxying ${req.method} ${req.path} to ${serviceName} at ${target}`);
      },

      onProxyRes: (proxyRes, _req, _res) => {
        logger.debug(`Response from ${serviceName}: ${proxyRes.statusCode}`);

        if (proxyRes.statusCode < 500) {
          this.failureCount.set(serviceName, 0);
        }
      },

      onError: (err, req, res) => {
        logger.error(`Proxy error for ${serviceName}:`, err.message);
        this.recordFailure(serviceName);

        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            error: {
              code: 'BAD_GATEWAY',
              message: `Unable to reach ${serviceName} service`,
              details: config.isDevelopment ? err.message : null,
            },
            metadata: {
              timestamp: new Date().toISOString(),
              requestId: res.locals.requestId,
            },
          });
        }
      },

      proxyTimeout: 30000,
      timeout: 30000,
    });
  }

  getRoutes() {
    return GATEWAY_ROUTES.map((route) => ({ ...route }));
  }
}

export default new ProxyHandler();
