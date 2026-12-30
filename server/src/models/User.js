'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { BCRYPT_ROUNDS } = require('../config/env');

const ROLES = ['jobseeker', 'employer', 'admin'];

/**
 * Roles a client is allowed to request at self-registration.
 *
 * Audit SEC2-1 (Critical): the previous build passed `role` straight from the
 * request body into User.create(), and 'admin' was a valid enum value — so
 * anyone could POST {"role":"admin"} and seize the moderation role. 'admin' is
 * deliberately absent here, and the register controller intersects against this
 * list. Admins are provisioned out-of-band via `npm run create-admin`.
 */
const SELF_REGISTERABLE_ROLES = ['jobseeker', 'employer'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    // `select: false` means the hash never leaves the DB layer unless asked for.
    password: { type: String, required: true, select: false, minlength: 8 },
    role: { type: String, enum: ROLES, default: 'jobseeker', index: true },

    // Employer-only profile fields.
    company: { type: String, trim: true, maxlength: 120, default: undefined },
    companyWebsite: { type: String, trim: true, maxlength: 200, default: undefined },

    // Jobseeker-only profile fields, populated by the résumé parser.
    headline: { type: String, trim: true, maxlength: 160, default: undefined },
    skills: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],

    avatarColor: { type: String, default: '#0ea5e9' },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, BCRYPT_ROUNDS);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Defence in depth: strip sensitive fields from any JSON serialisation.
userSchema.methods.toJSON = function toJSON() {
  const obj = this.toObject({ virtuals: true });
  delete obj.password;
  delete obj.__v;
  return obj;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
module.exports.ROLES = ROLES;
module.exports.SELF_REGISTERABLE_ROLES = SELF_REGISTERABLE_ROLES;
