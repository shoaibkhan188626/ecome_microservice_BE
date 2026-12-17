import { ErrorCodes, ResponseHandler, createLogger } from '@ecommerce/common';
import config from '../../config/index.js';

const logger = createLogger('error-handler');

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  logger.error({
    err,
    requestId: res.locals?.requestId,
    path: req.path,
    method: req.method,
  });

  // Structured details from known errors are shown outside production;
  // unknown error messages are only exposed in development.
  const showDetails = !config.isProduction;
  const showUnknownMessage = config.nodeEnv === 'development';

  let statusCode = 500;
  const error = {
    code: ErrorCodes.INTERNAL_ERROR,
    message: showUnknownMessage ? err.message : 'An unexpected error occurred',
    details: null,
  };

  if (err.isOperational) {
    error.code = err.code;
    error.message = err.message;
    statusCode = err.statusCode || 500;
    if (showDetails && err.details) {
      error.details = err.details;
    }
  } else if (err.name === 'RazorpayError') {
    error.code = ErrorCodes.PAYMENT_GATEWAY_ERROR;
    error.message = 'Payment gateway error';
    statusCode = 502;
    if (showDetails) {
      error.details = {
        description: err.description,
        ...(err.field ? { field: err.field } : {}),
        code: err.code,
      };
    }
  } else if (err.type?.startsWith('Stripe')) {
    error.code = ErrorCodes.PAYMENT_GATEWAY_ERROR;
    error.message = 'Payment gateway error';
    statusCode = 502;
    if (showDetails) {
      error.details = {
        type: err.type,
        code: err.code,
        param: err.param,
      };
    }
  } else if (err.name === 'ValidationError') {
    error.code = ErrorCodes.VALIDATION_ERROR;
    error.message = 'Validation failed';
    statusCode = 400;
    if (showDetails) {
      error.details = err.details ?? null;
    }
  }

  return ResponseHandler.error(res, { ...error, statusCode });
}
