/**
 * Lane D — HTTP checks through the real application: cross-tenant isolation of every
 * project-scoped read route, sessions, rate limits, error shape, logs and organization audit.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { NestExpressApplication } from '@nestjs/platform-express';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { testDatabaseUrl } from './database';
import { createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.API_RATE_LIMIT_PER_MINUTE = '10000';
process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '1000';
process.env.LOGIN_ACCOUNT_LIMIT = '4';
process.env.LOG_REQUESTS = 'true';
// Attachments are off by default; the isolation sweep must reach the route itself.
process.env.ATTACHMENTS_ENABLED = 'true';

import { Db } from '../../src/common/db';
import { build, openapi } from '../../src/main';

const password = 'fixture-password-only';
let app: NestExpressApplication;
let db: Db;
let passwordHash: string;
const lines: string[] = [];
beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(line => void lines.push(String(line)));
  app = await build();
  await app.init();
  db = app.get(Db);
  passwordHash = await hash(password);
});
afterAll(async () => {
  await app.close();
  jest.restoreAllMocks();
});

type Jar = Record<string, string>;
const keep = (jar: Jar, res: request.Response) => {
  for (const c of (res.headers['set-cookie'] as unknown as string[]) || []) {
    const [k, v] = c.split(';')[0].split('=');
    jar[k] = v;
  }
};
const cookies = (jar: Jar) => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
const http = () => request(app.getHttpServer());
const get = (jar: Jar, path: string) => http().get('/api/v1/' + path).set('cookie', cookies(jar));
const post = (jar: Jar, path: string, body: object = {}) =>
  http().post('/api/v1/' + path).set('cookie', cookies(jar)).set('origin', 'http://localhost:3000').set('x-csrf-token', jar.qg_csrf || '').send(body);
async function signIn(userId: string) {
  const { email } = await db.user.update({ where: { id: userId }, data: { passwordHash } });
  const jar: Jar = {};
  const res = await post(jar, 'auth/login', { email, password });
  expect(res.status).toBe(201);
  keep(jar, res);
  return jar;
}

/** One record of every kind that a route can address. */
async function populated() {
  const w = await createProject(db, ['PM', 'QL', 'QA', 'DEV', 'RM', 'AU']);
  const ids: Record<string, string> = {};
  for (const [kind, prefix, state] of [
    ['requirements', 'REQ', 'Approved'], ['cases', 'TC', 'Approved'], ['plans', 'PLAN', 'Active'], ['cycles', 'CYC', 'Active'], ['slots', 'SLOT', 'Passed'],
    ['defects', 'BUG', 'New'], ['releases', 'REL', 'Draft'], ['builds', 'BLD', 'Available'], ['modules', 'MOD', 'Active'], ['policies', 'POL', 'Published'],
  ])
    ids[kind] = (await w.item(kind, prefix, state, {}, 1, 'SECRET-' + w.id)).id;
  const evaluation = await db.evaluation.create({ data: { projectId: w.id, releaseId: ids.releases, baseline: 1, readiness: 1, policyId: ids.policies, policyRevision: 1, fingerprint: 'x', outcome: 'Blocked', result: {}, trigger: 'fixture' } });
  const file = await db.attachment.create({ data: { projectId: w.id, itemId: ids.defects, uploaderId: w.people.QA, name: 'x.txt', mime: 'text/plain', size: 1, sha256: 'x', storageKey: evaluation.id } });
  return { w, ids, evaluation: evaluation.id, file: file.id };
}

describe('AT-02 cross-tenant reads over HTTP', () => {
  it('never returns another tenant’s data from any project-scoped GET route', async () => {
    const a = await populated();
    const b = await populated();
    // A member of A holding every role, so only tenant scope can refuse the request.
    for (const role of ['QL', 'QA', 'DEV', 'RM', 'AU', 'AE']) await db.grant.upsert({ where: { projectId_userId_role: { projectId: a.w.id, userId: a.w.people.PM, role } }, create: { projectId: a.w.id, userId: a.w.people.PM, role }, update: {} });
    const jar = await signIn(a.w.people.PM);
    const routes = Object.entries(openapi(app).paths).filter(([path, ops]) => ops.get && path.includes('{projectId}')).map(([path]) => path.replace('/api/v1/', ''));
    expect(routes.length).toBeGreaterThan(30);
    const query = (path: string, x: typeof a) =>
      path.endsWith('releases/compare') ? `?a=${x.ids.releases}&b=${x.ids.releases}` : path.endsWith('cycles/compare') ? `?a=${x.ids.cycles}&b=${x.ids.cycles}` : path.endsWith('{id}/compare') ? '?from=1&to=1' : path.endsWith('summary.csv') ? `?release=${x.ids.releases}` : '';
    const fill = (path: string, project: string, x: typeof a, kind = 'defects') =>
      path
        .replace('{orgId}', x.w.orgId).replace('{projectId}', project).replace('{kind}', kind).replace('{id}', x.ids[kind]).replace('{releaseId}', x.ids.releases).replace('{cycleId}', x.ids.cycles)
        .replace('{planId}', x.ids.plans).replace('{caseId}', x.ids.cases).replace('{evaluationId}', x.evaluation).replace('{attachmentId}', x.file).replace('{userId}', x.w.people.QA).replace('{dataset}', 'defects') + query(path, x);
    for (const path of routes) {
      const direct = await get(jar, fill(path, b.w.id, b));
      expect([path, direct.status]).toEqual([path, 404]);
      // Own project with the other tenant's record ids: refused, or answered without foreign content.
      const mixed = await get(jar, fill(path, a.w.id, b));
      expect([path, JSON.stringify(mixed.body) + (mixed.text ?? '')]).not.toEqual([path, expect.stringContaining('SECRET-' + b.w.id)]);
      if (/\{(id|releaseId|cycleId|planId|caseId|evaluationId|attachmentId|userId)\}/.test(path) && !path.endsWith('evaluations')) expect([path, mixed.status < 400]).toEqual([path, false]);
    }
    for (const kind of Object.keys(b.ids)) expect((await get(jar, `projects/${a.w.id}/records/${kind}/${b.ids[kind]}`)).status).toBe(404);
    const search = await get(jar, `projects/${a.w.id}/records/cases?q=SECRET-${b.w.id}`);
    expect(search.body).toEqual({ total: 0, items: [] });
  });

  it('refuses writes to another tenant and changes nothing', async () => {
    const [a, b] = [await populated(), await populated()];
    const jar = await signIn(a.w.people.QL);
    const body = { action: 'triage', revision: 1, notes: 'x' };
    expect((await post(jar, `projects/${b.w.id}/records/defects/${b.ids.defects}/commands`, body)).status).toBe(404);
    expect((await post(jar, `projects/${a.w.id}/records/defects/${b.ids.defects}/commands`, body)).status).toBe(404);
    expect((await db.item.findUniqueOrThrow({ where: { id: b.ids.defects } })).revision).toBe(1);
  });
});

describe('Sessions and request protection', () => {
  let w: Fixture;
  beforeAll(async () => {
    w = await createProject(db, ['QL', 'QA', 'PM']);
  });

  it('NFR-03 accepts one of two concurrent refreshes and revokes the family when a rotated credential is replayed', async () => {
    const old = await signIn(w.people.QL);
    const both = await Promise.all([post(old, 'auth/refresh'), post(old, 'auth/refresh')]);
    expect(both.map(r => r.status).sort()).toEqual([201, 401]);
    const fresh = { ...old };
    keep(fresh, both.find(r => r.status === 201)!);
    // Within the grace period a duplicate refresh does not sign the user out.
    expect((await get(fresh, 'me')).status).toBe(200);
    await db.usedRefresh.updateMany({ where: { userId: w.people.QL }, data: { usedAt: new Date(Date.now() - 60000) } });
    expect((await post(old, 'auth/refresh')).status).toBe(401);
    expect((await get(fresh, 'me')).status).toBe(401);
    expect(await db.securityEvent.count({ where: { userId: w.people.QL, action: 'Refresh credential reuse detected' } })).toBe(1);
  });

  it('AT-34 rejects a wrong origin or CSRF token without changing state', async () => {
    const jar = await signIn(w.people.PM);
    const path = `/api/v1/projects/${w.id}/records/requirements`;
    const body = { title: 'Forged', data: { acceptance: 'x' } };
    expect((await http().post(path).set('cookie', cookies(jar)).set('origin', 'http://evil.test').set('x-csrf-token', jar.qg_csrf).send(body)).status).toBe(403);
    expect((await http().post(path).set('cookie', cookies(jar)).set('origin', 'http://localhost:3000').set('x-csrf-token', 'wrong').send(body)).status).toBe(403);
    expect(await db.item.count({ where: { projectId: w.id, title: 'Forged' } })).toBe(0);
  });

  it('§8.1 reports field errors, and the current revision on a stale write', async () => {
    const jar = await signIn(w.people.PM);
    const bad = await post(jar, `projects/${w.id}/records/requirements`, { title: 'R', data: {} });
    expect(bad.body).toMatchObject({ code: 'QG_400', fieldErrors: [{ field: 'acceptance' }], requestId: expect.any(String) });
    const made = await post(jar, `projects/${w.id}/records/requirements`, { title: 'R', data: { acceptance: 'x' } });
    const stale = await post(jar, `projects/${w.id}/records/requirements/${made.body.id}/commands`, { action: 'submit', revision: 9 });
    expect(stale.body).toMatchObject({ code: 'QG_409', currentRevision: 1 });
  });

  it('NFR-04 limits sign-in attempts per account with retry guidance; NFR-14 logs contain no credentials', async () => {
    const { email } = await db.user.update({ where: { id: w.people.QA }, data: { passwordHash } });
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push(await post({}, 'auth/login', { email, password: 'wrong-' + password }));
    expect(tries.map(r => r.status)).toEqual([401, 401, 401, 401, 429]);
    expect(Object.keys(tries[4].headers).some(h => h.startsWith('retry-after'))).toBe(true);
    const last = JSON.parse(lines.at(-1)!);
    expect(last).toMatchObject({ event: 'request', method: 'POST', path: '/api/v1/auth/login', status: 429, requestId: expect.any(String), durationMs: expect.any(Number) });
    expect(lines.join('\n')).not.toContain(password);
    expect(lines.join('\n')).not.toContain(email);
  });
});

describe('Interrupted and oversized requests', () => {
  it('AT-37 answers 503 while the database is away, writes nothing, and works again afterwards', async () => {
    const w = await createProject(db, ['PM']);
    const jar = await signIn(w.people.PM);
    const create = () => post(jar, `projects/${w.id}/records/requirements`, { title: 'R', data: { acceptance: 'x' } });
    const away = () => Promise.reject(new Prisma.PrismaClientInitializationError('gone', '6', 'P1001'));
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const spies = [logged, jest.spyOn(db, '$transaction').mockImplementation(away), jest.spyOn(db, '$queryRaw').mockImplementation(away as never)];
    try {
      expect((await http().get('/api/v1/health/live')).status).toBe(200);
      expect((await http().get('/api/v1/health/ready')).status).toBe(503);
      const res = await create();
      expect([res.status, res.body.code]).toEqual([503, 'QG_503']);
      expect(res.body.message).toMatch(/try again/i);
      expect(JSON.stringify(res.body)).not.toMatch(/gone|prisma/i);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('PrismaClientInitializationError'));
    } finally {
      spies.forEach(s => s.mockRestore());
    }
    expect(await db.item.count({ where: { projectId: w.id } })).toBe(0);
    expect((await create()).status).toBe(201);
  });

  it('E2E-15 a repeated write after a lost response or a renewed session is stored once', async () => {
    const w = await createProject(db, ['PM']);
    const jar = await signIn(w.people.PM);
    const send = (acceptance = 'x') => post(jar, `projects/${w.id}/records/requirements`, { title: 'R', data: { acceptance } }).set('idempotency-key', 'retry-1');
    const first = await send();
    await db.session.updateMany({ where: { userId: w.people.PM }, data: { expiresAt: new Date(Date.now() + 60000) } });
    const access = jar.qg_access;
    delete jar.qg_access;
    expect((await send()).status).toBe(401);
    jar.qg_access = access;
    const renewed = await post(jar, 'auth/refresh');
    expect(renewed.status).toBe(201);
    keep(jar, renewed);
    const again = await send();
    expect([again.status, again.body.id]).toEqual([201, first.body.id]);
    expect((await send('changed')).status).toBe(409);
    expect(await db.item.count({ where: { projectId: w.id } })).toBe(1);
  });

  it('AT-40 refuses a malformed body with 400 and an oversized one with 413, storing nothing', async () => {
    const w = await createProject(db, ['AE']);
    const jar = await signIn(w.people.AE);
    const path = `projects/${w.id}/records/automation`;
    const raw = (body: string) => http().post('/api/v1/' + path).set('cookie', cookies(jar)).set('origin', 'http://localhost:3000').set('x-csrf-token', jar.qg_csrf).set('content-type', 'application/json').set('idempotency-key', randomUUID()).send(body);
    expect((await raw('{"title":')).status).toBe(400);
    const res = await raw(JSON.stringify({ title: 'x'.repeat(16 * 1024 * 1024) }));
    expect([res.status, res.body.code]).toEqual([413, 'QG_413']);
    expect(await db.item.count({ where: { projectId: w.id } })).toBe(0);
  });
});

describe('Organization administration', () => {
  it('shows organization audit only to OAs and appointed auditors, and records auditor access', async () => {
    const w = await createProject(db, ['PM', 'AU', 'QA']);
    await db.membership.update({ where: { orgId_userId: { orgId: w.orgId, userId: w.people.PM } }, data: { admin: true } });
    const [owner, auditor] = [await signIn(w.people.PM), await signIn(w.people.AU)];
    const path = `organizations/${w.orgId}/audit`;
    expect((await post(owner, `organizations/${w.orgId}/settings`, { name: 'Renamed' })).status).toBe(201);
    expect((await get(auditor, path)).status).toBe(403);
    await post(owner, `organizations/${w.orgId}/auditors`, { userId: w.people.AU, auditor: true });
    expect((await get(auditor, path)).body.items.map((e: { action: string }) => e.action)).toEqual(['Organization auditor appointed', 'Organization renamed']);
    expect((await get(owner, path)).body.items[0].action).toBe('Organization audit viewed');
    const outsider = await createProject(db, ['PM']);
    expect((await get(await signIn(outsider.people.PM), path)).status).toBe(404);
    const row = await db.orgEvent.findFirstOrThrow({ where: { orgId: w.orgId } });
    await expect(db.orgEvent.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });

  it('AT-03 keeps at least one active administrator under concurrent demotion', async () => {
    const w = await createProject(db, ['PM', 'QL']);
    await db.membership.updateMany({ where: { orgId: w.orgId }, data: { admin: true } });
    const [x, y] = [await signIn(w.people.PM), await signIn(w.people.QL)];
    const path = `organizations/${w.orgId}/members/admin`;
    await Promise.all([post(x, path, { userId: w.people.PM, admin: false }), post(y, path, { userId: w.people.QL, admin: false })]);
    expect(await db.membership.count({ where: { orgId: w.orgId, admin: true, active: true } })).toBe(1);
  });

  it('FR-01-09 / FR-16-08 verifies email once and limits the portfolio to granted projects', async () => {
    const w = await createProject(db, ['QA']);
    await db.project.create({ data: { orgId: w.orgId, key: 'HID', name: 'Hidden project', state: 'Active' } });
    const jar = await signIn(w.people.QA);
    const { token } = (await post(jar, 'me/email/verification')).body;
    expect((await post({}, 'auth/email/verify', { token })).status).toBe(201);
    expect((await post({}, 'auth/email/verify', { token })).status).toBe(403);
    expect((await get(jar, 'me')).body.emailVerified).toBe(true);
    const portfolio = (await get(jar, `organizations/${w.orgId}/portfolio`)).body;
    expect(portfolio.projects.map((p: { id: string }) => p.id)).toEqual([w.id]);
    expect(Date.parse(portfolio.generatedAt)).not.toBeNaN();
  });
});
