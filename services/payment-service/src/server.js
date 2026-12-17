import { pathToFileURL } from 'node:url';
import config from './config/index.js';
import {
  createLogger,
  MongoConnection,
  OutboxPublisher,
  initTracing,
  shutdownTracing,
  initBusinessMetrics,
} from '@ecommerce/common';

import { PaymentServiceApp } from './app.js';

/**
 * Payment service process wrapper. Importing this module does not start
 * anything; it only auto-starts when run directly (`node src/server.js`).
 * Dependencies are injectable so integration tests can run without real
 * MongoDB/RabbitMQ.
 */
export class PaymentServer {
  constructor({
    config: serverConfig = config,
    logger = createLogger('payment-service', serverConfig.logLevel, serverConfig.isProduction),
    dbConnection = null,
    outboxPublisher = null,
  } = {}) {
    this.config = serverConfig;
    this.logger = logger;
    this.dbConnection = dbConnection || new MongoConnection(logger);
    this.outboxPublisher = outboxPublisher;
    this.app = new PaymentServiceApp(serverConfig, logger);
    this.server = null;
  }

  async start() {
    const metricsPort = parseInt(this.config.port, 10) + 1000;
    initTracing('payment-service', metricsPort);
    initBusinessMetrics();

    await this.dbConnection.connect(this.config.mongoUri);
    this.logger.info('Database connected');

    this.app.setDependencies({ dbConnection: this.dbConnection });

    if (!this.outboxPublisher) {
      this.outboxPublisher = new OutboxPublisher({
        rabbitmqUrl: this.config.rabbitmqUrl,
        exchange: 'payment.events',
        logger: this.logger,
      });
    }
    await this.outboxPublisher.start();
    this.logger.info('Outbox publisher started');

    this.server = await new Promise((resolve, reject) => {
      const server = this.app.getApp().listen(this.config.port, () => resolve(server));
      server.once('error', reject);
    });
    this.logger.info(`Payment Service running on port ${this.server.address().port}`);
    this.logger.info(`Environment: ${this.config.nodeEnv}`);
    return this.server;
  }

  async stop() {
    this.logger.info('Stopping payment service...');
    if (this.server) {
      await new Promise((resolve) => this.server.close(resolve));
      this.server = null;
      this.logger.info('HTTP server closed');
    }
    if (this.outboxPublisher) {
      await this.outboxPublisher.stop();
      this.logger.info('Outbox publisher stopped');
    }
    await this.dbConnection.disconnect();
    await shutdownTracing();
  }
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const server = new PaymentServer();
  const shutdown = (signal) => {
    server.logger.info(`${signal} received, shutting down`);
    server
      .stop()
      .then(() => process.exit(0))
      .catch((err) => {
        server.logger.error('Error during shutdown', err);
        process.exit(1);
      });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('uncaughtException', (err) => {
    server.logger.error('Uncaught exception', err);
    shutdown('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    server.logger.error('Unhandled rejection', { reason });
    shutdown('unhandledRejection');
  });

  server.start().catch((err) => {
    server.logger.error('Startup failure', err);
    process.exit(1);
  });
}
