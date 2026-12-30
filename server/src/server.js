'use strict';

const app = require('./app');
const { connectDB, isUsingMemoryServer } = require('./config/db');
const { PORT, NODE_ENV, isDev } = require('./config/env');

let server;

async function start() {
  await connectDB();

  /**
   * When we fell back to the throwaway in-memory database, load the demo data
   * automatically — an empty app with no way to log in would be a dead end for
   * anyone running this for the first time.
   */
  if (isUsingMemoryServer()) {
    try {
      const { seed } = require('./scripts/seed');
      await seed({ connect: false });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[server] Could not load demo data:', err.message);
    }
  }

  server = app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`
  ✅ API ready → http://localhost:${PORT}      (${NODE_ENV})
     Health     → http://localhost:${PORT}/api/health
${isDev ? `     Web client → http://localhost:5174  (run "npm run dev" in /client)\n` : ''}`);
  });
}

/**
 * Audit REL-2 defence in depth. Every controller is wrapped in asyncHandler, but
 * these handlers are the last line: an unexpected fault drains in-flight requests
 * and exits, so a process manager restarts a clean process rather than leaving a
 * half-broken one serving traffic.
 */
function isNonFatalDevFault(err) {
  return isDev && /mongodb-memory-server|MongoInstance/.test(err?.stack || '');
}

function shutdown(reason, err) {
  // eslint-disable-next-line no-console
  console.error(`[server] Shutting down — ${reason}`, err || '');
  if (server) {
    server.close(() => process.exit(1));
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    process.exit(1);
  }
}

process.on('unhandledRejection', (err) => {
  if (isNonFatalDevFault(err)) {
    console.warn('[server] Ignoring non-fatal dev-tooling rejection:', err.message);
    return;
  }
  shutdown('unhandled promise rejection', err);
});

process.on('uncaughtException', (err) => {
  if (isNonFatalDevFault(err)) {
    console.warn('[server] Ignoring non-fatal dev-tooling exception:', err.message);
    return;
  }
  shutdown('uncaught exception', err);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    // eslint-disable-next-line no-console
    console.log(`\n[server] ${signal} received, closing gracefully`);
    if (server) server.close(() => process.exit(0));
    else process.exit(0);
  });
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[server] Failed to start:', err.message);
  process.exit(1);
});
