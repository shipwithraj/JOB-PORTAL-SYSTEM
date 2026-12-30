'use strict';

const mongoose = require('mongoose');

const APPLICATION_STATUSES = ['applied', 'shortlisted', 'rejected', 'hired'];

const applicationSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
    applicant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    coverLetter: { type: String, trim: true, maxlength: 5000, default: '' },

    /**
     * Résumé metadata.
     *
     * Audit SEC2-4: files used to be served from a public express.static mount,
     * so anyone with (or guessing) a URL could download an applicant's CV with no
     * authentication at all. We now store an opaque storage key and serve the file
     * only through an ownership-checked route — the key is never a guessable
     * `Date.now()-originalname` and is never a public URL.
     */
    resumeKey: { type: String, required: true },
    resumeOriginalName: { type: String, required: true, maxlength: 260 },
    resumeMimeType: { type: String, required: true },
    resumeSize: { type: Number, required: true, min: 0 },

    // Output of the résumé parser (advanced add-on).
    parsedSkills: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    parsedEmail: { type: String, trim: true, lowercase: true, default: null },
    parsedPhone: { type: String, trim: true, default: null },
    parseStatus: {
      type: String,
      enum: ['pending', 'parsed', 'unsupported', 'failed'],
      default: 'pending',
    },

    // Skill-overlap score against the job, 0–100 (advanced add-on).
    matchScore: { type: Number, min: 0, max: 100, default: 0, index: true },
    matchedSkills: [{ type: String, trim: true, lowercase: true }],
    missingSkills: [{ type: String, trim: true, lowercase: true }],

    status: { type: String, enum: APPLICATION_STATUSES, default: 'applied', index: true },
    statusNote: { type: String, trim: true, maxlength: 500, default: null },
    statusUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

/**
 * One application per candidate per job, enforced at the database layer rather
 * than only in application logic. The original build got this right and the audit
 * called it out as a genuine strength — it is preserved deliberately.
 */
applicationSchema.index({ job: 1, applicant: 1 }, { unique: true });
applicationSchema.index({ applicant: 1, createdAt: -1 });
applicationSchema.index({ job: 1, matchScore: -1 });

applicationSchema.methods.isApplicant = function isApplicant(userId) {
  return String(this.applicant._id || this.applicant) === String(userId);
};

applicationSchema.pre('save', function stampStatusChange(next) {
  if (this.isModified('status') && !this.isNew) this.statusUpdatedAt = new Date();
  next();
});

module.exports = mongoose.model('Application', applicationSchema);
module.exports.APPLICATION_STATUSES = APPLICATION_STATUSES;
