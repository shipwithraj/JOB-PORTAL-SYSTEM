'use strict';

const ApiError = require('../utils/ApiError');

/**
 * Zod-backed request validation.
 *
 * Every mutating route declares an explicit schema. The *parsed* result replaces
 * req.body, so any field not in the schema is physically discarded before a
 * controller can see it. This is what makes mass assignment impossible: a client
 * cannot set `role`, `status`, `postedBy` or `applicationCount` by adding them to
 * a payload, because those keys never survive validation.
 */
function validate(schemas) {
  return (req, _res, next) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
      if (schemas.query) req.validatedQuery = schemas.query.parse(req.query ?? {});
      if (schemas.params) req.params = schemas.params.parse(req.params ?? {});
      next();
    } catch (err) {
      if (err.name === 'ZodError') {
        const details = err.errors.map((e) => ({
          field: e.path.join('.') || '(root)',
          message: e.message,
        }));
        return next(ApiError.badRequest('Validation failed', details));
      }
      next(err);
    }
  };
}

module.exports = validate;
