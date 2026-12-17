import { describe, it, expect, vi, beforeEach } from 'vitest';

const store = new Map();
vi.mock('../../src/infrastructure/database/webhook-event.js', () => ({
  default: {
    create: vi.fn(async (doc) => {
      const key = `${doc.provider}:${doc.providerEventId}`;
      if (store.has(key)) {
        const err = new Error('duplicate');
        err.code = 11000;
        throw err;
      }
      const record = { _id: key, ...doc };
      store.set(key, record);
      return record;
    }),
    findOneAndUpdate: vi.fn(async (filter, update) => {
      const key = `${filter.provider}:${filter.providerEventId}`;
      const record = store.get(key);
      if (!record || record.status !== filter.status) return null;
      Object.assign(record, update.$set);
      return record;
    }),
    findOne: vi.fn(async (filter) => {
      return store.get(`${filter.provider}:${filter.providerEventId}`) || null;
    }),
  },
}));

const { webhookIdempotency } = await import('../../src/middlewares/webhook-idempotency.js');

function run(req) {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const next = vi.fn();
  const middleware = webhookIdempotency({
    provider: 'stripe',
    getEventId: (r) => r.webhookEventId,
    getEventType: (r) => r.body?.type,
  });
  return middleware(req, res, next).then(() => ({ res, next, req }));
}

describe('webhookIdempotency', () => {
  beforeEach(() => store.clear());

  it('claims a new event and calls next', async () => {
    const { next, req } = await run({
      webhookEventId: 'evt_1',
      body: { type: 'payment_intent.succeeded' },
    });
    expect(next).toHaveBeenCalled();
    expect(req.webhookEvent.status).toBe('processing');
  });

  it('returns already_processed for a completed duplicate without next', async () => {
    await run({ webhookEventId: 'evt_1', body: { type: 'x' } });
    store.get('stripe:evt_1').status = 'completed';
    const { res, next } = await run({
      webhookEventId: 'evt_1',
      body: { type: 'x' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('already_processed');
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 409 while the first delivery is still processing', async () => {
    await run({ webhookEventId: 'evt_1', body: { type: 'x' } });
    const { res, next } = await run({
      webhookEventId: 'evt_1',
      body: { type: 'x' },
    });
    expect(res.statusCode).toBe(409);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows a retry after a failed attempt', async () => {
    await run({ webhookEventId: 'evt_1', body: { type: 'x' } });
    store.get('stripe:evt_1').status = 'failed';
    const { next } = await run({ webhookEventId: 'evt_1', body: { type: 'x' } });
    expect(next).toHaveBeenCalled();
    expect(store.get('stripe:evt_1').status).toBe('processing');
  });
});
