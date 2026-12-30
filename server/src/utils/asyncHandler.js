'use strict';

/**
 * Wraps an async route handler so a rejected promise is forwarded to Express'
 * error middleware instead of becoming an unhandled rejection.
 *
 * Audit context: finding REL-2. Node >= 15 terminates the process on an
 * unhandled rejection, so a single malformed ObjectId could crash the server.
 * Every controller in this build is wrapped.
 */
module.exports = function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
