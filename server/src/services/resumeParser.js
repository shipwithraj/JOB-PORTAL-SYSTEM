'use strict';

/**
 * Résumé parsing and job matching — the two features the brief asks for
 * ("Resume parsing and job matching") and the audit noted were absent.
 *
 * Design notes:
 *  - Parsing is best-effort and never blocks an application. A CV that cannot be
 *    read still submits successfully with parseStatus:'failed'; losing a real
 *    application because a PDF was unusual would be far worse than missing
 *    metadata.
 *  - pdf-parse and mammoth are loaded lazily so a parser dependency problem
 *    cannot prevent the server from booting.
 */

const SKILL_DICTIONARY = [
  // languages
  'javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'go', 'golang', 'rust', 'php',
  'ruby', 'swift', 'kotlin', 'scala', 'sql', 'html', 'css', 'bash',
  // frontend
  'react', 'react.js', 'nextjs', 'next.js', 'vue', 'vue.js', 'angular', 'svelte', 'redux',
  'tailwind', 'bootstrap', 'sass', 'webpack', 'vite',
  // backend
  'node', 'node.js', 'nodejs', 'express', 'express.js', 'nestjs', 'django', 'flask',
  'fastapi', 'spring', 'spring boot', 'laravel', 'rails', 'graphql', 'rest', 'grpc',
  // data
  'mongodb', 'postgresql', 'postgres', 'mysql', 'redis', 'elasticsearch', 'sqlite',
  'dynamodb', 'cassandra', 'kafka', 'rabbitmq', 'spark', 'hadoop', 'pandas', 'numpy',
  // cloud / devops
  'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'ansible', 'jenkins',
  'github actions', 'gitlab ci', 'ci/cd', 'nginx', 'linux', 'serverless',
  // ml
  'machine learning', 'deep learning', 'tensorflow', 'pytorch', 'scikit-learn', 'nlp',
  'computer vision', 'llm',
  // practice
  'git', 'agile', 'scrum', 'jira', 'testing', 'jest', 'cypress', 'selenium', 'pytest',
  'tdd', 'microservices', 'system design', 'figma', 'ui/ux', 'accessibility', 'seo',
];

// Longest-first so "spring boot" wins over "spring", "react.js" over "react".
const SORTED_SKILLS = [...SKILL_DICTIONARY].sort((a, b) => b.length - a.length);

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Extract plain text from a résumé buffer. Never throws. */
async function extractText(buffer, type) {
  try {
    if (type === 'pdf') {
      /**
       * We call pdf.js directly rather than through pdf-parse's index wrapper.
       *
       * That wrapper contains a debug branch that reads a hard-coded test file
       * when `module.parent` is falsy, which throws "bad XRef entry" on perfectly
       * valid PDFs depending on how the module is loaded. The bundled pdf.js
       * engine underneath is sound, so we use it and skip the wrapper entirely.
       */
      // eslint-disable-next-line global-require
      const pdfjs = require('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;

      const pages = [];
      const maxPages = Math.min(doc.numPages, 15); // résumés are short; bound the work
      for (let i = 1; i <= maxPages; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        const page = await doc.getPage(i);
        // eslint-disable-next-line no-await-in-loop
        const tc = await page.getTextContent();
        pages.push(tc.items.map((item) => item.str).join(' '));
      }

      return { text: pages.join('\n'), status: 'parsed' };
    }
    if (type === 'docx') {
      // eslint-disable-next-line global-require
      const mammoth = require('mammoth');
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value || '', status: 'parsed' };
    }
    // Legacy binary .doc is not reliably parseable without heavy dependencies.
    return { text: '', status: 'unsupported' };
  } catch (err) {
    return { text: '', status: 'failed', error: err.message };
  }
}

function extractEmail(text) {
  const m = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : null;
}

function extractPhone(text) {
  // Indian and international formats, tolerant of spaces/dashes/parentheses.
  const m = text.match(/(?:\+?\d{1,3}[\s-]?)?(?:\(\d{2,4}\)[\s-]?)?\d{3,5}[\s-]?\d{3,5}(?:[\s-]?\d{2,4})?/g);
  if (!m) return null;
  const candidate = m.map((s) => s.trim()).find((s) => s.replace(/\D/g, '').length >= 10);
  return candidate ? candidate.slice(0, 24) : null;
}

/** Match dictionary skills as whole tokens, so "react" never matches "reactor". */
function extractSkills(text) {
  const haystack = text.toLowerCase();
  const found = new Set();

  for (const skill of SORTED_SKILLS) {
    const pattern = new RegExp(`(^|[^a-z0-9+#.])${escapeRegex(skill)}([^a-z0-9+#.]|$)`, 'i');
    if (pattern.test(haystack)) found.add(skill);
  }

  // Collapse well-known aliases so scoring treats them as one skill.
  const ALIASES = {
    'node.js': 'node', nodejs: 'node',
    'react.js': 'react',
    'next.js': 'nextjs',
    'vue.js': 'vue',
    'express.js': 'express',
    golang: 'go',
    postgres: 'postgresql',
  };
  const normalised = new Set();
  for (const s of found) normalised.add(ALIASES[s] || s);

  return [...normalised].sort();
}

/**
 * Score a candidate against a job by skill overlap.
 * Returns 0–100 plus the matched/missing breakdown so the UI can explain itself
 * rather than showing an unexplained number.
 */
function scoreMatch(candidateSkills = [], jobSkills = []) {
  const job = [...new Set(jobSkills.map((s) => String(s).toLowerCase().trim()).filter(Boolean))];
  const cand = new Set(candidateSkills.map((s) => String(s).toLowerCase().trim()).filter(Boolean));

  if (job.length === 0) {
    return { score: 0, matched: [], missing: [], note: 'This job lists no required skills' };
  }

  const matched = job.filter((s) => cand.has(s));
  const missing = job.filter((s) => !cand.has(s));

  return {
    score: Math.round((matched.length / job.length) * 100),
    matched,
    missing,
    note: null,
  };
}

/** Full pipeline: buffer → text → structured fields. Never throws. */
async function parseResume(buffer, detectedType) {
  const { text, status } = await extractText(buffer, detectedType);

  if (status !== 'parsed' || !text.trim()) {
    return { parseStatus: status === 'parsed' ? 'failed' : status, skills: [], email: null, phone: null };
  }

  // Cap the scanned length; résumés are short and this bounds worst-case CPU.
  const capped = text.slice(0, 200000);

  return {
    parseStatus: 'parsed',
    skills: extractSkills(capped),
    email: extractEmail(capped),
    phone: extractPhone(capped),
    textLength: capped.length,
  };
}

module.exports = {
  parseResume,
  extractText,
  extractSkills,
  extractEmail,
  extractPhone,
  scoreMatch,
  SKILL_DICTIONARY,
};
