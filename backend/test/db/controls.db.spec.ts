/**
 * Lane D — database-bound checks of project isolation, approval separation, account
 * security and history protection. Complements services.db.spec.ts and covers the gaps
 * recorded in testing/reports/developer/backend-services.md on 2026-12-26.
 */
import { randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { hash } from '@node-rs/argon2';
import { Item, Prisma } from '@prisma/client';
import { testDatabaseUrl } from './database';
import { as, createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');

import { Db } from '../../src/common/db';
import { sha256 } from '../../src/common/secrets';
import { code } from '../../src/common/totp';
import { AuthController } from '../../src/modules/auth.controller';
import { Command, Kind } from '../../src/modules/catalog';
import { ExportsController } from '../../src/modules/exports.controller';
import { IntegrationsController } from '../../src/modules/integrations.controller';
import { PublicController } from '../../src/modules/public.controller';
import { fields } from '../../src/modules/readiness';
import { RegressionController } from '../../src/modules/regression.controller';
import { SecurityController } from '../../src/modules/security.controller';
import { WorkflowService } from '../../src/modules/workflow.service';

let db: Db;
let flow: WorkflowService;
beforeAll(() => {
  db = new Db();
  flow = new WorkflowService(db);
});
afterAll(() => db.$disconnect());

const project = (roles: string[]) => createProject(db, roles);
const create = (w: Fixture, role: string, kind: Kind, title: string, data: object) =>
  flow.mutate(w.id, w.people[role], undefined, null, c => flow.create(c, kind, { title, data })) as Promise<Item>;
/** Runs a command against the record's current revision. */
const act = async (w: Fixture, role: string, id: string, action: string, input: Partial<Command> = {}) => {
  const item = await db.item.findUniqueOrThrow({ where: { id } });
  return flow.mutate(w.id, w.people[role], undefined, null, c => flow.command(c, item.kind as Kind, id, { action, revision: item.revision, ...input })) as Promise<Item>;
};
function response() {
  const out = { headers: {} as Record<string, string>, body: Buffer.alloc(0) as Buffer, cookies: [] as string[] };
  const res = { setHeader: (k: string, v: string) => (out.headers[k] = v), send: (b: Buffer) => (out.body = b), cookie: (k: string) => out.cookies.push(k) } as never;
  return { out, res };
}

/** A release in Testing whose evidence satisfies every protected and configured gate. */
async function eligibleRelease(roles = ['DEV', 'QA', 'QL', 'RM', 'PM']) {
  const w = await project(roles);
  const env = await w.item('environments', 'ENV', 'Active');
  const build = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
  const policy = await w.item('policies', 'POL', 'Published', { passRate: 95, completion: 100, design: 100, high: 0 });
  const req = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' });
  const test = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x' });
  await db.link.create({ data: { projectId: w.id, sourceId: test.id, targetId: req.id, sourceRevision: 1, targetRevision: 1 } });
  const cycle = await w.item('cycles', 'CYC', 'Active', { buildId: build.id, environmentId: env.id });
  const slot = await w.item('slots', 'SLOT', 'Passed', {
    caseId: test.id, caseRevision: 1, cycleId: cycle.id, buildId: build.id, environmentId: env.id, assigneeId: w.people.QA, dataset: 'default', category: 'Functional', mandatory: true, attempt: 3,
  });
  const release = await w.item('releases', 'REL', 'Testing', {
    buildId: build.id, environmentId: env.id, policyId: policy.id, policyRevision: 1, requirements: [{ id: req.id, revision: 1 }], slots: [slot.id], baseline: 1, readiness: 1,
  });
  return { w, env, build, req, test, cycle, slot, release };
}

describe('FR-02-05 project isolation', () => {
  it('exports only the caller’s project and refuses foreign releases and non-members', async () => {
    const a = await eligibleRelease();
    const b = await eligibleRelease();
    const foreign = await b.w.item('defects', 'BUG', 'New', { severity: 'Minor', priority: 'P3', notes: 'x' }, 1, 'FOREIGN-DEFECT');
    await a.w.item('defects', 'BUG', 'New', { severity: 'Minor', priority: 'P3', notes: 'x' }, 1, 'OWN-DEFECT');
    const api = new ExportsController(db);
    const { out, res } = response();
    await api.dataset(a.w.id, 'defects', {}, as(a.w.people.QA), res);
    expect(out.body.toString()).toContain('OWN-DEFECT');
    expect(out.body.toString()).not.toContain(foreign.title);

    for (const dataset of ['executions', 'defects', 'traceability', 'requirements', 'cases'])
      await expect(api.dataset(b.w.id, dataset, {}, as(a.w.people.QA), res)).rejects.toThrow(/unavailable/);
    await expect(api.dataset(b.w.id, 'audit', {}, as(a.w.people.QL), res)).rejects.toThrow(/unavailable/);
    await expect(api.dataset(a.w.id, 'executions', { release: b.release.id }, as(a.w.people.QA), res)).rejects.toThrow();
    await expect(api.evidence(a.w.id, b.release.id, 'pdf', as(a.w.people.QA), res)).rejects.toThrow();
  });

  it('exports the case key and the recorded attempt count', async () => {
    const { w, test } = await eligibleRelease();
    const { out, res } = response();
    await new ExportsController(db).dataset(w.id, 'executions', {}, as(w.people.QA), res);
    const [header, row] = out.body.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '')));
    expect(row[header.indexOf('Case')]).toBe(test.key);
    expect(row[header.indexOf('Attempts')]).toBe('3');
  });

  it('refuses references to another project when a record is revised, as it does on create', async () => {
    const w = await project(['PM', 'QA', 'QL']);
    const other = await project(['PM', 'QA']);
    const [mod, suite, step, foreignReq] = [
      await other.item('modules', 'MOD', 'Active'),
      await other.item('suites', 'SUITE', 'Active'),
      await other.item('steps', 'STEP', 'Active', { steps: 'secret' }),
      await other.item('requirements', 'REQ', 'Approved', { acceptance: 'x' }),
    ];
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x' });
    const test = await create(w, 'QA', 'cases', 'C', { steps: 'x', expected: 'x' });
    const plan = await create(w, 'PM', 'plans', 'P', { objective: 'x' });
    const attempts: [string, string, object][] = [
      ['PM', req.id, { acceptance: 'x', moduleId: mod.id }],
      ['PM', req.id, { acceptance: 'x', ownerId: other.people.PM }],
      ['QA', test.id, { steps: 'x', expected: 'x', suiteId: suite.id }],
      ['QA', test.id, { steps: 'x', expected: 'x', sharedSteps: [step.id] }],
      ['PM', plan.id, { objective: 'x', requirements: [foreignReq.id] }],
      ['PM', plan.id, { objective: 'x', testers: [other.people.QA] }],
    ];
    for (const [role, id, data] of attempts) await expect(act(w, role, id, 'revise', { data: data as never })).rejects.toThrow(/unavailable|eligible project member/);
    expect(await db.item.count({ where: { projectId: w.id, revision: { gt: 1 } } })).toBe(0);
  });

  it('keeps an already selected archived reference on revise but refuses a newly selected one', async () => {
    const w = await project(['PM']);
    const [kept, late] = [await w.item('modules', 'MOD', 'Active'), await w.item('modules', 'MOD', 'Archived')];
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x', moduleId: kept.id });
    await act(w, 'PM', kept.id, 'archive', { notes: 'Merged' });
    expect((await act(w, 'PM', req.id, 'revise', { data: { acceptance: 'y', moduleId: kept.id } })).revision).toBe(2);
    await expect(act(w, 'PM', req.id, 'revise', { data: { acceptance: 'y', moduleId: late.id } })).rejects.toThrow(/Archived/);
  });

  it('clears optional fields in a new revision while preserving omitted fields and prior evidence', async () => {
    const w = await project(['PM']);
    const module = await w.item('modules', 'MOD', 'Active');
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'Required', notes: 'Keep this', moduleId: module.id });
    const revised = await act(w, 'PM', req.id, 'revise', { data: { acceptance: 'Updated', moduleId: null } });
    expect(revised.data).toMatchObject({ acceptance: 'Updated', notes: 'Keep this' });
    expect(revised.data).not.toHaveProperty('moduleId');
    const original = await db.version.findUniqueOrThrow({ where: { itemId_revision: { itemId: req.id, revision: 1 } } });
    expect(original.data).toHaveProperty('moduleId', module.id);
    await expect(act(w, 'PM', req.id, 'revise', { data: { acceptance: null } })).rejects.toThrow();
  });
});

describe('Design records', () => {
  it('FR-04-08 rejects self and circular requirement dependencies', async () => {
    const w = await project(['PM']);
    const a = await create(w, 'PM', 'requirements', 'A', { acceptance: 'x' });
    const b = await create(w, 'PM', 'requirements', 'B', { acceptance: 'x', dependsOn: [a.id] });
    const c = await create(w, 'PM', 'requirements', 'C', { acceptance: 'x', dependsOn: [b.id] });
    await expect(act(w, 'PM', a.id, 'revise', { data: { acceptance: 'x', dependsOn: [a.id] } })).rejects.toThrow(/itself/);
    await expect(act(w, 'PM', a.id, 'revise', { data: { acceptance: 'x', dependsOn: [c.id] } })).rejects.toThrow(/Circular/);
  });

  it('FR-06-08 keeps the shared-step snapshot until the case itself is revised', async () => {
    const w = await project(['QA']);
    const step = await create(w, 'QA', 'steps', 'Sign in', { steps: 'old' });
    const test = await create(w, 'QA', 'cases', 'C', { steps: 'x', expected: 'x', sharedSteps: [step.id] });
    await act(w, 'QA', step.id, 'revise', { data: { steps: 'new' } });
    const text = async () => fields(await db.item.findUniqueOrThrow({ where: { id: test.id } })).sharedSnapshot[0].steps;
    expect(await text()).toBe('old');
    await act(w, 'QA', test.id, 'revise', { data: { steps: 'x', expected: 'x', sharedSteps: [step.id] } });
    expect(await text()).toBe('new');
    const first = await db.version.findFirstOrThrow({ where: { itemId: test.id, revision: 1 } });
    expect((first.data as Prisma.JsonObject).sharedSnapshot).toMatchObject([{ steps: 'old' }]);
  });
});

describe('Execution and defects', () => {
  it('FR-07-07 a defect raised from an attempt inherits its exact references', async () => {
    const { w, build, env, test, cycle, slot } = await eligibleRelease();
    const body = { notes: 'x', severity: 'Major', priority: 'P1', slotId: slot.id };
    const bug = await create(w, 'QA', 'defects', 'Broken', { ...body, buildId: build.id });
    expect(fields(bug)).toMatchObject({ caseId: test.id, caseRevision: 1, cycleId: cycle.id, environmentId: env.id, attemptRevision: slot.revision, attempts: [{ slotId: slot.id, revision: slot.revision }] });
    const otherBuild = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
    await expect(create(w, 'QA', 'defects', 'Broken', { ...body, buildId: otherBuild.id })).rejects.toThrow(/build differs/);
  });

  it('BR-14 / BR-18 refuses approval of a mandatory skip and deferral of a Critical defect', async () => {
    const { w, slot } = await eligibleRelease();
    await db.item.update({ where: { id: slot.id }, data: { state: 'Skipped' } });
    await expect(act(w, 'QL', slot.id, 'approve-skip', { notes: 'x' })).rejects.toThrow(/Mandatory skips/);
    const bug = await w.item('defects', 'BUG', 'Triaged', { severity: 'Critical', priority: 'P0', notes: 'x' });
    await expect(act(w, 'QL', bug.id, 'defer', { notes: 'x', reviewDate: '2099-01-01' })).rejects.toThrow(/cannot be deferred/);
  });
});

describe('FR-14-03 regression cycle', () => {
  it('cannot leave out a mandatory suggested case, and logs the created cycle', async () => {
    const w = await project(['QL', 'QA']);
    const env = await w.item('environments', 'ENV', 'Active');
    const build = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
    const plan = await w.item('plans', 'PLAN', 'Active', { objective: 'x' });
    const req = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' }, 2);
    const must = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x', mandatory: true });
    const may = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x' });
    for (const c of [must, may]) await db.link.create({ data: { projectId: w.id, sourceId: c.id, targetId: req.id, sourceRevision: 1, targetRevision: 1 } });
    await expect(create(w, 'QL', 'regressions', 'Skip it', { caseId: must.id, decision: 'exclude', notes: 'x' })).rejects.toThrow(/Mandatory cases/);

    const api = new RegressionController(db, flow);
    const body = { title: 'Regression', planId: plan.id, buildId: build.id, environmentId: env.id, assigneeId: w.people.QA };
    await expect(api.cycle(w.id, { ...body, caseIds: [may.id] }, as(w.people.QL), 'k1')).rejects.toThrow(new RegExp('cannot be excluded: ' + must.key));
    expect(await db.item.count({ where: { projectId: w.id, kind: 'cycles' } })).toBe(0);
    await expect(api.cycle(w.id, { ...body, caseIds: [must.id] }, as(w.people.QA), 'k2')).rejects.toThrow(/role/);
    const made = (await api.cycle(w.id, { ...body, caseIds: [must.id] }, as(w.people.QL), 'k3')) as { cycle: Item; slots: { id: string }[] };
    expect(fields(await db.item.findUniqueOrThrow({ where: { id: made.slots[0].id } }))).toMatchObject({ caseId: must.id, category: 'Regression', mandatory: true });
    expect(await db.event.count({ where: { projectId: w.id, targetId: made.cycle.id, action: 'Created' } })).toBe(1);
  });
});

describe('Release decisions', () => {
  it('FR-13-08 records both authorities for a delegate, and fails once expired or the delegator is suspended', async () => {
    const { w, release } = await eligibleRelease();
    const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
    const body = { notes: 'Leave cover', delegateId: w.people.PM, role: 'QL' };
    await expect(create(w, 'QL', 'delegations', 'Cover', { ...body, expiresAt: inDays(31) })).rejects.toThrow(/within 30 days/);
    const grant = await create(w, 'QL', 'delegations', 'Cover', { ...body, expiresAt: inDays(1) });
    await expect(create(w, 'QL', 'delegations', 'Cover again', { ...body, expiresAt: inDays(1) })).rejects.toThrow(/already exists/);
    await act(w, 'QL', release.id, 'evaluate');
    await act(w, 'QL', release.id, 'review');

    await db.item.update({ where: { id: grant.id }, data: { data: { ...body, expiresAt: inDays(-1) } } });
    await expect(act(w, 'PM', release.id, 'signoff')).rejects.toThrow(/role/);
    await db.item.update({ where: { id: grant.id }, data: { data: { ...body, expiresAt: inDays(1) } } });
    const membership = { orgId_userId: { orgId: w.orgId, userId: w.people.QL } };
    await db.membership.update({ where: membership, data: { active: false } });
    await expect(act(w, 'PM', release.id, 'signoff')).rejects.toThrow(/role/);
    await db.membership.update({ where: membership, data: { active: true } });

    const signed = await act(w, 'PM', release.id, 'signoff');
    expect(fields(signed).signoff).toMatchObject({ actor: w.people.PM, delegatedFrom: w.people.QL });
  });

  it('FR-11-09 / FR-16-08 deploys only the authorized candidate once, then serves a revocable public snapshot', async () => {
    const { w, build, env, release } = await eligibleRelease();
    const api = new IntegrationsController(db, flow);
    const { token } = await api.create(w.id, { name: 'CD', scopes: ['deployments'] }, as(w.people.RM));
    const bearer = 'Bearer ' + token;
    const body = { releaseId: release.id, buildId: build.id, environmentId: env.id };
    await expect(api.deployments(bearer, 'early', body)).rejects.toThrow(/not authorized/);
    await act(w, 'QL', release.id, 'evaluate');
    await act(w, 'QL', release.id, 'review');
    await act(w, 'QL', release.id, 'signoff');
    await act(w, 'RM', release.id, 'authorize');

    const wrong = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
    await expect(api.deployments(bearer, 'wrong', { ...body, buildId: wrong.id })).rejects.toThrow(/does not match/);
    await expect(api.deployments(bearer, undefined, body)).rejects.toThrow(/idempotency key/);
    const done = (await api.deployments(bearer, 'go', body)) as { release: { state: string; revision: number } };
    expect(done.release.state).toBe('Released');
    expect(await api.deployments(bearer, 'go', body)).toEqual(done);
    expect((await db.item.findUniqueOrThrow({ where: { id: release.id } })).revision).toBe(done.release.revision);

    const pub = new PublicController(db);
    const publish = () => pub.publish(w.id, as(w.people.QL), { releaseId: release.id, reviewed: true });
    await expect(publish()).rejects.toThrow(/approval for public reports/);
    await db.organization.update({ where: { id: w.orgId }, data: { publicReports: true } });
    const { publicKey } = await publish();
    const { out, res } = response();
    const shown = await pub.read(publicKey, res);
    expect(shown).toMatchObject({ release: { key: release.key, state: 'Released' }, readiness: 'Eligible', metrics: { slots: 1, passed: 1 } });
    expect(shown.generatedAt).toBeInstanceOf(Date);
    expect(out.headers['cache-control']).toMatch(/^public, max-age=\d+/);
    const list = await pub.releases(publicKey, res);
    expect(list.releases).toMatchObject([{ release: { key: release.key }, readiness: 'Eligible' }]);
    expect(JSON.stringify(list)).not.toMatch(new RegExp([w.id, release.id, publicKey, ...Object.values(w.people)].join('|')));
    await pub.revoke(w.id, publicKey, as(w.people.QL));
    await expect(pub.releases(publicKey, res)).rejects.toThrow();
    await expect(pub.read(publicKey, res)).rejects.toThrow();
  });
});

describe('FR-01-09 multi-factor sign-in', () => {
  const password = 'fixture-password-only';
  async function enrolled() {
    const w = await project(['QA']);
    const user = await db.user.update({ where: { id: w.people.QA }, data: { passwordHash: await hash(password) } });
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const [auth, security] = [new AuthController(db, jwt), new SecurityController(db, jwt)];
    const { secret } = await security.setup(as(user.id));
    const now = code(secret, Math.floor(Date.now() / 30000));
    const { recoveryCodes } = await security.enable(as(user.id), { code: now });
    const challenge = async () => ((await auth.login({ email: user.email, password }, response().res)) as { challenge: string }).challenge;
    return { user, security, used: now, recoveryCodes, challenge };
  }

  it('issues no session before the second factor, expires challenges, and accepts a recovery code once', async () => {
    const f = await enrolled();
    const first = await f.challenge();
    expect(await db.session.count({ where: { userId: f.user.id } })).toBe(0);
    await expect(f.security.completeLogin({ challenge: first, code: f.used }, response().res)).rejects.toThrow(/Invalid verification code/);
    await db.ticket.update({ where: { hash: sha256(first) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(f.security.completeLogin({ challenge: first, recoveryCode: f.recoveryCodes[0] }, response().res)).rejects.toThrow(/expired/);

    const { out, res } = response();
    await f.security.completeLogin({ challenge: await f.challenge(), recoveryCode: f.recoveryCodes[0] }, res);
    expect(out.cookies).toContain('qg_access');
    await expect(f.security.completeLogin({ challenge: await f.challenge(), recoveryCode: f.recoveryCodes[0] }, res)).rejects.toThrow(/Invalid verification code/);
    await f.security.disable(as(f.user.id), { password, recoveryCode: f.recoveryCodes[1] });
    const actions = (await db.securityEvent.findMany({ where: { userId: f.user.id } })).map(e => e.action);
    expect(actions).toEqual(expect.arrayContaining(['MFA enabled', 'Recovery code used', 'MFA disabled']));
  });

  it('never restores a spent recovery code when several are used at the same time', async () => {
    const f = await enrolled();
    const challenge = await f.challenge();
    const tries = f.recoveryCodes.slice(0, 5);
    await Promise.allSettled(tries.map(recoveryCode => f.security.completeLogin({ challenge, recoveryCode }, response().res)));
    const spent = await db.securityEvent.count({ where: { userId: f.user.id, action: 'Recovery code used' } });
    expect(spent).toBeGreaterThan(0);
    const left = await db.user.findUniqueOrThrow({ where: { id: f.user.id } });
    expect(left.recoveryCodes).toHaveLength(10 - spent);
  });
});

describe('FR-18 history protection', () => {
  it('rejects edits and deletes of history rows, and a failed command leaves no audit event', async () => {
    const w = await project(['PM']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x' });
    const event = await db.event.findFirstOrThrow({ where: { projectId: w.id } });
    const version = await db.version.findFirstOrThrow({ where: { itemId: req.id } });
    const security = await db.securityEvent.create({ data: { userId: w.people.PM, action: 'Fixture' } });
    const attempts = [
      () => db.event.update({ where: { id: event.id }, data: { action: 'x' } }),
      () => db.event.delete({ where: { id: event.id } }),
      () => db.$executeRaw`UPDATE "Version" SET title='x' WHERE "itemId"=${version.itemId}::uuid`,
      () => db.$executeRaw`DELETE FROM "Version" WHERE "itemId"=${version.itemId}::uuid`,
      () => db.securityEvent.update({ where: { id: security.id }, data: { action: 'x' } }),
      () => db.securityEvent.delete({ where: { id: security.id } }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(/append-only/);

    const before = await db.event.count({ where: { projectId: w.id } });
    await expect(
      flow.mutate(w.id, w.people.PM, undefined, null, async c => {
        await flow.create(c, 'requirements', { title: 'Rolled back', data: { acceptance: 'x' } });
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await db.event.count({ where: { projectId: w.id } })).toBe(before);
    expect(await db.item.count({ where: { projectId: w.id, title: 'Rolled back' } })).toBe(0);
  });
});
