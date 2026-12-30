'use strict';

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';
const isDev = NODE_ENV === 'development';

/**
 * Fail-fast configuration.
 *
 * Audit context: the previous build fell back to `origin: '*'` when CLIENT_URL was
 * unset and had no guard on JWT_SECRET strength. Both are validated at boot here,
 * so a misconfigured production deploy refuses to start rather than silently
 * running wide open.
 */
function required(name, value) {
  if (!value || String(value).trim() === '') {
    throw new Error(
      `[config] Missing required environment variable: ${name}. Copy .env.example to .env and fill it in.`
    );
  }
  return value;
}

function devSecret() {
  const generated = crypto.randomBytes(48).toString('hex');
  // eslint-disable-next-line no-console
  console.warn(
    '[config] No JWT_SECRET set — generated a temporary one for this session.\n' +
      '         You will be signed out whenever the server restarts.\n' +
      '         Set JWT_SECRET in server/.env to keep sessions stable.'
  );
  return generated;
}

const JWT_SECRET = isTest
  ? process.env.JWT_SECRET || 'test_secret_that_is_definitely_long_enough_1234567890'
  : process.env.JWT_SECRET || (isDev ? devSecret() : required('JWT_SECRET', process.env.JWT_SECRET));

if (!isTest && !isDev && JWT_SECRET.length < 32) {
  throw new Error(
    '[config] JWT_SECRET must be at least 32 characters. Generate one with: ' +
      'node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
  );
}

if (isProd && /replace_me|changeme|secret123|dev_only/i.test(JWT_SECRET)) {
  throw new Error('[config] JWT_SECRET still looks like a placeholder. Refusing to start in production.');
}

const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (isProd && corsOrigins.length === 0) {
  throw new Error('[config] CORS_ORIGINS must be set explicitly in production. Wildcard origins are not supported.');
}

/**
 * Résumé storage.
 *
 * Audit DEVOPS2-1: the previous build wrote uploads to local disk, which does not
 * survive a redeploy on the ephemeral-filesystem hosts its own README recommended
 * — meaning applicants' résumés would silently vanish. Local disk remains the
 * default for development, but production is warned loudly (see storage.js).
 */
const STORAGE_DRIVER = (process.env.STORAGE_DRIVER || 'local').toLowerCase();

module.exports = {
  NODE_ENV,
  isProd,
  isTest,
  isDev,
  PORT: Number(process.env.PORT || 5001),
  MONGO_URI: isTest
    ? undefined
    : process.env.MONGO_URI ||
      (isDev ? 'mongodb://127.0.0.1:27017/job_portal' : required('MONGO_URI', process.env.MONGO_URI)),
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '2h',
  corsOrigins: corsOrigins.length ? corsOrigins : ['http://localhost:5174', 'http://127.0.0.1:5174'],
  rateLimits: {
    auth: Number(process.env.AUTH_RATE_LIMIT_MAX || 10),
    api: Number(process.env.API_RATE_LIMIT_MAX || 300),
    upload: Number(process.env.UPLOAD_RATE_LIMIT_MAX || 20),
  },
  BCRYPT_ROUNDS: isTest ? 4 : 12,
  STORAGE_DRIVER,
  UPLOAD_DIR: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),
  MAX_RESUME_BYTES: Number(process.env.MAX_RESUME_BYTES || 5 * 1024 * 1024),
  // Admin bootstrap — used by `npm run create-admin`, never by the register route.
  ADMIN_SETUP_KEY: process.env.ADMIN_SETUP_KEY || null,
};
