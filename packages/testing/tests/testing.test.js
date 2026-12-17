import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  createTestUser,
  createTestAdmin,
  createTestPayment,
  generateTestAccessToken,
  generateAdminToken,
  getAuthHeader,
  buildUrl,
  createRedisMock,
  createRabbitMQMock,
} from '../src/index.js';

describe('@ecommerce/testing fixtures', () => {
  it('creates users with overrides applied', () => {
    const user = createTestUser({ email: 'a@example.com' });
    expect(user.email).toBe('a@example.com');
    expect(user.role).toBe('customer');
    expect(createTestAdmin().role).toBe('admin');
  });

  it('creates a pending payment fixture', () => {
    const payment = createTestPayment({ amount: 500 });
    expect(payment.amount).toBe(500);
    expect(payment.status).toBe('pending');
  });
});

describe('@ecommerce/testing auth helper', () => {
  it('signs a decodable access token', () => {
    const token = generateTestAccessToken({ userId: 'u1' });
    const decoded = jwt.decode(token);
    expect(decoded.userId).toBe('u1');
    expect(decoded.role).toBe('customer');
    expect(getAuthHeader(token)).toEqual({ Authorization: `Bearer ${token}` });
  });

  it('admin token carries the admin role', () => {
    expect(jwt.decode(generateAdminToken()).role).toBe('admin');
  });
});

describe('@ecommerce/testing mocks', () => {
  it('redis mock stores, reads and deletes', async () => {
    const redis = createRedisMock();
    await redis.set('k', 'v');
    expect(await redis.get('k')).toBe('v');
    expect(await redis.exists('k')).toBe(1);
    await redis.del('k');
    expect(await redis.get('k')).toBeNull();
  });

  it('rabbitmq mock records published messages', async () => {
    const rabbit = createRabbitMQMock();
    await rabbit.publish('orders', 'order.created', { type: 'OrderCreated' });
    expect(rabbit._getPublishedMessages()).toHaveLength(1);
    expect(rabbit._getMessagesByType('OrderCreated')).toHaveLength(1);
  });

  it('buildUrl joins base and path', () => {
    expect(buildUrl('http://localhost:3000', '/health')).toBe('http://localhost:3000/health');
  });
});
