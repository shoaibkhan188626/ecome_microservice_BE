import { vi } from 'vitest';

// Deterministic test environment: fake values only, no real secrets or infra.
// Set before any test file imports service code (config singletons validate
// required env vars at import time).
process.env.NODE_ENV = 'test';
process.env.SERVICE_NAME = 'payment-service';
process.env.PORT = '3005';
process.env.LOG_LEVEL = 'error';
process.env.MONGODB_URI = 'mongodb://localhost:27017/payment_test';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.RABBITMQ_URL = 'amqp://localhost:5672';
process.env.RAZORPAY_KEY_ID = 'test-only-razorpay-key-id';
process.env.RAZORPAY_KEY_SECRET = 'test-only-razorpay-key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test-only-razorpay-webhook-secret';
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_WEBHOOK_SECRET;
delete process.env.STRIPE_PUBLISHABLE_KEY;

// Mock only infrastructure that would touch real services; keep the real
// ResponseHandler/AppError/ErrorCodes contract under test.
vi.mock('@ecommerce/common', async () => {
  const actual = await vi.importActual('@ecommerce/common');
  return {
    ...actual,
    createLogger: () => ({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    }),
    MongoConnection: class {
      connect() {
        return Promise.resolve();
      }
      disconnect() {
        return Promise.resolve();
      }
      isConnected() {
        return true;
      }
      getStatus() {
        return { isConnected: true };
      }
    },
    OutboxPublisher: class {
      start() {
        return Promise.resolve();
      }
      stop() {
        return Promise.resolve();
      }
    },
    initTracing: vi.fn(),
    shutdownTracing: vi.fn().mockResolvedValue(undefined),
    initBusinessMetrics: vi.fn(),
  };
});
