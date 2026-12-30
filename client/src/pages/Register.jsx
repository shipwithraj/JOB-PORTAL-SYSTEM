import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';
import { Field, Spinner } from '../components/ui';
import { BriefcaseIcon, SearchIcon } from '../components/icons';
import { homeFor } from './Login';

function passwordIssues(pw) {
  const issues = [];
  if (pw.length < 8) issues.push('at least 8 characters');
  if (!/[a-zA-Z]/.test(pw)) issues.push('a letter');
  if (!/[0-9]/.test(pw)) issues.push('a number');
  return issues;
}

export default function Register() {
  const { register, user } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState('jobseeker');
  const [form, setForm] = useState({ name: '', email: '', password: '', company: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const issues = passwordIssues(form.password);
  const pwError = touched && form.password && issues.length ? `Needs ${issues.join(', ')}.` : '';

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (issues.length) { setTouched(true); return; }

    setBusy(true);
    try {
      const created = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role,
        ...(role === 'employer' ? { company: form.company.trim() } : {}),
      });
      navigate(homeFor(created.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not create your account.'));
    } finally {
      setBusy(false);
    }
  }

  const ROLES = [
    { id: 'jobseeker', label: 'I am looking for work', icon: SearchIcon },
    { id: 'employer', label: 'I am hiring', icon: BriefcaseIcon },
  ];

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel — hidden on small screens, this is the structural signature
          of the auth flow: a dark mesh panel instead of a centered card. */}
      <div className="relative hidden overflow-hidden bg-ink-950 p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 bg-mesh" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-20 bottom-0 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" aria-hidden="true" />
        <Link to="/jobs" className="relative flex items-center gap-2 font-display text-lg font-semibold text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-800 shadow-pop">
            <BriefcaseIcon className="h-4 w-4" />
          </span>
          Hirely
        </Link>
        <div className="relative max-w-sm">
          <p className="font-display text-3xl font-medium leading-snug text-white">
            "Build a profile once, and let the right roles find you."
          </p>
          <p className="mt-4 text-sm text-white/50">Résumé parsing, skill matching and moderation — built for hiring in India.</p>
        </div>
        <div className="relative h-4" />
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-ink-100 px-4 py-10">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-6 text-center lg:hidden">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-pop">
              <BriefcaseIcon className="h-5 w-5" />
            </div>
          </div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Create your account</h1>
          <p className="mt-1 text-sm text-ink-500">Free, and takes about ten seconds.</p>

          <form onSubmit={onSubmit} className="card mt-6 space-y-4 p-6" noValidate>
          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {error}
            </p>
          )}

          <fieldset>
            <legend className="label">I want to…</legend>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map((r) => {
                const Icon = r.icon;
                const active = role === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border px-3 py-3 text-xs font-medium transition ${
                      active ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-300 bg-white text-ink-600 hover:bg-ink-50'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {r.label}
                  </button>
                );
              })}
            </div>
            {/*
              Note: there is no "admin" option here, and adding one to the payload
              by hand does nothing — the server restricts self-registration to
              these two roles (audit finding SEC2-1).
            */}
          </fieldset>

          <Field id="name" label="Full name" required>
            <input
              id="name" autoComplete="name" required minLength={2} className="input"
              value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>

          {role === 'employer' && (
            <Field id="company" label="Company name" required>
              <input
                id="company" required className="input" value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
              />
            </Field>
          )}

          <Field id="email" label="Email address" required>
            <input
              id="email" type="email" autoComplete="email" required className="input"
              value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>

          <Field
            id="password" label="Password" required error={pwError}
            hint="At least 8 characters, including a letter and a number."
          >
            <input
              id="password" type="password" autoComplete="new-password" required
              aria-describedby={pwError ? 'password-error' : 'password-hint'}
              aria-invalid={Boolean(pwError)}
              className="input" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              onBlur={() => setTouched(true)}
            />
          </Field>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? (<><Spinner className="h-4 w-4" /> Creating account…</>) : 'Create account'}
          </button>

          <p className="text-center text-sm text-ink-500">
            Already registered? <Link to="/login" className="font-medium text-brand-600 hover:underline">Sign in</Link>
          </p>
        </form>
        </div>
      </div>
    </div>
  );
}
