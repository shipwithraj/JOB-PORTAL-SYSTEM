#!/usr/bin/env node
'use strict';

/**
 * One-command launcher: starts the API and the web client together and streams
 * both logs, colour-coded, into a single terminal.
 *
 *   npm run dev
 *
 * Deliberately dependency-free (no concurrently/nodemon at the root) so it works
 * immediately after cloning, on any platform, with nothing extra installed.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

const ROOT = __dirname;
const SERVER_DIR = path.join(ROOT, 'server');
const CLIENT_DIR = path.join(ROOT, 'client');

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

const isWindows = process.platform === 'win32';
const npm = isWindows ? 'npm.cmd' : 'npm';

function line(msg = '') {
  process.stdout.write(msg + '\n');
}

/* ------------------------- preflight checks ------------------------- */

const major = Number(process.versions.node.split('.')[0]);
if (major < 18) {
  line(`${C.red}✗ Node ${process.versions.node} detected. This project needs Node 18 or newer.${C.reset}`);
  line(`  Download it from https://nodejs.org`);
  process.exit(1);
}

const missing = [];
if (!fs.existsSync(path.join(SERVER_DIR, 'node_modules'))) missing.push('server');
if (!fs.existsSync(path.join(CLIENT_DIR, 'node_modules'))) missing.push('client');

if (missing.length) {
  line('');
  line(`${C.yellow}Dependencies are not installed yet (${missing.join(' and ')}).${C.reset}`);
  line(`Run ${C.bold}npm run setup${C.reset} first, then ${C.bold}npm run dev${C.reset}.`);
  line('');
  process.exit(1);
}

/**
 * Resolve a free port, starting from `preferred` and counting upward.
 *
 * Binds a throwaway listener rather than probing with a client socket: a
 * connect-probe reports "free" on timeout, which is wrong on hosts that
 * silently drop packets, and it cannot detect a socket bound to a different
 * interface. Binding is the same check the real server will perform.
 */
function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => tester.close(() => resolve(true)))
      .listen(port, '0.0.0.0');
  });
}

async function findFreePort(preferred, attempts = 15) {
  for (let port = preferred; port < preferred + attempts; port += 1) {
    // eslint-disable-next-line no-await-in-loop
    if (await isPortFree(port)) return port;
  }
  return null;
}

/* ------------------------------- run -------------------------------- */

const children = [];
let shuttingDown = false;

function prefixStream(stream, label, colour, out = process.stdout) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const l of lines) {
      if (l.trim() === '') out.write('\n');
      else out.write(`${colour}${label}${C.reset} ${l}\n`);
    }
  });
}

function launch(name, dir, args, colour, env = {}) {
  const child = spawn(npm, args, {
    cwd: dir,
    env: { ...process.env, FORCE_COLOR: '1', ...env },
    shell: isWindows,
  });

  prefixStream(child.stdout, name, colour);
  prefixStream(child.stderr, name, colour, process.stderr);

  child.on('exit', (code) => {
    if (shuttingDown) return;
    if (code !== 0 && code !== null) {
      line(`${C.red}✗ ${name.trim()} exited with code ${code}.${C.reset}`);
      shutdown(1);
    }
  });

  children.push(child);
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  line(`\n${C.dim}Shutting down…${C.reset}`);
  for (const c of children) {
    try {
      if (isWindows) spawn('taskkill', ['/pid', c.pid, '/f', '/t']);
      else process.kill(-c.pid, 'SIGTERM');
    } catch {
      try {
        c.kill('SIGTERM');
      } catch {
        /* already gone */
      }
    }
  }
  setTimeout(() => process.exit(code), 700);
}

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => shutdown(0));

(async () => {
  const preferredApi = Number(process.env.PORT) || 5001;
  const apiPort = (await findFreePort(preferredApi)) || preferredApi;
  const webPort = (await findFreePort(5174)) || 5174;

  line('');
  line(`${C.bold}${C.cyan}  Hirely — Job Portal System${C.reset}`);
  line(`${C.dim}  Starting the API and the web client…${C.reset}`);
  if (apiPort !== preferredApi) {
    line(`${C.yellow}  Port ${preferredApi} was busy — using ${apiPort} for the API instead.${C.reset}`);
  }
  if (webPort !== 5174) {
    line(`${C.yellow}  Port 5174 was busy — using ${webPort} for the web client instead.${C.reset}`);
  }
  line('');

  launch(' api  ', SERVER_DIR, ['run', 'dev'], C.magenta, {
    PORT: String(apiPort),
    // Keep the client origin allowed even if the port shifted.
    CORS_ORIGINS: [
      `http://localhost:${webPort}`,
      `http://127.0.0.1:${webPort}`,
      process.env.CORS_ORIGINS || '',
    ]
      .filter(Boolean)
      .join(','),
  });

  // Give the API a head start so its banner prints before Vite's.
  setTimeout(() => {
    launch(' web  ', CLIENT_DIR, ['run', 'dev', '--', '--port', String(webPort), '--strictPort'], C.blue, {
      // The dev proxy needs to know where the API actually landed.
      VITE_DEV_API_PORT: String(apiPort),
    });

    setTimeout(() => {
      line('');
      line(`${C.green}${C.bold}  ➜  Open  http://localhost:${webPort}${C.reset}`);
      line('');
      line(`${C.dim}     Demo accounts — password ${C.reset}Password123`);
      line(`${C.dim}       jobseeker@demo.dev ${C.reset}browse, apply, track applications`);
      line(`${C.dim}       employer@demo.dev  ${C.reset}post jobs, review ranked candidates`);
      line(`${C.dim}       admin@demo.dev     ${C.reset}moderate the job queue`);
      line('');
      line(`${C.dim}     Press Ctrl+C to stop both servers.${C.reset}`);
      line('');
    }, 2500);
  }, 1200);
})();
