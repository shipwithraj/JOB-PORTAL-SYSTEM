'use strict';

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

async function resolveUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw ApiError.unauthorized('Session expired, please log in again');
    throw ApiError.unauthorized('Invalid authentication token');
  }

  // Confirm the account still exists — a deleted user's token must stop working.
  const user = await User.findById(payload.sub).lean();
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  /**
   * The role is read from the DATABASE, never from the token payload. If an admin
   * is demoted, their existing token loses admin power immediately rather than
   * staying privileged until it expires.
   */
  return { id: String(user._id), name: user.name, email: user.email, role: user.role };
}

/** Authentication — proves who the caller is. Implies no permission by itself. */
const auth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw ApiError.unauthorized('Missing or malformed Authorization header');
  req.user = await resolveUser(token);
  next();
});

/**
 * Attaches req.user when a valid token is present, but allows anonymous access.
 * Used by public job routes so an employer previewing their own pending posting
 * is recognised, while guests still see approved listings.
 */
const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next();
  try {
    req.user = await resolveUser(token);
  } catch {
    // A bad token on a public route is simply treated as anonymous.
    req.user = null;
  }
  return next();
});

/**
 * Role gate. Composed after `auth` at the route level.
 *
 * The original build had this control and applied it correctly — the audit
 * called it a genuine improvement over Project 1. It is preserved; what changed
 * is that becoming an admin is no longer possible via self-registration (SEC2-1).
 */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden(`This action requires the ${roles.join(' or ')} role`));
    }
    return next();
  };
}

module.exports = { auth, optionalAuth, requireRole };
