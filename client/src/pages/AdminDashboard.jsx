import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { errorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  Avatar, Chip, EmptyState, ErrorState, JobStatusBadge, LoadingState, Modal, formatSalary, relativeTime,
} from '../components/ui';
import { CheckIcon, CloseIcon, ShieldIcon } from '../components/icons';

const FILTERS = [
  { v: 'pending', l: 'Awaiting review' },
  { v: 'approved', l: 'Approved' },
  { v: 'rejected', l: 'Rejected' },
  { v: '', l: 'All' },
];

function StatCard({ label, value, tone = 'default' }) {
  const tones = { default: 'text-ink-900', good: 'text-emerald-600', warn: 'text-amber-600', bad: 'text-red-600' };
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold ${tones[tone]}`}>{value}</p>
    </div>
  );
}

export default function AdminDashboard() {
  const toast = useToast();

  const [jobs, setJobs] = useState([]);
  const [summary, setSummary] = useState({ pending: 0, approved: 0, rejected: 0 });
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [rejecting, setRejecting] = useState(null);
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [j, s] = await Promise.all([
        api.get(`/admin/jobs${filter ? `?status=${filter}` : ''}`),
        api.get('/admin/stats'),
      ]);
      setJobs(j.data.data);
      setSummary(j.data.summary);
      setStats(s.data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load the moderation queue.'));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  async function moderate(job, status, rejectionReason) {
    const previous = jobs;
    setJobs((prev) => prev.filter((j) => j._id !== job._id)); // optimistic

    try {
      await api.put(`/admin/jobs/${job._id}/status`, { status, ...(rejectionReason ? { rejectionReason } : {}) });
      toast.success(`“${job.title}” ${status}`);
      load();
    } catch (err) {
      setJobs(previous);
      toast.error(errorMessage(err, 'Could not moderate that job.'));
    }
  }

  if (loading) return <LoadingState label="Loading moderation queue…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const chartData = stats
    ? [
        { name: 'Pending', value: stats.jobs.pending, fill: '#f59e0b' },
        { name: 'Approved', value: stats.jobs.approved, fill: '#10b981' },
        { name: 'Rejected', value: stats.jobs.rejected, fill: '#ef4444' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="flex items-center gap-2 font-display text-2xl font-semibold text-ink-900">
          <ShieldIcon className="h-6 w-6 text-red-500" />
          Administration
        </h1>
        <p className="mt-0.5 text-sm text-ink-500">
          Review job postings before they reach the public board.
        </p>
      </header>

      {stats && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Awaiting review" value={stats.jobs.pending} tone={stats.jobs.pending ? 'warn' : 'good'} />
            <StatCard label="Live jobs" value={stats.jobs.approved} tone="good" />
            <StatCard label="Total applications" value={Object.values(stats.applications).reduce((a, b) => a + b, 0)} />
            <StatCard label="Registered users" value={Object.values(stats.users).reduce((a, b) => a + b, 0)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card min-w-0 p-4 lg:col-span-2" aria-labelledby="jobs-chart">
              <h2 id="jobs-chart" className="mb-3 text-sm font-semibold text-ink-800">Jobs by moderation state</h2>
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" debounce={50}>
                  <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#94a3b8" />
                    <Tooltip cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="value" name="Jobs" radius={[4, 4, 0, 0]}>
                      {chartData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {/* Text equivalent of the chart (WCAG 1.1.1). */}
              <p className="sr-only">{chartData.map((d) => `${d.name}: ${d.value} jobs.`).join(' ')}</p>
            </section>

            <section className="card min-w-0 p-4" aria-labelledby="user-breakdown">
              <h2 id="user-breakdown" className="mb-3 text-sm font-semibold text-ink-800">Users</h2>
              <ul className="space-y-2 text-sm">
                {Object.entries(stats.users).map(([role, n]) => (
                  <li key={role} className="flex items-center justify-between">
                    <span className="capitalize text-ink-600">{role}s</span>
                    <span className="font-semibold text-ink-900">{n}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-ink-100 pt-3 text-[11px] leading-relaxed text-ink-400">
                Administrators can only be created from the server with{' '}
                <code className="rounded bg-ink-100 px-1">npm run create-admin</code> — never through sign-up.
              </p>
            </section>
          </div>
        </>
      )}

      {/* --------------------------- Moderation queue --------------------------- */}
      <section aria-labelledby="queue">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="queue" className="text-sm font-semibold uppercase tracking-wide text-ink-500">
            Moderation queue
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f.v}
                type="button"
                onClick={() => setFilter(f.v)}
                aria-pressed={filter === f.v}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  filter === f.v ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-300 bg-white text-ink-600 hover:bg-ink-50'
                }`}
              >
                {f.l}
                {f.v === 'pending' && summary.pending > 0 && (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[10px] text-white">{summary.pending}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {jobs.length === 0 ? (
          <EmptyState
            icon={<CheckIcon className="h-9 w-9 text-emerald-500" />}
            title={filter === 'pending' ? 'Queue is clear' : 'Nothing here'}
            description={filter === 'pending' ? 'Every submitted posting has been reviewed.' : 'No jobs with this status.'}
          />
        ) : (
          <ul className="space-y-3">
            {jobs.map((job) => (
              <li key={job._id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-ink-900">{job.title}</h3>
                      <JobStatusBadge status={job.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {job.company} · {job.location} · {job.type.replace('-', ' ')} ·{' '}
                      {formatSalary(job.salaryMin, job.salaryMax, job.currency) || (
                        <span className="text-amber-700">no salary disclosed</span>
                      )}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-400">
                      <Avatar user={job.postedBy} size="xs" />
                      {job.postedBy?.name} ({job.postedBy?.email}) · submitted {relativeTime(job.createdAt)}
                    </p>
                  </div>

                  {job.status === 'pending' && (
                    <div className="flex gap-2">
                      <button type="button" className="btn-success py-1.5 text-xs" onClick={() => moderate(job, 'approved')}>
                        <CheckIcon className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        className="btn-ghost py-1.5 text-xs text-red-600 hover:bg-red-50"
                        onClick={() => setRejecting(job)}
                      >
                        <CloseIcon className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setExpanded(expanded === job._id ? null : job._id)}
                  className="mt-2 text-xs font-medium text-brand-600 hover:underline"
                  aria-expanded={expanded === job._id}
                >
                  {expanded === job._id ? 'Hide description' : 'Read full description'}
                </button>

                {expanded === job._id && (
                  <div className="mt-2 space-y-2">
                    <p className="whitespace-pre-wrap rounded-lg bg-ink-50 p-3 text-sm text-ink-700">{job.description}</p>
                    {job.skills?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {job.skills.map((s) => <Chip key={s}>{s}</Chip>)}
                      </div>
                    )}
                    <Link to={`/jobs/${job._id}`} className="inline-block text-xs font-medium text-brand-600 hover:underline">
                      Open the full posting →
                    </Link>
                  </div>
                )}

                {job.rejectionReason && (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span className="font-semibold">Rejected:</span> {job.rejectionReason}
                    {job.moderatedBy?.name && <span className="text-red-600"> — by {job.moderatedBy.name}</span>}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* A rejection must carry a reason — the server enforces it too. */}
      <Modal
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={`Reject “${rejecting?.title || ''}”?`}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setRejecting(null)}>Cancel</button>
            <button type="submit" form="reject-job-form" className="btn-danger">Reject posting</button>
          </>
        }
      >
        <form
          id="reject-job-form"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = new FormData(e.currentTarget).get('reason').trim();
            if (!reason) return;
            moderate(rejecting, 'rejected', reason);
            setRejecting(null);
          }}
        >
          <label htmlFor="reason" className="label">
            Reason <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <textarea
            id="reason" name="reason" rows={3} required maxLength={500} className="input resize-y"
            placeholder="e.g. Vague responsibilities and no salary range."
          />
          <p className="mt-1.5 text-xs text-ink-500">The employer sees this on their dashboard.</p>
        </form>
      </Modal>
    </div>
  );
}
