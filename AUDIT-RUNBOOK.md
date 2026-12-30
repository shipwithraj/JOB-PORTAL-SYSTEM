# Hirely Job Portal Audit Report

I audited the extracted project and applied a small cleanup pass.

## What I found and fixed

### 1) `client/src/pages/JobDetail.jsx`
- `fileRef` was declared but not used beyond the input ref.
- I wired it into a `closeApply()` helper so the file picker is cleared when:
  - the modal is closed,
  - the user cancels,
  - an application succeeds,
  - an invalid file is selected.

### 2) `client/src/pages/Profile.jsx`
- Removed an unused `Chip` import.

## What I verified statically

- Server-side `.js` files pass `node --check`.
- Relative imports resolve cleanly.
- No obvious broken route/file references were found in the source tree.

## How to run locally

### One-time setup
```bash
npm run setup
```

### Start the app
```bash
npm run dev
```

Then open:

```bash
http://localhost:5174
```

### Demo login
- `jobseeker@demo.dev`
- `employer@demo.dev`
- `admin@demo.dev`

Password for all demo accounts:
```text
Password123
```

## If you want persistent data
Create `server/.env` with:

```env
MONGO_URI=mongodb://127.0.0.1:27017/job_portal
JWT_SECRET=your-long-random-secret
```

Then run:

```bash
npm run seed
```

## Admin creation
If you are using a real database, you can provision an admin with:

```bash
npm run create-admin
```

