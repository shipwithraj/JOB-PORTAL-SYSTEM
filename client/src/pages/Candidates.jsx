import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage, downloadResume } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  AppStatusBadge, Avatar, Chip, EmptyState, ErrorState, LoadingState, MatchScore, Modal, formatDate, relativeTime,
} from '../components/ui';
import { DownloadIcon, UsersIcon } from '../components/icons';

const FILTERS = [
  { v: '', l: 'All' },
  { v: 'applied', l: 'New' },
  { v: 'shortlisted', l: 'Shortlisted' },
  { v: 'hired', l: 'Hired' },
  { v: 'rejected', l: 'Rejected' },
];

const ACTIONS = [
  { status: 'shortlisted', label: 'Shortlist', cls: 'btn-secondary' },
  { status: 'hired', label: 'Hire', cls: 'btn-success' },
  { status: 'rejected', label: 'Reject', cls: 'btn-ghost text-red-600 hover:bg-red-50' },
];

export default function Candidates() {
  const { id } = useParams();
  const toast = useToast();

  const [applications, setApplications] = useState([]);
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [noteFor, setNoteFor] = useState(null);
  const [pendingStatus, setPendingStatus] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(`/jobs/${id}/applications${filter ? `?status=${filter}` : ''}`);
      setApplications(data.data);
      setJob(data.job);
    } catch (err) {
      setError(errorMessage(err, 'Could not load candidates.'));
    } finally {
      setLoading(false);
    }
  }, [id, filter]);

  useEffect(() => { load(); }, [load]);

  async function setStatus(application, status, note) {
    // Optimistic: the row updates immediately and rolls back if the call fails.
    const previous = applications;
    setApplications((prev) => prev.map((a) => (a._id === application._id ? { ...a, status } : a)));

    try {
      await api.put(`/applications/${application._id}/status`, { status, ...(note ? { statusNote: note } : {}) });
      toast.success(`${application.applicant.name} marked as ${status}`);
      if (filter) load(); // the row may no longer belong in the active filter
    } catch (err) {
      setApplications(previous);
      toast.error(errorMessage(err, 'Could not update the candidate.'));
    }
  }

  /** Audit SEC2-4: authenticated download, never a public file URL. */
  async function getResume(a) {
    try {
      await downloadResume(a._id, a.resumeOriginalName);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not download the résumé.'));
    }
  }

  if (loading) return <LoadingState label="Loading candidates…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <header>
        <nav aria-label="Breadcrumb" className="mb-1.5">
          <Link to="/employer" className="text-xs font-medium text-ink-500 hover:text-brand-600">← Dashboard</Link>
        </nav>
        <h1 className="font-display text-xl font-semibold text-ink-900">Candidates — {job?.title}</h1>
        <p className="mt-0.5 text-sm text-ink-500">
          {applications.length} {applications.length === 1 ? 'candidate' : 'candidates'}, best match first.
        </p>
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

      {applications.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-9 w-9" />}
          title={filter ? 'No candidates with that status' : 'No applications yet'}
          description={filter ? 'Try a different filter.' : 'When someone applies, they will appear here ranked by skill match.'}
        />
      ) : (
        <ul className="space-y-3">
          {applications.map((a) => (
            <li key={a._id} className="card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <Avatar user={a.applicant} size="lg" />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink-900">{a.applicant.name}</h2>
                    <AppStatusBadge status={a.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {a.applicant.headline || 'No headline'} · applied {relativeTime(a.createdAt)}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {a.applicant.email}
                    {a.parsedPhone && ` · ${a.parsedPhone}`}
                  </p>
                </div>

                <MatchScore score={a.matchScore} />
              </div>

              {a.coverLetter && (
                <blockquote className="mt-3 border-l-2 border-ink-200 pl-3 text-sm italic text-ink-600">
                  {a.coverLetter}
                </blockquote>
              )}

              {/* Skill breakdown — explains the score rather than just showing it. */}
              <div className="mt-3 space-y-1.5">
                {a.matchedSkills?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-emerald-700">Has:</span>
                    {a.matchedSkills.map((s) => <Chip key={s} tone="green">{s}</Chip>)}
                  </div>
                )}
                {a.missingSkills?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-amber-800">Missing:</span>
                    {a.missingSkills.map((s) => <Chip key={s} tone="amber">{s}</Chip>)}
                  </div>
                )}
                {a.parseStatus !== 'parsed' && (
                  <p className="text-[11px] text-ink-400">
                    We could not read this résumé automatically — download it to review manually.
                  </p>
                )}
              </div>

              {a.statusNote && (
                <p className="mt-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600">
                  <span className="font-semibold">Your note:</span> {a.statusNote}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
                <button type="button" className="btn-secondary py-1.5 text-xs" onClick={() => getResume(a)}>
                  <DownloadIcon className="h-3.5 w-3.5" /> Résumé
                </button>
                <span className="text-[11px] text-ink-400">{(a.resumeSize / 1024).toFixed(0)} KB</span>

                <div className="ml-auto flex flex-wrap gap-1.5">
                  {ACTIONS.filter((act) => act.status !== a.status).map((act) => (
                    <button
                      key={act.status}
                      type="button"
                      className={`${act.cls} py-1.5 text-xs`}
                      onClick={() => {
                        if (act.status === 'rejected') { setNoteFor(a); setPendingStatus(act.status); }
                        else setStatus(a, act.status);
                      }}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>

              {a.statusUpdatedAt && (
                <p className="mt-2 text-right text-[11px] text-ink-400">Updated {formatDate(a.statusUpdatedAt)}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Rejections get an optional note, so a candidate is not left guessing. */}
      <Modal
        open={Boolean(noteFor)}
        onClose={() => { setNoteFor(null); setPendingStatus(null); }}
        title={`Reject ${noteFor?.applicant?.name || 'candidate'}?`}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => { setNoteFor(null); setPendingStatus(null); }}>
              Cancel
            </button>
            <button type="submit" form="reject-form" className="btn-danger">Confirm rejection</button>
          </>
        }
      >
        <form
          id="reject-form"
          onSubmit={(e) => {
            e.preventDefault();
            const note = new FormData(e.currentTarget).get('note').trim();
            setStatus(noteFor, pendingStatus, note);
            setNoteFor(null);
            setPendingStatus(null);
          }}
        >
          <label htmlFor="reject-note" className="label">Feedback (optional)</label>
          <textarea
            id="reject-note" name="note" rows={3} maxLength={500} className="input resize-y"
            placeholder="The candidate will see this on their applications page."
          />
        </form>
      </Modal>
    </div>
  );
}
