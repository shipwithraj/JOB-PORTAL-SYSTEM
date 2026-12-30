import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  Chip, EmptyState, ErrorState, Field, LoadingState, MatchScore, formatSalary, relativeTime,
} from '../components/ui';
import { BriefcaseIcon, MapPinIcon, SearchIcon, SparkIcon } from '../components/icons';

const TYPES = [
  { v: '', l: 'Any type' },
  { v: 'full-time', l: 'Full-time' },
  { v: 'part-time', l: 'Part-time' },
  { v: 'contract', l: 'Contract' },
  { v: 'internship', l: 'Internship' },
  { v: 'remote', l: 'Remote' },
];

const LEVELS = [
  { v: '', l: 'Any level' },
  { v: 'entry', l: 'Entry' },
  { v: 'mid', l: 'Mid' },
  { v: 'senior', l: 'Senior' },
  { v: 'lead', l: 'Lead' },
];

export default function JobBoard() {
  const { user, isJobseeker } = useAuth();
  const [params, setParams] = useSearchParams();

  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Draft state so typing does not fire a request per keystroke.
  const [draft, setDraft] = useState({
    q: params.get('q') || '',
    location: params.get('location') || '',
    type: params.get('type') || '',
    experienceLevel: params.get('experienceLevel') || '',
    sort: params.get('sort') || 'recent',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams();
      for (const [k, v] of params.entries()) if (v) query.set(k, v);
      const { data } = await api.get(`/jobs?${query.toString()}`);
      setJobs(data.data);
      setPagination(data.pagination);
    } catch (err) {
      setError(errorMessage(err, 'Could not load jobs.'));
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { load(); }, [load]);

  function applyFilters(e) {
    e?.preventDefault();
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(draft)) if (v) next.set(k, v);
    next.set('page', '1');
    setParams(next);
  }

  function clearFilters() {
    setDraft({ q: '', location: '', type: '', experienceLevel: '', sort: 'recent' });
    setParams(new URLSearchParams());
  }

  function goToPage(p) {
    const next = new URLSearchParams(params);
    next.set('page', String(p));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const hasFilters = [...params.keys()].some((k) => k !== 'page' && params.get(k));

  return (
    <div className="space-y-6">
      <header className="relative -mx-4 -mt-8 overflow-hidden rounded-b-[2.5rem] bg-ink-950 px-4 pb-16 pt-14 sm:-mx-4 sm:px-8">
        <div className="pointer-events-none absolute inset-0 bg-mesh" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gold-400/20 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto max-w-3xl animate-fade-up text-center">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/80 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
            {pagination.total} open {pagination.total === 1 ? 'position' : 'positions'} right now
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            Find your next role
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-white/60">
            {isJobseeker && user?.skills?.length > 0
              ? 'Roles below are sorted by how closely they match your profile.'
              : 'Curated listings from teams hiring in India, updated daily.'}
          </p>
        </div>
      </header>

      {/* ----------------------------- Filters ----------------------------- */}
      <form onSubmit={applyFilters} className="card-glass relative -mt-10 p-4 shadow-pop-lg sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Field id="q" label="Keyword">
              <input
                id="q" type="search" className="input" placeholder="React, data engineer…"
                value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })}
              />
            </Field>
          </div>
          <Field id="location" label="Location">
            <input
              id="location" className="input" placeholder="Bengaluru, remote…"
              value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
          </Field>
          <Field id="type" label="Type">
            <select id="type" className="input" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
              {TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
          </Field>
          <Field id="level" label="Experience">
            <select
              id="level" className="input" value={draft.experienceLevel}
              onChange={(e) => setDraft({ ...draft, experienceLevel: e.target.value })}
            >
              {LEVELS.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
          </Field>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="submit" className="btn-primary"><SearchIcon /> Search</button>
          {hasFilters && <button type="button" className="btn-ghost" onClick={clearFilters}>Clear filters</button>}

          {isJobseeker && user?.skills?.length > 0 && (
            <label className="ml-auto flex items-center gap-2 text-xs text-ink-600">
              <span>Sort by</span>
              <select
                className="input py-1 text-xs"
                value={draft.sort}
                onChange={(e) => {
                  const sort = e.target.value;
                  setDraft({ ...draft, sort });
                  const next = new URLSearchParams(params);
                  next.set('sort', sort);
                  setParams(next);
                }}
              >
                <option value="recent">Most recent</option>
                <option value="match">Best match</option>
                <option value="salary">Highest salary</option>
              </select>
            </label>
          )}
        </div>
      </form>

      {/* ------------------------------ Results ----------------------------- */}
      {loading ? (
        <LoadingState label="Loading jobs…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<BriefcaseIcon className="h-9 w-9" />}
          title="No jobs match your search"
          description={hasFilters ? 'Try removing a filter or two.' : 'There are no approved listings yet — check back soon.'}
          action={hasFilters ? <button type="button" className="btn-secondary" onClick={clearFilters}>Clear filters</button> : null}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {jobs.map((job, i) => {
              const palette = ['from-brand-500 to-brand-700', 'from-gold-400 to-gold-600', 'from-emerald-500 to-emerald-700', 'from-rose-400 to-rose-600', 'from-cyan-500 to-cyan-700'];
              const tone = palette[job.company.charCodeAt(0) % palette.length];
              return (
              <li key={job._id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 6) * 35}ms`, animationFillMode: 'backwards' }}>
                <Link
                  to={`/jobs/${job._id}`}
                  className="card-interactive group relative block overflow-hidden p-4 sm:p-5"
                >
                  <span className="absolute inset-y-0 left-0 w-1 scale-y-0 bg-gradient-to-b from-brand-500 to-gold-400 transition-transform duration-200 group-hover:scale-y-100" aria-hidden="true" />
                  <div className="flex items-start gap-4">
                    <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tone} text-sm font-semibold text-white shadow-pop sm:flex`} aria-hidden="true">
                      {job.company.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="truncate text-base font-semibold text-ink-900 group-hover:text-brand-700">{job.title}</h2>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                            <span className="font-medium text-ink-700">{job.company}</span>
                            <span className="inline-flex items-center gap-1"><MapPinIcon className="h-3 w-3" />{job.location}</span>
                            <span className="capitalize">{job.type.replace('-', ' ')}</span>
                            <span className="capitalize">{job.experienceLevel} level</span>
                          </p>
                        </div>
                        {job.match && <MatchScore score={job.match.score} />}
                      </div>

                      <p className="mt-2 line-clamp-2 text-sm text-ink-600">{job.description}</p>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {job.skills?.slice(0, 6).map((s) => (
                          <Chip key={s} tone={job.match?.matched?.includes(s) ? 'green' : 'default'}>{s}</Chip>
                        ))}
                        {job.skills?.length > 6 && <Chip>+{job.skills.length - 6}</Chip>}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400">
                        <span className="font-semibold text-ink-800">
                          {formatSalary(job.salaryMin, job.salaryMax, job.currency) || 'Salary not disclosed'}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span>Posted {relativeTime(job.createdAt)}</span>
                          <span className="ml-1 flex items-center gap-1 font-semibold text-brand-600 opacity-0 transition-opacity group-hover:opacity-100">
                            View role →
                          </span>
                        </span>
                      </div>

                      {job.match && job.match.matched.length > 0 && (
                        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-700">
                          <SparkIcon className="h-3 w-3" />
                          You match {job.match.matched.length} of {job.skills.length} required skills
                        </p>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
              );
            })}
          </ul>

          {pagination.pages > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Pagination">
              <button
                type="button" className="btn-secondary" disabled={pagination.page <= 1}
                onClick={() => goToPage(pagination.page - 1)}
              >
                Previous
              </button>
              <span className="text-sm text-ink-600">Page {pagination.page} of {pagination.pages}</span>
              <button
                type="button" className="btn-secondary" disabled={pagination.page >= pagination.pages}
                onClick={() => goToPage(pagination.page + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
