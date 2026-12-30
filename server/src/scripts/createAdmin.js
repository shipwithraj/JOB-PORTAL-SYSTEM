#!/usr/bin/env node
'use strict';

/**
 * Out-of-band admin provisioning — the replacement for the audit's Critical
 * finding SEC2-1.
 *
 * The previous build let anyone POST {"role":"admin"} to /api/auth/register and
 * become a moderator. That path is now closed at two layers, which means there
 * must be a deliberate, offline way to create the first admin. This is it.
 *
 *   npm run create-admin
 *   npm run create-admin -- --email=me@site.com --name="Admin" --password=Secret123
 *
 * Requires shell access to the server, so it cannot be triggered over HTTP.
 */

const readline = require('readline');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');

function parseArgs() {
  const out = {};
  for (const arg of process.argv.slice(2)) {
    const m = arg.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function ask(question, { silent = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    if (!silent) {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer.trim());
      });
      return;
    }
    // Mask password input.
    const onData = (char) => {
      if (['\n', '\r', '\u0004'].includes(char.toString())) process.stdin.pause();
      else process.stdout.write('\x1b[2K\x1b[200D' + question + '*'.repeat(rl.line.length));
    };
    process.stdin.on('data', onData);
    rl.question(question, (answer) => {
      process.stdin.removeListener('data', onData);
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

function validPassword(pw) {
  return pw.length >= 8 && /[a-zA-Z]/.test(pw) && /[0-9]/.test(pw);
}

(async () => {
  const args = parseArgs();
  console.log('\n  Create an administrator account\n  ───────────────────────────────');

  const name = args.name || (await ask('  Name           : '));
  const email = (args.email || (await ask('  Email          : '))).toLowerCase();
  const password = args.password || (await ask('  Password       : ', { silent: true }));

  if (!name || name.length < 2) throw new Error('Name must be at least 2 characters');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address');
  if (!validPassword(password)) {
    throw new Error('Password must be at least 8 characters and contain a letter and a number');
  }

  await connectDB();

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role === 'admin') {
      console.log(`\n  ℹ  ${email} is already an administrator. Nothing to do.\n`);
      await disconnectDB();
      return;
    }
    // Promoting an existing account is a legitimate, deliberate admin action.
    existing.role = 'admin';
    await existing.save();
    console.log(`\n  ✅ Promoted existing account ${email} to administrator.\n`);
    await disconnectDB();
    return;
  }

  await User.create({ name, email, password, role: 'admin' });

  console.log(`
  ✅ Administrator created.

     Email : ${email}
     Role  : admin

     Sign in at the web client and open the Admin dashboard to moderate jobs.
`);

  await disconnectDB();
})().catch(async (err) => {
  console.error(`\n  ✗ ${err.message}\n`);
  try {
    await disconnectDB();
  } catch { /* ignore */ }
  process.exit(1);
});
