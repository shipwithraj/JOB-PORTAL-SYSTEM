'use strict';

const multer = require('multer');
const path = require('path');
const ApiError = require('../utils/ApiError');
const { MAX_RESUME_BYTES } = require('../config/env');

/**
 * Résumé upload handling.
 *
 * Audit SEC2-3: the previous build validated the file *name's* extension only, so
 * any file renamed to `.pdf` passed. We now check three independent things:
 *   1. extension allowlist   (cheap reject)
 *   2. declared MIME type    (cheap reject)
 *   3. magic bytes           (authoritative — see verifyMagicBytes below)
 *
 * Files are held in memory, never written to a temp path, so nothing lands on
 * disk until the content has actually been verified.
 */

const ALLOWED = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1,
    fields: 12,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = ALLOWED[ext];

    if (!allowedMimes) {
      return cb(ApiError.unsupportedMedia('Résumé must be a PDF, DOC or DOCX file'));
    }
    // Some browsers send application/octet-stream for .doc/.docx; tolerate it
    // here because magic bytes are checked immediately afterwards anyway.
    if (!allowedMimes.includes(file.mimetype) && file.mimetype !== 'application/octet-stream') {
      return cb(ApiError.unsupportedMedia(`Declared file type "${file.mimetype}" does not match a ${ext} résumé`));
    }
    return cb(null, true);
  },
});

/**
 * Verify the file really is what it claims by inspecting its leading bytes.
 * This is the check that actually stops a renamed executable or script.
 *
 *   PDF   → %PDF        (25 50 44 46)
 *   DOCX  → PK\x03\x04  (ZIP container)
 *   DOC   → D0 CF 11 E0 (OLE2 compound file)
 */
function detectType(buffer) {
  if (!buffer || buffer.length < 8) return null;
  if (buffer.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)) {
    return 'docx';
  }
  if (
    buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 && buffer[5] === 0xb1 && buffer[6] === 0x1a && buffer[7] === 0xe1
  ) {
    return 'doc';
  }
  return null;
}

function verifyMagicBytes(req, _res, next) {
  if (!req.file) return next(ApiError.badRequest('A résumé file is required'));

  const detected = detectType(req.file.buffer);
  if (!detected) {
    return next(
      ApiError.unsupportedMedia(
        'That file is not a valid PDF, DOC or DOCX. Renaming a file does not change its contents.'
      )
    );
  }

  const ext = path.extname(req.file.originalname || '').toLowerCase();
  const expected = { '.pdf': 'pdf', '.docx': 'docx', '.doc': 'doc' }[ext];
  if (expected !== detected) {
    return next(
      ApiError.unsupportedMedia(`File contents look like a ${detected.toUpperCase()} but the name says ${ext}`)
    );
  }

  req.file.detectedType = detected;
  return next();
}

/** Translate Multer's own errors into the app's standard error shape. */
function handleUploadErrors(err, _req, _res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round(MAX_RESUME_BYTES / 1024 / 1024);
      return next(ApiError.payloadTooLarge(`Résumé must be smaller than ${mb} MB`));
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(ApiError.badRequest('Upload exactly one résumé file in the "resume" field'));
    }
    return next(ApiError.badRequest(`Upload failed: ${err.message}`));
  }
  return next(err);
}

module.exports = {
  uploadResume: upload.single('resume'),
  verifyMagicBytes,
  handleUploadErrors,
  detectType,
};
