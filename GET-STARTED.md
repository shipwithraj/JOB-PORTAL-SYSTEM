# Get Started

Two commands. No database to install, no config to write.

---

## Requirements

**Node.js 18 or newer** — that is the only prerequisite.
Check with `node -v`. If you need it: <https://nodejs.org> (pick the LTS build).

---

## Run it

Open a terminal in this folder and run:

```bash
npm run setup
npm run dev
```

Then open **<http://localhost:5174>**

Sign in with any of these — password `Password123`:

| Email | Role | What you'll see |
|---|---|---|
| `jobseeker@demo.dev` | Jobseeker | Job board with match scores, apply flow, application tracker |
| `employer@demo.dev` | Employer | Post jobs, review candidates ranked by skill fit |
| `admin@demo.dev` | Admin | Moderation queue with 1 job awaiting review |

`npm run setup` takes a couple of minutes the first time. `npm run dev` starts the API and web client together — press `Ctrl+C` to stop both.

---

## What happens on first run

You do **not** need MongoDB installed. If the app cannot find a database it starts a temporary in-memory one and loads demo data automatically:

- 6 users, 7 jobs (5 approved, 1 pending, 1 rejected), 6 applications with real parseable PDF résumés

> ⚠️ **In-memory data is wiped when you stop the server.** Fine for trying the app out. To keep your data, see [Using a real database](#using-a-real-database).

---

## Try these five things

**1. See résumé parsing and job matching work** *(the brief's advanced add-ons)*
Log in as `jobseeker@demo.dev` and open the job board. Every listing shows a match percentage, sorted best-first (100% → 86% → 33% → 17% → 0%). Matched skills are green, missing ones are flagged. That score comes from reading the actual PDF you upload.

**2. Watch the moderation workflow end to end**
Log in as `admin@demo.dev`. One job is awaiting review. Approve it, then open the public board — it is now live. Reject one instead and the employer sees your reason on their dashboard.

**3. Confirm the Critical security fix** *(audit SEC2-1)*
The old build let anyone become an admin with one API call. Try it:

```bash
curl -X POST http://localhost:5001/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Attacker","email":"attacker@x.com","password":"Password123","role":"admin"}'
```

You get `Validation failed`. Drop the `role` field and you get a **jobseeker** — never an admin. Admins can only be created from the server with `npm run create-admin`.

**4. Confirm résumés are no longer public** *(audit SEC2-4)*
Previously `/uploads/<filename>` served any candidate's CV with no login, and filenames were guessable timestamps. Now:
- `GET /uploads/anything` → **404** (no static mount exists)
- `GET /api/applications/:id/resume` → **401** anonymous, **404** for an unrelated employer, **200** only for the hiring employer or the applicant
- Storage keys are 64 random hex characters, not `1699887766-resume.pdf`

**5. Confirm employers cannot see each other's data**
Log in as `employer@demo.dev` (Nimbus Labs). You see 3 postings. Anita's Kettle & Co jobs are invisible, and her candidates are unreachable even by direct URL.

---

## Using a real database

Only needed if you want your data to survive a restart.

**Option A — MongoDB with Docker** (quickest)

```bash
docker run -d -p 27017:27017 --name mongo mongo:7
```

**Option B — MongoDB Atlas** (free, cloud-hosted)
Create a free M0 cluster at <https://www.mongodb.com/atlas> and copy the connection string.

**Option C — Install locally**
<https://www.mongodb.com/docs/manual/installation/>

Then create `server/.env`:

```env
MONGO_URI=mongodb://127.0.0.1:27017/job_portal
JWT_SECRET=paste-a-long-random-string-here
```

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Load the demo data:

```bash
npm run seed
```

---

## Creating an administrator

Admins **cannot** be created through sign-up — that was the audit's Critical finding. Use the offline script, which requires shell access to the server:

```bash
npm run create-admin
```

It prompts for a name, email and password. Non-interactive form:

```bash
npm run create-admin -- --email=you@example.com --name="Your Name" --password=Secret123
```

Running it against an existing account promotes that account to admin.

---

## All commands

| Command | What it does |
|---|---|
| `npm run setup` | Install dependencies for both apps |
| `npm run dev` | Start the API and web client together |
| `npm test` | Run the 102 backend tests |
| `npm run seed` | Reload demo data |
| `npm run create-admin` | Provision an administrator |
| `npm run build` | Build the client for production |
| `npm run server` / `npm run client` | Start just one side |

---

## Run with Docker instead

```bash
docker compose up --build
```

Then open <http://localhost:8081>. Create an admin with:

```bash
docker compose exec api npm run create-admin
```

---

## Troubleshooting

**"Dependencies are not installed yet"** — run `npm run setup` first.

**Port 5001 or 5174 already in use** — the launcher shifts to the next free port and prints the URL to open.

**"The in-memory fallback could not start"** — usually a full disk or an unwritable temp directory. Free some space, or start a real MongoDB using one of the options above.

**Sessions drop when the server restarts** — expected without a `JWT_SECRET`; a new one is generated each boot. Set `JWT_SECRET` in `server/.env`.

**Résumé upload rejected** — the server checks file *contents*, not just the extension. Renaming a `.txt` to `.pdf` is refused by design.

---

## Where to read next

- **[README.md](./README.md)** — architecture, API reference, data model, deployment
- **[AUDIT-RESPONSE.md](./AUDIT-RESPONSE.md)** — every audit finding, what changed, and the test that keeps it fixed
