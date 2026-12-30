/**
 * NFR-21: checks one commit locally and records the result for it. Nothing is deployed or sent anywhere.
 *   node scripts/release-check.mjs            all checks
 *   node scripts/release-check.mjs --quick    without the unit tests, lint and web build
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = resolve(root, 'backend');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const quick = process.argv.includes('--quick');

const commit = git('rev-parse', 'HEAD');
const changed = git('status', '--porcelain');
if (changed) {
  console.error('Commit or remove these changes first, so that the result belongs to one commit:\n' + changed);
  process.exit(1);
}

// Loading the database client copies backend/.env into process.env. The web build must not get those values.
const environment = { ...process.env };
const { PrismaClient } = createRequire(resolve(backend, 'package.json'))('@prisma/client');
const raw = process.env.DATABASE_URL ?? /^DATABASE_URL="?([^"\r\n]+)/m.exec(readFileSync(resolve(backend, '.env'), 'utf8'))?.[1];
const target = new URL(raw);
if (!['127.0.0.1', 'localhost'].includes(target.hostname)) throw new Error('The trial migration only runs on a local database server.');
const name = `qualitygate_release_${Date.now()}_test`;
target.pathname = '/postgres';
const server = new PrismaClient({ datasourceUrl: target.href });
target.pathname = '/' + name;

const steps = [];
function step(label, args, cwd = root, env = {}) {
  const started = Date.now();
  const npm = args[0] === 'npm';
  const done = spawnSync(npm ? 'npm' : process.execPath, args.slice(1), { cwd, env: { ...environment, ...env }, encoding: 'utf8', shell: npm && process.platform === 'win32' });
  const passed = done.status === 0;
  steps.push({ label, passed, seconds: Math.round((Date.now() - started) / 1000) });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
  if (!passed) console.error((done.stdout + done.stderr).split('\n').slice(-25).join('\n'));
  return passed;
}
const migrations = git('ls-files', 'backend/prisma/migrations').split('\n').filter(f => f.endsWith('.sql'));
let passed = false;
try {
  await server.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  // The order matters: nothing after a failed migration can approve the commit.
  passed =
    step('Migrations on an empty database', ['node', resolve(backend, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], backend, { DATABASE_URL: target.href }) &&
    step('API build', ['npm', '--prefix', 'backend', 'run', 'build']) &&
    step('API contract is current', ['npm', '--prefix', 'backend', 'run', 'openapi:check']) &&
    (quick ||
      (step('Lint', ['npm', '--prefix', 'backend', 'run', 'lint']) &&
        step('Unit tests', ['npm', '--prefix', 'backend', 'test']) &&
        step('Web build', ['npm', '--prefix', 'frontend', 'run', 'build'])));
} finally {
  await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await server.$disconnect();
}
const folder = resolve(root, '.local/release-checks');
mkdirSync(folder, { recursive: true });
const file = resolve(folder, commit + '.json');
writeFileSync(file, JSON.stringify({ commit, checkedAt: new Date().toISOString(), quick, passed, migrations, steps }, null, 2) + '\n');
console.log(`${passed ? 'Passed' : 'Not passed'} for commit ${commit.slice(0, 7)}. Recorded in ${file}`);
process.exitCode = passed ? 0 : 1;
