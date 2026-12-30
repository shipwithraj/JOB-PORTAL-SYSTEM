import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';
import { Field, Spinner } from '../components/ui';
import { BriefcaseIcon } from '../components/icons';

/** Send each role to the dashboard that is actually useful to them. */
export function homeFor(role) {
  if (role === 'admin') return '/admin';
  if (role === 'employer') return '/employer';
  return '/jobs';
}

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || homeFor(user.role)} replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const signedIn = await login(form.email.trim(), form.password);
      navigate(location.state?.from || homeFor(signedIn.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not sign you in.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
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

      <div className="flex items-center justify-center bg-ink-100 px-4 py-10">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-pop lg:hidden">
              <BriefcaseIcon className="h-5 w-5" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-ink-900">Sign in to Hirely</h1>
            <p className="mt-1 text-sm text-ink-500">Find your next role, or your next hire.</p>
          </div>

          <form onSubmit={onSubmit} className="card space-y-4 p-6" noValidate>
          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {error}
            </p>
          )}

          <Field id="email" label="Email address" required>
            <input
              id="email" type="email" autoComplete="email" required className="input"
              value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>

          <Field id="password" label="Password" required>
            <input
              id="password" type="password" autoComplete="current-password" required className="input"
              value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </Field>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? (<><Spinner className="h-4 w-4" /> Signing in…</>) : 'Sign in'}
          </button>

          <p className="text-center text-sm text-ink-500">
            No account? <Link to="/register" className="font-medium text-brand-600 hover:underline">Create one</Link>
          </p>
        </form>

        <div className="mt-4 rounded-lg border border-ink-200 bg-white/70 px-3 py-2.5 text-xs text-ink-500">
          <p className="mb-1 font-semibold text-ink-600">Demo accounts — password <strong>Password123</strong></p>
          <ul className="space-y-0.5">
            <li><strong>jobseeker@demo.dev</strong> — browse and apply</li>
            <li><strong>employer@demo.dev</strong> — post jobs, review candidates</li>
            <li><strong>admin@demo.dev</strong> — moderate the job queue</li>
          </ul>
        </div>
        </div>
      </div>
    </div>
  );
}
