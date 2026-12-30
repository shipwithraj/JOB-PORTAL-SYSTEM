import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../api/client';
import { Avatar, Field, Spinner } from '../components/ui';
import { SparkIcon } from '../components/icons';

/** Suggestions make the skills field discoverable without forcing free text. */
const SUGGESTED = [
  'javascript', 'typescript', 'react', 'node', 'express', 'mongodb', 'postgresql',
  'python', 'django', 'java', 'spring boot', 'aws', 'docker', 'kubernetes',
  'sql', 'git', 'testing', 'graphql', 'redis', 'tailwind', 'figma', 'accessibility',
];

export default function Profile() {
  const { user, updateProfile, isJobseeker, isEmployer } = useAuth();
  const toast = useToast();

  const [name, setName] = useState(user?.name || '');
  const [headline, setHeadline] = useState(user?.headline || '');
  const [company, setCompany] = useState(user?.company || '');
  const [companyWebsite, setCompanyWebsite] = useState(user?.companyWebsite || '');
  const [skills, setSkills] = useState(user?.skills || []);
  const [skillDraft, setSkillDraft] = useState('');
  const [saving, setSaving] = useState(false);

  function addSkill(raw) {
    const s = String(raw).trim().toLowerCase();
    if (!s || skills.includes(s) || skills.length >= 30) return;
    setSkills([...skills, s]);
    setSkillDraft('');
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        skills,
        ...(isJobseeker ? { headline: headline.trim() } : {}),
        ...(isEmployer ? { company: company.trim(), companyWebsite: companyWebsite.trim() } : {}),
      });
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your profile.'));
    } finally {
      setSaving(false);
    }
  }

  const unusedSuggestions = SUGGESTED.filter((s) => !skills.includes(s)).slice(0, 12);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="flex items-center gap-4">
        <Avatar user={user} size="lg" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Your profile</h1>
          <p className="mt-0.5 text-sm capitalize text-ink-500">{user?.role} · {user?.email}</p>
        </div>
      </header>

      <form onSubmit={save} className="card space-y-5 p-5">
        <Field id="p-name" label="Full name" required>
          <input id="p-name" required minLength={2} maxLength={80} className="input"
            value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        {isJobseeker && (
          <Field id="p-headline" label="Headline" hint="A one-line summary employers see next to your name.">
            <input id="p-headline" maxLength={160} className="input" placeholder="Full-stack engineer · React + Node"
              value={headline} onChange={(e) => setHeadline(e.target.value)} />
          </Field>
        )}

        {isEmployer && (
          <>
            <Field id="p-company" label="Company" required>
              <input id="p-company" maxLength={120} className="input"
                value={company} onChange={(e) => setCompany(e.target.value)} />
            </Field>
            <Field id="p-website" label="Company website" hint="Shown on your job postings.">
              <input id="p-website" type="url" maxLength={200} className="input" placeholder="https://example.com"
                value={companyWebsite} onChange={(e) => setCompanyWebsite(e.target.value)} />
            </Field>
          </>
        )}

        {/* ------------------------------ Skills ------------------------------ */}
        <fieldset>
          <legend className="label">
            Skills
            {isJobseeker && <span className="ml-1 font-normal text-ink-500">— used to score how well you match each job</span>}
          </legend>

          {skills.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {skills.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => setSkills(skills.filter((x) => x !== s))}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
                    aria-label={`Remove skill ${s}`}
                  >
                    {s}
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex gap-2">
            <label htmlFor="p-skill" className="sr-only">Add a skill</label>
            <input
              id="p-skill" className="input flex-1" placeholder="Type a skill and press Enter" maxLength={40}
              value={skillDraft}
              onChange={(e) => setSkillDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSkill(skillDraft); }
              }}
            />
            <button type="button" className="btn-secondary" onClick={() => addSkill(skillDraft)} disabled={!skillDraft.trim()}>
              Add
            </button>
          </div>

          {unusedSuggestions.length > 0 && (
            <div className="mt-2">
              <p className="mb-1 text-xs text-ink-500">Suggestions:</p>
              <div className="flex flex-wrap gap-1.5">
                {unusedSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => addSkill(s)}
                    className="rounded-full border border-ink-300 bg-white px-2.5 py-1 text-xs text-ink-600 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-1.5 text-xs text-ink-400">{skills.length} / 30 skills</p>
        </fieldset>

        {isJobseeker && (
          <p className="flex items-start gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-xs text-brand-900">
            <SparkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              We also read skills from every résumé you upload and combine them with these, so your match
              score improves as you apply.
            </span>
          </p>
        )}

        <div className="flex justify-end border-t border-ink-100 pt-4">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? (<><Spinner className="h-4 w-4" /> Saving…</>) : 'Save profile'}
          </button>
        </div>
      </form>

      {isJobseeker && skills.length === 0 && (
        <p className="text-center text-sm text-ink-500">
          Add a few skills to start seeing match scores on the job board.
        </p>
      )}
    </div>
  );
}
