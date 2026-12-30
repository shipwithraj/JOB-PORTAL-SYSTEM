'use strict';

const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UPLOAD_DIR, STORAGE_DRIVER, isProd } = require('../config/env');

/**
 * Résumé storage abstraction.
 *
 * Two audit findings drive this design:
 *
 *  SEC2-4  — files were served from a public `express.static('/uploads')` mount,
 *            bypassing every auth check. Anyone with a URL could download a
 *            candidate's CV. Filenames were `Date.now()-originalname`, which is
 *            enumerable. Storage now returns an opaque key that is never a URL;
 *            downloads go through an ownership-checked route.
 *
 *  DEVOPS2-1 — local disk does not survive a redeploy on the ephemeral-filesystem
 *            hosts the project's own docs recommend, so résumés would silently
 *            disappear. Swapping in S3 is now a driver change, not a rewrite, and
 *            production using local disk emits a loud warning at boot.
 */

if (isProd && STORAGE_DRIVER === 'local') {
  // eslint-disable-next-line no-console
  console.warn(`
┌────────────────────────────────────────────────────────────────────────┐
│  WARNING: résumé storage is set to LOCAL DISK in production.           │
│                                                                        │
│  Render, Railway, Fly and most free tiers wipe the filesystem on every │
│  redeploy — uploaded résumés WILL be lost.                             │
│                                                                        │
│  Set STORAGE_DRIVER=s3 (see services/storage.js) before going live.    │
└────────────────────────────────────────────────────────────────────────┘`);
}

function ensureDir() {
  if (!fsSync.existsSync(UPLOAD_DIR)) fsSync.mkdirSync(UPLOAD_DIR, { recursive: true });
}

/**
 * Generate an unguessable storage key. 32 bytes of CSPRNG entropy, so keys cannot
 * be enumerated by walking timestamps the way the previous scheme allowed.
 */
function makeKey(originalName) {
  const ext = path.extname(originalName || '').toLowerCase().slice(0, 10);
  return `${crypto.randomBytes(32).toString('hex')}${ext}`;
}

/** Reject any key that could escape the upload directory. */
function assertSafeKey(key) {
  if (!key || typeof key !== 'string') throw new Error('Invalid storage key');
  if (key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error('Invalid storage key');
  }
}

const localDriver = {
  name: 'local',

  async save(buffer, originalName) {
    ensureDir();
    const key = makeKey(originalName);
    await fs.writeFile(path.join(UPLOAD_DIR, key), buffer, { mode: 0o600 });
    return key;
  },

  async read(key) {
    assertSafeKey(key);
    return fs.readFile(path.join(UPLOAD_DIR, key));
  },

  async remove(key) {
    try {
      assertSafeKey(key);
      await fs.unlink(path.join(UPLOAD_DIR, key));
    } catch {
      // Already gone — deleting an application must not fail on a missing file.
    }
  },

  async exists(key) {
    try {
      assertSafeKey(key);
      await fs.access(path.join(UPLOAD_DIR, key));
      return true;
    } catch {
      return false;
    }
  },
};

/**
 * S3-compatible driver placeholder.
 *
 * Intentionally not implemented: shipping an untested integration would be worse
 * than an explicit, actionable failure. The interface is fixed, so wiring up
 * @aws-sdk/client-s3 is a contained change here and nowhere else.
 */
const s3Driver = {
  name: 's3',
  async save() {
    throw new Error(
      'STORAGE_DRIVER=s3 is not wired up in this build. Implement services/storage.js ' +
        'with @aws-sdk/client-s3, or set STORAGE_DRIVER=local.'
    );
  },
  async read() {
    throw new Error('S3 driver not implemented');
  },
  async remove() {},
  async exists() {
    return false;
  },
};

const driver = STORAGE_DRIVER === 's3' ? s3Driver : localDriver;

module.exports = { ...driver, makeKey, assertSafeKey };
