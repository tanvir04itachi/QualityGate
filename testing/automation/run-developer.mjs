import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, request } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url));
const backend = resolve(root, 'backend');
const here = resolve(root, 'testing/automation');
const source = parseEnv(await readFile(resolve(backend, '.env'), 'utf8'));
const database = new URL(source.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(database.hostname)) throw new Error('The developer runner requires loopback PostgreSQL.');
const frontend = resolve(root, 'frontend');
await readFile(resolve(frontend, '.next/BUILD_ID')).catch(() => {
  throw new Error('Build the local frontend first: npm --prefix frontend run build.');
});
const tag = randomBytes(5).toString('hex');
const label = 'workbook-' + tag;
database.pathname = '/qg_browser_' + tag + '_test';
const output = resolve(root, 'testing/reports/private/developer', label);
await mkdir(output, { recursive: true });
const env = {
  ...process.env,
  TEST_DATABASE_URL: database.href,
  DATABASE_URL: database.href,
  JWT_SECRET: randomBytes(32).toString('hex'),
  BOOTSTRAP_KEY: randomBytes(32).toString('hex'),
  API_RATE_LIMIT_PER_MINUTE: '10000',
  LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
  LOGIN_ACCOUNT_LIMIT: '1000',
  EMAIL_ENABLED: 'false',
  ATTACHMENTS_DIR: resolve(output, 'attachments'),
  DEMO_MAX_ACTIVE: '500',
  DEMO_DAILY_PER_CLIENT: '1000',
  QG_QA_PASSWORD: randomBytes(24).toString('base64url'),
  QG_BROWSER_FIXTURES: resolve(output, 'fixtures.json'),
  QG_DEVELOPER_RUN: label,
};

const children = new Set();
function processWith(args, cwd, extra, stdio = 'inherit') {
  const child = spawn(process.execPath, args, { cwd, env: { ...env, ...extra }, stdio, windowsHide: true });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
}
async function run(args, cwd, extra) {
  const [code] = await once(processWith(args, cwd, extra), 'exit');
  if (code !== 0) throw new Error(`${args[0]} exited with status ${code}`);
}
async function port(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

async function freePort() {
  const reservation = createServer();
  const selected = await port(reservation);
  await new Promise(resolve => reservation.close(resolve));
  return selected;
}
const apiPort = await freePort();
const uiPort = await freePort();
const api = new URL('http://127.0.0.1:' + apiPort);
const ui = new URL('http://127.0.0.1:' + uiPort);
const proxy = createServer((incoming, outgoing) => {
  if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
    outgoing.writeHead(400).end();
    return;
  }
  const target = incoming.url.startsWith('/api/v1/') ? api : ui;
  const upstream = request(target, { path: incoming.url, method: incoming.method, headers: { ...incoming.headers, host: target.host } }, response => {
    outgoing.writeHead(response.statusCode, response.headers);
    response.pipe(outgoing);
  });
  upstream.on('error', () => {
    if (!outgoing.headersSent) outgoing.writeHead(502);
    outgoing.end();
  });
  incoming.pipe(upstream);
});
const address = 'http://127.0.0.1:' + await port(proxy);
const runtime = { APP_ORIGIN: address, PORT: String(apiPort), HOST: '127.0.0.1', QG_BASE_URL: address };
function cleanup() {
  for (const child of children) child.kill();
  proxy.closeAllConnections();
  proxy.close();
}
function interrupt() {
  process.exitCode = 130;
  cleanup();
}
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  console.log('Developer artifacts: ' + output);
  await run(['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], backend, runtime);
  await run(['node_modules/tsx/dist/cli.mjs', 'test/db/browser-fixtures.ts'], backend, runtime);
  const server = processWith(['dist/main.js'], backend, runtime, ['ignore', 'ignore', 'inherit']);
  const web = processWith(['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(uiPort)], frontend,
    { API_ORIGIN: api.href.replace(/\/$/, '') }, ['ignore', 'ignore', 'inherit']);
  let ready = false;
  for (let attempt = 0; attempt < 300 && !ready; attempt++) {
    if (server.exitCode !== null || web.exitCode !== null) throw new Error('An isolated server stopped during startup.');
    ready = (await Promise.all(['/api/v1/health/ready', '/'].map(p => fetch(address + p).then(res => res.ok, () => false)))).every(Boolean);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!ready) throw new Error('The isolated API did not become ready.');
  await run(['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], here, runtime);
} finally {
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
  cleanup();
}
