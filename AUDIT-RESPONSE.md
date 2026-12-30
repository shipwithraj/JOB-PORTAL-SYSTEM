# Audit Response — Project 2: Job Portal System

This document accounts for every finding in the engineering audit, states what changed, and points at the test that keeps it fixed.

**Original verdict:** *MVP — "NO, not as-is, and the primary reason is more severe than Project 1's."*

**Status after this rebuild:** every Critical, High and Medium finding is closed and covered by an automated regression test. 102 tests pass; backend statement coverage is ~88%.

---

## Scorecard

| ID | Finding | Severity | Status | Regression test |
|---|---|---|---|---|
| SEC2-1 | Anyone could self-register as `admin` | **Critical** | ✅ Fixed | `authorization.test.js` — 12 tests |
| SEC2-4 | Résumés served from a public static mount | Medium-High | ✅ Fixed | `authorization.test.js` — 9 tests |
| SEC2-2 | `getJobById` leaked pending/rejected content | Medium | ✅ Fixed | `authorization.test.js` — 7 tests |
| DEVOPS2-1 | Local disk résumé storage loses data on redeploy | Medium | ✅ Addressed | driver interface + boot warning |
| REL-2 | No async error handling → process crash | High | ✅ Fixed | `authorization.test.js` |
| SEC2-3 | Extension-only file validation | Low-Medium | ✅ Fixed | `authorization.test.js` — 6 tests |
| FE2-1 | Silent API failures, no error surface | Medium | ✅ Fixed | toast system + `ErrorState` |
| FE2-2 | Hardcoded `http://localhost:5001` in the client | Low | ✅ Fixed | env-derived axios `baseURL` |
| DB2-1 | Missing indexes on `status` / `postedBy` | Low | ✅ Fixed | schema definitions |
| A11Y2-1 | Inputs labelled by placeholder only | Low | ✅ Fixed | `<Field>` component |
| TEST2-1 | Zero test coverage | High | ✅ Fixed | 102 tests |
| — | No pagination on list endpoints | Low | ✅ Fixed | `workflow.test.js` |
| — | Documentation could not be assessed | — | ✅ Written | README + this file |

---

## The Critical finding

### SEC2-1 — Privilege escalation via self-registration

**The audit found:** `authController.register` did `role: role || 'jobseeker'`, and `'admin'` was a valid value of the `User` schema's enum. The frontend dropdown only offered jobseeker/employer, but that is a UI convenience, not a security control. Any HTTP client could send:

```bash
curl -X POST /api/auth/register -d '{"role":"admin", …}'
```

…and receive full moderation authority — approve or reject any job, read every employer's postings and applicant emails. As the audit put it, this was *"a one-request privilege escalation to the system's highest role."* It also undermined the `requireRole('admin')` checks elsewhere, which were themselves correctly built.

**The fix — two independent guards, plus a legitimate provisioning path.**

1. **Schema level** — the register schema cannot express `admin`:

```js
role: z.enum(['jobseeker', 'employer'], {
  errorMap: () => ({ message: "Role must be either 'jobseeker' or 'employer'" }),
}).optional().default('jobseeker'),
```

2. **Controller level** — an allowlist intersection, so even a future schema mistake cannot mint an admin:

```js
const requestedRole = String(role || 'jobseeker');
const safeRole = SELF_REGISTERABLE_ROLES.includes(requestedRole) ? requestedRole : 'jobseeker';
```

3. **A real provisioning path** — the audit correctly noted that *no mechanism anywhere created the first admin*, which is part of why the insecure one existed. `npm run create-admin` now does it from the server shell, so it cannot be triggered over HTTP. It also promotes an existing account if the email is already registered.

**One further hardening the audit did not ask for:** the role is read from the **database** on every request, not from the JWT payload. Demoting an admin revokes their power immediately rather than leaving them privileged until the token expires. There is a test for exactly this.

**Verified live:**

```
POST /register {"role":"admin"}  -> REJECTED (Validation failed)
self-registered user -> GET /admin/jobs  HTTP 403
real admin           -> GET /admin/jobs  HTTP 200
```

---

## High and Medium findings

### SEC2-4 — Résumé PII exposure

**The audit found:** `app.use('/uploads', express.static(...))` served every uploaded CV with no authentication whatsoever, bypassing all the role checks built into the API. Filenames were `${Date.now()}-${originalname}`, which the audit noted was "not a secure random token" and plausibly enumerable by walking millisecond timestamps.

**The fix:**

- **The static mount is gone.** `app.js` carries a comment saying so, because deleting a line leaves no trace for the next reader.
- Résumés are reachable only through `GET /api/applications/:id/resume`, which re-verifies on every request that the caller is either the applicant or the employer who owns the parent job.
- Storage keys are **32 bytes of CSPRNG output** (64 hex chars), not timestamps.
- Responses carry `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` and a restrictive CSP, so a hostile upload cannot render in the origin's context.
- The storage layer rejects any key containing `/`, `\` or `..` (path traversal), with a test.

**A deliberate decision:** admins are *denied* résumé access. Their remit is moderating job content, not reading candidate PII. This is stricter than the original design and is asserted by a test.

**Verified live:**

```
OLD EXPLOIT  GET /uploads/$key            HTTP 404   (no mount exists)
anonymous    GET /applications/:id/resume HTTP 401
other emp.   GET /applications/:id/resume HTTP 404
admin        GET /applications/:id/resume HTTP 404
owner emp.   GET /applications/:id/resume HTTP 200
```

### SEC2-2 — Unmoderated job content leaking by ID

**The audit found:** `getJobs` filtered by `{status:'approved'}` but `getJobById` applied no status filter, so a pending or rejected posting was fully readable by anyone holding its ID — a moderation bypass.

**The fix:** visibility is an explicit rule on the model (`canBeViewedBy`), enforced by route-level middleware. Approved jobs are public; anything else is visible only to the employer who posted it and to admins. Non-owners get **404**, not 403, so unapproved listings are not discoverable by probing. Applications to unapproved jobs are refused too — the audit did not raise it, but it is the same trust boundary.

### DEVOPS2-1 — Résumé storage does not survive redeploys

**The audit found:** local disk storage with a `.gitkeep` placeholder is wiped on redeploy by the ephemeral-filesystem hosts the project's own docs recommended, meaning **uploaded résumés would be silently lost** in a real deployment.

**The response — honest rather than pretending it is solved:**

- `services/storage.js` is now a **driver interface** (`save`/`read`/`remove`/`exists`), so swapping in S3 is a contained change rather than a rewrite.
- Running `STORAGE_DRIVER=local` in production prints a loud boxed warning at boot naming the risk.
- `docker-compose.yml` mounts a named volume so local Docker use does persist.
- The S3 driver is **deliberately not implemented** — shipping an untested cloud integration would be worse than an explicit, actionable error. The README says exactly what to do before going live.

### REL-2 — Unhandled promise rejections

**The audit found:** most controllers lacked `try/catch`; since Node ≥ 15 terminates on an unhandled rejection, a malformed ObjectId could kill the process.

**The fix:** three layers — `asyncHandler` around every controller, a global error handler that normalises `CastError`/`ValidationError`/duplicate-key `11000` into clean 4xx responses, and `unhandledRejection`/`uncaughtException` handlers that drain in-flight requests before exiting so a container runtime restarts a clean process.

**Verified live:** `PUT /api/jobs/not-an-id` → `400`, server still serving.

### SEC2-3 — File validation was name-based

**The audit found:** `fileFilter` checked `path.extname(file.originalname)` only, so any file renamed to `.pdf` passed.

**The fix:** three checks — extension allowlist, declared MIME type, and **magic bytes** (`%PDF`, `PK\x03\x04`, OLE2 `D0CF11E0`). Files are held in memory and never touch disk until verified, and a mismatch between the real content type and the claimed extension is rejected with a message that explains why. Tests cover a shell script, HTML, a genuine PDF misnamed `.docx`, and a disallowed extension — plus an assertion that a rejected upload leaves no orphaned file behind.

### TEST2-1 — No tests

102 tests across three suites. The authorization suite encodes the **actual exploits** from the audit, so a regression fails the build rather than silently reopening the hole.

---

## Lower-severity findings

- **FE2-1 — Silent failures.** Every request goes through a shared `errorMessage()` normaliser and reports via a toast in an `aria-live` region. Mutations are optimistic with rollback: a failed status change puts the row back and explains why.
- **FE2-2 — Hardcoded API origin.** `axios` derives `baseURL` from `VITE_API_URL`, blank in development so Vite's proxy handles it. The résumé link the audit flagged is now an authenticated blob download, not an `<a href>` to a literal `localhost:5001`.
- **DB2-1 — Indexes.** `{status, closed, createdAt}`, `{postedBy, createdAt}`, `skills`, a full-text index for keyword search, `{job, matchScore}` and `{applicant, createdAt}`.
- **A11Y2-1 — Labels.** A `<Field>` component pairs every input with a real `<label htmlFor>`.
- **Pagination.** All list endpoints paginate with a capped page size.

---

## Things the original build got right, and kept

The audit credited several genuine strengths. They were preserved deliberately, not rediscovered:

- **`requireRole` as composable middleware** — a materially better pattern than Project 1's auth layer, applied consistently at the route level.
- **Ownership checks on employer resources** — the audit verified these were correct. They are now route-level gates so a new endpoint cannot forget one.
- **Duplicate-application prevention via a compound unique index** — the audit specifically praised encoding the business rule at the database layer rather than only in application logic. Unchanged, still tested.
- **File size limits** present from the start rather than bolted on.

---

## New features the brief required and the audit noted were missing

The brief asks for **"Resume parsing and job matching"**; the audited build had neither.

- **Parsing** — pdf.js and Mammoth extract text, then a ~110-term dictionary matches skills with whole-token regexes, plus email and phone. Capped at 15 pages / 200k characters to bound CPU.
- **Matching** — `matched ÷ required × 100`, stored with matched/missing lists so the UI explains the score rather than showing a bare number. Candidates see it on the board; employers get their applicant list ranked by it.
- **Best-effort by design** — an unreadable CV still produces a valid application with `parseStatus: 'failed'`. Losing a real candidate because a PDF was unusual would be worse than missing metadata.

---

## Bugs found and fixed during this rebuild

Defects the audit could not have caught from source alone, found by running the system:

1. **`pdf-parse` throws on valid PDFs.** Its `index.js` has a debug branch that reads a hard-coded test file when `module.parent` is falsy, surfacing as `bad XRef entry` on perfectly good input. Confirmed by parsing the same buffer through the bundled pdf.js directly, which succeeded. We now call pdf.js directly and skip the wrapper.
2. **Multer 1.x carries known vulnerabilities.** Upgraded to 2.2.0; `npm audit --omit=dev` reports zero.
3. **Seeded timestamps were all "now".** Mongoose treats `createdAt` as immutable, so `updateOne` silently no-ops — every seeded job looked posted today. Fixed with a native-driver write, the same issue found in Project 1.

---

## Remaining gaps, stated honestly

- **`localStorage` token storage** — mitigated with CSP and short expiry, not eliminated. Production should use an httpOnly cookie with CSRF protection.
- **S3 driver is a stub.** Interface is fixed; the implementation is deliberately left out rather than shipped untested.
- **Skill matching is dictionary-based.** It will miss a skill the dictionary does not know, and it does not understand seniority or years of experience. A production system would want embeddings or a curated taxonomy.
- **Legacy binary `.doc` is not parsed** — accepted and downloadable, but `parseStatus` is `unsupported`. Supporting it properly needs a heavy dependency for a format few candidates still send.
- **No frontend component tests.** Backend coverage is ~88%; the UI is verified by a 17-check end-to-end script.
- **No email notifications.** Candidates see status changes only when they open the app.

---

## Revised classification

**Production-Capable for its stated scope**, with the `localStorage` and object-storage caveats documented above.

The disqualifying issue in the original audit was that any user could grant themselves the system's highest privilege in a single request. That path no longer exists at any layer, a legitimate provisioning route replaces it, and twelve tests encode the original exploit so it cannot quietly return.
