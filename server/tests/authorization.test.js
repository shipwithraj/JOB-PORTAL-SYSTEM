'use strict';

/**
 * Regression tests for the audit's Critical and High findings.
 *
 * Each test encodes an exploit that worked against the audited build. If any of
 * these ever passes again, the vulnerability has returned.
 *
 *   SEC2-1  Anyone could POST {"role":"admin"} to /register and become a moderator.
 *   SEC2-2  getJobById had no status filter — pending/rejected jobs leaked by ID.
 *   SEC2-4  /uploads was a public static mount — résumé PII downloadable by anyone.
 *   SEC2-3  File validation checked the filename extension only.
 */

const fs = require('fs');
const { app, request, createUser, createAdmin, createJob, applyToJob, resumeBuffer } = require('./helpers');
const User = require('../src/models/User');

describe('SEC2-1 — Privilege escalation via self-registration (CRITICAL)', () => {
  it('refuses to create an admin when the payload asks for one', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'Password123',
        role: 'admin',
      });

    // The schema rejects the value outright; the controller allowlist is a
    // second, independent guard behind it.
    expect([400, 201]).toContain(res.status);

    if (res.status === 201) {
      expect(res.body.user.role).not.toBe('admin');
    }

    const stored = await User.findOne({ email: 'attacker@example.com' }).lean();
    if (stored) expect(stored.role).not.toBe('admin');
  });

  it.each([
    ['admin', 'admin'],
    ['ADMIN uppercase', 'ADMIN'],
    ['moderator', 'moderator'],
    ['superuser', 'superuser'],
    ['array payload', ['admin']],
    ['object payload', { $ne: 'jobseeker' }],
  ])('never grants admin for role=%s', async (_label, role) => {
    const email = `esc.${Math.random().toString(36).slice(2)}@example.com`;
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Escalation Test', email, password: 'Password123', role });

    if (res.status === 201) expect(res.body.user.role).not.toBe('admin');

    const stored = await User.findOne({ email }).lean();
    if (stored) expect(stored.role).not.toBe('admin');
  });

  it('blocks a self-registered user from every admin endpoint', async () => {
    const attacker = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'Password123', role: 'jobseeker' })
      .expect(201);

    const authed = (r) => r.set('Authorization', `Bearer ${attacker.body.token}`);

    await authed(request(app).get('/api/admin/jobs')).expect(403);
    await authed(request(app).get('/api/admin/stats')).expect(403);

    const employer = await createUser({ role: 'employer' });
    const job = await createJob(employer, {}, { approve: false });
    await authed(request(app).put(`/api/admin/jobs/${job._id}/status`)).send({ status: 'approved' }).expect(403);
  });

  it('cannot escalate to admin through the profile update route either', async () => {
    const seeker = await createUser();

    await seeker.auth(request(app).put('/api/auth/me')).send({ name: 'Renamed', role: 'admin' }).expect(200);

    const me = await seeker.auth(request(app).get('/api/auth/me')).expect(200);
    expect(me.body.user.role).toBe('jobseeker');
  });

  it('an out-of-band admin (create-admin script) DOES get access', async () => {
    const admin = await createAdmin();
    await admin.auth(request(app).get('/api/admin/jobs')).expect(200);
    await admin.auth(request(app).get('/api/admin/stats')).expect(200);
  });

  it('reads the role from the database, so a demoted admin loses power immediately', async () => {
    const admin = await createAdmin();
    await admin.auth(request(app).get('/api/admin/jobs')).expect(200);

    // Demote while the token is still valid.
    await User.updateOne({ _id: admin.user.id }, { $set: { role: 'jobseeker' } });

    await admin.auth(request(app).get('/api/admin/jobs')).expect(403);
  });
});

describe('SEC2-2 — Unmoderated job content leaking by ID', () => {
  let employer;
  let pendingJob;
  let rejectedJob;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer' });
    pendingJob = await createJob(employer, { title: 'Unreviewed posting' }, { approve: false });

    const admin = await createAdmin();
    rejectedJob = await createJob(employer, { title: 'Rejected posting' }, { approve: false });
    await admin
      .auth(request(app).put(`/api/admin/jobs/${rejectedJob._id}/status`))
      .send({ status: 'rejected', rejectionReason: 'Not suitable' })
      .expect(200);
  });

  it('hides a pending job from anonymous visitors', async () => {
    await request(app).get(`/api/jobs/${pendingJob._id}`).expect(404);
  });

  it('hides a pending job from other signed-in users', async () => {
    const other = await createUser();
    await other.auth(request(app).get(`/api/jobs/${pendingJob._id}`)).expect(404);
  });

  it('hides a rejected job from everyone but its owner and admins', async () => {
    const other = await createUser();
    await request(app).get(`/api/jobs/${rejectedJob._id}`).expect(404);
    await other.auth(request(app).get(`/api/jobs/${rejectedJob._id}`)).expect(404);
  });

  it('keeps unapproved jobs out of the public listing', async () => {
    const res = await request(app).get('/api/jobs').expect(200);
    const titles = res.body.data.map((j) => j.title);
    expect(titles).not.toContain('Unreviewed posting');
    expect(titles).not.toContain('Rejected posting');
  });

  it('DOES let the posting employer preview their own pending job', async () => {
    const res = await employer.auth(request(app).get(`/api/jobs/${pendingJob._id}`)).expect(200);
    expect(res.body.data.title).toBe('Unreviewed posting');
  });

  it('DOES let an admin read any job for moderation', async () => {
    const admin = await createAdmin();
    await admin.auth(request(app).get(`/api/jobs/${pendingJob._id}`)).expect(200);
  });

  it('refuses applications to an unapproved job', async () => {
    const seeker = await createUser();
    const res = await applyToJob(seeker, pendingJob._id);
    expect(res.status).toBe(404);
  });
});

describe('SEC2-4 — Résumé PII exposure', () => {
  let employer;
  let otherEmployer;
  let seeker;
  let job;
  let application;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer' });
    otherEmployer = await createUser({ role: 'employer' });
    seeker = await createUser();
    job = await createJob(employer, { skills: ['javascript', 'react'] });

    const res = await applyToJob(seeker, job._id);
    expect(res.status).toBe(201);
    application = res.body.data;
  });

  it('serves NO public static mount for uploads', async () => {
    // The old exploit: GET /uploads/<filename> with no auth at all.
    const res = await request(app).get(`/uploads/${application.resumeKey}`);
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).not.toMatch(/pdf/);
  });

  it('refuses an anonymous résumé download', async () => {
    await request(app).get(`/api/applications/${application._id}/resume`).expect(401);
  });

  it("refuses another employer's résumé download", async () => {
    await otherEmployer.auth(request(app).get(`/api/applications/${application._id}/resume`)).expect(404);
  });

  it('refuses an unrelated jobseeker', async () => {
    const nosy = await createUser();
    await nosy.auth(request(app).get(`/api/applications/${application._id}/resume`)).expect(404);
  });

  it('refuses an admin — moderation covers job content, not candidate PII', async () => {
    const admin = await createAdmin();
    await admin.auth(request(app).get(`/api/applications/${application._id}/resume`)).expect(404);
  });

  it('ALLOWS the hiring employer, and forces a safe download', async () => {
    const res = await employer.auth(request(app).get(`/api/applications/${application._id}/resume`)).expect(200);

    expect(res.headers['content-disposition']).toMatch(/attachment/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('ALLOWS the applicant to download their own résumé', async () => {
    await seeker.auth(request(app).get(`/api/applications/${application._id}/resume`)).expect(200);
  });

  it('uses an unguessable storage key, not a timestamped filename', async () => {
    const Application = require('../src/models/Application');
    const stored = await Application.findById(application._id).lean();

    // The old scheme was `${Date.now()}-${originalname}`, which is enumerable.
    expect(stored.resumeKey).not.toMatch(/^\d{13}-/);
    expect(stored.resumeKey).toMatch(/^[a-f0-9]{64}\.pdf$/);
  });

  it('rejects a path-traversal attempt in the storage layer', async () => {
    const storage = require('../src/services/storage');
    await expect(storage.read('../../../etc/passwd')).rejects.toThrow(/Invalid storage key/);
    await expect(storage.read('..%2Fetc%2Fpasswd/x')).rejects.toThrow(/Invalid storage key/);
  });
});

describe('SEC2-3 — File type validation is content-based, not name-based', () => {
  let seeker;
  let job;

  beforeEach(async () => {
    const employer = await createUser({ role: 'employer' });
    job = await createJob(employer);
    seeker = await createUser();
  });

  it('rejects a shell script renamed to .pdf', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .field('coverLetter', 'hi')
      .attach('resume', Buffer.from('#!/bin/sh\nrm -rf /\n'), 'resume.pdf');

    expect(res.status).toBe(415);
    expect(res.body.message).toMatch(/not a valid PDF|Renaming/i);
  });

  it('rejects HTML renamed to .pdf', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', Buffer.from('<html><script>alert(1)</script></html>'), 'cv.pdf');

    expect(res.status).toBe(415);
  });

  it('rejects a genuine PDF that claims to be a .docx', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', resumeBuffer(), 'resume.docx');

    expect(res.status).toBe(415);
    expect(res.body.message).toMatch(/contents look like a PDF/i);
  });

  it('rejects a disallowed extension outright', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', resumeBuffer(), 'resume.exe');

    expect(res.status).toBe(415);
  });

  it('accepts a genuine PDF', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', resumeBuffer(), 'resume.pdf');

    expect(res.status).toBe(201);
  });

  it('does not leave an orphaned file when validation rejects the upload', async () => {
    const uploadDir = process.env.UPLOAD_DIR;
    const before = fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir).length : 0;

    await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', Buffer.from('not a real pdf at all'), 'fake.pdf')
      .expect(415);

    const after = fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir).length : 0;
    expect(after).toBe(before);
  });
});

describe('Ownership boundaries between employers', () => {
  let alice;
  let bob;
  let aliceJob;

  beforeEach(async () => {
    alice = await createUser({ role: 'employer', company: 'Alice Ltd' });
    bob = await createUser({ role: 'employer', company: 'Bob Ltd' });
    aliceJob = await createJob(alice, { title: "Alice's opening" });
  });

  it("blocks Bob from editing or deleting Alice's job", async () => {
    await bob.auth(request(app).put(`/api/jobs/${aliceJob._id}`)).send({ title: 'Hijacked' }).expect(404);
    await bob.auth(request(app).delete(`/api/jobs/${aliceJob._id}`)).expect(404);

    const check = await request(app).get(`/api/jobs/${aliceJob._id}`).expect(200);
    expect(check.body.data.title).toBe("Alice's opening");
  });

  it("blocks Bob from listing Alice's candidates", async () => {
    const seeker = await createUser();
    await applyToJob(seeker, aliceJob._id);

    await bob.auth(request(app).get(`/api/jobs/${aliceJob._id}/applications`)).expect(404);

    const ok = await alice.auth(request(app).get(`/api/jobs/${aliceJob._id}/applications`)).expect(200);
    expect(ok.body.data).toHaveLength(1);
  });

  it("blocks Bob from changing a candidate's status on Alice's job", async () => {
    const seeker = await createUser();
    const applied = await applyToJob(seeker, aliceJob._id);

    await bob
      .auth(request(app).put(`/api/applications/${applied.body.data._id}/status`))
      .send({ status: 'hired' })
      .expect(404);
  });

  it("keeps Alice's jobs out of Bob's dashboard", async () => {
    const res = await bob.auth(request(app).get('/api/jobs/mine')).expect(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('prevents mass assignment of postedBy, status and applicationCount', async () => {
    const res = await bob
      .auth(request(app).post('/api/jobs'))
      .send({
        title: 'Sneaky auto-approved job',
        description: 'This posting tries to approve itself and impersonate another employer.',
        company: 'Bob Ltd',
        location: 'Remote',
        status: 'approved',
        postedBy: alice.user.id,
        applicationCount: 9999,
      })
      .expect(201);

    expect(res.body.data.status).toBe('pending'); // not client-settable
    expect(String(res.body.data.postedBy._id || res.body.data.postedBy)).toBe(bob.user.id);
    expect(res.body.data.applicationCount).toBe(0);
  });

  it('rejects a malformed ObjectId with 400 rather than crashing (REL-2)', async () => {
    const res = await bob.auth(request(app).put('/api/jobs/not-an-id')).send({ title: 'Valid title here' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

describe('Role separation', () => {
  it('stops a jobseeker from posting jobs', async () => {
    const seeker = await createUser();
    await seeker
      .auth(request(app).post('/api/jobs'))
      .send({
        title: 'Fake job',
        description: 'A jobseeker should not be able to create this posting at all.',
        company: 'X',
        location: 'Y',
      })
      .expect(403);
  });

  it('stops an employer from applying to jobs', async () => {
    const employer = await createUser({ role: 'employer' });
    const other = await createUser({ role: 'employer' });
    const job = await createJob(other);

    const res = await applyToJob(employer, job._id);
    expect(res.status).toBe(403);
  });

  it('stops an employer from applying to their own posting', async () => {
    const employer = await createUser({ role: 'employer' });
    const job = await createJob(employer);

    // Blocked by the role gate before the self-application check is reached.
    const res = await applyToJob(employer, job._id);
    expect([403, 400]).toContain(res.status);
  });

  it('stops a jobseeker from reading the employer dashboard', async () => {
    const seeker = await createUser();
    await seeker.auth(request(app).get('/api/employer/stats')).expect(403);
    await seeker.auth(request(app).get('/api/jobs/mine')).expect(403);
  });

  it('requires authentication on every protected route', async () => {
    await request(app).get('/api/jobs/mine').expect(401);
    await request(app).get('/api/applications/mine').expect(401);
    await request(app).get('/api/admin/jobs').expect(401);
    await request(app).get('/api/employer/stats').expect(401);
  });
});
