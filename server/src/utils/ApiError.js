'use strict';

/**
 * Typed application error. Anything thrown that is *not* an ApiError is treated
 * as an unexpected fault by the global error handler and reported as a generic
 * 500 (no internal details leaked to the client).
 */
class ApiError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(msg = 'Bad request', details) {
    return new ApiError(400, msg, details);
  }
  static unauthorized(msg = 'Authentication required') {
    return new ApiError(401, msg);
  }
  static forbidden(msg = 'You do not have permission to perform this action') {
    return new ApiError(403, msg);
  }
  static notFound(msg = 'Resource not found') {
    return new ApiError(404, msg);
  }
  static conflict(msg = 'Resource conflict') {
    return new ApiError(409, msg);
  }
  static payloadTooLarge(msg = 'File too large') {
    return new ApiError(413, msg);
  }
  static unsupportedMedia(msg = 'Unsupported file type') {
    return new ApiError(415, msg);
  }
}

module.exports = ApiError;
