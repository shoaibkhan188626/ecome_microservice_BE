import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import express from 'express';
import { JWTHelper } from '@ecommerce/common';

const ok = (req, res) => res.status(200).json({ ok: true });
vi.mock('../../../src/api/controllers/product-controller.js', () => ({
  default: {
    getFeatured: ok,
    search: ok,
    getAll: ok,
    getBySlug: ok,
    getById: ok,
    create: ok,
    update: ok,
    delete: ok,
    getByCategory: ok,
  },
}));
vi.mock('../../../src/api/controllers/category-controller.js', () => ({
  default: {
    getTree: ok,
    getRoots: ok,
    getAll: ok,
    getBySlug: ok,
    getById: ok,
    getChildren: ok,
    getBreadcrumbs: ok,
    create: ok,
    update: ok,
    delete: ok,
  },
}));
vi.mock('../../../src/api/middlewares/validate.js', () => ({
  validateProduct: (req, res, next) => next(),
  validateCategory: (req, res, next) => next(),
  validatePagination: (req, res, next) => next(),
}));

const { default: apiRoutes } = await import('../../../src/api/routes/index.js');

const SECRET = 'catalog-test-jwt-secret-123456';
const helper = new JWTHelper(SECRET, SECRET);
const bearer = (role) => ({
  authorization: `Bearer ${helper.generateAccessToken({ sub: 'u1', role })}`,
});

describe('catalog authorization', () => {
  let server;
  let base;
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = SECRET;
    process.env.SERVICE_API_KEY = 'catalog-test-service-key-123';
    const app = express();
    app.use(express.json());
    app.use('/', apiRoutes);
    app.use('/api', apiRoutes);
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());

  const call = (method, path, headers = {}) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : '{}',
    }).then((r) => r.status);

  it('keeps catalog reads public on both prefixes', async () => {
    expect(await call('GET', '/products')).toBe(200);
    expect(await call('GET', '/api/products')).toBe(200);
    expect(await call('GET', '/categories/tree')).toBe(200);
  });

  it('rejects unauthenticated and customer mutations', async () => {
    expect(await call('POST', '/products')).toBe(401);
    expect(await call('POST', '/api/products', bearer('customer'))).toBe(403);
    expect(await call('DELETE', '/categories/123', bearer('vendor'))).toBe(403);
  });

  it('rejects service-key-only mutations (admin-only)', async () => {
    expect(
      await call('POST', '/products', {
        'x-service-api-key': 'catalog-test-service-key-123',
      }),
    ).toBe(403);
  });

  it('allows admin mutations', async () => {
    expect(await call('POST', '/products', bearer('admin'))).toBe(200);
    expect(await call('PUT', '/api/categories/123', bearer('super_admin'))).toBe(200);
    expect(await call('DELETE', '/products/123', bearer('admin'))).toBe(200);
  });
});
