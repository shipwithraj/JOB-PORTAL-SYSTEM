'use strict';

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SELF_REGISTERABLE_ROLES } = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/env');

function signToken(user) {
  // The role is intentionally NOT trusted from the token — auth middleware
  // re-reads it from the database on every request.
  return jwt.sign({ sub: String(user._id), email: user.email }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    company: user.company,
    companyWebsite: user.companyWebsite,
    headline: user.headline,
    skills: user.skills || [],
    avatarColor: user.avatarColor,
  };
}

const PALETTE = ['#0ea5e9', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899', '#6366f1', '#ef4444', '#14b8a6'];

/**
 * Register — the site of the audit's Critical finding (SEC2-1).
 *
 * The previous build did `role: role || 'jobseeker'` with 'admin' a valid enum
 * value, so `POST /api/auth/register {"role":"admin"}` from curl granted full
 * moderation authority to anyone. Two independent guards now prevent that:
 *
 *   1. The Zod schema only permits 'jobseeker' | 'employer'.
 *   2. This controller intersects against SELF_REGISTERABLE_ROLES regardless of
 *      what arrived, so even a future schema mistake cannot mint an admin.
 *
 * Admin accounts are created out-of-band by `npm run create-admin`.
 */
exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, role, company, companyWebsite } = req.body;

  const requestedRole = String(role || 'jobseeker');
  const safeRole = SELF_REGISTERABLE_ROLES.includes(requestedRole) ? requestedRole : 'jobseeker';

  const existing = await User.findOne({ email }).lean();
  if (existing) throw ApiError.conflict('An account with that email already exists');

  const user = await User.create({
    name,
    email,
    password, // hashed by the model's pre-save hook
    role: safeRole,
    company: safeRole === 'employer' ? company : undefined,
    companyWebsite: safeRole === 'employer' && companyWebsite ? companyWebsite : undefined,
    avatarColor: PALETTE[Math.floor(Math.random() * PALETTE.length)],
  });

  res.status(201).json({
    success: true,
    token: signToken(user),
    user: publicUser(user),
  });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');

  /**
   * Uniform failure message and a real bcrypt comparison even when the user is
   * absent, so neither response content nor timing reveals whether an email is
   * registered.
   */
  if (!user) {
    await User.prototype.comparePassword
      .call({ password: '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva' }, password)
      .catch(() => false);
    throw ApiError.unauthorized('Invalid email or password');
  }

  const match = await user.comparePassword(password);
  if (!match) throw ApiError.unauthorized('Invalid email or password');

  res.json({ success: true, token: signToken(user), user: publicUser(user) });
});

exports.me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  res.json({ success: true, user: publicUser(user) });
});

/** Update own profile. `role` is not in the schema, so it can never be changed here. */
exports.updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  const { name, headline, skills, company, companyWebsite } = req.body;

  if (name !== undefined) user.name = name;
  if (skills !== undefined) user.skills = skills;

  // Role-appropriate fields only: a jobseeker cannot acquire a company profile.
  if (user.role === 'jobseeker' && headline !== undefined) user.headline = headline;
  if (user.role === 'employer') {
    if (company !== undefined) user.company = company;
    if (companyWebsite !== undefined) user.companyWebsite = companyWebsite || undefined;
  }

  await user.save();
  res.json({ success: true, user: publicUser(user) });
});

module.exports.publicUser = publicUser;
