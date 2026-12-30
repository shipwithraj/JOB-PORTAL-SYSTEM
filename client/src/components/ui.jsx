import { useEffect, useRef } from 'react';
import { AlertIcon, CloseIcon } from './icons';

/* --------------------------------- Spinner -------------------------------- */

export function Spinner({ className = 'h-5 w-5' }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

/** Audit FE2-1: a real loading state instead of a blank flash. */
export function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-ink-500" role="status">
      <Spinner className="h-7 w-7 text-brand-600" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({ icon = null, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-300 bg-white/60 px-6 py-14 text-center">
      {icon && <div className="text-ink-400" aria-hidden="true">{icon}</div>}
      <h3 className="text-base font-semibold text-ink-800">{title}</h3>
      {description && <p className="max-w-sm text-sm text-ink-500">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-12 text-center" role="alert">
      <AlertIcon className="h-8 w-8 text-red-500" />
      <p className="text-sm font-medium text-red-900">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary">
          Try again
        </button>
      )}
    </div>
  );
}

/* ---------------------------------- Modal --------------------------------- */

/**
 * Accessible dialog: labelled, Escape-to-close, focus moved in on open and
 * restored on close, and a focus trap so Tab cannot escape to the page behind.
 */
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const panelRef = useRef(null);
  const previouslyFocused = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    previouslyFocused.current = document.activeElement;
    const panel = panelRef.current;

    const focusables = () =>
      panel?.querySelectorAll(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      ) ?? [];

    (focusables()[0] || panel)?.focus();

    function onKeyDown(e) {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;

      const items = Array.from(focusables());
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];

      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-950/40 p-4 pt-[6vh] backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`relative w-full ${widths[size]} animate-scale-in card overflow-hidden`}
      >
        <header className="flex items-center justify-between gap-4 border-b border-ink-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-ink-900">{title}</h2>
          <button type="button" onClick={onClose} className="btn-ghost -mr-1.5 px-2 py-1" aria-label="Close dialog">
            <CloseIcon />
          </button>
        </header>
        <div className="max-h-[65vh] overflow-y-auto px-5 py-4 scroll-slim">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-ink-200 bg-ink-50 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/* --------------------------------- Avatar --------------------------------- */

export function Avatar({ user, size = 'md' }) {
  const sizes = { xs: 'h-5 w-5 text-[9px]', sm: 'h-7 w-7 text-[10px]', md: 'h-9 w-9 text-xs', lg: 'h-12 w-12 text-sm' };
  if (!user) {
    return (
      <span className={`inline-flex ${sizes[size]} items-center justify-center rounded-full bg-ink-200 font-semibold text-ink-500`}>
        ?
      </span>
    );
  }
  const initials = user.name.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return (
    <span
      className={`inline-flex ${sizes[size]} shrink-0 items-center justify-center rounded-full font-semibold text-white`}
      style={{ backgroundColor: user.avatarColor || '#3a3fb4' }}
      title={user.email ? `${user.name} (${user.email})` : user.name}
    >
      {initials}
    </span>
  );
}

/* --------------------------------- Badges --------------------------------- */

const JOB_STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
};

export function JobStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${JOB_STATUS_STYLES[status]}`}>
      {status}
    </span>
  );
}

const APP_STATUS_STYLES = {
  applied: 'bg-ink-100 text-ink-700 border-ink-200',
  shortlisted: 'bg-brand-50 text-brand-700 border-brand-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  hired: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function AppStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${APP_STATUS_STYLES[status]}`}>
      {status}
    </span>
  );
}

export function Chip({ children, tone = 'default' }) {
  const tones = {
    default: 'bg-ink-100 text-ink-600',
    brand: 'bg-brand-50 text-brand-700',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-red-700',
    amber: 'bg-amber-50 text-amber-800',
  };
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

/**
 * Match score with an accessible text equivalent — a coloured number alone is
 * not perceivable to screen-reader users (WCAG 1.1.1).
 */
export function MatchScore({ score, size = 'md' }) {
  const tone =
    score >= 75 ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : score >= 40 ? 'bg-amber-50 text-amber-800 border-amber-200'
    : 'bg-ink-100 text-ink-600 border-ink-200';
  const sizes = { sm: 'px-1.5 py-0.5 text-[10px]', md: 'px-2 py-1 text-xs' };

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold ${tone} ${sizes[size]}`}>
      <span aria-hidden="true">{score}%</span>
      <span className="sr-only">{score} percent skill match</span>
      <span aria-hidden="true" className="font-normal opacity-75">match</span>
    </span>
  );
}

/* --------------------------------- Fields --------------------------------- */

/**
 * Audit A11Y2-1: every input gets a real <label> tied by id, not a placeholder
 * masquerading as one. Errors are linked with aria-describedby.
 */
export function Field({ id, label, error, hint, children, required }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
        {required && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-xs text-ink-500">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/* -------------------------------- Utilities ------------------------------- */

export function formatDate(value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return null;
  return new Date(value).toLocaleDateString(undefined, opts);
}

export function relativeTime(value) {
  const diff = Date.now() - new Date(value).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function formatSalary(min, max, currency = 'INR') {
  if (min == null && max == null) return null;
  const fmt = (n) => {
    if (currency === 'INR') {
      if (n >= 1e7) return `₹${(n / 1e7).toFixed(1)}Cr`;
      if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
      return `₹${n.toLocaleString('en-IN')}`;
    }
    return `${currency} ${n.toLocaleString()}`;
  };
  if (min != null && max != null) return `${fmt(min)} – ${fmt(max)}`;
  return fmt(min ?? max);
}
