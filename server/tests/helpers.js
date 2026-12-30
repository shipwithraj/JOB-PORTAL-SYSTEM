'use strict';

const request = require('supertest');
const app = require('../src/app');
const { makeResumePdf } = require('../src/scripts/seed');

let counter = 0;

/** Register a user of any self-registerable role and return an actor helper. */
async function createUser(overrides = {}) {
  counter += 1;
  const role = overrides.role || 'jobseeker';

  const payload = {
    name: overrides.name || `User ${counter}`,
    email: overrides.email || `user${counter}.${Date.now()}@example.com`,
    password: overrides.password || 'Password123',
    role,
    ...(role === 'employer' ? { company: overrides.company || `Company ${counter}` } : {}),
  };

  const res = await request(app).post('/api/auth/register').send(payload).expect(201);

  return {
    token: res.body.token,
    user: res.body.user,
    password: payload.password,
    auth: (req) => req.set('Authorization', `Bearer ${res.body.token}`),
  };
}

/**
 * Admins cannot be created over HTTP by design (audit SEC2-1), so tests
 * provision one the same way `npm run create-admin` does — directly through the
 * model. If this ever becomes possible via the API, the SEC2-1 tests will fail.
 */
async function createAdmin(overrides = {}) {
  const User = require('../src/models/User');
  counter += 1;

  const email = overrides.email || `admin${counter}.${Date.now()}@example.com`;
  const password = overrides.password || 'Password123';

  await User.create({
    name: overrides.name || `Admin ${counter}`,
    email,
    password,
    role: 'admin',
  });

  const res = await request(app).post('/api/auth/login').send({ email, password }).expect(200);

  return {
    token: res.body.token,
    user: res.body.user,
    auth: (req) => req.set('Authorization', `Bearer ${res.body.token}`),
  };
}

/** Create a job. Defaults to an approved, publicly visible posting. */
async function createJob(employer, overrides = {}, { approve = true, admin = null } = {}) {
  const res = await employer
    .auth(request(app).post('/api/jobs'))
    .send({
      title: overrides.title || 'Software Engineer',
      description:
        overrides.description || 'We are hiring a software engineer to build and maintain our platform services.',
      company: overrides.company || 'Test Co',
      location: overrides.location || 'Remote',
      skills: overrides.skills || ['javascript', 'node'],
      ...overrides,
    })
    .expect(201);

  const job = res.body.data;

  if (approve) {
    const moderator = admin || (await createAdmin());
    await moderator
      .auth(request(app).put(`/api/admin/jobs/${job._id}/status`))
      .send({ status: 'approved' })
      .expect(200);
    job.status = 'approved';
  }

  return job;
}

function resumeBuffer(overrides = {}) {
  return makeResumePdf({
    name: overrides.name || 'Test Candidate',
    headline: overrides.headline || 'Software engineer',
    email: overrides.email || 'candidate@example.com',
    skills: overrides.skills || ['javascript', 'react', 'node'],
  });
}

/** Apply to a job with a real, parseable PDF résumé. */
async function applyToJob(seeker, jobId, overrides = {}) {
  return seeker
    .auth(request(app).post(`/api/jobs/${jobId}/apply`))
    .field('coverLetter', overrides.coverLetter || 'I would like to apply.')
    .attach('resume', resumeBuffer(overrides), overrides.filename || 'resume.pdf');
}

module.exports = {
  app,
  request,
  createUser,
  createAdmin,
  createJob,
  applyToJob,
  resumeBuffer,
};
