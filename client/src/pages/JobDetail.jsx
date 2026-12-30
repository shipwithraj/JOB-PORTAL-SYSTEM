import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  AppStatusBadge, Avatar, Chip, ErrorState, Field, JobStatusBadge, LoadingState, MatchScore, Modal,
  Spinner, formatDate, formatSalary,
} from '../components/ui';
import { FileIcon, MapPinIcon, SparkIcon } from '../components/icons';

export default function JobDetail() {
  const { id } = useParams();
  const { user, isJobseeker } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showApply, setShowApply] = useState(false);
  const [file, setFile] = useState(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fileError, setFileError] = useState('');
  const fileRef = useRef(null);

  const closeApply = useCallback(() => {
    setShowApply(false);
    setFile(null);
    setCoverLetter('');
    setFileError('');
    if (fileRef.current) fileRef.current.value = '';
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(`/jobs/${id}`);
      setJob(data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this job.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  function pickFile(e) {
    const f = e.target.files?.[0];
    setFileError('');
    if (!f) { setFile(null); return; }

    // Mirror the server's rules so the user hears about a problem immediately.
    const ok = /\.(pdf|doc|docx)$/i.test(f.name);
    if (!ok) {
      setFileError('Résumé must be a PDF, DOC or DOCX file.');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setFileError('Résumé must be smaller than 5 MB.');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    setFile(f);
  }

  async function submitApplication(e) {
    e.preventDefault();
    if (!file) { setFileError('Please attach your résumé.'); return; }

    setSubmitting(true);
    try {
      const body = new FormData();
      body.append('resume', file);
      body.append('coverLetter', coverLetter);

      const { data } = await api.post(`/jobs/${id}/apply`, body);
      toast.success(data.message || 'Application submitted');
      closeApply();
      load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not submit your application.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading job…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!job) return null;

  const isOwner = user && String(job.postedBy?._id || job.postedBy) === user.id;
  const alreadyApplied = Boolean(job.myApplication);

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb">
        <Link to="/jobs" className="text-xs font-medium text-ink-500 hover:text-brand-600">← All jobs</Link>
      </nav>

      {/* Owners and admins can see a posting that is not publicly live yet. */}
      {job.status !== 'approved' && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3" role="status">
          <JobStatusBadge status={job.status} />
          <p className="text-sm text-amber-900">
            {job.status === 'pending'
              ? 'This posting is awaiting administrator review. It is not visible on the public board yet.'
              : `This posting was rejected.${job.rejectionReason ? ` Reason: ${job.rejectionReason}` : ''}`}
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <header className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-display text-xl font-semibold text-ink-900">{job.title}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-500">
                  <span className="font-medium text-ink-800">{job.company}</span>
                  <span className="inline-flex items-center gap-1"><MapPinIcon className="h-3.5 w-3.5" />{job.location}</span>
                  <span className="capitalize">{job.type.replace('-', ' ')}</span>
                  <span className="capitalize">{job.experienceLevel} level</span>
                </p>
              </div>
              {job.match && <MatchScore score={job.match.score} />}
            </div>

            <p className="mt-3 text-lg font-semibold text-ink-900">
              {formatSalary(job.salaryMin, job.salaryMax, job.currency) || 'Salary not disclosed'}
            </p>
            <p className="mt-0.5 text-xs text-ink-400">Posted {formatDate(job.createdAt)}</p>

            {isJobseeker && (
              <div className="mt-4">
                {alreadyApplied ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                    <AppStatusBadge status={job.myApplication.status} />
                    <span className="text-sm text-emerald-900">
                      You applied on {formatDate(job.myApplication.createdAt)}.
                    </span>
                    <Link to="/applications" className="ml-auto text-sm font-medium text-emerald-800 hover:underline">
                      View my applications
                    </Link>
                  </div>
                ) : job.closed ? (
                  <p className="text-sm text-ink-500">This posting is closed to new applications.</p>
                ) : (
                  <button type="button" className="btn-primary" onClick={() => setShowApply(true)}>
                    Apply for this role
                  </button>
                )}
              </div>
            )}

            {!user && (
              <p className="mt-4 text-sm text-ink-500">
                <Link to="/login" className="font-medium text-brand-600 hover:underline">Sign in</Link> as a jobseeker to apply.
              </p>
            )}

            {isOwner && (
              <div className="mt-4 flex gap-2">
                <Link to="/employer" className="btn-secondary">Manage in dashboard</Link>
                <Link to={`/employer/jobs/${job._id}/candidates`} className="btn-primary">
                  View candidates ({job.applicationCount ?? 0})
                </Link>
              </div>
            )}
          </header>

          <section className="card p-5" aria-labelledby="jd">
            <h2 id="jd" className="mb-2 text-sm font-semibold text-ink-800">About the role</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700">{job.description}</p>
          </section>
        </div>

        {/* ------------------------------ Sidebar ----------------------------- */}
        <aside className="space-y-5">
          <section className="card p-5" aria-labelledby="skills">
            <h2 id="skills" className="mb-3 text-sm font-semibold text-ink-800">Required skills</h2>
            {job.skills?.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {job.skills.map((s) => {
                  const matched = job.match?.matched?.includes(s);
                  return (
                    <li key={s}>
                      <Chip tone={matched ? 'green' : 'default'}>
                        {matched && <span className="mr-1" aria-hidden="true">✓</span>}
                        {s}
                        {matched && <span className="sr-only"> — you have this skill</span>}
                      </Chip>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-500">No specific skills listed.</p>
            )}

            {job.match && (
              <div className="mt-4 rounded-lg bg-ink-50 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">
                  <SparkIcon className="h-3.5 w-3.5" /> Your match: {job.match.score}%
                </p>
                {job.match.missing.length > 0 && (
                  <p className="mt-1 text-xs text-ink-500">
                    Missing: {job.match.missing.join(', ')}
                  </p>
                )}
                <Link to="/profile" className="mt-2 inline-block text-xs font-medium text-brand-600 hover:underline">
                  Update my skills
                </Link>
              </div>
            )}
          </section>

          <section className="card p-5" aria-labelledby="employer">
            <h2 id="employer" className="mb-3 text-sm font-semibold text-ink-800">Posted by</h2>
            <div className="flex items-center gap-3">
              <Avatar user={job.postedBy} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink-900">{job.postedBy?.company || job.company}</p>
                <p className="truncate text-xs text-ink-500">{job.postedBy?.name}</p>
              </div>
            </div>
            {job.postedBy?.companyWebsite && (
              <a
                href={job.postedBy.companyWebsite}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="mt-3 inline-block text-xs font-medium text-brand-600 hover:underline"
              >
                Visit company website
              </a>
            )}
          </section>
        </aside>
      </div>

      {/* ---------------------------- Apply dialog --------------------------- */}
      <Modal
        open={showApply}
        onClose={closeApply}
        title={`Apply — ${job.title}`}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={closeApply}>Cancel</button>
            <button type="submit" form="apply-form" className="btn-primary" disabled={submitting}>
              {submitting ? (<><Spinner className="h-4 w-4" /> Submitting…</>) : 'Submit application'}
            </button>
          </>
        }
      >
        <form id="apply-form" onSubmit={submitApplication} className="space-y-4">
          <Field
            id="resume"
            label="Résumé"
            required
            error={fileError}
            hint="PDF, DOC or DOCX · up to 5 MB. We read your skills from it to score your match."
          >
            <input
              id="resume" ref={fileRef} type="file" accept=".pdf,.doc,.docx"
              onChange={pickFile}
              className="block w-full text-sm text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100"
              aria-describedby={fileError ? 'resume-error' : 'resume-hint'}
              aria-invalid={Boolean(fileError)}
            />
          </Field>

          {file && (
            <p className="flex items-center gap-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600">
              <FileIcon className="h-4 w-4 shrink-0" />
              <span className="truncate">{file.name}</span>
              <span className="ml-auto shrink-0">{(file.size / 1024).toFixed(0)} KB</span>
            </p>
          )}

          <Field id="cover" label="Cover letter" hint="Optional, but employers read them.">
            <textarea
              id="cover" rows={5} maxLength={5000} className="input resize-y"
              placeholder="Why are you a good fit for this role?"
              value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)}
            />
          </Field>

          <p className="text-xs text-ink-500">
            Your résumé is only ever shared with this employer. It is not published anywhere public.
          </p>
        </form>
      </Modal>
    </div>
  );
}
