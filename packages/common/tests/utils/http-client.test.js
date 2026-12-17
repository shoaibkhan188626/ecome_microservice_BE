import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HTTPClient } from '../../src/utils/http-client.js';

describe('HTTPClient service auth', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.SERVICE_API_KEY = 'internal-key-1234567890';
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  function capture(client) {
    const seen = [];
    client.client.defaults.adapter = async (config) => {
      seen.push(config);
      return {
        data: { success: true, data: {} },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };
    return seen;
  }

  it('adds X-Service-Api-Key and preserves explicit Authorization', async () => {
    const client = new HTTPClient('http://inventory:3003');
    const seen = capture(client);
    await client.post(
      '/api/inventory/reserve',
      { sku: 'S1' },
      { Authorization: 'Bearer user-token' },
    );
    const headers = seen[0].headers;
    const get = (name) => (typeof headers.get === 'function' ? headers.get(name) : headers[name]);
    expect(get('X-Service-Api-Key')).toBe('internal-key-1234567890');
    expect(get('Authorization')).toBe('Bearer user-token');
  });

  it('accepts axios-style { headers } objects from existing callers', async () => {
    const client = new HTTPClient('http://cart:3004');
    const seen = capture(client);
    await client.get('/api/cart', {
      headers: { Authorization: 'Bearer user-token' },
    });
    const headers = seen[0].headers;
    const get = (name) => (typeof headers.get === 'function' ? headers.get(name) : headers[name]);
    expect(get('Authorization')).toBe('Bearer user-token');
    expect(get('X-Service-Api-Key')).toBe('internal-key-1234567890');
  });
});
