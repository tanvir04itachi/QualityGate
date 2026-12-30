/** Lane D — P0 requirements for accounts, membership and tenant isolation through the real HTTP application (SRS FR-01, FR-02, FR-18-05). */
import { randomBytes, randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { testDatabaseUrl } from './database';
import { createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.BOOTSTRAP_KEY = randomBytes(16).toString('hex');
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.API_RATE_LIMIT_PER_MINUTE = '10000';
process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '1000';
process.env.LOGIN_ACCOUNT_LIMIT = '1000';
process.env.DEMO_DAILY_PER_CLIENT = '1000';
process.env.DEMO_MAX_ACTIVE = '500';
process.env.LOG_REQUESTS = 'true';
process.env.ATTACHMENTS_ENABLED = 'true';

import { Db } from '../../src/common/db';
import { build, openapi } from '../../src/main';
import { AuthController } from '../../src/modules/auth.controller';

const password = 'fixture password only';
let app: NestExpressApplication;
let db: Db;
let passwordHash: string;
const lines: string[] = [];
beforeAll(async () => {
  for (const level of ['log', 'error', 'warn'] as const) jest.spyOn(console, level).mockImplementation((...line: unknown[]) => void lines.push(line.map(String).join(' ')));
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
const cookies = (jar: Jar) => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
const get = (jar: Jar, path: string) => request(app.getHttpServer()).get('/api/v1/' + path).set('cookie', cookies(jar));
/** Sends a request and keeps the session cookies it returns. */
async function post(jar: Jar, path: string, body: object = {}, key = randomUUID()) {
  const res = await request(app.getHttpServer()).post('/api/v1/' + path).set('cookie', cookies(jar)).set('origin', 'http://localhost:3000').set('x-csrf-token', jar.qg_csrf || '').set('idempotency-key', key).send(body);
  for (const c of (res.headers['set-cookie'] as unknown as string[]) || []) {
    const [k, v] = c.split(';')[0].split('=');
    if (v) jar[k] = v;
    else delete jar[k];
  }
  return res;
}
const status = async (work: PromiseLike<{ status: number }>) => (await work).status;
const mail = () => `person-${randomUUID()}@qualitygate.test`;
async function login(email: string, secret = password) {
  const jar: Jar = {};
  return { jar, res: await post(jar, 'auth/login', { email, password: secret }) };
}
async function signIn(userId: string) {
  const { email } = await db.user.update({ where: { id: userId }, data: { passwordHash } });
  const { jar, res } = await login(email);
  expect(res.status).toBe(201);
  return jar;
}
/** A project whose PM is also the organization administrator. */
async function workspace(roles = ['PM', 'QA', 'QL', 'DEV']) {
  const w = await createProject(db, roles);
  await db.membership.update({ where: { orgId_userId: { orgId: w.orgId, userId: w.people.PM } }, data: { admin: true } });
  return { w, owner: await signIn(w.people.PM), org: `organizations/${w.orgId}` };
}
async function invited(owner: Jar, org: string, email = mail()) {
  const res = await post(owner, org + '/invitations', { email, name: 'New member' });
  expect(res.status).toBe(201);
  return { email, token: res.body.invitation as string, res };
}

describe('Accounts', () => {
  it('FR-01-01 creates one owner with the setup key, and names invalid fields', async () => {
    const body = { name: 'Owner', email: '  OWNER-' + mail() + ' ', password, key: process.env.BOOTSTRAP_KEY, organization: 'Mine' };
    expect((await post({}, 'auth/bootstrap', { ...body, key: 'wrong' })).status).toBe(403);
    const bad = await post({}, 'auth/bootstrap', { ...body, email: 'nope', password: 'short' });
    expect([bad.status, bad.body.fieldErrors.map((e: { field: string }) => e.field)]).toEqual([400, ['email', 'password']]);
    expect(JSON.stringify(bad.body)).not.toContain('short');
    // Runs in a rolled-back transaction: other suites share this database and have their own platform administrator.
    const undo = new Error('undo');
    await expect(
      db.$transaction(async tx => {
        await tx.user.updateMany({ where: { platformAdmin: true }, data: { platformAdmin: false } });
        const scoped = new Proxy(tx, { get: (t, k) => (k === '$transaction' ? (run: (x: typeof tx) => unknown) => run(tx) : t[k as keyof typeof t]) });
        const auth = new AuthController(scoped as never, app.get(JwtService));
        expect(await auth.bootstrap(body, { cookie: () => undefined } as never)).toEqual({ ok: true });
        const owner = await tx.user.findFirstOrThrow({ where: { platformAdmin: true }, include: { memberships: true } });
        expect(owner).toMatchObject({ email: body.email.trim().toLowerCase(), memberships: [{ admin: true }] });
        await expect(auth.bootstrap({ ...body, email: mail() }, { cookie: () => undefined } as never)).rejects.toThrow(/already configured/);
        throw undo;
      }, { timeout: 20000 }),
    ).rejects.toBe(undo);
  });

  it('FR-01-01 / FR-02-02 registers a normalized address once, and an invitation works once', async () => {
    const { w, owner, org } = await workspace();
    const email = mail();
    const { token, res } = await invited(owner, org, ' ' + email.toUpperCase() + ' ');
    const days = (Date.parse(res.body.expiresAt) - Date.now()) / 86400000;
    expect(Math.round(days)).toBe(7);
    expect((await login(email)).res.status).toBe(401);
    expect(await status(post({}, 'auth/invitations/accept', { token, password }))).toBe(201);
    expect(await status(post({}, 'auth/invitations/accept', { token, password: 'another password' }))).toBe(403);
    expect((await post(owner, org + '/invitations', { email, name: 'Again' })).status).toBe(409);
    expect(await db.user.count({ where: { email } })).toBe(1);
    const { jar, res: entered } = await login(email.toUpperCase());
    expect(entered.status).toBe(201);
    const me = await get(jar, 'me');
    expect(me.body.organizations).toMatchObject([{ id: w.orgId, memberships: [{ admin: false }] }]);
    expect(JSON.stringify([me.body, (await get(owner, org + '/admin')).body])).not.toMatch(/argon2|passwordHash|refreshHash|"csrf"/);
  });

  it('FR-02-02 refuses an expired link and another identity, and an expired invitation can be issued again', async () => {
    const { w, owner, org } = await workspace();
    const { email, token } = await invited(owner, org);
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await db.ticket.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await status(post({}, 'auth/invitations/accept', { token, password }))).toBe(403);
    const again = await invited(owner, org, email);
    expect(await status(post({}, 'auth/invitations/accept', { token, password }))).toBe(403);
    expect(await status(post({}, 'auth/invitations/accept', { token: again.token, password }))).toBe(201);

    const other = await workspace();
    const target = await db.user.findUniqueOrThrow({ where: { id: w.people.QA } });
    const join = await invited(other.owner, other.org, target.email);
    expect(join.res.body.kind).toBe('join');
    expect(await status(post(await signIn(w.people.QL), 'auth/invitations/join', { token: join.token }))).toBe(403);
    expect(await status(post({}, 'auth/invitations/accept', { token: join.token, password }))).toBe(403);
    const right = await signIn(w.people.QA);
    expect(await status(post(right, 'auth/invitations/join', { token: join.token }))).toBe(201);
    expect(await status(post(right, 'auth/invitations/join', { token: join.token }))).toBe(403);
    expect(await db.membership.count({ where: { orgId: other.w.orgId } })).toBe(5);
  });

  it('FR-01-02 gives the same answer for an unknown address, a wrong password and a suspended account', async () => {
    const w = await createProject(db, ['QA', 'QL']);
    const [active, suspended] = await Promise.all(['QA', 'QL'].map(r => db.user.update({ where: { id: w.people[r] }, data: { passwordHash, active: r === 'QA' } })));
    const refused = [(await login(active.email, 'wrong password')).res, (await login(mail())).res, (await login(suspended.email)).res];
    for (const r of refused) expect([r.status, r.body.message, r.headers['set-cookie']]).toEqual([401, 'Invalid email or password.', undefined]);
    const { res } = await login(active.email);
    const set = res.headers['set-cookie'] as unknown as string[];
    for (const name of ['qg_access', 'qg_refresh']) expect(set.find(c => c.startsWith(name))).toMatch(/Max-Age=\d+;.*HttpOnly; SameSite=Strict/);
    expect(res.body).toEqual({ ok: true });
  });

  it('FR-01-03 accepts 12 to 128 characters exactly as typed and stores only an Argon2id hash', async () => {
    const { owner, org } = await workspace();
    const tryPassword = async (value: string) => {
      const { email, token } = await invited(owner, org);
      return { email, code: await status(post({}, 'auth/invitations/accept', { token, password: value })) };
    };
    for (const n of [11, 129]) expect((await tryPassword('x'.repeat(n))).code).toBe(400);
    for (const value of ['x'.repeat(12), ' inner and outer spaces ', 'ab '.repeat(42) + 'yz']) {
      const { email, code } = await tryPassword(value);
      expect(code).toBe(201);
      const stored = await db.user.findUniqueOrThrow({ where: { email } });
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
      expect(JSON.stringify(stored)).not.toContain(value.trim());
      expect((await login(email, value)).res.status).toBe(201);
      for (const near of [value.slice(0, -1), value.trim() + (value.trim() === value ? ' ' : '')]) expect((await login(email, near)).res.status).not.toBe(201);
    }
  });

  it('FR-01-04 / AT-01 logout, password reset and suspension end the session and its refresh credential', async () => {
    const { w, owner, org } = await workspace();
    const ended = async (jar: Jar) => {
      expect(await status(get(jar, 'me'))).toBe(401);
      expect(await status(post({ ...jar }, 'auth/refresh'))).toBe(401);
    };
    const [out, kept] = [await signIn(w.people.QA), await signIn(w.people.QA)];
    const copy = { ...out };
    expect(await status(post(out, 'auth/logout'))).toBe(201);
    expect(out).toEqual({});
    await ended(copy);
    expect(await status(get(kept, 'me'))).toBe(200);
    const { recovery } = (await post(owner, org + '/recovery', { userId: w.people.QA })).body;
    expect(await status(post({}, 'auth/recovery/reset', { token: recovery, password: 'a brand new password' }))).toBe(201);
    await ended(kept);
    const dev = await signIn(w.people.DEV);
    const admin = await db.user.create({ data: { email: mail(), name: 'Platform', platformAdmin: true } });
    expect(await status(post(await signIn(admin.id), `platform/users/${w.people.DEV}/status`, { active: false, reason: 'Left' }))).toBe(201);
    await ended(dev);
    expect((await login((await db.user.findUniqueOrThrow({ where: { id: w.people.DEV } })).email)).res.status).toBe(401);
  });

  it('AT-34 refuses an expired access token, an expired session and a forged token without changing anything', async () => {
    const w = await createProject(db, ['PM']);
    const jar = await signIn(w.people.PM);
    const { sid } = app.get(JwtService).verify(jar.qg_access);
    const write = (access: string) => post({ ...jar, qg_access: access }, `projects/${w.id}/records/requirements`, { title: 'Late', data: { acceptance: 'x' } });
    const forged = new JwtService({ secret: randomBytes(32).toString('hex') }).sign({ sid });
    const unsigned = [{ alg: 'none', typ: 'JWT' }, { sid }].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.';
    for (const access of [app.get(JwtService).sign({ sid }, { expiresIn: -1 }), forged, unsigned]) expect((await write(access)).status).toBe(401);
    await db.session.update({ where: { id: sid }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await write(jar.qg_access)).status).toBe(401);
    expect(await db.item.count({ where: { projectId: w.id } })).toBe(0);
  });

  it('FR-01-05 recovery links work once, expire, and never reveal whether an account exists', async () => {
    const { w, owner, org } = await workspace();
    const { email } = await db.user.findUniqueOrThrow({ where: { id: w.people.QA } });
    const [known, unknown] = [await post({}, 'auth/recovery/request', { email }), await post({}, 'auth/recovery/request', { email: mail() })];
    expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
    const issue = async () => (await post(owner, org + '/recovery', { userId: w.people.QA })).body.recovery as string;
    const reset = (token: string) => status(post({}, 'auth/recovery/reset', { token, password: 'a brand new password' }));
    const replaced = await issue();
    const token = await issue();
    expect(await reset(replaced)).toBe(403);
    expect(await db.ticket.count({ where: { hash: token } })).toBe(0);
    expect(await reset(token)).toBe(201);
    expect(await reset(token)).toBe(403);
    expect((await login(email, 'a brand new password')).res.status).toBe(201);
    const expired = await issue();
    await db.ticket.updateMany({ where: { userId: w.people.QA }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await reset(expired)).toBe(403);
    expect(lines.join('\n')).not.toMatch(new RegExp([token, expired, email].join('|')));
  });

  it('FR-01-06 changes only the signed-in profile, and a password only with the current one', async () => {
    const w = await createProject(db, ['QA', 'QL']);
    const jar = await signIn(w.people.QA);
    const other = await db.user.findUniqueOrThrow({ where: { id: w.people.QL } });
    expect(await status(post(jar, 'me/profile', { name: 'Hijack', id: other.id }))).toBe(400);
    expect((await post(jar, 'me/profile', { name: 'Renamed' })).body).toEqual({ name: 'Renamed' });
    expect(await status(post(jar, 'me/preferences', { timezone: 'Asia/Dhaka' }))).toBe(201);
    expect((await get(jar, 'me')).body).toMatchObject({ name: 'Renamed', preferences: { timezone: 'Asia/Dhaka' } });
    expect(await db.user.findUniqueOrThrow({ where: { id: other.id } })).toEqual(other);
    const next = 'a completely new password';
    expect(await status(post(jar, 'me/password', { current: 'not the password', password: next }))).toBe(400);
    expect(await status(get(jar, 'me'))).toBe(200);
    const { email } = await db.user.findUniqueOrThrow({ where: { id: w.people.QA } });
    expect((await login(email)).res.status).toBe(201);
    expect(await status(post(jar, 'me/password', { current: password, password: next }))).toBe(201);
    expect(await status(get(jar, 'me'))).toBe(401);
    expect([(await login(email)).res.status, (await login(email, next)).res.status]).toEqual([401, 201]);
  });
});

describe('Demo visitors', () => {
  const enter = async (role: string) => {
    const jar: Jar = {};
    expect(await status(post(jar, 'demo/sessions', { role }))).toBe(201);
    const me = (await get(jar, 'me')).body;
    return { jar, me, org: me.organizations[0], project: me.organizations[0].projects[0] };
  };

  it('FR-01-08 opens an isolated workspace for project roles only', async () => {
    for (const role of ['PA', 'OA', 'AU', 'owner']) expect(await status(post({}, 'demo/sessions', { role }))).toBe(400);
    const [a, b] = [await enter('QL'), await enter('QL')];
    expect(a.me).toMatchObject({ platformAdmin: false, organizations: [{ memberships: [{ admin: false }], projects: [{ grants: [{ role: 'QL' }] }] }] });
    expect(a.org.id).not.toBe(b.org.id);
    expect(await status(get(a.jar, `projects/${b.project.id}/overview`))).toBe(404);
    expect(await status(post(a.jar, 'demo/role', { role: 'OA' }))).toBe(400);
    for (const path of ['platform/organizations', 'platform/users', 'platform/health']) expect(await status(get(a.jar, path))).toBe(403);
    expect([403, 404]).toContain(await status(get(a.jar, `organizations/${a.org.id}/admin`)));
    expect(await status(post(a.jar, 'organizations', { name: 'X', slug: 'x-demo' }))).toBe(403);
  });

  it('AT-33 / E2E-13 resetting one demo leaves the other and real projects unchanged', async () => {
    const real = await createProject(db, ['PM']);
    await real.item('requirements', 'REQ', 'Approved');
    const [a, b] = [await enter('QA'), await enter('QA')];
    const rename = async (x: typeof a, steps: string) => {
      const found = (await get(x.jar, `projects/${x.project.id}/records/cases?q=TC-01`)).body.items[0];
      expect(await status(post(x.jar, `projects/${x.project.id}/records/cases/${found.id}/commands`, { action: 'revise', revision: found.revision, title: steps, data: { steps, expected: 'x' } }))).toBe(201);
    };
    await rename(a, 'Edited by A');
    await rename(b, 'Edited by B');
    const everything = (projectId: string) => db.item.findMany({ where: { projectId }, orderBy: { id: 'asc' } });
    const before = [await everything(b.project.id), await everything(real.id)];
    expect(await status(post(a.jar, 'demo/role', { role: 'QL' }))).toBe(201);
    const old = { ...a.jar };
    expect(await status(post(a.jar, 'demo/sessions/reset', { confirm: true }))).toBe(201);
    expect(await status(get(old, 'me'))).toBe(401);
    const fresh = (await get(a.jar, 'me')).body.organizations;
    expect(fresh).toMatchObject([{ projects: [{ grants: [{ role: 'QL' }] }] }]);
    expect((await get(a.jar, `projects/${fresh[0].projects[0].id}/records/cases?q=Edited`)).body.total).toBe(0);
    expect(await status(get(a.jar, `projects/${a.project.id}/overview`))).toBe(404);
    expect([await everything(b.project.id), await everything(real.id)]).toEqual(before);
    expect(await status(get(b.jar, `projects/${b.project.id}/overview`))).toBe(200);
  });
});

describe('Membership', () => {
  it('FR-02-03 / FR-03-02 only an organization administrator changes roles, inside their own organization', async () => {
    const { w, owner, org } = await workspace();
    const foreign = await workspace();
    const grants = () => db.grant.findMany({ where: { projectId: { in: [w.id, foreign.w.id] } }, orderBy: [{ projectId: 'asc' }, { userId: 'asc' }, { role: 'asc' }] });
    const before = await grants();
    const body = { projectId: w.id, userId: w.people.QA, role: 'AE' };
    const ql = await signIn(w.people.QL);
    for (const [path, data] of [['grants', body], ['grants/revoke', { ...body, role: 'QA' }], ['members/status', { userId: w.people.QA, active: false }], ['members/admin', { userId: w.people.QL, admin: true }], ['invitations', { email: mail(), name: 'x' }]] as const)
      expect([path, await status(post(ql, `${org}/${path}`, data))]).toEqual([path, 404]);
    for (const data of [{ ...body, projectId: foreign.w.id }, { ...body, userId: foreign.w.people.QA }]) expect(await status(post(owner, org + '/grants', data))).toBe(404);
    expect(await status(post(owner, foreign.org + '/grants', { ...body, projectId: foreign.w.id, userId: foreign.w.people.QA }))).toBe(404);
    for (const role of ['OA', 'PA']) expect(await status(post(owner, org + '/grants', { ...body, role }))).toBe(400);
    expect(await grants()).toEqual(before);
    expect(await status(post(owner, org + '/grants', body))).toBe(201);
    expect(await status(post(owner, org + '/grants/revoke', body))).toBe(201);
    expect(await grants()).toEqual(before);
    expect((await db.event.findMany({ where: { projectId: w.id }, orderBy: { createdAt: 'asc' } })).map(e => [e.action, e.actorId, e.target])).toEqual([['Granted AE', w.people.PM, w.people.QA], ['Revoked AE', w.people.PM, w.people.QA]]);
  });

  it('FR-01-07 / FR-02-04 / FR-02-07 a suspended member loses access at once; their work stays attributed', async () => {
    const { w, owner, org } = await workspace();
    const second = await createProject(db, ['PM']);
    await db.membership.create({ data: { orgId: second.orgId, userId: w.people.QA } });
    await db.grant.create({ data: { projectId: second.id, userId: w.people.QA, role: 'QA' } });
    const jar = await signIn(w.people.QA);
    const made = await post(jar, `projects/${w.id}/records/cases`, { title: 'By QA', data: { steps: 's', expected: 'e' } });
    expect(made.status).toBe(201);
    expect((await get(jar, 'me')).body.organizations.flatMap((o: { projects: { id: string }[] }) => o.projects.map(p => p.id)).sort()).toEqual([w.id, second.id].sort());
    expect(await status(post(owner, org + '/members/status', { userId: w.people.QA, active: false }))).toBe(201);
    expect(await status(get(jar, `projects/${w.id}/overview`))).toBe(401);
    const back = await signIn(w.people.QA);
    for (const path of ['overview', 'records/cases', `records/cases/${made.body.id}`, 'exports/cases']) expect([path, await status(get(back, `projects/${w.id}/${path}`))]).toEqual([path, 404]);
    expect(await status(post(back, `projects/${w.id}/records/cases/${made.body.id}/commands`, { action: 'submit', revision: 1 }))).toBe(404);
    expect((await get(back, 'me')).body.organizations.map((o: { id: string }) => o.id)).toEqual([second.orgId]);
    expect(await status(get(back, `projects/${second.id}/overview`))).toBe(200);
    const audit = (await get(owner, `projects/${w.id}/audit?actorId=${w.people.QA}`)).body;
    expect(audit).toMatchObject([{ action: 'Created', target: made.body.key, actor: { name: 'QA fixture' } }]);
    expect((await get(owner, `projects/${w.id}/records/cases/${made.body.id}`)).body.authorId).toBe(w.people.QA);
  });

  it('KL-08 / FR-13-07 a former member keeps their name in this project’s history and nowhere else', async () => {
    const { w, owner, org } = await workspace();
    const foreign = await workspace();
    const qa = await signIn(w.people.QA);
    const reader = await signIn(w.people.QL);
    const name = (jar: Jar, project: string, id: string) => get(jar, `projects/${project}/people/${id}`);
    expect((await post(qa, `projects/${w.id}/records/cases`, { title: 'By QA', data: { steps: 's', expected: 'e' } })).status).toBe(201);
    // Someone who was only assigned work never appears as the author of an event.
    const assigned = await db.user.create({ data: { name: 'Assigned only', email: mail() } });
    const uninvolved = await db.user.create({ data: { name: 'Uninvolved', email: mail(), memberships: { create: { orgId: w.orgId } } } });
    await w.item('slots', 'SLOT', 'Not Run', { assigneeId: assigned.id });
    // An identifier typed into free text is not history.
    await w.item('defects', 'BUG', 'New', { notes: uninvolved.id });
    expect(await status(post(owner, org + '/members/status', { userId: w.people.QA, active: false }))).toBe(201);

    expect((await get(reader, `projects/${w.id}/directory`)).body.map((m: { userId: string }) => m.userId)).not.toContain(w.people.QA);
    expect((await name(reader, w.id, w.people.QA)).body).toEqual({ userId: w.people.QA, name: 'QA fixture' });
    expect((await name(reader, w.id, assigned.id)).body).toEqual({ userId: assigned.id, name: 'Assigned only' });
    for (const id of [uninvolved.id, foreign.w.people.QL, randomUUID()]) expect(await status(name(reader, w.id, id))).toBe(404);
    expect(await status(name(reader, w.id, 'someone'))).toBe(400);
    expect(await status(name(reader, foreign.w.id, foreign.w.people.QL))).toBe(404);
    expect(await status(name(await signIn(w.people.QA), w.id, w.people.QA))).toBe(404);
    expect(await status(name({}, w.id, w.people.QA))).toBe(401);
    // The name is for display: a former member still cannot be given work.
    const refused = await post(owner, `projects/${w.id}/records/requirements`, { title: 'R', data: { acceptance: 'x', ownerId: w.people.QA } });
    expect([refused.status, refused.body.message]).toEqual([409, expect.stringMatching(/active eligible/)]);
  });

  it('FR-02-08 a template holds project roles only, and never permits a self-approval', async () => {
    const { w, owner, org } = await workspace();
    const foreign = await workspace();
    for (const role of ['OA', 'PA', 'platformAdmin']) expect(await status(post(owner, org + '/templates', { name: 'Super', roles: ['QA', role] }))).toBe(400);
    expect(await status(post(owner, org + '/templates', { name: 'Everything', roles: ['PM', 'QA', 'QL', 'RM', 'DEV'] }))).toBe(201);
    expect(await status(post(foreign.owner, foreign.org + '/grants', { projectId: foreign.w.id, userId: foreign.w.people.QA, template: 'Everything' }))).toBe(404);
    expect(await status(post(owner, org + '/grants', { projectId: foreign.w.id, userId: w.people.QA, template: 'Everything' }))).toBe(404);
    expect(await status(post(owner, org + '/grants', { projectId: w.id, userId: w.people.QA, template: 'Everything' }))).toBe(201);
    const jar = await signIn(w.people.QA);
    const { body } = await post(jar, `projects/${w.id}/records/cases`, { title: 'Mine', data: { steps: 's', expected: 'e' } });
    const act = (action: string, revision: number) => post(jar, `projects/${w.id}/records/cases/${body.id}/commands`, { action, revision, notes: 'ok' });
    expect((await act('submit', 1)).status).toBe(201);
    expect((await act('approve', 2)).body).toMatchObject({ code: 'QG_409', message: 'An independent reviewer is required.' });
    expect(await status(get(jar, org + '/admin'))).toBe(404);
    expect(await status(get(jar, 'platform/users'))).toBe(403);
  });
});

describe('Tenant isolation', () => {
  /** A valid body for every tenant-scoped write route. A new route fails this test until it is listed. */
  const bodies = (b: { w: Fixture; id: Record<string, string> }): Record<string, object> => ({
    'organizations/{orgId}/auditors': { userId: b.w.people.QA, auditor: true },
    'organizations/{orgId}/grants': { projectId: b.w.id, userId: b.w.people.QA, role: 'QL' },
    'organizations/{orgId}/grants/revoke': { projectId: b.w.id, userId: b.w.people.QA, role: 'QA' },
    'organizations/{orgId}/invitations': { email: mail(), name: 'x' },
    'organizations/{orgId}/invitations/{id}/revoke': {},
    'organizations/{orgId}/members/admin': { userId: b.w.people.QA, admin: true },
    'organizations/{orgId}/members/status': { userId: b.w.people.QA, active: false },
    'organizations/{orgId}/project-state': { projectId: b.w.id, state: 'On Hold', reason: 'x' },
    'organizations/{orgId}/projects': { name: 'x', key: 'XX' },
    'organizations/{orgId}/projects/{projectId}/settings': { name: 'x' },
    'organizations/{orgId}/recovery': { userId: b.w.people.QA },
    'organizations/{orgId}/settings': { name: 'x' },
    'organizations/{orgId}/templates': { name: 'x', roles: ['QA'] },
    'organizations/{id}/public-reports': { enabled: true },
    'platform/organizations/{id}/status': { active: false, reason: 'x' },
    'platform/users/{id}/status': { active: false, reason: 'x' },
    'projects/{id}/public-snapshots': { releaseId: b.id.releases, reviewed: true },
    'projects/{id}/public-snapshots/{key}/revoke': {},
    'projects/{projectId}/attachments/{attachmentId}/remove': { reason: 'x' },
    'projects/{projectId}/exports/verify': { sha256: 'a'.repeat(64) },
    'projects/{projectId}/imports/cases/commit': { format: 'csv', content: 'title,steps,expected\na,b,c' },
    'projects/{projectId}/imports/cases/preview': { format: 'csv', content: 'title,steps,expected\na,b,c' },
    'projects/{projectId}/integrations/tokens': { name: 'x', scopes: ['runs'] },
    'projects/{projectId}/integrations/tokens/{tokenId}/revoke': { reason: 'x' },
    'projects/{projectId}/notifications/read': {},
    'projects/{projectId}/records/{kind}': { title: 'x', data: { notes: 'x', severity: 'Minor', priority: 'P3', buildId: b.id.builds } },
    'projects/{projectId}/records/{kind}/{id}/attachments': { name: 'x.txt', content: Buffer.from('x').toString('base64') },
    'projects/{projectId}/records/{kind}/{id}/commands': { action: 'triage', revision: 1, notes: 'x' },
    'projects/{projectId}/regression/cycles': { title: 'x', planId: b.id.plans, buildId: b.id.builds, environmentId: b.id.environments, assigneeId: b.w.people.QA, caseIds: [b.id.cases] },
    'projects/{projectId}/simulate': { slots: { total: 1, passed: 1, failed: 0, blocked: 0, approvedSkips: 0 }, requirements: { total: 1, designed: 1, verified: 1 }, defects: { critical: 0, high: 0 } },
    'projects/{projectId}/slots/bulk': { items: [{ slotId: b.id.slots, revision: 1, action: 'record', outcome: 'Passed', notes: 'x' }] },
  });
  async function tenant() {
    const { w } = await workspace(['PM', 'QA', 'QL', 'DEV', 'RM', 'AE', 'AU']);
    const id: Record<string, string> = {};
    for (const [kind, state] of [['defects', 'New'], ['releases', 'Released'], ['builds', 'Available'], ['environments', 'Active'], ['plans', 'Active'], ['cases', 'Approved'], ['slots', 'Not Run']]) id[kind] = (await w.item(kind, 'K', state)).id;
    const file = await db.attachment.create({ data: { projectId: w.id, itemId: id.defects, uploaderId: w.people.QA, name: 'x', mime: 'text/plain', size: 1, sha256: 'x', storageKey: randomUUID() } });
    const token = await db.integrationToken.create({ data: { projectId: w.id, name: 'x', hash: randomUUID(), prefix: 'x', scopes: ['runs'], createdBy: w.people.QA, expiresAt: new Date(Date.now() + 86400000) } });
    const snapshot = await db.publicSnapshot.create({ data: { projectId: w.id, actorId: w.people.PM, publicKey: randomBytes(20).toString('hex'), metrics: {} } });
    return { w, id, file: file.id, token: token.id, key: snapshot.publicKey };
  }
  const contents = async ({ w }: { w: Fixture }) => {
    const where = { projectId: w.id };
    return Promise.all([
      db.organization.findUnique({ where: { id: w.orgId }, include: { memberships: { orderBy: { userId: 'asc' } }, projects: true, events: true } }),
      db.item.findMany({ where, orderBy: { id: 'asc' } }), db.grant.findMany({ where, orderBy: [{ userId: 'asc' }, { role: 'asc' }] }), db.event.findMany({ where }), db.attachment.findMany({ where }), db.integrationToken.findMany({ where }), db.publicSnapshot.findMany({ where }),
      db.ticket.count({ where: { userId: { in: Object.values(w.people) } } }), db.user.findMany({ where: { id: { in: Object.values(w.people) } }, orderBy: { id: 'asc' } }),
    ]);
  };

  it('FR-02-05 / AT-02 / E2E-07 refuses every tenant-scoped write to another tenant and changes nothing there', async () => {
    const [a, b] = [await tenant(), await tenant()];
    // A member of A holding every project role and the administrator flag, so only tenant scope can refuse.
    for (const role of ['QA', 'QL', 'DEV', 'RM', 'AE', 'AU']) await db.grant.create({ data: { projectId: a.w.id, userId: a.w.people.PM, role } });
    const jar = await signIn(a.w.people.PM);
    const routes = Object.entries(openapi(app).paths).filter(([path, ops]) => ops.post && /\{/.test(path)).map(([path]) => path.replace('/api/v1/', ''));
    const known = bodies(b);
    expect(routes.sort()).toEqual(Object.keys(known).sort());
    const before = await contents(b);
    const fill = (path: string, project: string) =>
      path.replace('{orgId}', b.w.orgId).replace('organizations/{id}', 'organizations/' + b.w.orgId).replace('users/{id}', 'users/' + b.w.people.QA).replace('{projectId}', project).replace('projects/{id}', 'projects/' + project)
        .replace('{kind}', 'defects').replace('{id}', b.id.defects).replace('{attachmentId}', b.file).replace('{tokenId}', b.token).replace('{key}', b.key);
    for (const path of routes) {
      const res = await post(jar, fill(path, b.w.id), known[path]);
      expect([path, res.status]).toEqual([path, path.startsWith('platform/') || path.endsWith('public-reports') ? 403 : 404]);
      expect(res.body).toEqual({ code: expect.any(String), message: expect.any(String), requestId: expect.any(String) });
    }
    // Own project, foreign record ids.
    for (const path of routes.filter(p => /projects\/.*\{(id|attachmentId|tokenId|key)\}/.test(p.replace('projects/{id}', '')) || /(regression\/cycles|public-snapshots)$/.test(p))) {
      const res = await post(jar, fill(path, a.w.id), known[path]);
      expect([path, res.status >= 400 && res.status < 500]).toEqual([path, true]);
    }
    const bulk = await post(jar, `projects/${a.w.id}/slots/bulk`, known['projects/{projectId}/slots/bulk']);
    expect(bulk.body).toMatchObject({ accepted: 0, rejected: 1 });
    expect(await contents(b)).toEqual(before);
  });

  it('ORG-04 lists invitation metadata and retains revoked, expired and accepted outcomes', async () => {
    const { w, owner, org } = await workspace();
    const other = await workspace();
    const first = await invited(owner, org);
    const expired = await invited(owner, org);
    const used = await invited(owner, org);
    await db.ticket.updateMany({ where: { orgId: w.orgId, user: { email: expired.email } }, data: { expiresAt: new Date(0) } });
    const path = org + '/invitations';
    expect(await status(get(other.owner, path))).toBe(404);
    const read = async () => {
      const response = await get(owner, path);
      expect(response.status).toBe(200);
      return response.body.items as Array<{ id: string; email: string; status: string }>;
    };
    const pending = (await read()).find(i => i.email === first.email)!;
    expect(Object.keys(pending).sort()).toEqual(['email', 'expiresAt', 'id', 'name', 'status']);
    expect(pending.status).toBe('Pending');
    const revoke = `/invitations/${pending.id}/revoke`;
    expect(await status(post(other.owner, other.org + revoke))).toBe(404);
    expect(await status(post(owner, org + revoke))).toBe(201);
    expect(await status(post({}, 'auth/invitations/accept', { token: first.token, password }))).toBe(403);
    expect(await status(post({}, 'auth/invitations/accept', { token: used.token, password }))).toBe(201);
    expect(await read()).toEqual(expect.arrayContaining([
      expect.objectContaining({ email: first.email, status: 'Revoked' }),
      expect.objectContaining({ email: expired.email, status: 'Expired' }),
      expect.objectContaining({ email: used.email, status: 'Accepted' }),
    ]));
  });

  it('ORG-03 allows an organization admin without a project grant to see project role metadata only', async () => {
    const { w, owner, org } = await workspace();
    await db.grant.delete({ where: { projectId_userId_role: { projectId: w.id, userId: w.people.PM, role: 'PM' } } });
    const path = `${org}/projects/${w.id}/grants`;
    const listed = await get(owner, path);
    expect(listed.status).toBe(200);
    expect(listed.body.items).toContainEqual({ userId: w.people.QA, role: 'QA', name: expect.any(String) });
    expect(await status(get(owner, `projects/${w.id}/overview`))).toBe(404);
    const other = await workspace();
    expect(await status(get(owner, `${org}/projects/${other.w.id}/grants`))).toBe(404);
    expect(await status(get(await signIn(w.people.QA), path))).toBe(404);
  });

  it('FR-16-08 lists publication history for project publishers and keeps withdrawn links unavailable', async () => {
    const { w, owner } = await workspace();
    const other = await workspace();
    const release = { key: 'REL-001', title: 'Published release' };
    const publicKey = randomBytes(20).toString('hex');
    await db.publicSnapshot.create({ data: { projectId: w.id, actorId: w.people.PM, publicKey, metrics: { release } } });
    const path = `projects/${w.id}/public-snapshots`;
    expect(await status(get(other.owner, path))).toBe(404);
    expect(await status(get(await signIn(w.people.QA), path))).toBe(403);
    expect((await get(owner, path)).body).toEqual({ total: 1, items: [{ publicKey, release, createdAt: expect.any(String), revoked: false }] });
    expect(await status(post(owner, `${path}/${publicKey}/revoke`))).toBe(201);
    expect((await get(owner, path)).body.items[0].revoked).toBe(true);
    expect(await status(get({}, `public/projects/${publicKey}/summary`))).toBe(404);
  });
});

describe('Secrets', () => {
  it('FR-18-05 / AT-44 keeps passwords, tokens and file contents out of audit, exports and logs', async () => {
    const { w, owner, org } = await workspace(['PM', 'QA', 'QL', 'DEV', 'RM']);
    const { token, email } = await invited(owner, org);
    const chosen = 'chosen secret password';
    await post({}, 'auth/invitations/accept', { token, password: chosen });
    await login(email, chosen);
    await login(email, 'mistyped secret password');
    const { recovery } = (await post(owner, org + '/recovery', { userId: w.people.QA })).body;
    await post({}, 'auth/recovery/reset', { token: recovery, password: chosen });
    const dev = await signIn(w.people.DEV);
    const made = await post(dev, `projects/${w.id}/integrations/tokens`, { name: 'CI', scopes: ['builds'], expiresInDays: 1 });
    expect(made.status).toBe(201);
    const defect = await w.item('defects', 'BUG', 'New');
    const content = 'confidential-file-content';
    const file = await post(dev, `projects/${w.id}/records/defects/${defect.id}/attachments`, { name: 'log.txt', content: Buffer.from(content).toString('base64') });
    expect(file.status).toBe(201);
    const secrets = [chosen, 'mistyped secret', password, token, recovery, made.body.token, content, Buffer.from(content).toString('base64'), ...Object.values(dev), ...Object.values(owner)];
    const shown = [
      (await get(owner, `projects/${w.id}/audit`)).text, (await get(owner, org + '/audit')).text, (await get(owner, `projects/${w.id}/exports/audit`)).text, (await get(owner, `projects/${w.id}/integrations/tokens`)).text,
      (await get((await login((await db.user.findUniqueOrThrow({ where: { id: w.people.QA } })).email, chosen)).jar, 'me/security-events')).text, lines.join('\n'), JSON.stringify(await db.securityEvent.findMany({ where: { userId: { in: Object.values(w.people) } } })),
    ];
    for (const text of shown) expect(text.length).toBeGreaterThan(20);
    expect(secrets.filter(s => shown.some(text => text.includes(s)))).toEqual([]);
    expect(shown[0]).toContain('token-create');
  });
});
