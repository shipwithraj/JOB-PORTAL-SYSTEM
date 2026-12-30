'use strict';

process.env.NODE_ENV = 'test';

// Keep uploaded test résumés out of the real uploads/ directory.
const os = require('os');
const pathMod = require('path');
const fsMod = require('fs');
const TEST_UPLOAD_DIR = fsMod.mkdtempSync(pathMod.join(os.tmpdir(), 'jobportal-test-'));
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'job_portal_test' });
});

afterEach(async () => {
  // Isolate every test: wipe all collections between cases.
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  fsMod.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
});
