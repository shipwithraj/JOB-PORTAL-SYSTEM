import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  Avatar, Chip, EmptyState, ErrorState, Field, JobStatusBadge, LoadingState, MatchScore, Modal,
  Spinner, formatSalary, relativeTime,
} from '../components/ui';
import { BriefcaseIcon, PlusIcon, UsersIcon } from '../components/icons';

function StatCard({ label, value, tone = 'default' }) {
  const tones = { default: 'text-ink-900', good: 'text-emerald-600', warn: 'text-amber-600' };
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold ${tones[tone]}`}>{value}</p>
    </div>
  );
}

export default function EmployerDashboard() {
  const toast = useToast();

  const [jobs, setJobs] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [j, s] = await Promise.all([api.get('/jobs/mine'), api.get('/employer/stats')]);
      setJobs(j.data.data);
      setStats(s.data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveJob(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);

    const payload = {
      title: form.get('title').trim(),
      description: form.get('description').trim(),
      company: form.get('company').trim(),
      location: form.get('location').trim(),
      type: form.get('type'),
      experienceLevel: form.get('experienceLevel'),
      skills: form.get('skills').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
      salaryMin: form.get('salaryMin') ? Number(form.get('salaryMin')) : null,
      salaryMax: form.get('salaryMax') ? Number(form.get('salaryMax')) : null,
    };

    setSubmitting(true);
    try {
      if (editing) {
        const { data } = await api.put(`/jobs/${editing._id}`, payload);
        toast.success(data.message || 'Job updated');
      } else {
        const { data } = await api.post('/jobs', payload);
        toast.success(data.message || 'Job submitted for review');
      }
      setShowCreate(false);
      setEditing(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the job.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function removeJob(job) {
    try {
      await api.delete(`/jobs/${job._id}`);
      toast.success('Job deleted');
      load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete the job.'));
    }
  }

  if (loading) return <LoadingState label="Loading your dashboard…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const openDialog = (job = null) => { setEditing(job); setShowCreate(true); };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Employer dashboard</h1>
          <p className="mt-0.5 text-sm text-ink-500">Manage your postings and review candidates.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => openDialog()}>
          <PlusIcon /> Post a job
        </button>
      </header>

      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Live postings" value={stats.jobs.approved} tone="good" />
          <StatCard label="Awaiting review" value={stats.jobs.pending} tone={stats.jobs.pending ? 'warn' : 'default'} />
          <StatCard label="New applicants" value={stats.applications.applied} />
          <StatCard label="Hired" value={stats.applications.hired} tone="good" />
        </div>
      )}

      {/* --------------------------- Top candidates -------------------------- */}
      {stats?.topCandidates?.length > 0 && (
        <section className="card p-4" aria-labelledby="top-candidates">
          <h2 id="top-candidates" className="mb-3 text-sm font-semibold text-ink-800">
            Best-matching new applicants
          </h2>
          <ul className="divide-y divide-ink-100">
            {stats.topCandidates.map((c) => (
              <li key={c._id} className="flex items-center gap-3 py-2.5">
                <Avatar user={c.applicant} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-900">{c.applicant.name}</p>
                  <p className="truncate text-xs text-ink-500">
                    {c.applicant.headline || 'No headline'} · applied to {c.job.title}
                  </p>
                </div>
                <MatchScore score={c.matchScore} size="sm" />
                <Link to={`/employer/jobs/${c.job._id}/candidates`} className="btn-ghost py-1 text-xs">
                  Review
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ------------------------------ Postings ----------------------------- */}
      <section aria-labelledby="postings">
        <h2 id="postings" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">
          Your postings
        </h2>

        {jobs.length === 0 ? (
          <EmptyState
            icon={<BriefcaseIcon className="h-9 w-9" />}
            title="No postings yet"
            description="Create your first job and it will go to an administrator for review before appearing publicly."
            action={<button type="button" className="btn-primary" onClick={() => openDialog()}>Post a job</button>}
          />
        ) : (
          <ul className="space-y-3">
            {jobs.map((job) => (
              <li key={job._id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/jobs/${job._id}`} className="text-base font-semibold text-ink-900 hover:text-brand-600">
                        {job.title}
                      </Link>
                      <JobStatusBadge status={job.status} />
                      {job.closed && <Chip tone="red">closed</Chip>}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {job.location} · {job.type.replace('-', ' ')} ·{' '}
                      {formatSalary(job.salaryMin, job.salaryMax, job.currency) || 'Salary not disclosed'} ·{' '}
                      posted {relativeTime(job.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/employer/jobs/${job._id}/candidates`} className="btn-secondary py-1.5 text-xs">
                      <UsersIcon className="h-3.5 w-3.5" /> {job.stats.total} candidate{job.stats.total === 1 ? '' : 's'}
                    </Link>
                    <button type="button" className="btn-ghost py-1.5 text-xs" onClick={() => openDialog(job)}>Edit</button>
                    <button
                      type="button"
                      className="btn-ghost py-1.5 text-xs text-red-600 hover:bg-red-50"
                      onClick={() => removeJob(job)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {job.status === 'rejected' && job.rejectionReason && (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span className="font-semibold">Rejected:</span> {job.rejectionReason}
                  </p>
                )}

                {job.stats.total > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink-100 pt-3">
                    <Chip>{job.stats.applied} new</Chip>
                    <Chip tone="brand">{job.stats.shortlisted} shortlisted</Chip>
                    <Chip tone="green">{job.stats.hired} hired</Chip>
                    <Chip tone="red">{job.stats.rejected} rejected</Chip>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------------------------- Job dialog ----------------------------- */}
      <Modal
        open={showCreate}
        onClose={() => { setShowCreate(false); setEditing(null); }}
        title={editing ? 'Edit posting' : 'Post a job'}
        size="lg"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => { setShowCreate(false); setEditing(null); }}>
              Cancel
            </button>
            <button type="submit" form="job-form" className="btn-primary" disabled={submitting}>
              {submitting ? (<><Spinner className="h-4 w-4" /> Saving…</>) : editing ? 'Save changes' : 'Submit for review'}
            </button>
          </>
        }
      >
        <form id="job-form" onSubmit={saveJob} className="space-y-4">
          {editing?.status === 'approved' && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Editing the title, description, company, location or salary will send this posting back for review.
            </p>
          )}

          <Field id="j-title" label="Job title" required>
            <input id="j-title" name="title" required minLength={3} maxLength={140} className="input"
              defaultValue={editing?.title} placeholder="e.g. Senior Backend Engineer" />
          </Field>

          <Field id="j-desc" label="Description" required hint="At least 20 characters. Be specific about the work.">
            <textarea id="j-desc" name="description" required minLength={20} maxLength={10000} rows={6}
              className="input resize-y" defaultValue={editing?.description} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="j-company" label="Company" required>
              <input id="j-company" name="company" required className="input" defaultValue={editing?.company} />
            </Field>
            <Field id="j-location" label="Location" required>
              <input id="j-location" name="location" required className="input"
                defaultValue={editing?.location} placeholder="Bengaluru, India" />
            </Field>
            <Field id="j-type" label="Employment type">
              <select id="j-type" name="type" className="input" defaultValue={editing?.type || 'full-time'}>
                <option value="full-time">Full-time</option>
                <option value="part-time">Part-time</option>
                <option value="contract">Contract</option>
                <option value="internship">Internship</option>
                <option value="remote">Remote</option>
              </select>
            </Field>
            <Field id="j-level" label="Experience level">
              <select id="j-level" name="experienceLevel" className="input" defaultValue={editing?.experienceLevel || 'mid'}>
                <option value="entry">Entry</option>
                <option value="mid">Mid</option>
                <option value="senior">Senior</option>
                <option value="lead">Lead</option>
              </select>
            </Field>
            <Field id="j-min" label="Salary minimum" hint="Annual, in rupees. Leave blank to hide.">
              <input id="j-min" name="salaryMin" type="number" min="0" className="input" defaultValue={editing?.salaryMin ?? ''} />
            </Field>
            <Field id="j-max" label="Salary maximum">
              <input id="j-max" name="salaryMax" type="number" min="0" className="input" defaultValue={editing?.salaryMax ?? ''} />
            </Field>
          </div>

          <Field id="j-skills" label="Required skills" hint="Comma separated. These drive candidate match scores.">
            <input id="j-skills" name="skills" className="input"
              defaultValue={editing?.skills?.join(', ')} placeholder="javascript, react, node, aws" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
