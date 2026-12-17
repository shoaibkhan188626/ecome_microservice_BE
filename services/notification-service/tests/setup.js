// Deterministic test environment: fake values only, no real secrets or infra.
// Set before any test file imports service code (config singletons validate
// required env vars at import time).
process.env.NODE_ENV = 'test';
process.env.SERVICE_NAME = 'notification-service';
process.env.PORT = '3007';
process.env.LOG_LEVEL = 'error';
process.env.MONGODB_URI = 'mongodb://localhost:27017/notification_service_test';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.RABBITMQ_URL = 'amqp://localhost:5672';
process.env.JWT_SECRET = 'test-only-jwt-secret-not-for-production';
process.env.JWT_REFRESH_SECRET = 'test-only-jwt-refresh-secret-not-for-production';
