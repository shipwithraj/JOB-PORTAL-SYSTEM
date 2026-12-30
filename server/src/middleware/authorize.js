'use strict';

const mongoose = require('mongoose');
const Job = require('../models/Job');
const Application = require('../models/Application');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Resource-level authorization.
 *
 * The original build did implement ownership checks in most handlers — the audit
 * credited that as a genuine strength. This module keeps the behaviour but moves
 * it to route-level gates so it cannot be forgotten on a new endpoint, and so the
 * permission-checked document is what the controller acts on.
 */

function assertObjectId(id, label) {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest(`Invalid ${label} identifier`);
  }
}

/**
 * Load a job and apply read visibility.
 *
 * Audit SEC2-2: a pending/rejected posting used to be readable by anyone holding
 * its ID. Now non-approved jobs are visible only to the employer who posted them
 * and to admins.
 */
const loadJobForRead = asyncHandler(async (req, _res, next) => {
  assertObjectId(req.params.id, 'job');

  const job = await Job.findById(req.params.id).populate('postedBy', 'name email company companyWebsite avatarColor');
  if (!job) throw ApiError.notFound('Job not found');

  if (!job.canBeViewedBy(req.user || null)) {
    // 404 rather than 403 so unapproved listings are not discoverable by probing.
    throw ApiError.notFound('Job not found');
  }

  req.job = job;
  next();
});

/** Load a job the caller must OWN (employer) — or administer (admin). */
function loadJobForWrite({ allowAdmin = false } = {}) {
  return asyncHandler(async (req, _res, next) => {
    assertObjectId(req.params.id, 'job');

    const job = await Job.findById(req.params.id);
    if (!job) throw ApiError.notFound('Job not found');

    const isOwner = job.isOwnedBy(req.user.id);
    const isAdmin = allowAdmin && req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      // The employer legitimately cannot know other employers' job IDs.
      throw ApiError.notFound('Job not found');
    }

    req.job = job;
    next();
  });
}

/**
 * Load an application and verify the caller is either the applicant or the
 * employer who owns the parent job. Admins are deliberately NOT granted access
 * to résumés — moderation covers job content, not candidate PII.
 */
const loadApplicationForRead = asyncHandler(async (req, _res, next) => {
  assertObjectId(req.params.id, 'application');

  const application = await Application.findById(req.params.id)
    .populate('applicant', 'name email headline skills avatarColor')
    .populate({ path: 'job', select: 'title company postedBy status' });

  if (!application) throw ApiError.notFound('Application not found');
  if (!application.job) throw ApiError.notFound('Application not found');

  const isApplicant = application.isApplicant(req.user.id);
  const isEmployer = String(application.job.postedBy) === String(req.user.id);

  if (!isApplicant && !isEmployer) throw ApiError.notFound('Application not found');

  req.application = application;
  req.viewerRelation = isApplicant ? 'applicant' : 'employer';
  next();
});

/** Employer-only: only the employer who posted the job may change a candidate's status. */
const loadApplicationForEmployer = asyncHandler(async (req, _res, next) => {
  assertObjectId(req.params.id, 'application');

  const application = await Application.findById(req.params.id).populate({
    path: 'job',
    select: 'title company postedBy',
  });

  if (!application || !application.job) throw ApiError.notFound('Application not found');

  if (String(application.job.postedBy) !== String(req.user.id)) {
    throw ApiError.notFound('Application not found');
  }

  req.application = application;
  next();
});

module.exports = {
  assertObjectId,
  loadJobForRead,
  loadJobForWrite,
  loadApplicationForRead,
  loadApplicationForEmployer,
};
