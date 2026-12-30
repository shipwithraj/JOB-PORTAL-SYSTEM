'use strict';

const mongoose = require('mongoose');
const { MONGO_URI, isProd, isDev } = require('./env');

mongoose.set('strictQuery', true);
// Auto-indexing is convenient in dev but a startup cost in production, where
// indexes should be created deliberately (see README "Deploying").
mongoose.set('autoIndex', !isProd);

let memoryServer = null;

/**
 * Connect to MongoDB.
 *
 * In development, if the configured MONGO_URI is unreachable we fall back to an
 * in-memory MongoDB (the same engine the test suite uses). That means the app
 * runs immediately after `npm install` with no database to install or configure
 * — the single biggest setup barrier for anyone trying the project locally.
 *
 * The fallback is DEV-ONLY and never silent: it prints a clear warning that data
 * will not survive a restart. In production a failed connection is fatal.
 */
async function connectDB(uri = MONGO_URI) {
  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: isDev ? 3000 : 10000,
      maxPoolSize: 10,
    });
    // eslint-disable-next-line no-console
    console.log(`[db] Connected to MongoDB → ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    if (!isDev) {
      // eslint-disable-next-line no-console
      console.error('[db] Connection failed:', err.message);
      throw err;
    }

    // eslint-disable-next-line no-console
    console.warn(`
┌──────────────────────────────────────────────────────────────────────┐
│  No MongoDB found at the configured MONGO_URI.                       │
│  Starting a temporary IN-MEMORY database so you can use the app now. │
│                                                                      │
│  ⚠  Data is wiped when you stop the server.                          │
│                                                                      │
│  To keep your data, install MongoDB locally or use a free Atlas      │
│  cluster, then set MONGO_URI in server/.env                          │
└──────────────────────────────────────────────────────────────────────┘`);

    let MongoMemoryServer;
    try {
      // Optional dependency: present via devDependencies, used by the tests too.
      ({ MongoMemoryServer } = require('mongodb-memory-server'));
    } catch {
      // eslint-disable-next-line no-console
      console.error(
        '[db] Could not start the in-memory fallback (mongodb-memory-server is not installed).\n' +
          '     Run `npm install` inside /server, or point MONGO_URI at a real MongoDB.'
      );
      throw err;
    }

    try {
      memoryServer = await MongoMemoryServer.create({ instance: { dbName: 'job_portal' } });
      const conn = await mongoose.connect(memoryServer.getUri(), { dbName: 'job_portal' });
      // eslint-disable-next-line no-console
      console.log('[db] Connected to in-memory MongoDB (temporary)');
      return conn;
    } catch (memErr) {
      memoryServer = null;
      // eslint-disable-next-line no-console
      console.error(
        `\n[db] The in-memory fallback could not start: ${memErr.message}\n` +
          '     Start MongoDB and try again:\n' +
          '       • Docker : docker run -d -p 27017:27017 --name mongo mongo:7\n' +
          '       • Atlas  : set MONGO_URI in server/.env to your cluster URI\n' +
          '       • Local  : https://www.mongodb.com/docs/manual/installation/\n'
      );
      throw memErr;
    }
  }
}

/** True when the current connection is the throwaway in-memory instance. */
function isUsingMemoryServer() {
  return Boolean(memoryServer);
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

mongoose.connection.on('disconnected', () => {
  // eslint-disable-next-line no-console
  console.warn('[db] MongoDB disconnected');
});

mongoose.connection.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('[db] Connection error:', err.message);
});

module.exports = { connectDB, disconnectDB, isUsingMemoryServer };
