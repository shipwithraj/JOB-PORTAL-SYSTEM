import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage, downloadResume } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  AppStatusBadge, Chip, EmptyState, ErrorState, LoadingState, MatchScore, formatDate, relativeTime,
} from '../components/ui';
import { BriefcaseIcon, DownloadIcon, MapPinIcon } from '../components/icons';

const FILTERS = [
  { v: '', l: 'All' },
  { v: 'applied', l: 'Applied' },
  { v: 'shortlisted', l: 'Shortlisted' },
  { v: 'hired', l: 'Hired' },
  { v: 'rejected', l: 'Not selected' },
];

export default function MyApplications() {
  const toast = useToast();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [withdrawing, setWithdrawing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(`/applications/mine${filter ? `?status=${filter}` : ''}`);
      setApplications(data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your applications.'));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  async function withdraw(id) {
    setWithdrawing(id);
    try {
      await api.delete(`/applications/${id}`);
      setApplications((prev) => prev.filter((a) => a._id !== id));
      toast.success('Application withdrawn');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not withdraw the application.'));
    } finally {
      setWithdrawing(null);
    }
  }

  /**
   * Audit SEC2-4: résumés are no longer public URLs, so this goes through the
   * authenticated endpoint rather than an <a href> to a static file.
   */
  async function getResume(app) {
    try {
      await downloadResume(app._id, app.resumeOriginalName);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not download the résumé.'));
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">My applications</h1>
          <p className="mt-0.5 text-sm text-ink-500">
            {applications.length} {applications.length === 1 ? 'application' : 'applications'}
            {filter && ` with status “${filter}”`}
          </p>
        </div>
        <Link to="/jobs" className="btn-secondary">Browse more jobs</Link>
      </header>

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
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading applications…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : applications.length === 0 ? (
        <EmptyState
          icon={<BriefcaseIcon className="h-9 w-9" />}
          title={filter ? 'Nothing with that status' : 'No applications yet'}
          description={filter ? 'Try a different filter.' : 'When you apply for a role it will appear here so you can track its progress.'}
          action={<Link to="/jobs" className="btn-primary">Find a job</Link>}
        />
      ) : (
        <ul className="space-y-3">
          {applications.map((a) => (
            <li key={a._id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/jobs/${a.job?._id}`} className="text-base font-semibold text-ink-900 hover:text-brand-600">
                      {a.job?.title || 'Job no longer available'}
                    </Link>
                    <AppStatusBadge status={a.status} />
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                    <span className="font-medium text-ink-700">{a.job?.company}</span>
                    {a.job?.location && (
                      <span className="inline-flex items-center gap-1"><MapPinIcon className="h-3 w-3" />{a.job.location}</span>
                    )}
                    <span>Applied {relativeTime(a.createdAt)}</span>
                  </p>
                </div>
                {a.matchScore > 0 && <MatchScore score={a.matchScore} size="sm" />}
              </div>

              {a.statusNote && (
                <p className="mt-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600">
                  <span className="font-semibold">Employer note:</span> {a.statusNote}
                </p>
              )}

              {a.matchedSkills?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {a.matchedSkills.slice(0, 8).map((s) => <Chip key={s} tone="green">{s}</Chip>)}
                  {a.missingSkills?.slice(0, 3).map((s) => <Chip key={s} tone="amber">missing: {s}</Chip>)}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
                <button type="button" className="btn-secondary py-1.5 text-xs" onClick={() => getResume(a)}>
                  <DownloadIcon className="h-3.5 w-3.5" /> My résumé
                </button>
                <span className="text-[11px] text-ink-400">
                  {a.resumeOriginalName} · {(a.resumeSize / 1024).toFixed(0)} KB
                </span>

                {a.status === 'applied' && (
                  <button
                    type="button"
                    className="ml-auto btn-ghost py-1.5 text-xs text-red-600 hover:bg-red-50"
                    onClick={() => withdraw(a._id)}
                    disabled={withdrawing === a._id}
                  >
                    {withdrawing === a._id ? 'Withdrawing…' : 'Withdraw'}
                  </button>
                )}
                {a.statusUpdatedAt && (
                  <span className="ml-auto text-[11px] text-ink-400">Updated {formatDate(a.statusUpdatedAt)}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
