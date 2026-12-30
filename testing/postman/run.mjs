/**
 * Runs the Postman collections with Newman.
 *   node testing/postman/run.mjs                 every module, on a private API and database
 *   node testing/postman/run.mjs 13 releases     only modules whose file name contains 13 or "releases"
 *   node testing/postman/run.mjs --url http://127.0.0.1:4000/api/v1   against an API that is already running
 * The private database (qualitygate_postman) is rebuilt on every run; the development database is not touched.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const backend = join(root, 'backend');
const load = createRequire(join(backend, 'package.json'));
const args = process.argv.slice(2);
const at = args.indexOf('--url');
const external = at >= 0 ? args.splice(at, 2)[1] : null;
const loopback = ['127.0.0.1', 'localhost'];
if (at >= 0 && !(external && loopback.includes(new URL(external).hostname))) throw new Error('--url needs a local API address.');

const files = readdirSync(join(here, 'collections')).filter(f => f.endsWith('.json') && (!args.length || args.some(a => f.includes(a)))).sort();
if (!files.length) throw new Error('No collection matches ' + args.join(', '));
mkdirSync(join(root, '.local'), { recursive: true });
const work = mkdtempSync(join(root, '.local', 'postman-'));
let api;

/** Rebuild the private database, add the fixture accounts and start the compiled API. */
async function startApi() {
  load('dotenv').config({ path: join(backend, '.env'), quiet: true });
  const url = new URL(process.env.DATABASE_URL);
  if (!loopback.includes(url.hostname)) throw new Error('DATABASE_URL must be a local database.');
  const { PrismaClient } = load('@prisma/client');
  const client = path => { const u = new URL(url); u.pathname = path; return { href: u.href, db: new PrismaClient({ datasources: { db: { url: u.href } } }) }; };
  const server = client('/postgres');
  await server.db.$executeRawUnsafe('DROP DATABASE IF EXISTS qualitygate_postman WITH (FORCE)');
  await server.db.$executeRawUnsafe('CREATE DATABASE qualitygate_postman');
  await server.db.$disconnect();
  const target = client('/qualitygate_postman');
  const env = {
    ...process.env, DATABASE_URL: target.href, PORT: '4100', HOST: '127.0.0.1', APP_ORIGIN: 'http://localhost:3000', NODE_ENV: 'development',
    JWT_SECRET: randomBytes(32).toString('hex'), ATTACHMENTS_ENABLED: 'true', ATTACHMENTS_DIR: join(work, 'attachments'), EMAIL_ENABLED: 'false', LOG_REQUESTS: 'false',
    // All modules run from one address within a minute.
    API_RATE_LIMIT_PER_MINUTE: '10000', LOGIN_RATE_LIMIT_PER_MINUTE: '1000', LOGIN_ACCOUNT_LIMIT: '1000', DEMO_DAILY_PER_CLIENT: '1000', DEMO_MAX_ACTIVE: '500',
  };
  execFileSync(process.execPath, [join(backend, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], { cwd: backend, env, stdio: 'pipe' });
  const password = randomBytes(24).toString('base64url');
  const { seedWorkspace } = load('./dist/modules/workspaces/seed.js');
  const passwordHash = await load('@node-rs/argon2').hash(password);
  await target.db.$transaction(tx => seedWorkspace(tx, false, passwordHash), { timeout: 30000 });
  await target.db.$disconnect();
  const base = 'http://127.0.0.1:4100/api/v1';
  if (await fetch(base + '/health/live').then(() => true, () => false)) throw new Error('Port 4100 is already in use.');
  api = spawn(process.execPath, ['dist/main.js'], { cwd: backend, env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 60; i++) {
    if (api.exitCode !== null) break;
    if (await fetch(base + '/health/ready').then(r => r.ok, () => false)) return { base, password };
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('The API did not start. Run npm --prefix backend run build first.');
}

function newman(file, environment) {
  const report = join(work, file + '.report');
  const q = s => `"${s}"`;
  const command = ['newman run', q(join(here, 'collections', file)), '-e', q(environment), '-r json --reporter-json-export', q(report)].join(' ');
  return new Promise(done => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', d => (output += d));
    child.stderr.on('data', d => (output += d));
    child.on('close', () => {
      try {
        const { run } = JSON.parse(readFileSync(report, 'utf8'));
        done({ file, requests: run.stats.requests.total, checks: run.stats.assertions.total, failures: run.failures.map(f => `${f.source?.name ?? ''}: ${f.error.test ?? f.error.name} (${f.error.message})`) });
      } catch {
        done({ file, requests: 0, checks: 0, failures: ['Newman did not run. Install it with: npm install -g newman. ' + output.slice(0, 300)] });
      }
    });
  });
}

/** API routes from the OpenAPI contract that no collection calls. */
function uncalled() {
  const calls = [];
  const collect = items => { for (const i of items) if (i.item) collect(i.item); else calls.push(`${i.request.method} /${i.request.url.path.join('/')}`); };
  for (const f of files) collect(JSON.parse(readFileSync(join(here, 'collections', f), 'utf8')).item);
  const { paths } = JSON.parse(readFileSync(join(root, 'docs/api/openapi.json'), 'utf8'));
  return Object.entries(paths).flatMap(([path, methods]) => Object.keys(methods).map(m => `${m.toUpperCase()} ${path.replace(/^\/api\/v1/, '')}`))
    .filter(route => !calls.some(call => new RegExp('^' + route.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(call)));
}

const started = Date.now();
try {
  let base = external, password = '';
  if (external) password = /^Password: (.+)$/m.exec(readFileSync(join(root, '.local/qa-accounts.txt'), 'utf8'))[1].trim();
  else ({ base, password } = await startApi());
  const environment = JSON.parse(readFileSync(join(here, 'QualityGate-local.postman_environment.json'), 'utf8'));
  for (const v of environment.values) if (v.key === 'baseUrl') v.value = base; else if (v.key === 'qaPassword') v.value = password;
  const envFile = join(work, 'environment.json');
  writeFileSync(envFile, JSON.stringify(environment), { mode: 0o600 });
  const queue = [...files], results = [];
  const worker = async () => { for (let f; (f = queue.shift()); ) results.push(await newman(f, envFile)); };
  await Promise.all(Array.from({ length: 4 }, worker));
  results.sort((a, b) => a.file.localeCompare(b.file));
  let failed = 0;
  for (const r of results) {
    console.log(`${r.failures.length ? 'FAIL' : 'PASS'}  ${r.file.replace('.postman_collection.json', '').padEnd(34)} ${String(r.requests).padStart(3)} requests  ${String(r.checks).padStart(4)} checks`);
    for (const f of r.failures) console.log('        ' + f);
    failed += r.failures.length;
  }
  // Only a run of every module can say that a route is missing.
  if (!args.length) for (const route of uncalled()) { console.log('FAIL  No request calls ' + route); failed++; }
  const sum = k => results.reduce((n, r) => n + r[k], 0);
  console.log(`\n${results.length} modules, ${sum('requests')} requests, ${sum('checks')} checks, ${failed} failed, ${Math.round((Date.now() - started) / 1000)} s`);
  process.exitCode = failed ? 1 : 0;
} finally {
  if (api && api.exitCode === null) { api.kill(); await new Promise(r => api.once('exit', r)); }
  // The work folder holds the generated password, session cookies and uploaded test files.
  rmSync(work, { recursive: true, force: true });
}
