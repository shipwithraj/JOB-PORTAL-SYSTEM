'use strict';

const { z } = require('zod');
const mongoose = require('mongoose');

const objectId = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), { message: 'Must be a valid identifier' });

const skillList = z
  .array(z.string().trim().toLowerCase().min(1).max(40))
  .max(30, 'At most 30 skills')
  .optional()
  .default([]);

/* ------------------------------ auth ------------------------------ */

/**
 * Audit SEC2-1 (Critical): `role` is constrained to the two self-registerable
 * values here, and the controller re-checks against the model's allowlist. There
 * is no code path from this endpoint to an admin account.
 */
const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[a-zA-Z]/, 'Password must contain a letter')
      .regex(/[0-9]/, 'Password must contain a number'),
    role: z.enum(['jobseeker', 'employer'], {
      errorMap: () => ({ message: "Role must be either 'jobseeker' or 'employer'" }),
    }).optional().default('jobseeker'),
    company: z.string().trim().min(1).max(120).optional(),
    companyWebsite: z.string().trim().url('Enter a valid URL').max(200).optional().or(z.literal('')),
  })
  .refine((d) => d.role !== 'employer' || (d.company && d.company.length > 0), {
    message: 'Company name is required when registering as an employer',
    path: ['company'],
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    headline: z.string().trim().max(160).optional(),
    skills: skillList,
    company: z.string().trim().max(120).optional(),
    companyWebsite: z.string().trim().max(200).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'No updatable fields supplied' });

/* ------------------------------- jobs ------------------------------ */
// `postedBy`, `status`, `moderatedBy` and `applicationCount` are absent by
// design — a client can never set them (mass-assignment prevention).

const createJobSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
    description: z.string().trim().min(20, 'Description must be at least 20 characters').max(10000),
    company: z.string().trim().min(1, 'Company is required').max(120),
    location: z.string().trim().min(1, 'Location is required').max(120),
    type: z.enum(['full-time', 'part-time', 'contract', 'internship', 'remote']).optional().default('full-time'),
    experienceLevel: z.enum(['entry', 'mid', 'senior', 'lead']).optional().default('mid'),
    salaryMin: z.coerce.number().min(0).max(1e9).nullable().optional(),
    salaryMax: z.coerce.number().min(0).max(1e9).nullable().optional(),
    currency: z.string().trim().max(8).optional().default('INR'),
    skills: skillList,
  })
  .refine((d) => d.salaryMin == null || d.salaryMax == null || d.salaryMax >= d.salaryMin, {
    message: 'Maximum salary must be greater than or equal to the minimum',
    path: ['salaryMax'],
  });

const updateJobSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(20).max(10000).optional(),
    company: z.string().trim().min(1).max(120).optional(),
    location: z.string().trim().min(1).max(120).optional(),
    type: z.enum(['full-time', 'part-time', 'contract', 'internship', 'remote']).optional(),
    experienceLevel: z.enum(['entry', 'mid', 'senior', 'lead']).optional(),
    salaryMin: z.coerce.number().min(0).max(1e9).nullable().optional(),
    salaryMax: z.coerce.number().min(0).max(1e9).nullable().optional(),
    currency: z.string().trim().max(8).optional(),
    skills: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(30).optional(),
    closed: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'No updatable fields supplied' })
  .refine((d) => d.salaryMin == null || d.salaryMax == null || d.salaryMax >= d.salaryMin, {
    message: 'Maximum salary must be greater than or equal to the minimum',
    path: ['salaryMax'],
  });

/** Admin moderation. A rejection must carry a reason. */
const moderateJobSchema = z
  .object({
    status: z.enum(['approved', 'rejected'], {
      errorMap: () => ({ message: "Status must be 'approved' or 'rejected'" }),
    }),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.status !== 'rejected' || (d.rejectionReason && d.rejectionReason.length > 0), {
    message: 'A reason is required when rejecting a job',
    path: ['rejectionReason'],
  });

/* --------------------------- applications -------------------------- */

// Multipart bodies arrive as strings, so this schema is string-tolerant.
const applySchema = z.object({
  coverLetter: z.string().trim().max(5000).optional().default(''),
});

const updateApplicationStatusSchema = z.object({
  status: z.enum(['applied', 'shortlisted', 'rejected', 'hired'], {
    errorMap: () => ({ message: 'Invalid application status' }),
  }),
  statusNote: z.string().trim().max(500).optional(),
});

/* ----------------------------- queries ----------------------------- */

const jobQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
  type: z.enum(['full-time', 'part-time', 'contract', 'internship', 'remote']).optional(),
  experienceLevel: z.enum(['entry', 'mid', 'senior', 'lead']).optional(),
  skills: z.string().trim().max(300).optional(), // comma-separated
  salaryMin: z.coerce.number().min(0).optional(),
  sort: z.enum(['recent', 'salary', 'match']).optional().default('recent'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.string().trim().max(20).optional(),
});

module.exports = {
  objectId,
  registerSchema,
  loginSchema,
  updateProfileSchema,
  createJobSchema,
  updateJobSchema,
  moderateJobSchema,
  applySchema,
  updateApplicationStatusSchema,
  jobQuerySchema,
  paginationSchema,
};
