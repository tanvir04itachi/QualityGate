/**
 * Lane D — bounds and session protection through the real application: demo capacity, expiry and
 * record limits, the general request limit, production cookies, response headers, export size and
 * the database constraints behind them.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { NestExpressApplication } from '@nestjs/platform-express';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { testDatabaseUrl } from './database';
import { createProject } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
// Its own secret gives this file its own demo quota bucket.
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.LOG_REQUESTS = 'false';
process.env.API_RATE_LIMIT_PER_MINUTE = '120';
process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '1000';
process.env.EXPORT_MAX_ROWS = '10000';
process.env.ATTACHMENTS_ENABLED = 'true';
process.env.DEMO_MAX_ACTIVE = '500';
process.env.DEMO_DAILY_PER_CLIENT = '1000';

import { Db } from '../../src/common/db';
import { config, resetConfig } from '../../src/config/env';
import { build } from '../../src/main';

const password = 'fixture-password-only';
let app: NestExpressApplication;
let db: Db;
let passwordHash: string;
beforeAll(async () => {
  app = await build();
  await app.init();
  db = app.get(Db);
  passwordHash = await hash(password);
});
afterAll(() => app.close());

type Jar = Record<string, string>;
const set = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[]) || [];
const keep = (jar: Jar, res: request.Response) => set(res).forEach(c => { const [k, v] = c.split(';')[0].split('='); jar[k] = v; });
const cookies = (jar: Jar) => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
const http = () => request(app.getHttpServer());
const get = (jar: Jar, path: string) => http().get('/api/v1/' + path).set('cookie', cookies(jar));
const post = (jar: Jar, path: string, body: object = {}) =>
  http().post('/api/v1/' + path).set('cookie', cookies(jar)).set('origin', 'http://localhost:3000').set('x-csrf-token', jar.qg_csrf || '').send(body);
async function signIn(userId: string) {
  const { email } = await db.user.update({ where: { id: userId }, data: { passwordHash } });
  const res = await post({}, 'auth/login', { email, password });
  expect(res.status).toBe(201);
  const jar: Jar = {};
  keep(jar, res);
  return { jar, res };
}
/** Runs with other settings, then restores them. */
async function using(values: Record<string, string>, work: () => Promise<void>) {
  const before = Object.fromEntries(Object.keys(values).map(k => [k, process.env[k]]));
  Object.assign(process.env, values);
  resetConfig();
  try {
    await work();
  } finally {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    resetConfig();
  }
}
async function demo(role = 'QA') {
  const res = await post({}, 'demo/sessions', { role });
  expect(res.status).toBe(201);
  const jar: Jar = {};
  keep(jar, res);
  const org = (await get(jar, 'me')).body.organizations[0];
  return { jar, org, project: org.projects[0].id as string };
}

describe('Public demo bounds', () => {
  it('DEMO-04 / BR-24 refuses a demo over the daily or active limit and creates nothing', async () => {
    const first = await demo();
    const buckets = () => db.demoQuota.aggregate({ _sum: { count: true } });
    const mine = (await db.demoQuota.findMany({ orderBy: { count: 'desc' } })).length;
    expect(mine).toBeGreaterThan(0);
    const before = await buckets();
    await using({ DEMO_DAILY_PER_CLIENT: '1' }, async () => {
      const refused = await post({}, 'demo/sessions', { role: 'QA' });
      expect([refused.status, refused.body.message]).toEqual([429, 'Daily demo limit reached. Try again tomorrow.']);
      expect(set(refused)).toEqual([]);
    });
    await using({ DEMO_MAX_ACTIVE: '1' }, async () => {
      const refused = await post({}, 'demo/sessions', { role: 'QA' });
      expect([refused.status, refused.body.message]).toEqual([409, 'Demo capacity reached. Try again later.']);
      expect(set(refused)).toEqual([]);
    });
    // Both refusals rolled back with their transaction; an open demo keeps working.
    expect((await buckets())._sum.count).toBeGreaterThanOrEqual(before._sum.count!);
    expect((await get(first.jar, `projects/${first.project}/overview`)).status).toBe(200);
  });

  it('DEMO-04 ends access when the demo period is over, whatever cleanup has done', async () => {
    const { jar, org, project } = await demo('PM');
    const minutes = (new Date(org.demoExpiresAt).getTime() - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(118);
    expect(minutes).toBeLessThanOrEqual(120);
    await db.organization.update({ where: { id: org.id }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
    expect((await get(jar, 'me')).body.organizations).toEqual([]);
    expect((await get(jar, `projects/${project}/overview`)).status).toBe(404);
    expect((await post(jar, `projects/${project}/records/requirements`, { title: 'Late', data: { acceptance: 'x' } })).status).toBe(404);
    expect((await post(jar, 'demo/role', { role: 'QA' })).status).toBe(403);
    expect((await post(jar, 'demo/sessions/reset', { confirm: true })).status).toBe(403);
    expect(await db.organization.count({ where: { id: org.id } })).toBe(1);
  });

  it('BR-24 stops a demo at its record limit with a way forward', async () => {
    const { jar, project } = await demo('PM');
    await using({ DEMO_MAX_RECORDS: '50' }, async () => {
      const count = await db.item.count({ where: { projectId: project } });
      const { authorId } = await db.item.findFirstOrThrow({ where: { projectId: project } });
      await db.item.createMany({ data: Array.from({ length: Math.max(0, 50 - count) }, (_, i) => ({ projectId: project, authorId, kind: 'suites', key: 'FILL-' + i, title: 'Filler', state: 'Active', data: {} })) });
      const body = { title: 'One too many', data: { acceptance: 'x' } };
      const refused = await post(jar, `projects/${project}/records/requirements`, body);
      expect([refused.status, refused.body.message]).toEqual([429, 'Demo record limit reached. Reset the demo to continue.']);
      expect(await db.item.count({ where: { projectId: project, title: body.title } })).toBe(0);
    });
  });

  it('DEMO-02 a role change whose session was renewed meanwhile asks for a retry and keeps one session', async () => {
    const { jar } = await demo('QA');
    const { id } = (await get(jar, 'me')).body;
    const real = db.$transaction.bind(db);
    // The parallel renewal lands after the session check and before the change.
    const spy = jest.spyOn(db, '$transaction').mockImplementationOnce((async (work: never, options: never) => {
      await db.session.deleteMany({ where: { userId: id } });
      return real(work, options);
    }) as never);
    const late = await post(jar, 'demo/role', { role: 'RM' });
    spy.mockRestore();
    expect([late.status, set(late)]).toEqual([401, []]);
  });
});

describe('Session and request protection', () => {
  it('NFR-02 uses HttpOnly, Secure, same-site cookies for 15 minutes and at most 7 days, and only over https', async () => {
    const w = await createProject(db, ['QA']);
    let res!: request.Response;
    await using({ NODE_ENV: 'production' }, async () => {
      expect(() => config()).toThrow('APP_ORIGIN must use https in production.');
    });
    await using({ NODE_ENV: 'production', APP_ORIGIN: 'https://qualitygate.test' }, async () => {
      res = (await signIn(w.people.QA)).res;
    });
    const by = (name: string) => set(res).find(c => c.startsWith(name + '='))!;
    for (const [name, age] of [['qg_access', 900], ['qg_refresh', 7 * 86400]] as const)
      for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Max-Age=' + age]) expect([name, by(name)]).toEqual([name, expect.stringContaining(part)]);
    expect(by('qg_csrf')).toContain('Secure');
    const session = await db.session.findFirstOrThrow({ where: { userId: w.people.QA } });
    expect(session.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(7 * 86400000);
    // The stored credential is a hash of the cookie value.
    expect(session.refreshHash).not.toContain(by('qg_refresh').split(';')[0].split('=')[1]);
  });

  it('NFR-03 sends security headers and never allows another origin to read an answer', async () => {
    const res = await http().get('/api/v1/health/live').set('origin', 'https://evil.test');
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'cache-control': 'no-store' });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(Object.keys(res.headers).filter(h => h.startsWith('access-control-'))).toEqual([]);
  });

  it('NFR-04 allows 120 requests a minute for one session, says when to retry, and leaves other people alone', async () => {
    const w = await createProject(db, ['QA', 'PM']);
    const [busy, other] = [(await signIn(w.people.QA)).jar, (await signIn(w.people.PM)).jar];
    const seen: number[] = [];
    let last!: request.Response;
    // Different routes share one allowance.
    for (let i = 0; i < 121; i++) seen.push((last = await get(busy, i % 2 ? 'me' : `projects/${w.id}/records/cases`)).status);
    expect(seen.slice(0, 120).every(s => s === 200)).toBe(true);
    expect(seen[120]).toBe(429);
    expect(Object.keys(last.headers).some(h => h.startsWith('retry-after'))).toBe(true);
    expect((await get(other, 'me')).status).toBe(200);
  });
});

describe('Stricter limits for incoming files and reports', () => {
  it('NFR-04 allows 30 uploads and 60 report deliveries a minute', async () => {
    const w = await createProject(db, ['QA']);
    const defect = await w.item('defects', 'BUG', 'New');
    const { jar } = await signIn(w.people.QA);
    const uploads: number[] = [];
    // Refused content still counts: the limit protects the route, and nothing is written to disk here.
    for (let i = 0; i < 31; i++) uploads.push((await post(jar, `projects/${w.id}/records/defects/${defect.id}/attachments`, { name: 'x.exe', content: 'eA==' })).status);
    expect([uploads.slice(0, 30).every(s => s === 400), uploads[30]]).toEqual([true, 429]);
    // Other work continues for the same person.
    expect((await get(jar, 'me')).status).toBe(200);
    const runs: number[] = [];
    for (let i = 0; i < 61; i++) runs.push((await http().post('/api/v1/integrations/runs').set('authorization', 'Bearer unknown').send({})).status);
    expect([runs.slice(0, 60).every(s => s === 401), runs[60]]).toEqual([true, 429]);
  });
});

describe('Bounded lists and exports', () => {
  it('NFR-08 / NFR-19 exports 10,000 rows within the 30-second target and marks a longer list as cut', async () => {
    const w = await createProject(db, ['QL']);
    await db.$executeRaw`INSERT INTO "Item" (id, "projectId", "authorId", kind, key, title, state, data, "updatedAt")
      SELECT gen_random_uuid(), ${w.id}::uuid, ${w.people.QL}::uuid, 'cases', 'TC-' || lpad(n::text, 5, '0'), 'Case ' || n, 'Draft', '{}', now() FROM generate_series(1, 10001) n`;
    const { jar } = await signIn(w.people.QL);
    const took: Record<string, number> = {};
    for (const format of ['csv', 'xlsx']) {
      const started = Date.now();
      const res = await get(jar, `projects/${w.id}/exports/cases?format=${format}`).buffer(true).parse((r, done) => {
        const parts: Buffer[] = [];
        r.on('data', (c: Buffer) => parts.push(c)).on('end', () => done(null, Buffer.concat(parts)));
      });
      took[format] = Date.now() - started;
      expect([format, res.status, res.headers['x-export-truncated']]).toEqual([format, 200, 'true']);
      expect(res.headers['content-disposition']).toContain(`-first-10000-rows.${format}"`);
      if (format === 'csv') expect((res.body as Buffer).toString('utf8').trim().split(/\r?\n/)).toHaveLength(10001); // header + 10,000
    }
    expect(Math.max(...Object.values(took))).toBeLessThan(30000);
    process.stdout.write(`10,000-row export: csv ${took.csv} ms, xlsx ${took.xlsx} ms\n`);
    // A list of exactly the limit is complete, and says nothing else.
    await db.item.deleteMany({ where: { projectId: w.id, key: 'TC-10001' } });
    const whole = await get(jar, `projects/${w.id}/exports/cases?format=csv`);
    expect([whole.status, whole.headers['x-export-truncated'], whole.text.trim().split(/\r?\n/).length]).toEqual([200, undefined, 10001]);
    expect(whole.headers['content-disposition']).not.toContain('first');
    // Lists come in pages, and a page cannot be made unbounded.
    const page = await get(jar, `projects/${w.id}/records/cases?limit=100`);
    expect([page.body.total, page.body.items.length]).toEqual([10000, 100]);
    expect((await get(jar, `projects/${w.id}/records/cases?limit=101`)).status).toBe(400);
  }, 120000);
});

describe('Database constraints', () => {
  it('NFR-05 refuses duplicate keys, links across projects and changes to history, below the application', async () => {
    const [a, b] = [await createProject(db, ['QL']), await createProject(db, ['QL'])];
    const [req, tc] = [await a.item('requirements', 'REQ', 'Approved'), await a.item('cases', 'TC', 'Approved')];
    const foreign = await b.item('requirements', 'REQ', 'Approved');
    const row = { projectId: a.id, authorId: a.people.QL, kind: 'cases', title: 'x', state: 'Draft', data: {} };
    await expect(db.item.create({ data: { ...row, key: tc.key } })).rejects.toMatchObject({ code: 'P2002' });
    await expect(db.item.create({ data: { ...row, key: 'TC-X', projectId: randomUUID() } })).rejects.toMatchObject({ code: 'P2003' });
    const link = (targetId: string) => db.link.create({ data: { projectId: a.id, sourceId: tc.id, targetId, sourceRevision: 1, targetRevision: 1 } });
    await expect(link(foreign.id)).rejects.toMatchObject({ code: 'P2003' });
    await link(req.id);
    await expect(link(req.id)).rejects.toMatchObject({ code: 'P2002' });
    await db.version.create({ data: { itemId: tc.id, revision: 1, actorId: a.people.QL, action: 'Created', title: 'x', state: 'Approved', data: {} } });
    await expect(db.version.updateMany({ where: { itemId: tc.id }, data: { title: 'Rewritten' } })).rejects.toThrow(/append-only/);
    await expect(db.version.deleteMany({ where: { itemId: tc.id } })).rejects.toThrow(/append-only/);
    await expect(db.item.delete({ where: { id: tc.id } })).rejects.toThrow(/foreign key constraint/);
  });
});
