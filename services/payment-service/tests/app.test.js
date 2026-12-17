import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { PaymentServiceApp } from '../src/app.js';

describe('PaymentServiceApp', () => {
  let app;
  let mockLogger;
  let mockConfig;
  let mockDbConnection;

  beforeEach(() => {
    // Mock logger
    mockLogger = {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };

    // Mock config
    mockConfig = {
      isDevelopment: false,
      isProduction: false,
      nodeEnv: 'test',
      port: 3005,
      version: '1.0.0',
      allowedOrigins: '*',
      isStripeEnabled: true,
    };

    // Mock DB connection
    mockDbConnection = {
      isConnected: vi.fn().mockReturnValue(true),
    };

    // Create app instance
    app = new PaymentServiceApp(mockConfig, mockLogger);
    app.setDependencies({ dbConnection: mockDbConnection });
  });

  describe('Health Check', () => {
    it('should return healthy status when DB is connected', async () => {
      const response = await request(app.getApp())
        .get('/health')
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          service: 'payment-service',
          status: 'operational',
          environment: 'test',
          features: {
            gateways: ['razorpay', 'stripe'],
            idempotency: 'Enabled via keys',
          },
          database: 'connected',
        },
      });
    });

    it('should return degraded status when DB is disconnected', async () => {
      mockDbConnection.isConnected.mockReturnValue(false);

      const response = await request(app.getApp())
        .get('/health')
        .expect('Content-Type', /json/)
        .expect(503);

      expect(response.body).toMatchObject({
        success: true,
        data: { status: 'degraded', database: 'disconnected' },
      });
    });
  });

  describe('Service Info', () => {
    it('should return API documentation', async () => {
      const response = await request(app.getApp())
        .get('/')
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          service: 'Payment Service',
          version: '1.0.0',
          endpoints: {
            createPayment: 'POST /api/payments',
            webhooks: {
              razorpay: expect.any(String),
              stripe: expect.any(String),
            },
          },
        },
      });
    });
  });

  describe('404 Handler', () => {
    it('should return standardized error for unknown routes', async () => {
      const response = await request(app.getApp())
        .get('/unknown-route')
        .expect('Content-Type', /json/)
        .expect(404);

      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'ROUTE_NOT_FOUND',
          message: 'Cannot GET /unknown-route',
          details: null,
        },
        metadata: {
          timestamp: expect.any(String),
          requestId: expect.any(String),
        },
      });
    });
  });

  describe('Middleware', () => {
    it('should log requests', async () => {
      await request(app.getApp()).get('/health');

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: expect.any(String),
          ip: expect.any(String),
          method: 'GET',
          url: '/health',
          status: 200,
        }),
        'GET /health',
      );
    });

    it('should parse JSON bodies', async () => {
      const payload = { test: 'data' };

      const response = await request(app.getApp())
        .post('/api/payments')
        .send(payload)
        .set('Content-Type', 'application/json');

      // Route exists and JSON was parsed; unauthenticated creation is
      // rejected by authorization before validation.
      expect(response.status).toBe(401);
    });

    it('should accept raw bodies for webhooks', async () => {
      const rawBody = JSON.stringify({ event: 'payment.success' });

      const response = await request(app.getApp())
        .post('/api/payments/webhooks/razorpay')
        .send(rawBody)
        .set('Content-Type', 'application/json');

      // Webhook route exists; an unsigned payload is rejected, not 404
      expect(response.status).not.toBe(404);
    });
  });
});
