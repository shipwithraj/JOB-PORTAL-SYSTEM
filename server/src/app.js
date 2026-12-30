'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');

const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { corsOrigins, isProd, isTest, rateLimits } = require('./config/env');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

/**
 * Security headers, including a Content-Security-Policy.
 * The token is kept in localStorage (documented trade-off), so a strict CSP is
 * the compensating control that keeps any XSS blast radius small.
 */
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", ...corsOrigins],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

/**
 * Audit assumption #8: explicit origin allowlist, no '*' fallback.
 * Rejection returns a clear 403 rather than throwing (which would surface as an
 * opaque 500 and misreport a client config problem as a server fault).
 */
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true); // curl / same-origin / server-to-server
      if (corsOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 86400,
  })
);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !corsOrigins.includes(origin)) {
    return res.status(403).json({
      success: false,
      message: `Origin ${origin} is not permitted by this API's CORS policy.`,
    });
  }
  return next();
});

app.use(compression());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Strip $-prefixed and dotted keys to neutralise NoSQL operator injection.
app.use(mongoSanitize({ replaceWith: '_' }));

if (!isTest) app.use(morgan(isProd ? 'combined' : 'dev'));

app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimits.api,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    message: { success: false, message: 'Too many requests. Please slow down.' },
  })
);

/**
 * NOTE: there is deliberately NO express.static('/uploads') mount here.
 *
 * Audit SEC2-4 — that mount was the résumé PII leak: it bypassed every auth
 * check, so anyone with (or guessing) a filename could download a candidate's
 * CV. Résumés are served only by GET /api/applications/:id/resume, which
 * re-verifies ownership on every request.
 */

app.get('/api/health', (_req, res) => {
  const mongoose = require('mongoose');
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  res.json({
    success: true,
    status: 'ok',
    uptime: Math.round(process.uptime()),
    database: states[mongoose.connection.readyState] || 'unknown',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
