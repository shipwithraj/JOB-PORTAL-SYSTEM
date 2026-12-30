'use strict';

/**
 * Demo data seeder.
 *   npm run seed
 *
 * Creates jobseekers, employers, an admin, jobs across all three moderation
 * states, and applications with real parsed résumés so every dashboard has
 * something meaningful to show.
 *
 * Destructive: wipes the collections it manages. Refuses to run in production.
 *
 * Note: the admin here is created directly through the model — the same
 * out-of-band path as `npm run create-admin`. There is deliberately no HTTP
 * route that can produce an admin (audit SEC2-1).
 */

const { connectDB, disconnectDB } = require('../config/db');
const { isProd } = require('../config/env');
const User = require('../models/User');
const Job = require('../models/Job');
const Application = require('../models/Application');
const storage = require('../services/storage');
const { scoreMatch } = require('../services/resumeParser');

const DEMO_PASSWORD = 'Password123';
const day = 864e5;

const PEOPLE = {
  admin: { name: 'Priya Nair', email: 'admin@demo.dev', role: 'admin', avatarColor: '#ef4444' },
  employers: [
    {
      name: 'Rohan Desai',
      email: 'employer@demo.dev',
      role: 'employer',
      company: 'Nimbus Labs',
      companyWebsite: 'https://nimbuslabs.example.com',
      avatarColor: '#8b5cf6',
    },
    {
      name: 'Anita Rao',
      email: 'anita@demo.dev',
      role: 'employer',
      company: 'Kettle & Co',
      companyWebsite: 'https://kettle.example.com',
      avatarColor: '#f59e0b',
    },
  ],
  jobseekers: [
    {
      name: 'Vikram Iyer',
      email: 'jobseeker@demo.dev',
      role: 'jobseeker',
      headline: 'Full-stack engineer · React + Node',
      skills: ['javascript', 'react', 'node', 'express', 'mongodb', 'typescript', 'docker', 'git'],
      avatarColor: '#0ea5e9',
    },
    {
      name: 'Sara Khan',
      email: 'sara@demo.dev',
      role: 'jobseeker',
      headline: 'Data engineer · Python & Spark',
      skills: ['python', 'sql', 'spark', 'aws', 'postgresql', 'pandas', 'docker'],
      avatarColor: '#10b981',
    },
    {
      name: 'Dev Menon',
      email: 'dev@demo.dev',
      role: 'jobseeker',
      headline: 'Frontend developer · design-minded',
      skills: ['javascript', 'react', 'css', 'tailwind', 'figma', 'accessibility'],
      avatarColor: '#ec4899',
    },
  ],
};

/**
 * Build a real, parseable PDF for each seeded candidate.
 *
 * Uses a FlateDecode content stream and a byte-accurate xref table — the shape
 * real PDF generators emit — so the seeded résumés genuinely exercise the
 * magic-byte check and the text extractor rather than standing in as inert
 * placeholders.
 */
function makeResumePdf(person) {
  const zlib = require('zlib');

  const lines = [
    `${person.name}`,
    `${person.headline}`,
    `Email: ${person.email}   Phone: +91 98765 43210`,
    `Skills: ${person.skills.join(', ')}`,
    'Experience: Delivered production features across the stack, working closely',
    'with design and product. Comfortable owning a service end to end.',
  ];

  // One Td-positioned line per row, escaped for PDF string syntax.
  const body = lines
    .map((line, i) => {
      const esc = line.replace(/([\\()])/g, '\\$1');
      return `BT /F1 12 Tf 50 ${760 - i * 22} Td (${esc}) Tj ET`;
    })
    .join('\n');

  const compressed = zlib.deflateSync(Buffer.from(body, 'latin1'));

  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'),
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
      'latin1'
    ),
    Buffer.concat([
      Buffer.from(`<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      compressed,
      Buffer.from('\nendstream', 'latin1'),
    ]),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 'latin1'),
  ];

  const chunks = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offsets = [];
  let cursor = chunks[0].length;

  objects.forEach((obj, i) => {
    offsets.push(cursor);
    const piece = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
      obj,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    chunks.push(piece);
    cursor += piece.length;
  });

  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(chunks);
}

async function seed({ connect = true } = {}) {
  if (isProd) throw new Error('Refusing to seed a production database.');

  if (connect) await connectDB();

  console.log('[seed] Clearing existing demo data…');
  await Promise.all([User.deleteMany({}), Job.deleteMany({}), Application.deleteMany({})]);

  console.log('[seed] Creating users…');
  // .create() so the pre-save hashing hook runs.
  const admin = await User.create({ ...PEOPLE.admin, password: DEMO_PASSWORD });
  const employers = [];
  for (const e of PEOPLE.employers) {
    // eslint-disable-next-line no-await-in-loop
    employers.push(await User.create({ ...e, password: DEMO_PASSWORD }));
  }
  const seekers = [];
  for (const s of PEOPLE.jobseekers) {
    // eslint-disable-next-line no-await-in-loop
    seekers.push(await User.create({ ...s, password: DEMO_PASSWORD }));
  }
  const [rohan, anita] = employers;
  const [vikram, sara, devm] = seekers;

  console.log('[seed] Creating jobs…');
  const JOBS = [
    // Rohan @ Nimbus Labs — approved
    {
      employer: rohan, status: 'approved', daysAgo: 12,
      title: 'Senior Full-Stack Engineer',
      location: 'Bengaluru, India', type: 'full-time', experienceLevel: 'senior',
      salaryMin: 2500000, salaryMax: 4000000,
      skills: ['javascript', 'typescript', 'react', 'node', 'mongodb', 'aws', 'docker'],
      description:
        'We are building the next generation of our developer platform and need someone comfortable across the stack. You will own features end to end, from schema design through to the React interface, and help set engineering standards as the team grows.',
    },
    {
      employer: rohan, status: 'approved', daysAgo: 6,
      title: 'DevOps Engineer',
      location: 'Remote (India)', type: 'remote', experienceLevel: 'mid',
      salaryMin: 1800000, salaryMax: 2800000,
      skills: ['aws', 'kubernetes', 'terraform', 'docker', 'ci/cd', 'linux'],
      description:
        'Own our deployment pipeline and cloud infrastructure. We run on AWS with Kubernetes, and we are looking for someone to bring rigour to our release process, observability and cost management.',
    },
    {
      employer: rohan, status: 'pending', daysAgo: 1,
      title: 'Machine Learning Engineer',
      location: 'Bengaluru, India', type: 'full-time', experienceLevel: 'senior',
      salaryMin: 3000000, salaryMax: 4500000,
      skills: ['python', 'pytorch', 'machine learning', 'nlp', 'aws'],
      description:
        'Join our applied ML team to build recommendation and search-ranking models. You will work with production data at scale and ship models that directly affect how customers discover our product.',
    },
    // Anita @ Kettle & Co
    {
      employer: anita, status: 'approved', daysAgo: 9,
      title: 'Frontend Developer (React)',
      location: 'Ahmedabad, India', type: 'full-time', experienceLevel: 'mid',
      salaryMin: 1200000, salaryMax: 1900000,
      skills: ['javascript', 'react', 'css', 'tailwind', 'accessibility', 'testing'],
      description:
        'We care a great deal about craft. This role suits someone who enjoys turning a considered design into an accessible, fast interface, and who has opinions about component APIs and testing.',
    },
    {
      employer: anita, status: 'approved', daysAgo: 3,
      title: 'Data Engineer',
      location: 'Pune, India', type: 'full-time', experienceLevel: 'mid',
      salaryMin: 1600000, salaryMax: 2400000,
      skills: ['python', 'sql', 'spark', 'postgresql', 'aws', 'kafka'],
      description:
        'Build and maintain the pipelines behind our analytics platform. You will model data warehouses, own ingestion reliability, and work closely with analysts who depend on what you build.',
    },
    {
      employer: anita, status: 'approved', daysAgo: 2,
      title: 'Backend Engineering Intern',
      location: 'Remote (India)', type: 'internship', experienceLevel: 'entry',
      salaryMin: 300000, salaryMax: 500000,
      skills: ['javascript', 'node', 'express', 'mongodb', 'git'],
      description:
        'A six-month internship for someone early in their career. You will ship real features with a mentor, learn how we review code, and get a genuine grounding in production backend work.',
    },
    {
      employer: anita, status: 'rejected', daysAgo: 5,
      title: 'Growth Hacker — Immediate Joiner!!!',
      location: 'Anywhere', type: 'contract', experienceLevel: 'entry',
      salaryMin: null, salaryMax: null,
      skills: ['seo'],
      description:
        'Looking for a rockstar ninja growth hacker to 10x our metrics. Unlimited earning potential, commission only, must be available at all hours and start immediately.',
      rejectionReason: 'Vague responsibilities, no salary range, and unrealistic availability expectations.',
    },
  ];

  const createdJobs = [];
  for (const j of JOBS) {
    const { employer, status, daysAgo, rejectionReason, ...rest } = j;
    // eslint-disable-next-line no-await-in-loop
    const job = await Job.create({
      ...rest,
      company: employer.company,
      postedBy: employer._id,
      status,
      moderatedBy: status === 'pending' ? null : admin._id,
      moderatedAt: status === 'pending' ? null : new Date(Date.now() - (daysAgo - 1) * day),
      rejectionReason: rejectionReason || null,
    });
    // Backdate through the driver: Mongoose treats createdAt as immutable, so an
    // update() would silently no-op and every job would look posted today.
    // eslint-disable-next-line no-await-in-loop
    await Job.collection.updateOne(
      { _id: job._id },
      { $set: { createdAt: new Date(Date.now() - daysAgo * day) } }
    );
    createdJobs.push(job);
  }

  console.log('[seed] Creating applications with résumés…');
  const APPLICATIONS = [
    { seeker: vikram, jobTitle: 'Senior Full-Stack Engineer', status: 'shortlisted', daysAgo: 8,
      coverLetter: 'I have spent the last four years building React and Node services at similar scale, and the platform work you describe is exactly what I want to do next.' },
    { seeker: vikram, jobTitle: 'Backend Engineering Intern', status: 'rejected', daysAgo: 1,
      coverLetter: 'Applying to keep options open, though I appreciate this is aimed at earlier-career candidates.' },
    { seeker: sara, jobTitle: 'Data Engineer', status: 'hired', daysAgo: 2,
      coverLetter: 'I have run Spark pipelines on AWS for three years and have owned ingestion reliability end to end.' },
    { seeker: sara, jobTitle: 'DevOps Engineer', status: 'applied', daysAgo: 4,
      coverLetter: 'Strong overlap with my infrastructure work — I would bring the pipeline rigour you are describing.' },
    { seeker: devm, jobTitle: 'Frontend Developer (React)', status: 'shortlisted', daysAgo: 5,
      coverLetter: 'Accessibility and component design are the parts of frontend work I care about most. This role reads like it was written for me.' },
    { seeker: devm, jobTitle: 'Senior Full-Stack Engineer', status: 'applied', daysAgo: 3,
      coverLetter: 'My backend experience is lighter than the posting asks for, but I am strong on the React side and keen to grow into the rest.' },
  ];

  let appCount = 0;
  for (const a of APPLICATIONS) {
    const job = createdJobs.find((j) => j.title === a.jobTitle);
    if (!job) continue;

    const pdf = makeResumePdf(a.seeker);
    // eslint-disable-next-line no-await-in-loop
    const resumeKey = await storage.save(pdf, `${a.seeker.name.replace(/\s+/g, '-')}-resume.pdf`);

    const { score, matched, missing } = scoreMatch(a.seeker.skills, job.skills);

    // eslint-disable-next-line no-await-in-loop
    const application = await Application.create({
      job: job._id,
      applicant: a.seeker._id,
      coverLetter: a.coverLetter,
      resumeKey,
      resumeOriginalName: `${a.seeker.name.replace(/\s+/g, '-')}-resume.pdf`,
      resumeMimeType: 'application/pdf',
      resumeSize: pdf.length,
      parsedSkills: a.seeker.skills,
      parsedEmail: a.seeker.email,
      parsedPhone: '+91 98765 43210',
      parseStatus: 'parsed',
      matchScore: score,
      matchedSkills: matched,
      missingSkills: missing,
      status: a.status,
      statusUpdatedAt: a.status === 'applied' ? null : new Date(Date.now() - (a.daysAgo - 1) * day),
    });

    // eslint-disable-next-line no-await-in-loop
    await Application.collection.updateOne(
      { _id: application._id },
      { $set: { createdAt: new Date(Date.now() - a.daysAgo * day) } }
    );
    appCount += 1;
  }

  // Keep the denormalised counters consistent with what we actually inserted.
  for (const job of createdJobs) {
    // eslint-disable-next-line no-await-in-loop
    const n = await Application.countDocuments({ job: job._id });
    // eslint-disable-next-line no-await-in-loop
    await Job.updateOne({ _id: job._id }, { $set: { applicationCount: n } });
  }

  console.log(`
  ✅ Seed complete.

     Users        : ${1 + employers.length + seekers.length}
     Jobs         : ${createdJobs.length}  (5 approved, 1 pending, 1 rejected)
     Applications : ${appCount}

     Log in with any of these (password: ${DEMO_PASSWORD})

       admin@demo.dev       Admin      — moderation queue, 1 job awaiting review
       employer@demo.dev    Employer   — Nimbus Labs, 3 postings
       anita@demo.dev       Employer   — Kettle & Co, 4 postings
       jobseeker@demo.dev   Jobseeker  — Vikram, 2 applications
       sara@demo.dev        Jobseeker  — Sara, 2 applications
       dev@demo.dev         Jobseeker  — Dev, 2 applications

     Try: log in as employer@demo.dev and confirm Anita's jobs are invisible.
     Try: POST /api/auth/register with "role":"admin" — you will get a jobseeker.
  `);

  if (connect) await disconnectDB();

  return { users: 1 + employers.length + seekers.length, jobs: createdJobs.length, applications: appCount };
}

module.exports = { seed, DEMO_PASSWORD, PEOPLE, makeResumePdf };

if (require.main === module) {
  seed().catch((err) => {
    console.error('[seed] Failed:', err.message);
    process.exit(1);
  });
}
