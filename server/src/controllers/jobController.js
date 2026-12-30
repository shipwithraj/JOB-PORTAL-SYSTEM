'use strict';

const mongoose = require('mongoose');
const Job = require('../models/Job');
const Application = require('../models/Application');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { scoreMatch } = require('../services/resumeParser');

/** Public job board. Only ever returns approved, open listings. */
exports.listJobs = asyncHandler(async (req, res) => {
  const { q, location, type, experienceLevel, skills, salaryMin, sort, page, limit } = req.validatedQuery;

  const filter = { status: 'approved', closed: false };

  if (q) filter.$text = { $search: q };
  if (location) filter.location = { $regex: location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (type) filter.type = type;
  if (experienceLevel) filter.experienceLevel = experienceLevel;
  if (salaryMin != null) filter.salaryMax = { $gte: salaryMin };

  const skillList = skills
    ? skills.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 20)
    : [];
  if (skillList.length) filter.skills = { $in: skillList };

  const sortBy =
    sort === 'salary' ? { salaryMax: -1, createdAt: -1 } : q ? { score: { $meta: 'textScore' } } : { createdAt: -1 };

  const projection = q ? { score: { $meta: 'textScore' } } : {};

  const [jobs, total] = await Promise.all([
    Job.find(filter, projection)
      .populate('postedBy', 'name company companyWebsite avatarColor')
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Job.countDocuments(filter),
  ]);

  /**
   * Job matching (advanced add-on): when a signed-in jobseeker has skills on
   * their profile, annotate each listing with a match score so the board can be
   * sorted and explained.
   */
  let annotated = jobs;
  if (req.user?.role === 'jobseeker') {
    const me = await User.findById(req.user.id).select('skills').lean();
    const mySkills = me?.skills || [];
    if (mySkills.length) {
      annotated = jobs.map((j) => {
        const { score, matched, missing } = scoreMatch(mySkills, j.skills);
        return { ...j, match: { score, matched, missing } };
      });
      if (sort === 'match') annotated.sort((a, b) => (b.match?.score || 0) - (a.match?.score || 0));
    }
  }

  res.json({
    success: true,
    data: annotated,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

/** Single job. Visibility already enforced by loadJobForRead (audit SEC2-2). */
exports.getJob = asyncHandler(async (req, res) => {
  const job = req.job.toObject();

  // Tell a signed-in jobseeker whether they have already applied, and how well they match.
  if (req.user?.role === 'jobseeker') {
    const [existing, me] = await Promise.all([
      Application.findOne({ job: req.job._id, applicant: req.user.id }).select('_id status createdAt').lean(),
      User.findById(req.user.id).select('skills').lean(),
    ]);
    job.myApplication = existing || null;
    if (me?.skills?.length) {
      const { score, matched, missing } = scoreMatch(me.skills, job.skills);
      job.match = { score, matched, missing };
    }
  }

  if (req.user && (req.user.role === 'admin' || req.job.isOwnedBy(req.user.id))) {
    job.applicationCount = await Application.countDocuments({ job: req.job._id });
  }

  res.json({ success: true, data: job });
});

/** Employer creates a posting. It enters the moderation queue as `pending`. */
exports.createJob = asyncHandler(async (req, res) => {
  const employer = await User.findById(req.user.id).select('company').lean();

  const job = await Job.create({
    ...req.body,
    // postedBy comes from the verified token, never the payload.
    postedBy: req.user.id,
    company: req.body.company || employer?.company,
    status: 'pending', // not client-settable
  });

  await job.populate('postedBy', 'name company companyWebsite avatarColor');
  res.status(201).json({
    success: true,
    data: job,
    message: 'Job submitted. It will appear publicly once an administrator approves it.',
  });
});

/** Employer's own postings, at every moderation status. */
exports.listMyJobs = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validatedQuery;
  const filter = { postedBy: req.user.id };
  if (status && ['pending', 'approved', 'rejected'].includes(status)) filter.status = status;

  const [jobs, total] = await Promise.all([
    Job.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Job.countDocuments(filter),
  ]);

  // One aggregation for all application counters rather than a query per job.
  const ids = jobs.map((j) => j._id);
  const counts = await Application.aggregate([
    { $match: { job: { $in: ids } } },
    { $group: { _id: { job: '$job', status: '$status' }, n: { $sum: 1 } } },
  ]);

  const byJob = new Map();
  for (const c of counts) {
    const key = String(c._id.job);
    const entry = byJob.get(key) || { applied: 0, shortlisted: 0, rejected: 0, hired: 0, total: 0 };
    entry[c._id.status] = c.n;
    entry.total += c.n;
    byJob.set(key, entry);
  }

  res.json({
    success: true,
    data: jobs.map((j) => ({
      ...j,
      stats: byJob.get(String(j._id)) || { applied: 0, shortlisted: 0, rejected: 0, hired: 0, total: 0 },
    })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

/**
 * Employer edits their posting.
 * A material edit to an approved job sends it back for re-moderation, otherwise
 * an employer could get bait-and-switch content past the admin (approve a benign
 * posting, then rewrite it).
 */
exports.updateJob = asyncHandler(async (req, res) => {
  const MATERIAL = ['title', 'description', 'company', 'location', 'salaryMin', 'salaryMax'];
  const changedMaterial = MATERIAL.some(
    (f) => req.body[f] !== undefined && String(req.body[f]) !== String(req.job[f])
  );

  Object.assign(req.job, req.body);

  let note = null;
  if (changedMaterial && req.job.status === 'approved') {
    req.job.status = 'pending';
    req.job.moderatedBy = null;
    req.job.moderatedAt = null;
    note = 'Your edit sent this job back for review before it is publicly visible again.';
  }

  await req.job.save();
  res.json({ success: true, data: req.job, message: note });
});

exports.deleteJob = asyncHandler(async (req, res) => {
  // Document-level delete triggers the application cascade.
  await req.job.deleteOne();
  res.json({ success: true, message: 'Job and all of its applications were deleted' });
});

/* ------------------------------ admin ------------------------------ */

/** Moderation queue. Admin-gated at the route level. */
exports.listAllJobsAdmin = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.validatedQuery;
  const filter = {};
  if (status && ['pending', 'approved', 'rejected'].includes(status)) filter.status = status;

  const [jobs, total, counts] = await Promise.all([
    Job.find(filter)
      .populate('postedBy', 'name email company avatarColor')
      .populate('moderatedBy', 'name')
      // Pending first: the queue should surface what needs action.
      .sort({ status: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Job.countDocuments(filter),
    Job.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);

  const summary = { pending: 0, approved: 0, rejected: 0 };
  for (const c of counts) summary[c._id] = c.n;

  res.json({
    success: true,
    data: jobs,
    summary,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

exports.moderateJob = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.body;

  const job = await Job.findById(req.params.id);
  if (!job) throw ApiError.notFound('Job not found');

  job.status = status;
  job.moderatedBy = req.user.id;
  job.moderatedAt = new Date();
  job.rejectionReason = status === 'rejected' ? rejectionReason : null;

  await job.save();
  await job.populate('postedBy', 'name email company');

  res.json({ success: true, data: job, message: `Job ${status}` });
});

/** Platform statistics for the admin dashboard. */
exports.adminStats = asyncHandler(async (req, res) => {
  const [jobCounts, appCounts, userCounts, recent] = await Promise.all([
    Job.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Application.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    Job.find({ status: 'pending' })
      .populate('postedBy', 'name company')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const toMap = (rows, keys) => {
    const out = Object.fromEntries(keys.map((k) => [k, 0]));
    for (const r of rows) if (r._id in out) out[r._id] = r.n;
    return out;
  };

  res.json({
    success: true,
    data: {
      jobs: toMap(jobCounts, ['pending', 'approved', 'rejected']),
      applications: toMap(appCounts, ['applied', 'shortlisted', 'rejected', 'hired']),
      users: toMap(userCounts, ['jobseeker', 'employer', 'admin']),
      pendingQueue: recent,
    },
  });
});

/** Employer dashboard summary. */
exports.employerStats = asyncHandler(async (req, res) => {
  const employerId = new mongoose.Types.ObjectId(String(req.user.id));

  const [jobRows, appRows, topCandidates] = await Promise.all([
    Job.aggregate([{ $match: { postedBy: employerId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Application.aggregate([
      { $lookup: { from: 'jobs', localField: 'job', foreignField: '_id', as: 'j' } },
      { $unwind: '$j' },
      { $match: { 'j.postedBy': employerId } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
    Application.aggregate([
      { $lookup: { from: 'jobs', localField: 'job', foreignField: '_id', as: 'j' } },
      { $unwind: '$j' },
      { $match: { 'j.postedBy': employerId, status: 'applied' } },
      { $sort: { matchScore: -1, createdAt: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'users', localField: 'applicant', foreignField: '_id', as: 'u' } },
      { $unwind: '$u' },
      {
        $project: {
          matchScore: 1,
          createdAt: 1,
          'job.title': '$j.title',
          'job._id': '$j._id',
          'applicant.name': '$u.name',
          'applicant.headline': '$u.headline',
          'applicant.avatarColor': '$u.avatarColor',
        },
      },
    ]),
  ]);

  const toMap = (rows, keys) => {
    const out = Object.fromEntries(keys.map((k) => [k, 0]));
    for (const r of rows) if (r._id in out) out[r._id] = r.n;
    return out;
  };

  res.json({
    success: true,
    data: {
      jobs: toMap(jobRows, ['pending', 'approved', 'rejected']),
      applications: toMap(appRows, ['applied', 'shortlisted', 'rejected', 'hired']),
      topCandidates,
    },
  });
});
