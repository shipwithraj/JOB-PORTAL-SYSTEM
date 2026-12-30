'use strict';

/** End-to-end behaviour: moderation, applications, matching and parsing. */

const { app, request, createUser, createAdmin, createJob, applyToJob } = require('./helpers');
const Job = require('../src/models/Job');
const Application = require('../src/models/Application');

describe('Moderation workflow', () => {
  let employer;
  let admin;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer', company: 'Nimbus' });
    admin = await createAdmin();
  });

  it('creates new jobs as pending, not publicly visible', async () => {
    const res = await employer
      .auth(request(app).post('/api/jobs'))
      .send({
        title: 'Backend Engineer',
        description: 'Build and maintain the services behind our product platform.',
        company: 'Nimbus',
        location: 'Remote',
      })
      .expect(201);

    expect(res.body.data.status).toBe('pending');
    expect(res.body.message).toMatch(/approves/i);

    const publicList = await request(app).get('/api/jobs').expect(200);
    expect(publicList.body.data).toHaveLength(0);
  });

  it('publishes a job once an admin approves it', async () => {
    const job = await createJob(employer, { title: 'Approved Role' }, { approve: false });

    await admin
      .auth(request(app).put(`/api/admin/jobs/${job._id}/status`))
      .send({ status: 'approved' })
      .expect(200);

    const list = await request(app).get('/api/jobs').expect(200);
    expect(list.body.data.map((j) => j.title)).toContain('Approved Role');
  });

  it('requires a reason when rejecting', async () => {
    const job = await createJob(employer, {}, { approve: false });

    await admin.auth(request(app).put(`/api/admin/jobs/${job._id}/status`)).send({ status: 'rejected' }).expect(400);

    const ok = await admin
      .auth(request(app).put(`/api/admin/jobs/${job._id}/status`))
      .send({ status: 'rejected', rejectionReason: 'Insufficient detail' })
      .expect(200);

    expect(ok.body.data.rejectionReason).toBe('Insufficient detail');
    expect(ok.body.data.moderatedBy).toBeTruthy();
  });

  it('sends an approved job back for review after a material edit', async () => {
    const job = await createJob(employer, { title: 'Original title' }, { approve: true, admin });

    const res = await employer
      .auth(request(app).put(`/api/jobs/${job._id}`))
      .send({ title: 'Completely different job now' })
      .expect(200);

    expect(res.body.data.status).toBe('pending');
    expect(res.body.message).toMatch(/back for review/i);

    // And it disappears from the public board until re-approved.
    const list = await request(app).get('/api/jobs').expect(200);
    expect(list.body.data.map((j) => j.title)).not.toContain('Completely different job now');
  });

  it('does NOT re-trigger review for a trivial edit', async () => {
    const job = await createJob(employer, {}, { approve: true, admin });

    const res = await employer.auth(request(app).put(`/api/jobs/${job._id}`)).send({ closed: false }).expect(200);
    expect(res.body.data.status).toBe('approved');
  });

  it('summarises the moderation queue for the admin', async () => {
    await createJob(employer, { title: 'Pending role' }, { approve: false });
    await createJob(employer, { title: 'Approved role' }, { approve: true, admin });

    const res = await admin.auth(request(app).get('/api/admin/jobs')).expect(200);
    expect(res.body.summary.pending).toBeGreaterThanOrEqual(1);
    expect(res.body.summary.approved).toBeGreaterThanOrEqual(1);

    const stats = await admin.auth(request(app).get('/api/admin/stats')).expect(200);
    expect(stats.body.data.users.admin).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(stats.body.data.pendingQueue)).toBe(true);
  });

  it('filters the admin queue by status', async () => {
    await createJob(employer, { title: 'Pending one' }, { approve: false });
    const res = await admin.auth(request(app).get('/api/admin/jobs?status=pending')).expect(200);
    expect(res.body.data.every((j) => j.status === 'pending')).toBe(true);
  });
});

describe('Application lifecycle', () => {
  let employer;
  let seeker;
  let job;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer' });
    seeker = await createUser({ role: 'jobseeker' });
    job = await createJob(employer, { skills: ['javascript', 'react', 'node', 'aws'] });
  });

  it('accepts an application and returns a parsed summary', async () => {
    const res = await applyToJob(seeker, job._id, { skills: ['javascript', 'react', 'node'] });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('applied');
    expect(res.body.data.parseStatus).toBe('parsed');
    expect(res.body.message).toMatch(/skills from your résumé/i);
  });

  it('enforces one application per job at the database layer', async () => {
    await applyToJob(seeker, job._id);
    const dup = await applyToJob(seeker, job._id);

    expect(dup.status).toBe(409);
    expect(dup.body.message).toMatch(/already applied/i);
    expect(await Application.countDocuments({ job: job._id, applicant: seeker.user.id })).toBe(1);
  });

  it('requires a résumé file', async () => {
    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .field('coverLetter', 'No file attached');

    expect(res.status).toBe(400);
  });

  it('lists a candidate their own applications only', async () => {
    const other = await createUser();
    await applyToJob(seeker, job._id);
    await applyToJob(other, job._id);

    const mine = await seeker.auth(request(app).get('/api/applications/mine')).expect(200);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].job.title).toBe(job.title);
  });

  it('moves a candidate through the pipeline', async () => {
    const applied = await applyToJob(seeker, job._id);
    const id = applied.body.data._id;

    const shortlisted = await employer
      .auth(request(app).put(`/api/applications/${id}/status`))
      .send({ status: 'shortlisted', statusNote: 'Strong match' })
      .expect(200);

    expect(shortlisted.body.data.status).toBe('shortlisted');
    expect(shortlisted.body.data.statusUpdatedAt).toBeTruthy();

    await employer.auth(request(app).put(`/api/applications/${id}/status`)).send({ status: 'hired' }).expect(200);

    const seen = await seeker.auth(request(app).get('/api/applications/mine')).expect(200);
    expect(seen.body.data[0].status).toBe('hired');
  });

  it('rejects an invalid status value', async () => {
    const applied = await applyToJob(seeker, job._id);
    await employer
      .auth(request(app).put(`/api/applications/${applied.body.data._id}/status`))
      .send({ status: 'employed' })
      .expect(400);
  });

  it('lets a candidate withdraw, and frees them to reapply', async () => {
    const applied = await applyToJob(seeker, job._id);
    const id = applied.body.data._id;

    await seeker.auth(request(app).delete(`/api/applications/${id}`)).expect(200);
    expect(await Application.countDocuments({ _id: id })).toBe(0);

    const again = await applyToJob(seeker, job._id);
    expect(again.status).toBe(201);
  });

  it('stops an employer from withdrawing a candidate on their behalf', async () => {
    const applied = await applyToJob(seeker, job._id);
    await employer.auth(request(app).delete(`/api/applications/${applied.body.data._id}`)).expect(403);
  });

  it('keeps the job application counter in step', async () => {
    await applyToJob(seeker, job._id);
    const other = await createUser();
    await applyToJob(other, job._id);

    let stored = await Job.findById(job._id).lean();
    expect(stored.applicationCount).toBe(2);

    const mine = await seeker.auth(request(app).get('/api/applications/mine')).expect(200);
    await seeker.auth(request(app).delete(`/api/applications/${mine.body.data[0]._id}`)).expect(200);

    stored = await Job.findById(job._id).lean();
    expect(stored.applicationCount).toBe(1);
  });

  it('cascades applications when a job is deleted', async () => {
    await applyToJob(seeker, job._id);
    await employer.auth(request(app).delete(`/api/jobs/${job._id}`)).expect(200);
    expect(await Application.countDocuments({ job: job._id })).toBe(0);
  });
});

describe('Résumé parsing and job matching', () => {
  let employer;
  let job;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer' });
    job = await createJob(employer, { skills: ['javascript', 'react', 'node', 'mongodb', 'aws'] });
  });

  it('extracts skills, email and phone from a real PDF', async () => {
    const seeker = await createUser();
    const res = await applyToJob(seeker, job._id, {
      name: 'Parsed Person',
      email: 'parsed@example.com',
      skills: ['javascript', 'react', 'node', 'docker'],
    });

    expect(res.status).toBe(201);
    const app0 = res.body.data;
    expect(app0.parseStatus).toBe('parsed');
    expect(app0.parsedSkills).toEqual(expect.arrayContaining(['javascript', 'react', 'node', 'docker']));
    expect(app0.parsedEmail).toBe('parsed@example.com');
    expect(app0.parsedPhone).toBeTruthy();
  });

  it('scores the match and explains it', async () => {
    const seeker = await createUser();
    const res = await applyToJob(seeker, job._id, { skills: ['javascript', 'react', 'node', 'mongodb'] });

    const a = res.body.data;
    // 4 of the job's 5 required skills.
    expect(a.matchScore).toBe(80);
    expect(a.matchedSkills).toEqual(expect.arrayContaining(['javascript', 'react', 'node', 'mongodb']));
    expect(a.missingSkills).toContain('aws');
  });

  it('ranks candidates by match score for the employer', async () => {
    const strong = await createUser({ name: 'Strong Fit' });
    const weak = await createUser({ name: 'Weak Fit' });

    await applyToJob(weak, job._id, { skills: ['php'] });
    await applyToJob(strong, job._id, { skills: ['javascript', 'react', 'node', 'mongodb', 'aws'] });

    const res = await employer.auth(request(app).get(`/api/jobs/${job._id}/applications`)).expect(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].matchScore).toBeGreaterThanOrEqual(res.body.data[1].matchScore);
    expect(res.body.data[0].applicant.name).toBe('Strong Fit');
  });

  it('still accepts the application when the résumé cannot be parsed', async () => {
    const seeker = await createUser();
    // A structurally valid but text-free PDF: magic bytes pass, extraction yields nothing.
    const emptyPdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.from('1 0 obj\n<< /Type /Catalog >>\nendobj\n'),
      Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n'),
    ]);

    const res = await seeker
      .auth(request(app).post(`/api/jobs/${job._id}/apply`))
      .attach('resume', emptyPdf, 'broken.pdf');

    // Losing a real application because a PDF was unusual would be worse than
    // missing metadata, so this must still succeed.
    expect(res.status).toBe(201);
    expect(['failed', 'unsupported', 'parsed']).toContain(res.body.data.parseStatus);
  });

  it('annotates the public board with match scores for a signed-in jobseeker', async () => {
    const seeker = await createUser();
    await seeker
      .auth(request(app).put('/api/auth/me'))
      .send({ skills: ['javascript', 'react', 'node', 'mongodb', 'aws'] })
      .expect(200);

    const res = await seeker.auth(request(app).get('/api/jobs')).expect(200);
    const listed = res.body.data.find((j) => String(j._id) === String(job._id));
    expect(listed.match.score).toBe(100);
  });

  it('shows no match data to anonymous visitors', async () => {
    const res = await request(app).get('/api/jobs').expect(200);
    expect(res.body.data[0].match).toBeUndefined();
  });

  it('scores 0 when a job lists no required skills', async () => {
    const noSkillJob = await createJob(employer, { title: 'No skills listed', skills: [] });
    const seeker = await createUser();
    const res = await applyToJob(seeker, noSkillJob._id);
    expect(res.body.data.matchScore).toBe(0);
  });
});

describe('Search and filtering', () => {
  let employer;
  let admin;

  beforeEach(async () => {
    employer = await createUser({ role: 'employer' });
    admin = await createAdmin();

    await createJob(employer, {
      title: 'React Frontend Developer', location: 'Bengaluru', type: 'full-time',
      skills: ['react', 'javascript'], salaryMin: 1000000, salaryMax: 1500000,
    }, { approve: true, admin });

    await createJob(employer, {
      title: 'Python Data Engineer', location: 'Pune', type: 'remote',
      skills: ['python', 'sql'], salaryMin: 2000000, salaryMax: 3000000,
    }, { approve: true, admin });
  });

  it('searches by keyword', async () => {
    const res = await request(app).get('/api/jobs?q=react').expect(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].title).toMatch(/React/i);
  });

  it('filters by location, type and skills', async () => {
    const byLocation = await request(app).get('/api/jobs?location=pune').expect(200);
    expect(byLocation.body.data).toHaveLength(1);

    const byType = await request(app).get('/api/jobs?type=remote').expect(200);
    expect(byType.body.data.every((j) => j.type === 'remote')).toBe(true);

    const bySkill = await request(app).get('/api/jobs?skills=python').expect(200);
    expect(bySkill.body.data).toHaveLength(1);
  });

  it('filters by minimum salary', async () => {
    const res = await request(app).get('/api/jobs?salaryMin=1800000').expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toMatch(/Python/);
  });

  it('paginates', async () => {
    const res = await request(app).get('/api/jobs?limit=1&page=1').expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.pagination.pages).toBeGreaterThanOrEqual(2);
  });

  it('rejects nonsense query parameters', async () => {
    await request(app).get('/api/jobs?type=telepathic').expect(400);
    await request(app).get('/api/jobs?limit=9999').expect(400);
  });
});

describe('Employer dashboard', () => {
  it('summarises jobs, applications and top candidates', async () => {
    const employer = await createUser({ role: 'employer' });
    const admin = await createAdmin();
    const job = await createJob(employer, { skills: ['javascript', 'react'] }, { approve: true, admin });

    const seeker = await createUser({ name: 'Great Candidate' });
    await applyToJob(seeker, job._id, { skills: ['javascript', 'react'] });

    const res = await employer.auth(request(app).get('/api/employer/stats')).expect(200);
    expect(res.body.data.jobs.approved).toBeGreaterThanOrEqual(1);
    expect(res.body.data.applications.applied).toBeGreaterThanOrEqual(1);
    expect(res.body.data.topCandidates[0].applicant.name).toBe('Great Candidate');
  });

  it('reports per-job application counts', async () => {
    const employer = await createUser({ role: 'employer' });
    const admin = await createAdmin();
    const job = await createJob(employer, {}, { approve: true, admin });
    const seeker = await createUser();
    await applyToJob(seeker, job._id);

    const res = await employer.auth(request(app).get('/api/jobs/mine')).expect(200);
    const mine = res.body.data.find((j) => String(j._id) === String(job._id));
    expect(mine.stats.total).toBe(1);
    expect(mine.stats.applied).toBe(1);
  });
});

describe('Misc', () => {
  it('exposes a health endpoint', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('returns JSON 404 for an unknown route', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.success).toBe(false);
  });
});
