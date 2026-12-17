import { describe, it, expect, vi } from 'vitest';

const createProxyMiddleware = vi.fn((options) => options);
vi.mock('http-proxy-middleware', () => ({ createProxyMiddleware }));

vi.mock('../../../src/config/index.js', () => ({
  default: {
    logLevel: 'info',
    isProduction: false,
    isDevelopment: true,
    services: {
      auth: 'http://localhost:3001',
      catalog: 'http://localhost:3002',
      inventory: 'http://localhost:3003',
      cart: 'http://localhost:3004',
      order: 'http://localhost:3005',
      payment: 'http://localhost:3006',
      notification: 'http://localhost:3007',
    },
  },
}));

vi.mock('@ecommerce/common', () => ({
  createLogger: () => ({ info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  SERVICE_API_KEY_HEADER: 'x-service-api-key',
}));

const {
  default: proxyHandler,
  rewriteGatewayPath,
  GATEWAY_ROUTES,
} = await import('../../../src/api/middlewares/proxy-handler.js');

describe('ProxyHandler', () => {
  it('registers every service route including payments', () => {
    const routes = proxyHandler.getRoutes();
    expect(routes.some((r) => r.path === '/api/auth' && r.service === 'auth')).toBe(true);
    expect(routes.some((r) => r.path === '/api/orders' && r.service === 'order')).toBe(true);
    expect(routes.some((r) => r.path === '/api/payments' && r.service === 'payment')).toBe(true);
  });

  it('rewrites gateway paths to each downstream prefix', () => {
    const byPath = Object.fromEntries(GATEWAY_ROUTES.map((r) => [r.path, r]));
    expect(rewriteGatewayPath(byPath['/api/auth'], '/api/auth/login')).toBe('/auth/login');
    expect(rewriteGatewayPath(byPath['/api/products'], '/api/products/featured')).toBe(
      '/products/featured',
    );
    expect(rewriteGatewayPath(byPath['/api/categories'], '/api/categories/tree')).toBe(
      '/categories/tree',
    );
    expect(rewriteGatewayPath(byPath['/api/catalog'], '/api/catalog/products')).toBe('/products');
    expect(rewriteGatewayPath(byPath['/api/inventory'], '/api/inventory/check')).toBe(
      '/inventory/check',
    );
    expect(rewriteGatewayPath(byPath['/api/cart'], '/api/cart/items')).toBe('/cart/items');
    expect(rewriteGatewayPath(byPath['/api/orders'], '/api/orders/my-orders')).toBe(
      '/orders/my-orders',
    );
    // Payment mounts /api/payments itself: path must pass through unchanged.
    expect(rewriteGatewayPath(byPath['/api/payments'], '/api/payments/webhooks/razorpay')).toBe(
      '/api/payments/webhooks/razorpay',
    );
    expect(rewriteGatewayPath(byPath['/api/payments'], '/api/payments')).toBe('/api/payments');
    expect(rewriteGatewayPath(byPath['/api/notifications'], '/api/notifications/my')).toBe(
      '/notifications/my',
    );
  });

  it('strips the internal service key from public traffic', () => {
    const options = proxyHandler.createProxy('inventory', '/api/inventory');
    const removed = [];
    const set = {};
    const proxyReq = {
      removeHeader: (name) => removed.push(name),
      setHeader: (name, value) => {
        set[name] = value;
      },
    };
    options.onProxyReq(
      proxyReq,
      { method: 'POST', path: '/api/inventory/reserve', ip: '1.2.3.4' },
      { locals: { requestId: 'req-1' }, status: vi.fn() },
    );
    expect(removed).toContain('x-service-api-key');
    expect(set['X-Request-Id']).toBe('req-1');
  });

  it('isCircuitOpen is false under threshold', () => {
    expect(proxyHandler.isCircuitOpen('auth')).toBe(false);
  });
});
