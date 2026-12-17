import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { PaymentServer } from '../src/server.js';

describe('PaymentServer Integration', () => {
  let server;
  let baseUrl;

  beforeAll(async () => {
    // Injected fakes: no real MongoDB/RabbitMQ, ephemeral port.
    server = new PaymentServer({
      config: {
        port: 0,
        nodeEnv: 'test',
        version: '1.0.0',
        mongoUri: 'mongodb://localhost:27017/payment_test',
        rabbitmqUrl: 'amqp://localhost:5672',
        logLevel: 'error',
        isProduction: false,
        isDevelopment: false,
        allowedOrigins: '*',
        isStripeEnabled: false,
      },
      logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
      dbConnection: {
        connect: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
        isConnected: () => true,
      },
      outboxPublisher: {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
      },
    });
    const httpServer = await server.start();
    baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    await server.stop();
  });

  it('starts and responds to health checks', async () => {
    const response = await request(baseUrl).get('/health').expect(200);

    expect(response.body).toMatchObject({
      success: true,
      data: {
        service: 'payment-service',
        status: 'operational',
        database: 'connected',
      },
    });
  });

  it('shuts down gracefully and idempotently', async () => {
    await expect(server.stop()).resolves.not.toThrow();
    await expect(server.stop()).resolves.not.toThrow();
  });
});
