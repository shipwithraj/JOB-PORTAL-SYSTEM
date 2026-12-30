'use strict';

const Job = require('../models/Job');
const Application = require('../models/Application');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const storage = require('../services/storage');
const { parseResume, scoreMatch } = require('../services/resumeParser');

/**
 * Apply to a job with a résumé.
 *
 * Order of operations matters: every cheap validation runs BEFORE the file is
 * written, so a rejected application never leaves an orphaned résumé on disk.
 */
exports.apply = asyncHandler(async (req, res) => {
  const jobId = req.params.id;

  const job = await Job.findById(jobId);
  if (!job) throw ApiError.notFound('Job not found');

  // Only approved, open jobs accept applications — a pending or rejected posting
  // must not be applicable even if a candidate somehow has its ID.
  if (!job.isPubliclyVisible()) {
    throw ApiError.notFound('Job not found');
  }
  if (job.isOwnedBy(req.user.id)) {
    throw ApiError.badRequest('You cannot apply to your own job posting');
  }

  const duplicate = await Application.findOne({ job: jobId, applicant: req.user.id }).lean();
  if (duplicate) throw ApiError.conflict('You have already applied to this job');

  if (!req.file) throw ApiError.badRequest('A résumé file is required');

  /**
   * Parse before storing. Parsing is best-effort: a CV we cannot read still
   * produces a valid application rather than losing the candidate entirely.
   */
  const parsed = await parseResume(req.file.buffer, req.file.detectedType);

  // Combine profile skills with résumé-derived ones for the match score.
  const me = await User.findById(req.user.id).select('skills').lean();
  const combinedSkills = [...new Set([...(me?.skills || []), ...(parsed.skills || [])])];
  const { score, matched, missing } = scoreMatch(combinedSkills, job.skills);

  const resumeKey = await storage.save(req.file.buffer, req.file.originalname);

  let application;
  try {
    application = await Application.create({
      job: jobId,
      applicant: req.user.id, // from the verified token, never the payload
      coverLetter: req.body.coverLetter || '',
      resumeKey,
      resumeOriginalName: req.file.originalname.slice(0, 260),
      resumeMimeType: req.file.mimetype,
      resumeSize: req.file.size,
      parsedSkills: parsed.skills || [],
      parsedEmail: parsed.email,
      parsedPhone: parsed.phone,
      parseStatus: parsed.parseStatus,
      matchScore: score,
      matchedSkills: matched,
      missingSkills: missing,
    });
  } catch (err) {
    // Never leave a stored file behind if the row could not be written.
    await storage.remove(resumeKey);
    throw err;
  }

  // Denormalised counter for cheap employer dashboard reads.
  await Job.updateOne({ _id: jobId }, { $inc: { applicationCount: 1 } });

  await application.populate([
    { path: 'job', select: 'title company location' },
    { path: 'applicant', select: 'name email headline avatarColor' },
  ]);

  res.status(201).json({
    success: true,
    data: application,
    message:
      parsed.parseStatus === 'parsed'
        ? `Application submitted. We read ${parsed.skills.length} skills from your résumé.`
        : 'Application submitted. We could not read your résumé automatically, but the employer can still download it.',
  });
});

/** A jobseeker's own applications. */
exports.listMine = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validatedQuery;
  const filter = { applicant: req.user.id };
  if (status && ['applied', 'shortlisted', 'rejected', 'hired'].includes(status)) filter.status = status;

  const [applications, total] = await Promise.all([
    Application.find(filter)
      .populate({ path: 'job', select: 'title company location type status closed skills' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: applications,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

/**
 * Candidates for one job. Route is gated so only the employer who posted the job
 * reaches this handler.
 */
exports.listForJob = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validatedQuery;

  const filter = { job: req.job._id };
  if (status && ['applied', 'shortlisted', 'rejected', 'hired'].includes(status)) filter.status = status;

  const [applications, total] = await Promise.all([
    Application.find(filter)
      .populate('applicant', 'name email headline skills avatarColor')
      // Best match first — the point of the matching feature.
      .sort({ matchScore: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: applications,
    job: { id: req.job._id, title: req.job.title, skills: req.job.skills },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

exports.getApplication = asyncHandler(async (req, res) => {
  res.json({ success: true, data: req.application, viewerRelation: req.viewerRelation });
});

/**
 * Authenticated résumé download — the fix for audit SEC2-4.
 *
 * Previously `/uploads` was an express.static mount, so anyone with a URL (and
 * filenames were guessable `Date.now()-name`) could pull down a stranger's CV
 * with no login. Now the only route to a file re-checks ownership on every
 * request, and the storage key is 32 bytes of CSPRNG output.
 */
exports.downloadResume = asyncHandler(async (req, res) => {
  const app = req.application;

  let buffer;
  try {
    buffer = await storage.read(app.resumeKey);
  } catch {
    throw ApiError.notFound('That résumé file is no longer available');
  }

  // Force download and forbid inline rendering — an HTML-ish upload must never
  // execute in the origin's context.
  res.setHeader('Content-Type', app.resumeMimeType || 'application/octet-stream');
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(app.resumeOriginalName)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');

  res.send(buffer);
});

/** Employer moves a candidate through the pipeline. */
exports.updateStatus = asyncHandler(async (req, res) => {
  const { status, statusNote } = req.body;

  req.application.status = status;
  if (statusNote !== undefined) req.application.statusNote = statusNote || null;

  await req.application.save();
  await req.application.populate('applicant', 'name email headline avatarColor');

  res.json({ success: true, data: req.application, message: `Candidate marked as ${status}` });
});

/** A candidate may withdraw their own application. */
exports.withdraw = asyncHandler(async (req, res) => {
  if (req.viewerRelation !== 'applicant') {
    throw ApiError.forbidden('Only the applicant can withdraw an application');
  }

  const { job: jobId, resumeKey } = req.application;

  await req.application.deleteOne();
  await storage.remove(resumeKey);
  await Job.updateOne({ _id: jobId._id || jobId }, { $inc: { applicationCount: -1 } });

  res.json({ success: true, message: 'Application withdrawn' });
});
