# Hirely — Job Portal System

A three-role job board: candidates browse and apply with a résumé, employers post roles and review applicants ranked by skill fit, and administrators moderate every posting before it goes live.

Built for the **CodTech 1-Month MERN Stack Internship — Project 6 (Job Portal System)**.

> **Why this rebuild exists.** An engineering audit of the first version classified it as an **MVP — "NO, not as-is"**, with a *Critical* privilege-escalation flaw: anyone could `POST /api/auth/register` with `{"role":"admin"}` and gain full moderation authority in a single request. Applicant résumés were also served from a public static mount with no authentication. This version fixes every finding and adds a regression test for each. See [AUDIT-RESPONSE.md](./AUDIT-RESPONSE.md).

![Job board with matching](./docs/screenshot-matching.png)

---

## Contents

- [Get started in two commands](./GET-STARTED.md)
- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Security model](#security-model)
- [Résumé parsing and matching](#résumé-parsing-and-matching)
- [Accessibility](#accessibility)
- [Docker](#docker)
- [Deployment](#deployment)
- [Project structure](#project-structure)

---

## Features

### Required by the brief

| Requirement | Where it lives |
|---|---|
| **Job listings and applications** | Public board with keyword/location/type/skill/salary filters; one-click apply with résumé upload |
| **Résumé parsing and job matching** | PDF and DOCX text extraction → skills, email, phone → 0–100 skill-overlap score — `services/resumeParser.js` |
| **Employer and candidate dashboards** | Employers manage postings and a ranked candidate pipeline; candidates track every application's status |
| **Admin panel for moderation** | Approve/reject queue with mandatory rejection reasons and platform statistics |

### Beyond the brief

- **Moderation that cannot be bypassed** — a material edit to an approved job sends it back for review, so an employer cannot get benign content approved and then rewrite it.
- **Candidate pipeline** — applied → shortlisted → hired/rejected, with optional feedback the candidate sees.
- **Explained match scores** — every score shows which skills matched and which are missing, rather than an unexplained number.
- **Duplicate-application prevention** at the database layer (compound unique index), with a friendly error rather than a raw driver failure.
- **Withdraw and reapply**, with the résumé file cleaned up from storage.
- **Cascade deletes** — removing a job removes its applications.

---

## Screenshots

| Employer dashboard | Ranked candidates |
|---|---|
| ![Employer](./docs/screenshot-employer.png) | ![Candidates](./docs/screenshot-candidates.png) |

| Admin moderation | Job detail |
|---|---|
| ![Admin](./docs/screenshot-admin.png) | ![Job detail](./docs/screenshot-job-detail.png) |

---

## Tech stack

**Backend** — Node 20, Express 4, MongoDB + Mongoose 8, JWT, bcrypt, Zod, Multer 2, pdf.js, Mammoth, Helmet, express-rate-limit, express-mongo-sanitize
**Frontend** — React 18, Vite 5, React Router 6, Tailwind CSS 3, Recharts, Axios
**Testing** — Jest, Supertest, mongodb-memory-server (102 tests)
**DevOps** — Docker, docker-compose, GitHub Actions

---

## Quick start

**Prerequisite:** Node 18+. A database is optional — see the note below.

```bash
npm run setup   # installs both apps
npm run dev     # starts the API and the web client together
```

Open <http://localhost:5174> and sign in with `jobseeker@demo.dev` / `Password123`.

> **No MongoDB installed?** The app starts a temporary in-memory database and seeds demo data automatically, so it runs with zero configuration. That data is wiped on restart — set `MONGO_URI` in `server/.env` to persist it.

See **[GET-STARTED.md](./GET-STARTED.md)** for a guided walkthrough.

<details>
<summary><strong>Running each app separately</strong></summary>

```bash
cd server && npm install && cp .env.example .env
npm run seed && npm run dev     # http://localhost:5001

cd ../client && npm install
npm run dev                     # http://localhost:5174
```

Vite proxies `/api` to port 5001 in development, so no client `.env` is needed locally.

</details>

### Demo accounts

All use the password `Password123`.

| Email | Role |
|---|---|
| `jobseeker@demo.dev` | Vikram — full-stack candidate, 2 applications |
| `sara@demo.dev` | Sara — data engineer, 2 applications |
| `employer@demo.dev` | Rohan at Nimbus Labs — 3 postings |
| `anita@demo.dev` | Anita at Kettle & Co — 4 postings |
| `admin@demo.dev` | Priya — moderator |

---

## Environment variables

`server/.env`

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | |
| `PORT` | no | `5001` | |
| `MONGO_URI` | **yes in prod** | in-memory fallback in dev | Local URI or Atlas connection string |
| `JWT_SECRET` | **yes in prod** | generated in dev | Must be ≥ 32 chars. Refuses to boot on a placeholder in production |
| `JWT_EXPIRES_IN` | no | `2h` | |
| `CORS_ORIGINS` | **yes in prod** | dev Vite origins | Comma-separated allowlist. **No wildcard fallback** |
| `STORAGE_DRIVER` | no | `local` | `local` or `s3`. See [résumé storage](#résumé-storage) |
| `UPLOAD_DIR` | no | `server/uploads` | Only used by the local driver |
| `MAX_RESUME_BYTES` | no | `5242880` | 5 MB |
| `AUTH_RATE_LIMIT_MAX` | no | `10` | Failed auth attempts per 15 min |
| `API_RATE_LIMIT_MAX` | no | `300` | Requests per 15 min |
| `UPLOAD_RATE_LIMIT_MAX` | no | `20` | Uploads per hour |

Configuration is validated at boot in `server/src/config/env.js`; a misconfigured production deploy fails fast rather than silently running wide open.

---

## Testing

```bash
cd server
npm test              # 102 tests
npm run test:coverage
```

No database setup required — the suite spins up an in-memory MongoDB.

```
tests/
├── authorization.test.js   44 tests — every Critical/High audit finding
├── workflow.test.js        33 tests — moderation, applications, parsing, matching, search
└── auth.test.js            25 tests — registration, login, roles, rate limiting
```

Each Critical finding has a test that encodes the **actual exploit**:

```js
it.each([
  ['admin', 'admin'],
  ['ADMIN uppercase', 'ADMIN'],
  ['object payload', { $ne: 'jobseeker' }],
])('never grants admin for role=%s', async (_label, role) => {
  const res = await request(app).post('/api/auth/register').send({ …, role });
  if (res.status === 201) expect(res.body.user.role).not.toBe('admin');
});
```

---

## API reference

Base URL `/api`. Routes marked 🔒 require `Authorization: Bearer <token>`.

### Auth

| Method | Endpoint | Access |
|---|---|---|
| `POST` | `/auth/register` | Public — **`jobseeker` or `employer` only** |
| `POST` | `/auth/login` | Public |
| `GET` `PUT` | `/auth/me` | 🔒 Any signed-in user |

### Jobs

| Method | Endpoint | Access |
|---|---|---|
| `GET` | `/jobs` | Public — approved and open only. Signed-in jobseekers also get match scores |
| `GET` | `/jobs/:id` | Public if approved; otherwise **owner or admin only** |
| `POST` | `/jobs` | 🔒 Employer — created as `pending` |
| `GET` | `/jobs/mine` | 🔒 Employer — own postings at every status |
| `PUT` | `/jobs/:id` | 🔒 Employer, **owner only** |
| `DELETE` | `/jobs/:id` | 🔒 Owner or admin — cascades to applications |

### Applications

| Method | Endpoint | Access |
|---|---|---|
| `POST` | `/jobs/:id/apply` | 🔒 Jobseeker — multipart with a `resume` file |
| `GET` | `/jobs/:id/applications` | 🔒 Employer, **owner of the job only** |
| `GET` | `/applications/mine` | 🔒 Jobseeker |
| `GET` | `/applications/:id` | 🔒 Applicant or hiring employer |
| `GET` | `/applications/:id/resume` | 🔒 **Applicant or hiring employer only** — not admins |
| `PUT` | `/applications/:id/status` | 🔒 Hiring employer only |
| `DELETE` | `/applications/:id` | 🔒 Applicant only (withdraw) |

### Admin

| Method | Endpoint | Access |
|---|---|---|
| `GET` | `/admin/jobs` | 🔒 Admin — moderation queue |
| `PUT` | `/admin/jobs/:id/status` | 🔒 Admin — approve/reject |
| `GET` | `/admin/stats` | 🔒 Admin |
| `GET` | `/employer/stats` | 🔒 Employer |

**Response shape.** Success: `{ success: true, data: … }`. Failure: `{ success: false, message: "…", errors?: [{ field, message }] }`.

---

## Data model

```
User(role) ──posts──► Job(status) ──receives──► Application
    │                    ▲                          │
    └────applies─────────┴──────────────────────────┘
```

| Collection | Key fields | Indexes |
|---|---|---|
| `users` | `name`, `email` (unique), `password` (bcrypt, `select:false`), `role`, `company`, `headline`, `skills[]` | `email`, `role` |
| `jobs` | `title`, `description`, `company`, `location`, `type`, `experienceLevel`, `salaryMin/Max`, `skills[]`, `postedBy`, `status`, `moderatedBy`, `rejectionReason` | `{status, closed, createdAt}`, `{postedBy, createdAt}`, `skills`, full-text |
| `applications` | `job`, `applicant`, `coverLetter`, `resumeKey`, `parsedSkills[]`, `matchScore`, `matchedSkills[]`, `missingSkills[]`, `status` | **`{job, applicant}` unique**, `{job, matchScore}`, `{applicant, createdAt}` |

---

## Security model

**Authentication** proves who you are. **Authorization** — a separate layer — decides what you may touch.

```js
router.put('/applications/:id/status',
  auth,                              // 1. valid token?
  requireRole('employer'),           // 2. right role?
  loadApplicationForEmployer,        // 3. do you own the parent job?
  validate({ body: statusSchema }),  // 4. strip every field not whitelisted
  applicationController.updateStatus // 5. only now does the handler run
);
```

Key controls:

- **Admins cannot self-register.** The Zod schema permits only `jobseeker`/`employer`, and the controller re-checks against an allowlist — two independent guards. Admins are provisioned with `npm run create-admin`, which needs shell access.
- **Roles are read from the database on every request**, never trusted from the token, so demoting an admin takes effect immediately rather than when their token expires.
- **404 instead of 403** for non-owners, so job and application IDs cannot be enumerated.
- **Résumés are never public.** No `express.static` mount exists. Downloads go through an ownership-checked route, storage keys are 32 bytes of CSPRNG output, and responses carry `Content-Disposition: attachment` plus `nosniff`.
- **File validation is content-based** — extension, MIME type *and* magic bytes. A renamed script is rejected.
- **Zod whitelists** on every mutating route: `role`, `status`, `postedBy` and `applicationCount` are not client-settable.
- **bcrypt cost 12**, uniform login errors to prevent user enumeration.
- **Rate limiting** — 10 failed auth attempts / 15 min, 20 uploads / hour, 300 API requests / 15 min.
- **Helmet + CSP**, `express-mongo-sanitize`, 100 kb JSON cap.
- **CORS allowlist** with no wildcard fallback; a disallowed origin gets a clear `403`.
- **Global async error handling** — a malformed ObjectId returns `400`, it does not crash the process.

### Résumé storage

`services/storage.js` is a driver interface. `local` (default) writes to `server/uploads` with mode `0600`, which is fine for development and Docker with a volume. **Local disk does not survive a redeploy on Render/Railway/Fly free tiers** — the audit flagged this as real data-loss risk (DEVOPS2-1), so production with `STORAGE_DRIVER=local` prints a loud boot warning. Set `STORAGE_DRIVER=s3` and implement the driver's five methods to move to object storage; nothing else changes.

### Known trade-off: token storage

The JWT lives in `localStorage`, so an XSS bug anywhere could read it. This was a deliberate choice for internship scope, with compensating controls: a strict CSP, React's default output escaping, and a 2-hour token lifetime. **For production, move to an httpOnly `SameSite=Strict` cookie with CSRF protection.**

---

## Résumé parsing and matching

1. **Upload** — held in memory, never written to disk until validated.
2. **Verify** — extension + MIME + magic bytes (`%PDF`, `PK\x03\x04`, OLE2).
3. **Extract** — pdf.js for PDF, Mammoth for DOCX, capped at 15 pages / 200k characters.
4. **Structure** — skills matched against a ~110-term dictionary using whole-token regexes (so "react" never matches "reactor"), plus email and phone.
5. **Score** — `matched ÷ required × 100`, stored with the matched and missing lists so the UI can explain the number.

Parsing is **best-effort by design**: a CV that cannot be read still produces a valid application with `parseStatus: 'failed'`, and the employer can download it manually. Losing a real candidate because a PDF was unusual would be far worse than missing metadata.

> **Implementation note.** We call pdf.js directly rather than through the `pdf-parse` wrapper. That wrapper has a debug branch that reads a hard-coded test file when `module.parent` is falsy, which throws `bad XRef entry` on perfectly valid PDFs depending on how the module is loaded. The engine underneath is sound.

---

## Accessibility

- **Real `<label>` elements** on every input (audit A11Y2-1), with `aria-describedby` for hints and errors.
- **Match scores have text equivalents** — a coloured percentage alone is not perceivable, so each carries a screen-reader-only "N percent skill match".
- **Charts have text equivalents** in the admin dashboard.
- **Focus management** — visible focus rings, a skip link, focus trapped in dialogs and restored on close, `Escape` to dismiss.
- **Live regions** announce toast notifications.
- **`prefers-reduced-motion`** respected.
- All interactions are standard, natively keyboard-operable HTML.

---

## Docker

```bash
docker compose up --build
# client → http://localhost:8081
# api    → http://localhost:5001/api/health
docker compose exec api npm run create-admin
```

MongoDB with a persistent volume, the API as a non-root user with a health check, and an nginx-served production build.

---

## Deployment

**API — Render / Railway**
Root directory `server`, build `npm ci`, start `npm start`. Set `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS`, `NODE_ENV=production`, and **`STORAGE_DRIVER=s3`** (see the storage note above). Create the first admin with a one-off shell command.

**Client — Vercel / Netlify**
Root directory `client`, build `npm run build`, output `dist`. Set `VITE_API_URL`. Add an SPA rewrite of `/*` → `/index.html`.

**Database — MongoDB Atlas** — free M0 cluster, add a user, allowlist your host, copy the string into `MONGO_URI`.

---

## Project structure

```
project-2-job-portal-system/
├── server/
│   ├── src/
│   │   ├── config/          env validation (fail-fast), db connection
│   │   ├── models/          User, Job, Application + cascade hooks
│   │   ├── middleware/      auth, authorize, upload, validate, errorHandler
│   │   ├── controllers/     auth, job, application
│   │   ├── routes/          route table with per-route auth + validation
│   │   ├── services/        resumeParser (pdf.js + mammoth), storage (driver)
│   │   ├── validators/      Zod schemas (field whitelists)
│   │   ├── scripts/         seed.js, createAdmin.js
│   │   ├── app.js           express app — note: NO static uploads mount
│   │   └── server.js        entrypoint, graceful shutdown
│   ├── tests/               102 tests
│   └── Dockerfile
├── client/
│   ├── src/
│   │   ├── api/             axios instance, authenticated résumé download
│   │   ├── context/         AuthContext, ToastContext
│   │   ├── components/      ui, icons
│   │   ├── pages/           Login, Register, JobBoard, JobDetail,
│   │   │                    MyApplications, EmployerDashboard, Candidates,
│   │   │                    AdminDashboard, Profile
│   │   └── App.jsx          role-aware routing
│   └── Dockerfile + nginx.conf
├── .github/workflows/ci.yml
├── docker-compose.yml
├── AUDIT-RESPONSE.md
└── README.md
```

---

## Licence

MIT — built as an internship submission for CodTech IT Solutions.
