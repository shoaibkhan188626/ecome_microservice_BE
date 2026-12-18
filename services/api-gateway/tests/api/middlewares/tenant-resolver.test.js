import { describe, it, expect, vi, beforeEach } from 'vitest';
import { tenantResolver, clearTenantCache } from '../../../src/api/middlewares/tenant-resolver.js';

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('tenantResolver isolation', () => {
  beforeEach(() => {
    clearTenantCache();
    vi.restoreAllMocks();
  });

  it('strips a spoofed x-tenant-id and resolves slug to the real tenant', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: { id: 'tenant-a-id' } }),
    }));
    const req = { headers: { 'x-tenant-slug': 'store-a', 'x-tenant-id': 'tenant-b-id' } };
    const next = vi.fn();
    await tenantResolver(req, mockRes(), next);
    expect(req.headers['x-tenant-id']).toBe('tenant-a-id');
    expect(next).toHaveBeenCalled();
  });

  it('fails closed with 404 for an unknown explicit slug', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => null }));
    const req = { headers: { 'x-tenant-slug': 'no-such-store' } };
    const res = mockRes();
    const next = vi.fn();
    await tenantResolver(req, res, next);
    expect(res.statusCode).toBe(404);
    expect(next).not.toHaveBeenCalled();
    expect(req.headers['x-tenant-id']).toBeUndefined();
  });

  it('no slug and no default tenant yet: platform context, no header', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => null }));
    const req = { headers: { 'x-tenant-id': 'spoofed' } };
    const next = vi.fn();
    await tenantResolver(req, mockRes(), next);
    expect(req.headers['x-tenant-id']).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });
});
