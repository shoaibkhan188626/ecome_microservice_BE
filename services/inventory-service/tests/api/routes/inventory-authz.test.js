import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import { JWTHelper } from '@ecommerce/common';
import createInventoryRoutes from '../../../src/api/routes/inventory-routes.js';

const SECRET = 'inventory-test-jwt-secret-123';
const SERVICE_KEY = 'inventory-test-service-key-12';
const helper = new JWTHelper(SECRET, SECRET);
const bearer = (role) => ({
  authorization: `Bearer ${helper.generateAccessToken({ sub: 'u1', role })}`,
});
const service = { 'x-service-api-key': SERVICE_KEY };

const ok = (req, res) => res.status(200).json({ ok: true });
const controller = {
  getLowStock: ok,
  checkAvailability: (req, res) =>
    res.status(200).json({
      success: true,
      data:
        req.isService || req.user?.role === 'admin'
          ? { canFulfill: true, available: 42 }
          : { sku: req.body.sku, canFulfill: true },
    }),
  reserveStock: ok,
  releaseReservation: ok,
  commitReservation: ok,
  adjustStock: ok,
  getByProduct: ok,
  getMovements: ok,
  getBySKU: ok,
  updateSettings: ok,
  create: ok,
};

describe('inventory authorization', () => {
  let server;
  let base;
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = SECRET;
    process.env.SERVICE_API_KEY = SERVICE_KEY;
    const app = express();
    app.use(express.json());
    const routes = createInventoryRoutes(controller);
    app.use('/inventory', routes);
    app.use('/api/inventory', routes);
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());

  const call = async (method, path, headers = {}, body = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  it('public availability check does not leak exact counts', async () => {
    const res = await call('POST', '/api/inventory/check', {}, { sku: 'S1', quantity: 1 });
    expect(res.status).toBe(200);
    expect(res.body.data.canFulfill).toBe(true);
    expect(res.body.data.available).toBeUndefined();
  });

  it('service callers get exact availability', async () => {
    const res = await call('POST', '/inventory/check', service, { sku: 'S1', quantity: 1 });
    expect(res.body.data.available).toBe(42);
  });

  it('reserve/release/commit require service or admin', async () => {
    const body = { sku: 'S1', quantity: 1, reservationId: 'r1', orderId: 'o1' };
    for (const path of ['reserve', 'release', 'commit']) {
      expect((await call('POST', `/inventory/${path}`, {}, body)).status).toBe(401);
      expect((await call('POST', `/inventory/${path}`, bearer('customer'), body)).status).toBe(403);
      expect((await call('POST', `/api/inventory/${path}`, service, body)).status).toBe(200);
      expect((await call('POST', `/inventory/${path}`, bearer('admin'), body)).status).toBe(200);
    }
  });

  it('create/settings/adjust and sensitive reads are admin-only', async () => {
    expect((await call('POST', '/inventory', service, { productId: 'p1', sku: 'S1' })).status).toBe(
      403,
    );
    expect(
      (await call('POST', '/inventory', bearer('admin'), { productId: 'p1', sku: 'S1' })).status,
    ).toBe(200);
    expect((await call('PUT', '/inventory/S1/settings', service)).status).toBe(403);
    expect(
      (await call('POST', '/inventory/adjust', service, { sku: 'S1', quantity: 1, reason: 'x' }))
        .status,
    ).toBe(403);
    expect((await call('GET', '/inventory/low-stock')).status).toBe(401);
    expect((await call('GET', '/inventory/low-stock', bearer('customer'))).status).toBe(403);
    expect((await call('GET', '/inventory/S1', bearer('admin'))).status).toBe(200);
    expect((await call('GET', '/inventory/product/p1', service)).status).toBe(403);
    expect((await call('GET', '/inventory/p1/movements', bearer('admin'))).status).toBe(200);
  });
});
