'use strict';

const { app, request, createUser, createAdmin } = require('./helpers');
const { enableTestRateLimit } = require('../src/routes');
const { rateLimits } = require('../src/config/env');
const User = require('../src/models/User');

describe('Registration', () => {
  it('creates a jobseeker by default', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Riya Shah', email: 'riya@example.com', password: 'Password123' })
      .expect(201);

    expect(res.body.user.role).toBe('jobseeker');
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('creates an employer when a company is supplied', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Rohan Desai',
        email: 'rohan@example.com',
        password: 'Password123',
        role: 'employer',
        company: 'Nimbus Labs',
      })
      .expect(201);

    expect(res.body.user.role).toBe('employer');
    expect(res.body.user.company).toBe('Nimbus Labs');
  });

  it('requires a company name for employers', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'No Company', email: 'nc@example.com', password: 'Password123', role: 'employer' })
      .expect(400);

    expect(res.body.errors.some((e) => e.field === 'company')).toBe(true);
  });

  it('never returns or stores a plaintext password', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Secure User', email: 'secure@example.com', password: 'Password123' })
      .expect(201);

    const stored = await User.findOne({ email: 'secure@example.com' }).select('+password').lean();
    expect(stored.password).not.toBe('Password123');
    expect(stored.password).toMatch(/^\$2[aby]\$/);

    const me = await request(app)
      .post('/api/auth/login')
      .send({ email: 'secure@example.com', password: 'Password123' })
      .expect(200);
    expect(JSON.stringify(me.body)).not.toMatch(/\$2[aby]\$/);
  });

  it('rejects a duplicate email', async () => {
    const payload = { name: 'Dupe User', email: 'dupe@example.com', password: 'Password123' };
    await request(app).post('/api/auth/register').send(payload).expect(201);
    await request(app).post('/api/auth/register').send(payload).expect(409);
  });

  it('treats email as case-insensitive', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Case Test', email: 'Case@Example.COM', password: 'Password123' })
      .expect(201);

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'case@example.com', password: 'Password123' })
      .expect(200);
  });

  it.each([
    ['short password', { name: 'Val Test', email: 'v1@example.com', password: 'Pw1' }],
    ['no digit', { name: 'Val Test', email: 'v2@example.com', password: 'PasswordOnly' }],
    ['invalid email', { name: 'Val Test', email: 'not-an-email', password: 'Password123' }],
    ['single-char name', { name: 'A', email: 'v3@example.com', password: 'Password123' }],
    ['empty body', {}],
  ])('rejects %s', async (_label, payload) => {
    const res = await request(app).post('/api/auth/register').send(payload).expect(400);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });
});

describe('Login', () => {
  it('signs in with correct credentials', async () => {
    const u = await createUser({ email: 'login@example.com' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'Password123' })
      .expect(200);

    expect(res.body.user.id).toBe(u.user.id);
  });

  it('gives an identical error for a wrong password and an unknown email', async () => {
    await createUser({ email: 'known@example.com' });

    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: 'known@example.com', password: 'WrongPassword1' })
      .expect(401);

    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'WrongPassword1' })
      .expect(401);

    // Prevents user enumeration.
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it('resists NoSQL operator injection', async () => {
    await createUser({ email: 'victim@example.com' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } });

    expect([400, 401]).toContain(res.status);
    expect(res.body.token).toBeUndefined();
  });
});

describe('Session and profile', () => {
  it('returns the current user', async () => {
    const u = await createUser();
    const res = await u.auth(request(app).get('/api/auth/me')).expect(200);
    expect(res.body.user.id).toBe(u.user.id);
  });

  it.each([
    ['no header', undefined],
    ['malformed header', 'NotBearer xyz'],
    ['garbage token', 'Bearer not.a.real.token'],
  ])('rejects %s with 401', async (_label, header) => {
    const req = request(app).get('/api/auth/me');
    if (header) req.set('Authorization', header);
    await req.expect(401);
  });

  it('rejects a token whose account has been deleted', async () => {
    const u = await createUser();
    await User.deleteOne({ _id: u.user.id });
    await u.auth(request(app).get('/api/auth/me')).expect(401);
  });

  it('updates a jobseeker profile and skills', async () => {
    const seeker = await createUser();
    const res = await seeker
      .auth(request(app).put('/api/auth/me'))
      .send({ headline: 'Backend engineer', skills: ['Node', 'MongoDB'] })
      .expect(200);

    expect(res.body.user.headline).toBe('Backend engineer');
    // Skills are normalised to lowercase for matching.
    expect(res.body.user.skills).toEqual(['node', 'mongodb']);
  });

  it('does not let a jobseeker acquire a company profile', async () => {
    const seeker = await createUser();
    const res = await seeker.auth(request(app).put('/api/auth/me')).send({ company: 'Fake Corp' }).expect(200);
    expect(res.body.user.company).toBeUndefined();
  });

  it('lets an employer update their company details', async () => {
    const employer = await createUser({ role: 'employer' });
    const res = await employer
      .auth(request(app).put('/api/auth/me'))
      .send({ company: 'Updated Co' })
      .expect(200);
    expect(res.body.user.company).toBe('Updated Co');
  });
});

describe('SEC2-5 — Rate limiting', () => {
  beforeAll(() => enableTestRateLimit(true));
  afterAll(() => enableTestRateLimit(false));

  it('throttles repeated failed logins', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Target User', email: 'target@example.com', password: 'Password123' });

    const statuses = [];
    for (let i = 0; i < rateLimits.auth + 3; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'target@example.com', password: `WrongPassword${i}` });
      statuses.push(res.status);
    }

    expect(statuses).toContain(401);
    expect(statuses).toContain(429);
    expect(statuses.at(-1)).toBe(429);
  });

  it('advertises standard rate-limit headers', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'headers@example.com', password: 'whatever' });
    expect(res.headers).toHaveProperty('ratelimit-policy');
  });
});

describe('Admin provisioning', () => {
  it('creates admins only through the out-of-band path', async () => {
    const admin = await createAdmin({ email: 'oob@example.com' });
    expect(admin.user.role).toBe('admin');

    const stored = await User.findOne({ email: 'oob@example.com' }).lean();
    expect(stored.role).toBe('admin');
  });
});
