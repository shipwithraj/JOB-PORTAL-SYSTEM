/**
 * Inline SVG icons.
 *
 * Deliberately not emoji: emoji depend on a colour-emoji font being installed,
 * which is absent on most Linux servers and many corporate desktops, where they
 * degrade to "tofu" boxes. Inline SVG renders identically everywhere and
 * inherits currentColor.
 */

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  viewBox: '0 0 24 24',
  'aria-hidden': true,
};

export const BriefcaseIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <rect x="2" y="7" width="20" height="14" rx="2" />
    <path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16" />
  </svg>
);

export const SearchIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.3-4.3" />
  </svg>
);

export const MapPinIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1118 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

export const FileIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
    <path d="M14 2v6h6" />
  </svg>
);

export const DownloadIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <path d="M7 10l5 5 5-5M12 15V3" />
  </svg>
);

export const CheckIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

export const CloseIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

export const ShieldIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

export const UsersIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
  </svg>
);

export const PlusIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const ClockIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const AlertIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
  </svg>
);

export const ChartIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M3 3v18h18" />
    <path d="M7 15l3-4 3 3 4-6" />
  </svg>
);

export const SparkIcon = ({ className = 'h-4 w-4' }) => (
  <svg {...base} className={className}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
  </svg>
);
