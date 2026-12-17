import { AppError, ErrorCodes } from '@ecommerce/common';

export class PaymentValidationError extends AppError {
  constructor(message, details = null) {
    super({ code: ErrorCodes.VALIDATION_ERROR, message, statusCode: 400, details });
  }
}

export class PaymentNotFoundError extends AppError {
  constructor(paymentId) {
    super({
      code: ErrorCodes.PAYMENT_NOT_FOUND,
      message: `Payment not found: ${paymentId}`,
      statusCode: 404,
    });
  }
}

export class PaymentAlreadyProcessedError extends AppError {
  constructor(paymentId) {
    super({
      code: ErrorCodes.PAYMENT_ALREADY_PROCESSED,
      message: `Payment ${paymentId} has already been processed`,
      statusCode: 409,
    });
  }
}

export class PaymentGatewayError extends AppError {
  constructor(message, gatewayError = null) {
    super({
      code: ErrorCodes.PAYMENT_GATEWAY_ERROR,
      message,
      statusCode: 502,
      isOperational: true,
      cause: gatewayError,
      details: gatewayError?.response?.data ?? null,
    });
  }
}

export class InvalidWebhookSignatureError extends AppError {
  constructor() {
    super({
      code: ErrorCodes.PAYMENT_INVALID_WEBHOOK,
      message: 'Invalid webhook signature',
      statusCode: 401,
    });
  }
}

export class RefundError extends AppError {
  constructor(message, details = null) {
    super({ code: ErrorCodes.PAYMENT_REFUND_FAILED, message, statusCode: 400, details });
  }
}

export class PaymentTimeoutError extends AppError {
  constructor(paymentId) {
    super({
      code: ErrorCodes.PAYMENT_FAILED,
      message: `Payment ${paymentId} timed out`,
      statusCode: 408,
    });
  }
}
