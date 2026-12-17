import { ErrorCodes } from '../constants/error-codes.js';

/**
 * Standardized API Response Handler
 * Every HTTP response across all services goes through this.
 *
 * Response shape:
 * {
 *   success: boolean,
 *   data: object | null,
 *   error: { code, message, details } | null,
 *   pagination?: { page, limit, total, totalPages, hasNext, hasPrev },
 *   metadata: { timestamp, requestId, correlationId, version }
 * }
 *
 * Canonical calls use an options object for error/paginated:
 *   ResponseHandler.error(res, { code, message, statusCode, details })
 *   ResponseHandler.paginated(res, { data, page, limit, total })
 * The legacy positional forms used across services are also supported:
 *   ResponseHandler.error(res, code, message, statusCode, details?)
 *   ResponseHandler.paginated(res, data, page, limit, total)
 */

export class ResponseHandler {
  static _buildMetadata(res) {
    return {
      timestamp: new Date().toISOString(),
      requestId: res.locals?.requestId || null,
      correlationId: res.locals?.correlationId || null,
      version: 'v1',
    };
  }

  static success(res, data = null, statusCode = 200) {
    return res.status(statusCode).json({
      success: true,
      data,
      error: null,
      metadata: this._buildMetadata(res),
    });
  }

  static created(res, data) {
    return this.success(res, data, 201);
  }

  static noContent(res) {
    return res.status(204).end();
  }

  static error(res, optionsOrCode, messageArg, statusCodeArg, detailsArg) {
    const {
      code = ErrorCodes.INTERNAL_ERROR,
      message = 'An unexpected error occurred',
      statusCode = 500,
      details = null,
    } = typeof optionsOrCode === 'string'
      ? {
          code: optionsOrCode,
          message: messageArg,
          statusCode: statusCodeArg ?? 500,
          details: detailsArg ?? null,
        }
      : optionsOrCode || {};

    return res.status(statusCode).json({
      success: false,
      data: null,
      error: {
        code,
        message,
        details: details ?? null,
      },
      metadata: this._buildMetadata(res),
    });
  }

  static validationError(res, details = null, message = 'Validation failed') {
    return this.error(res, {
      code: ErrorCodes.VALIDATION_ERROR,
      message,
      statusCode: 400,
      details,
    });
  }

  static notFound(res, resource = 'Resource') {
    return this.error(res, {
      code: ErrorCodes.NOT_FOUND,
      message: `${resource} not found`,
      statusCode: 404,
    });
  }

  static fromError(res, appError) {
    return this.error(res, {
      code: appError.code || ErrorCodes.INTERNAL_ERROR,
      message: appError.message || 'An unexpected error occurred',
      statusCode: appError.statusCode || 500,
      details: appError.details ?? null,
    });
  }

  static paginated(res, optionsOrData, pageArg, limitArg, totalArg) {
    const { data, page, limit, total } = Array.isArray(optionsOrData)
      ? { data: optionsOrData, page: pageArg, limit: limitArg, total: totalArg }
      : optionsOrData || {};
    const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;

    return res.status(200).json({
      success: true,
      data,
      error: null,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
      metadata: this._buildMetadata(res),
    });
  }
}
