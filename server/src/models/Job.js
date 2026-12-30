'use strict';

const mongoose = require('mongoose');

const JOB_STATUSES = ['pending', 'approved', 'rejected'];
const JOB_TYPES = ['full-time', 'part-time', 'contract', 'internship', 'remote'];
const EXPERIENCE_LEVELS = ['entry', 'mid', 'senior', 'lead'];

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140, index: 'text' },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    company: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, required: true, trim: true, maxlength: 120 },
    type: { type: String, enum: JOB_TYPES, default: 'full-time', index: true },
    experienceLevel: { type: String, enum: EXPERIENCE_LEVELS, default: 'mid' },

    salaryMin: { type: Number, min: 0, default: null },
    salaryMax: { type: Number, min: 0, default: null },
    currency: { type: String, default: 'INR', maxlength: 8 },

    // Drives the matching engine — stored lowercase so comparison is trivial.
    skills: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],

    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    // Moderation workflow.
    status: { type: String, enum: JOB_STATUSES, default: 'pending', index: true },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    moderatedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },

    closed: { type: Boolean, default: false },
    applicationCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Audit DB2-1: the public list always filters by status; employers filter by postedBy.
jobSchema.index({ status: 1, closed: 1, createdAt: -1 });
jobSchema.index({ postedBy: 1, createdAt: -1 });
jobSchema.index({ skills: 1 });
// Text index powers keyword search across the fields users actually search on.
jobSchema.index({ title: 'text', description: 'text', company: 'text', location: 'text' });

/** A job is publicly visible only when approved and still open. */
jobSchema.methods.isPubliclyVisible = function isPubliclyVisible() {
  return this.status === 'approved' && !this.closed;
};

/**
 * Who may read this job.
 *
 * Audit SEC2-2: `getJobById` previously applied no status filter, so a pending or
 * rejected posting was fully readable by anyone holding its ID — a moderation
 * bypass. Visibility is now an explicit rule: public if approved, otherwise only
 * the employer who posted it and admins.
 */
jobSchema.methods.canBeViewedBy = function canBeViewedBy(user) {
  if (this.isPubliclyVisible()) return true;
  if (!user) return false;
  if (user.role === 'admin') return true;
  return String(this.postedBy._id || this.postedBy) === String(user.id);
};

jobSchema.methods.isOwnedBy = function isOwnedBy(userId) {
  return String(this.postedBy._id || this.postedBy) === String(userId);
};

// Cascade: deleting a job removes its applications.
async function cascadeApplications(doc) {
  if (!doc) return;
  await mongoose.model('Application').deleteMany({ job: doc._id });
}
jobSchema.post('findOneAndDelete', cascadeApplications);
jobSchema.post('deleteOne', { document: true, query: false }, async function onDocDelete() {
  await cascadeApplications(this);
});

module.exports = mongoose.model('Job', jobSchema);
module.exports.JOB_STATUSES = JOB_STATUSES;
module.exports.JOB_TYPES = JOB_TYPES;
module.exports.EXPERIENCE_LEVELS = EXPERIENCE_LEVELS;
