import { lazy, Suspense } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { Avatar, LoadingState } from './components/ui';
import { BriefcaseIcon, ShieldIcon } from './components/icons';

import Login, { homeFor } from './pages/Login';
import Register from './pages/Register';
import JobBoard from './pages/JobBoard';
import JobDetail from './pages/JobDetail';

// Code-split the dashboards: a jobseeker never downloads the admin charts.
const MyApplications = lazy(() => import('./pages/MyApplications'));
const EmployerDashboard = lazy(() => import('./pages/EmployerDashboard'));
const Candidates = lazy(() => import('./pages/Candidates'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const Profile = lazy(() => import('./pages/Profile'));

/**
 * Route guard. `roles` mirrors the server's requireRole — this is a UX
 * convenience, not a security control: the API enforces the same rules
 * independently, so bypassing this in devtools achieves nothing.
 */
function RequireAuth({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingState label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

function AppShell() {
  const { user, logout, isJobseeker, isEmployer, isAdmin } = useAuth();

  const navLinks = [
    { to: '/jobs', label: 'Browse jobs', show: true },
    { to: '/applications', label: 'My applications', show: isJobseeker },
    { to: '/employer', label: 'Dashboard', show: isEmployer },
    { to: '/admin', label: 'Moderation', show: isAdmin },
  ].filter((l) => l.show);

  return (
    <div className="min-h-screen">
      {/* Skip link — WCAG 2.4.1, the first thing a keyboard user reaches. */}
      <a
        href="#main"
        className="sr-only-focusable absolute left-3 top-3 z-50 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white"
      >
        Skip to main content
      </a>

      <div className="sticky top-3 z-30 px-4">
        <header className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 rounded-full border border-white/60 bg-white/80 px-4 py-2 shadow-nav backdrop-blur-xl">
          <Link to="/jobs" className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-pop">
              <BriefcaseIcon className="h-4 w-4" />
            </span>
            Hirely
          </Link>

          <nav aria-label="Main" className="flex items-center gap-1">
            {navLinks.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive ? 'bg-brand-600 text-white shadow-pop' : 'text-ink-600 hover:bg-ink-100'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            {isAdmin && (
              <span className="hidden items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 sm:inline-flex">
                <ShieldIcon className="h-3 w-3" /> Admin
              </span>
            )}
            <Link to="/profile" className="flex items-center gap-2 rounded-full px-1.5 py-1 transition-colors hover:bg-ink-100">
              <Avatar user={user} size="sm" />
              <span className="hidden text-sm text-ink-700 sm:inline">{user?.name}</span>
            </Link>
            <button type="button" onClick={logout} className="btn-secondary py-1.5 text-xs">Sign out</button>
          </div>
        </header>
      </div>

      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

/** Public shell for anonymous visitors browsing the board. */
function PublicShell() {
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only-focusable absolute left-3 top-3 z-50 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white"
      >
        Skip to main content
      </a>

      <div className="sticky top-3 z-30 px-4">
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-full border border-white/60 bg-white/80 px-4 py-2 shadow-nav backdrop-blur-xl">
          <Link to="/jobs" className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-pop">
              <BriefcaseIcon className="h-4 w-4" />
            </span>
            Hirely
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/login" className="btn-secondary py-1.5 text-xs">Sign in</Link>
            <Link to="/register" className="btn-primary py-1.5 text-xs">Create account</Link>
          </div>
        </header>
      </div>

      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

/** Chooses the signed-in or public chrome without duplicating the routes. */
function Shell() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Loading…" />;
  return user ? <AppShell /> : <PublicShell />;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="py-20 text-center">
      <p className="font-display text-5xl font-semibold text-ink-300">404</p>
      <h1 className="mt-2 text-xl font-semibold text-ink-800">Page not found</h1>
      <Link to={user ? homeFor(user.role) : '/jobs'} className="btn-primary mt-5">
        Back to jobs
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Public board — readable signed in or out. */}
          <Route element={<Shell />}>
            <Route index element={<Navigate to="/jobs" replace />} />
            <Route path="/jobs" element={<JobBoard />} />
            <Route path="/jobs/:id" element={<JobDetail />} />

            <Route element={<RequireAuth />}>
              <Route path="/profile" element={<Profile />} />
            </Route>

            <Route element={<RequireAuth roles={['jobseeker']} />}>
              <Route path="/applications" element={<MyApplications />} />
            </Route>

            <Route element={<RequireAuth roles={['employer']} />}>
              <Route path="/employer" element={<EmployerDashboard />} />
              <Route path="/employer/jobs/:id/candidates" element={<Candidates />} />
            </Route>

            <Route element={<RequireAuth roles={['admin']} />}>
              <Route path="/admin" element={<AdminDashboard />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
