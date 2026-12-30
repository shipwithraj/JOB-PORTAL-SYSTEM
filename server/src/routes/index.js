'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');

const { auth, optionalAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  loadJobForRead,
  loadJobForWrite,
  loadApplicationForRead,
  loadApplicationForEmployer,
} = require('../middleware/authorize');
const { uploadResume, verifyMagicBytes, handleUploadErrors } = require('../middleware/upload');
const S = require('../validators/schemas');
const { rateLimits, isTest } = require('../config/env');

const authController = require('../controllers/authController');
const jobController = require('../controllers/jobController');
const applicationController = require('../controllers/applicationController');

const router = express.Router();

/**
 * Brute-force protection on credential endpoints.
 *
 * Skipped under NODE_ENV=test so fixtures can create many users, EXCEPT when a
 * test explicitly opts in via enableTestRateLimit() — that keeps the control
 * itself under test rather than disabled and never verified.
 */
let testRateLimitEnabled = false;
const enableTestRateLimit = (on = true) => {
  testRateLimitEnabled = on;
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: rateLimits.auth,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => isTest && !testRateLimitEnabled,
  message: { success: false, message: 'Too many attempts. Please try again in 15 minutes.' },
});

/** Uploads are expensive (parsing + storage), so they get their own tighter budget. */
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: rateLimits.upload,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => isTest && !testRateLimitEnabled,
  message: { success: false, message: 'Too many uploads in the last hour. Please try again later.' },
});

/* ------------------------------- auth ------------------------------- */
router.post('/auth/register', authLimiter, validate({ body: S.registerSchema }), authController.register);
router.post('/auth/login', authLimiter, validate({ body: S.loginSchema }), authController.login);
router.get('/auth/me', auth, authController.me);
router.put('/auth/me', auth, validate({ body: S.updateProfileSchema }), authController.updateProfile);

/* ------------------------------- jobs ------------------------------- */
// Public board. optionalAuth so a signed-in jobseeker gets match scores.
router.get('/jobs', optionalAuth, validate({ query: S.jobQuerySchema }), jobController.listJobs);

// Employer's own postings — declared before /jobs/:id so "mine" is not read as an id.
router.get(
  '/jobs/mine',
  auth,
  requireRole('employer'),
  validate({ query: S.paginationSchema }),
  jobController.listMyJobs
);

router.post(
  '/jobs',
  auth,
  requireRole('employer'),
  validate({ body: S.createJobSchema }),
  jobController.createJob
);

router.get('/jobs/:id', optionalAuth, loadJobForRead, jobController.getJob);
router.put(
  '/jobs/:id',
  auth,
  requireRole('employer'),
  loadJobForWrite(),
  validate({ body: S.updateJobSchema }),
  jobController.updateJob
);
router.delete(
  '/jobs/:id',
  auth,
  requireRole('employer', 'admin'),
  loadJobForWrite({ allowAdmin: true }),
  jobController.deleteJob
);

/* --------------------------- applications --------------------------- */
router.post(
  '/jobs/:id/apply',
  auth,
  requireRole('jobseeker'),
  uploadLimiter,
  uploadResume,
  handleUploadErrors,
  verifyMagicBytes,
  validate({ body: S.applySchema }),
  applicationController.apply
);

// Candidates for one job — employer-owned, gated by loadJobForWrite.
router.get(
  '/jobs/:id/applications',
  auth,
  requireRole('employer'),
  loadJobForWrite(),
  validate({ query: S.paginationSchema }),
  applicationController.listForJob
);

router.get(
  '/applications/mine',
  auth,
  requireRole('jobseeker'),
  validate({ query: S.paginationSchema }),
  applicationController.listMine
);

router.get('/applications/:id', auth, loadApplicationForRead, applicationController.getApplication);

// Audit SEC2-4: résumés are ONLY reachable through this ownership-checked route.
router.get('/applications/:id/resume', auth, loadApplicationForRead, applicationController.downloadResume);

router.put(
  '/applications/:id/status',
  auth,
  requireRole('employer'),
  loadApplicationForEmployer,
  validate({ body: S.updateApplicationStatusSchema }),
  applicationController.updateStatus
);

router.delete('/applications/:id', auth, loadApplicationForRead, applicationController.withdraw);

/* ------------------------------- admin ------------------------------ */
router.get(
  '/admin/jobs',
  auth,
  requireRole('admin'),
  validate({ query: S.paginationSchema }),
  jobController.listAllJobsAdmin
);
router.put(
  '/admin/jobs/:id/status',
  auth,
  requireRole('admin'),
  validate({ body: S.moderateJobSchema }),
  jobController.moderateJob
);
router.get('/admin/stats', auth, requireRole('admin'), jobController.adminStats);

/* ---------------------------- dashboards ---------------------------- */
router.get('/employer/stats', auth, requireRole('employer'), jobController.employerStats);

module.exports = router;
module.exports.enableTestRateLimit = enableTestRateLimit;
