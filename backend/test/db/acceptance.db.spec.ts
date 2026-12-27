/** Lane D — SRS §12.3 high-risk scenarios at service level. Not a substitute for the independent Lane U runs. */
import { randomBytes } from 'node:crypto';
import { Item } from '@prisma/client';
import { testDatabaseUrl } from './database';
import { as, createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');

import { Db } from '../../src/common/db';
import { AdminController } from '../../src/modules/admin.controller';
import { Command, Kind } from '../../src/modules/catalog';
import { IntegrationsController } from '../../src/modules/integrations.controller';
import { PublicController } from '../../src/modules/public.controller';
import { fields } from '../../src/modules/readiness';
import { WorkflowService } from '../../src/modules/workflow.service';
import { seedWorkspace } from '../../src/modules/workspaces/seed';

let db: Db;
let flow: WorkflowService;
beforeAll(() => {
  db = new Db();
  flow = new WorkflowService(db);
});
afterAll(() => db.$disconnect());

const roles = ['DEV', 'QA', 'QL', 'RM', 'PM', 'AE'];
const read = (id: string) => db.item.findUniqueOrThrow({ where: { id } });
const create = (w: Fixture, role: string, kind: Kind, title: string, data: object) => flow.mutate(w.id, w.people[role], undefined, null, c => flow.create(c, kind, { title, data })) as Promise<Item>;
const act = async (w: Fixture, role: string, id: string, action: string, input: Partial<Command> = {}, key?: string) => {
  const item = await read(id);
  const v = { action, revision: item.revision, ...input };
  return flow.mutate(w.id, w.people[role], key, v, c => flow.command(c, item.kind as Kind, id, v)) as Promise<Item>;
};
const approve = async (w: Fixture, author: string, id: string) => {
  await act(w, author, id, 'submit');
  return act(w, 'QL', id, 'approve', { notes: 'Reviewed' });
};

/** Everything is created through the real commands, up to a release in Testing with one passed slot. */
async function journey() {
  const w = await createProject(db, roles);
  const env = await create(w, 'PM', 'environments', 'QA', {});
  const build = await create(w, 'DEV', 'builds', 'RC1', {});
  await act(w, 'DEV', build.id, 'deploy', { environmentId: env.id });
  const policy = await create(w, 'QL', 'policies', 'Policy', { passRate: 95, completion: 100, design: 100, high: 0 });
  await act(w, 'QL', policy.id, 'publish');
  const req = await create(w, 'PM', 'requirements', 'Req', { acceptance: 'v1' });
  await approve(w, 'PM', req.id);
  const test = await create(w, 'QA', 'cases', 'Case', { steps: 'v1', expected: 'x' });
  await approve(w, 'QA', test.id);
  await act(w, 'QA', test.id, 'link', { requirementId: req.id });
  const plan = await create(w, 'PM', 'plans', 'Plan', { objective: 'x', requirements: [req.id] });
  await approve(w, 'PM', plan.id);
  await act(w, 'PM', plan.id, 'activate');
  const cycle = await create(w, 'QL', 'cycles', 'Cycle', { planId: plan.id, buildId: build.id, environmentId: env.id });
  const slot = await create(w, 'QL', 'slots', 'Slot', { caseId: test.id, cycleId: cycle.id, assigneeId: w.people.QA, category: 'Functional', mandatory: true });
  await act(w, 'QL', cycle.id, 'start');
  await act(w, 'QA', slot.id, 'record', { outcome: 'Passed', notes: 'ok' });
  const release = await create(w, 'PM', 'releases', 'Release', { version: '1.0' });
  await act(w, 'PM', release.id, 'develop');
  await act(w, 'PM', release.id, 'baseline', { buildId: build.id, environmentId: env.id, policyId: policy.id, requirements: [req.id], slots: [slot.id] });
  await act(w, 'QL', release.id, 'test');
  const authorize = async () => {
    for (const [role, action] of [['QL', 'evaluate'], ['QL', 'review'], ['QL', 'signoff'], ['RM', 'authorize']]) await act(w, role, release.id, action);
  };
  const invalidated = async () => {
    const d = fields(await read(release.id));
    return [(await read(release.id)).state, d.authorization, d.decisions.map((x: { status: string }) => x.status)];
  };
  return { w, env, build, policy, req, test, plan, cycle, slot, release, authorize, invalidated };
}
const lost = ['Testing', null, ['Invalidated', 'Invalidated']];

describe('Revisions and review', () => {
  it('AT-05 / AT-38 / AT-07 a newly approved requirement revision stales the release; old evidence stays', async () => {
    const j = await journey();
    await j.authorize();
    await act(j.w, 'PM', j.req.id, 'revise', { data: { acceptance: 'v2' } });
    expect(await j.invalidated()).toEqual(lost);
    await approve(j.w, 'PM', j.req.id);
    expect((await read(j.test.id)).state).toBe('Needs Review');
    expect((await read(j.slot.id)).state).toBe('Passed');
    expect(fields(await act(j.w, 'QL', j.release.id, 'evaluate')).evaluation.readiness).toBe('Blocked');
    const history = await db.version.findMany({ where: { itemId: j.req.id }, orderBy: { revision: 'asc' } });
    expect((history.find(v => v.state === 'Approved')!.data as { acceptance: string }).acceptance).toBe('v1');
    expect(fields(await read(j.slot.id)).caseRevision).toBeLessThan((await read(j.test.id)).revision);
  });

  it('AT-06 the author cannot review their own case, even holding the QL role', async () => {
    const w = await createProject(db, ['QA', 'QL']);
    const test = await create(w, 'QL', 'cases', 'Mine', { steps: 'x', expected: 'x' });
    await act(w, 'QL', test.id, 'submit');
    await expect(act(w, 'QL', test.id, 'approve', { notes: 'x' })).rejects.toThrow(/independent reviewer/);
    await db.grant.create({ data: { projectId: w.id, userId: w.people.QA, role: 'QL' } });
    expect((await act(w, 'QA', test.id, 'approve', { notes: 'x' })).state).toBe('Approved');
  });
});

describe('Execution', () => {
  it('AT-08 / AT-09 keeps both attempts, counts the latest, and accepts one of two concurrent updates', async () => {
    const j = await journey();
    await act(j.w, 'QA', j.slot.id, 'retest');
    const { revision } = await read(j.slot.id);
    const race = await Promise.allSettled(['Failed', 'Passed'].map(outcome => act(j.w, 'QA', j.slot.id, 'record', { outcome: outcome as 'Failed', notes: 'x', revision })));
    expect(race.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    if ((await read(j.slot.id)).state === 'Failed') {
      await act(j.w, 'QA', j.slot.id, 'retest');
      await act(j.w, 'QA', j.slot.id, 'record', { outcome: 'Passed', notes: 'x' });
    }
    expect(await db.version.count({ where: { itemId: j.slot.id, action: 'record' } })).toBeGreaterThanOrEqual(2);
    expect(fields(await act(j.w, 'QL', j.release.id, 'evaluate')).evaluation.metrics).toMatchObject({ total: 1, passed: 1 });
  });

  it('AT-16 a result from another build cannot enter the candidate baseline', async () => {
    const j = await journey();
    const rc2 = await create(j.w, 'DEV', 'builds', 'RC2', {});
    await act(j.w, 'DEV', rc2.id, 'deploy', { environmentId: j.env.id });
    await expect(act(j.w, 'PM', j.release.id, 'baseline', { buildId: rc2.id, environmentId: j.env.id, policyId: j.policy.id, requirements: [j.req.id], slots: [j.slot.id] })).rejects.toThrow(/mismatch/);
  });
});

describe('Defects', () => {
  it('AT-12 / AT-14 blocks direct closure, unverified fixes and a weaker canonical defect', async () => {
    const j = await journey();
    const report = (severity: string) => create(j.w, 'QA', 'defects', severity, { severity, priority: 'P0', notes: 'x', buildId: j.build.id });
    const [critical, minor] = [await report('Critical'), await report('Minor')];
    await expect(act(j.w, 'DEV', critical.id, 'close')).rejects.toThrow();
    await act(j.w, 'QL', critical.id, 'triage');
    await act(j.w, 'QL', minor.id, 'triage');
    await expect(act(j.w, 'PM', critical.id, 'duplicate', { duplicateId: minor.id, notes: 'x' })).rejects.toThrow(/retain the reported severity/);
    // A Critical downgrade stays pending until an independent QL confirms it.
    await act(j.w, 'PM', critical.id, 'classify', { severity: 'Minor', notes: 'x' });
    expect(fields(await read(critical.id)).severity).toBe('Critical');
    await act(j.w, 'PM', critical.id, 'assign', { assigneeId: j.w.people.DEV });
    await act(j.w, 'DEV', critical.id, 'start');
    await act(j.w, 'DEV', critical.id, 'fix', { buildId: j.build.id, notes: 'x' });
    await act(j.w, 'QA', minor.id, 'link-attempt', { slotId: j.slot.id });
    expect(fields(await act(j.w, 'QL', j.release.id, 'evaluate')).evaluation.metrics.critical).toBe(1);
  });
});

describe('Release authorization', () => {
  it('AT-21 role overlap never allows the candidate submitter or the QA signatory to authorize', async () => {
    const j = await journey();
    for (const role of ['QL', 'RM']) await db.grant.create({ data: { projectId: j.w.id, userId: j.w.people.DEV, role } });
    await db.grant.create({ data: { projectId: j.w.id, userId: j.w.people.QL, role: 'RM' } });
    await act(j.w, 'QL', j.release.id, 'evaluate');
    await act(j.w, 'QL', j.release.id, 'review');
    await expect(act(j.w, 'DEV', j.release.id, 'signoff')).rejects.toThrow(/submitter cannot approve/);
    await act(j.w, 'QL', j.release.id, 'signoff');
    await expect(act(j.w, 'QL', j.release.id, 'authorize')).rejects.toThrow(/independent sign-off/);
    await expect(act(j.w, 'DEV', j.release.id, 'authorize')).rejects.toThrow(/submitter cannot approve/);
    expect((await act(j.w, 'RM', j.release.id, 'authorize')).state).toBe('Authorized');
  });

  it.each([
    ['AT-23 a new policy', async (j: Awaited<ReturnType<typeof journey>>) => { const p = await create(j.w, 'QL', 'policies', 'Next', { passRate: 90, completion: 100, design: 100, high: 0 }); await act(j.w, 'QL', p.id, 'publish'); }],
    ['AT-42 a retired environment', (j: Awaited<ReturnType<typeof journey>>) => act(j.w, 'PM', j.env.id, 'deactivate')],
    ['AT-24 an unavailable candidate', (j: Awaited<ReturnType<typeof journey>>) => act(j.w, 'DEV', j.build.id, 'unavailable', { notes: 'x' })],
    ['FR-07-08 a reopened cycle', async (j: Awaited<ReturnType<typeof journey>>) => { await act(j.w, 'QL', j.cycle.id, 'close', { notes: 'x' }); await j.authorize(); await act(j.w, 'QL', j.cycle.id, 'reopen', { notes: 'x' }); }],
  ] as [string, (j: any) => Promise<unknown>][])('%s invalidates the authorization, and deployment fails', async (_name, change) => {
    const j = await journey();
    await j.authorize();
    await change(j);
    const [state, authorization, decisions] = await j.invalidated();
    expect([state, authorization]).toEqual(['Testing', null]);
    expect(new Set(decisions)).toEqual(new Set(['Invalidated']));
    await expect(act(j.w, 'RM', j.release.id, 'deploy', { notes: 'x' })).rejects.toThrow(/unavailable in this state/);
  });

  it('AT-45 / AT-25 / BR-10 records one deployment on retry, and later defects never rewrite the release', async () => {
    const j = await journey();
    await j.authorize();
    const { revision } = await read(j.release.id);
    const go = () => act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Done', revision }, 'deploy-1');
    expect(await go()).toMatchObject({ state: 'Released' });
    const first = await read(j.release.id);
    await go();
    expect(await read(j.release.id)).toEqual(first);
    const bug = await create(j.w, 'QA', 'defects', 'Late', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', j.release.id, 'link-defect', { defectId: bug.id });
    const after = await read(j.release.id);
    expect([after.state, fields(after).finalReport.readiness, fields(after).postReleaseDefects]).toEqual(['Released', 'Eligible', [bug.id]]);
    await expect(act(j.w, 'PM', j.release.id, 'cancel', { notes: 'x' })).rejects.toThrow();
  });
});

describe('Administration and demo limits', () => {
  it('AT-04 refuses to archive a project with open work and keeps On Hold projects read-only', async () => {
    const j = await journey();
    const admin = new AdminController(db);
    const move = (state: string) => admin.projectState(j.w.orgId, as(j.w.people.PM), { projectId: j.w.id, state, reason: 'x' });
    await move('Completed');
    await expect(move('Archived')).rejects.toThrow(/Resolve active cycles/);
    await move('Active');
    await move('On Hold');
    await expect(create(j.w, 'PM', 'requirements', 'New', { acceptance: 'x' })).rejects.toThrow(/read-only/);
  });

  it('AT-43 / AT-33 a demo visitor has no administration, tokens or publishing, and sees only their own demo', async () => {
    const seed = () => db.$transaction(tx => seedWorkspace(tx, true), { timeout: 20000 });
    const [one, two] = [await seed(), await seed()];
    const pm = as(one.actors.PM);
    const admin = new AdminController(db);
    await expect(admin.invite(one.org.id, { email: 'x@qualitygate.test', name: 'x' }, pm)).rejects.toThrow();
    await expect(admin.grant(one.org.id, { projectId: one.project.id, userId: one.actors.PM, role: 'RM' }, pm)).rejects.toThrow();
    await expect(new IntegrationsController(db, flow).create(one.project.id, { name: 'x', scopes: ['builds'] }, as(one.actors.DEV))).rejects.toThrow(/demo/);
    const release = await db.item.findFirstOrThrow({ where: { projectId: one.project.id, kind: 'releases', state: 'Released' } });
    await expect(new PublicController(db).publish(one.project.id, pm, { releaseId: release.id, reviewed: true })).rejects.toThrow(/approval/);
    await expect(flow.mutate(two.project.id, one.actors.PM, undefined, null, async () => null)).rejects.toThrow(/unavailable/);
  });
});
