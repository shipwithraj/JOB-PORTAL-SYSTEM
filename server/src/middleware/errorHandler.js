'use strict';

const ApiError = require('../utils/ApiError');
const { isProd, isTest } = require('../config/env');

function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Single global error handler. Translates known fault types into clean HTTP
 * responses and guarantees no stack trace or driver internals reach the client
 * in production.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let error = err;

  if (error.name === 'CastError') {
    error = ApiError.badRequest(`Invalid value for '${error.path}'`);
  } else if (error.name === 'ValidationError') {
    const details = Object.values(error.errors || {}).map((e) => ({ field: e.path, message: e.message }));
    error = ApiError.badRequest('Validation failed', details);
  } else if (error.code === 11000) {
    // The compound {job, applicant} unique index surfaces here.
    if (error.keyPattern?.job && error.keyPattern?.applicant) {
      error = ApiError.conflict('You have already applied to this job');
    } else {
      const field = Object.keys(error.keyValue || {})[0] || 'field';
      error = ApiError.conflict(`An account with that ${field} already exists`);
    }
  } else if (error.type === 'entity.too.large') {
    error = ApiError.badRequest('Request body too large');
  }

  if (!(error instanceof ApiError)) {
    if (!isTest) {
      // eslint-disable-next-line no-console
      console.error('[unhandled]', err);
    }
    error = new ApiError(500, 'Something went wrong on our end');
  }

  const payload = { success: false, message: error.message };
  if (error.details) payload.errors = error.details;
  if (!isProd && err.stack) payload.stack = err.stack;

  res.status(error.statusCode).json(payload);
}

module.exports = { notFound, errorHandler };
