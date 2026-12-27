/**
 * Lane D — NFR-06 / AT-35 volume measurement on the local machine only.
 * Seeds 1,000 cases, 5,000 executed slots and 300 defects in the disposable *_test database,
 * then measures warm API calls from 5 concurrent signed-in users. Run it with nothing else active.
 * Usage: npm --prefix backend run perf:volume
 */
import { randomBytes } from 'node:crypto';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { hash } from '@node-rs/argon2';
import { prepareTestDatabase, testDatabaseUrl } from '../db/database';

const port = 4015;
const password = 'fixture-password-only';
const origin = 'http://localhost:3000';

async function main() {
  Object.assign(process.env, { DATABASE_URL: testDatabaseUrl(), PORT: String(port), HOST: '127.0.0.1', APP_ORIGIN: origin, NODE_ENV: 'test', LOG_REQUESTS: 'false', API_RATE_LIMIT_PER_MINUTE: '10000', LOGIN_RATE_LIMIT_PER_MINUTE: '1000' });
  process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
  await prepareTestDatabase();
  // The compiled build is measured: it is what runs in production, and tsx omits the metadata NestJS needs.
  const dist = join(__dirname, '..', '..', 'dist');
  const { start } = (await import(pathToFileURL(join(dist, 'main.js')).href)) as typeof import('../../src/main');
  const { Db } = (await import(pathToFileURL(join(dist, 'common', 'db.js')).href)) as typeof import('../../src/common/db');
  const { createProject } = await import('../db/project');
  const app = await start();
  const db = app.get(Db);
  const w = await createProject(db, ['QL', 'QA', 'PM', 'DEV', 'RM']);
  const base = { projectId: w.id, authorId: w.people.DEV };
  const env = await w.item('environments', 'ENV', 'Active');
  const build = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
  const policy = await w.item('policies', 'POL', 'Published', { passRate: 95, completion: 100, design: 100, high: 2 });
  const cycle = await w.item('cycles', 'CYC', 'Active', { buildId: build.id, environmentId: env.id });
  const reqs = await db.item.createManyAndReturn({ data: Array.from({ length: 200 }, (_, i) => ({ ...base, kind: 'requirements', key: 'R-' + i, title: 'Requirement ' + i, state: 'Approved', data: { acceptance: 'x' } })), select: { id: true } });
  const cases = await db.item.createManyAndReturn({ data: Array.from({ length: 1000 }, (_, i) => ({ ...base, kind: 'cases', key: 'C-' + i, title: 'Case ' + i, state: 'Approved', data: { steps: 'x', expected: 'x', priority: 'P' + (i % 4) } })), select: { id: true } });
  await db.link.createMany({ data: cases.map((c, i) => ({ projectId: w.id, sourceId: c.id, targetId: reqs[i % 200].id, sourceRevision: 1, targetRevision: 1 })) });
  const slots = await db.item.createManyAndReturn({
    data: Array.from({ length: 5000 }, (_, i) => ({ ...base, kind: 'slots', key: 'S-' + i, title: 'Slot ' + i, state: 'Passed', data: { caseId: cases[i % 1000].id, caseRevision: 1, cycleId: cycle.id, buildId: build.id, environmentId: env.id, assigneeId: w.people.QA, dataset: 'd' + Math.floor(i / 1000), category: 'Functional', mandatory: true, attempt: 1 } })),
    select: { id: true },
  });
  await db.version.createMany({ data: slots.map(s => ({ itemId: s.id, revision: 1, actorId: w.people.QA, action: 'record', title: 'Slot', state: 'Passed', data: {} })) });
  await db.item.createMany({ data: Array.from({ length: 300 }, (_, i) => ({ ...base, kind: 'defects', key: 'D-' + i, title: 'Defect ' + i, state: 'Closed', data: { severity: 'Major', priority: 'P2', buildId: build.id, notes: 'x' } })) });
  const release = await w.item('releases', 'REL', 'Testing', { buildId: build.id, environmentId: env.id, policyId: policy.id, policyRevision: 1, requirements: reqs.map(r => ({ id: r.id, revision: 1 })), slots: slots.map(s => s.id), baseline: 1, readiness: 1 });
  await db.$executeRaw`ANALYZE`;

  const passwordHash = await hash(password);
  const jars = await Promise.all(
    Object.values(w.people).map(async id => {
      const { email } = await db.user.update({ where: { id }, data: { passwordHash } });
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    }),
  );
  const p = `projects/${w.id}/`;
  const call = async (jar: string, path: string, body?: object) => {
    const csrf = /qg_csrf=([^;]+)/.exec(jar)![1];
    const began = performance.now();
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/${path}`, body ? { method: 'POST', headers: { cookie: jar, origin, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers: { cookie: jar } });
    const text = await res.text();
    if (!res.ok) throw new Error(path + ' ' + res.status + ' ' + text.slice(0, 200));
    return performance.now() - began;
  };
  const p95 = (times: number[]) => Math.round(times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]);
  const targets: [string, string, number, number][] = [
    ['case list', p + 'records/cases?limit=100&sort=priority', 750, 20],
    ['execution list, filtered', p + `records/slots?limit=100&assigneeId=${w.people.QA}`, 750, 20],
    ['defect search', p + 'records/defects?q=Defect%2029', 750, 20],
    ['case detail', p + 'records/cases/' + cases[500].id, 750, 20],
    ['gate summary', p + 'summary?release=' + release.id, 2000, 5],
    ['release dashboard', p + 'dashboard?release=' + release.id, 2000, 5],
    ['project RTM', p + 'rtm', 2000, 5],
  ];
  const rows = [];
  for (const [name, path, limit, rounds] of targets) {
    await call(jars[0], path);
    const times = (await Promise.all(jars.map(async jar => { const own = []; for (let i = 0; i < rounds; i++) own.push(await call(jar, path)); return own; }))).flat();
    rows.push({ name, samples: times.length, p95ms: p95(times), targetMs: limit, pass: p95(times) <= limit });
  }
  const evaluations = [];
  for (let revision = 1; revision <= 12; revision++) evaluations.push(await call(jars[0], `${p}records/releases/${release.id}/commands`, { action: 'evaluate', revision }));
  rows.push({ name: 'gate evaluation command', samples: 11, p95ms: p95(evaluations.slice(1)), targetMs: 2000, pass: p95(evaluations.slice(1)) <= 2000 });
  console.log(JSON.stringify({ machine: { cpu: cpus()[0].model, cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30), node: process.version }, dataset: { cases: 1000, slots: 5000, defects: 300, requirements: 200, users: 5 }, rows }, null, 1));
  await app.close();
  if (rows.some(r => !r.pass)) process.exitCode = 1;
}
main().catch(e => {
  console.error(e.message);
  process.exit(1);
});
