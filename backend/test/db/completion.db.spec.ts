/** Lane D — database-bound checks for the remaining SRS behaviours completed on 2026-12-27. */
import { randomBytes, randomUUID } from 'node:crypto';
import { Item } from '@prisma/client';
import { testDatabaseUrl } from './database';
import { as, createProject, Fixture } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.REPORT_MAX_BYTES = '2097152';
process.env.REPORT_MAX_RESULTS = '5000';

import { Db } from '../../src/common/db';
import { readXlsx } from '../../src/common/xlsx';
import { Command, Kind } from '../../src/modules/catalog';
import { cleanupExpiredDemos } from '../../src/modules/demo';
import { ExecutionsController } from '../../src/modules/executions.controller';
import { ExportsController } from '../../src/modules/exports.controller';
import { fields } from '../../src/modules/readiness';
import { suggest } from '../../src/modules/regression.controller';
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
const create = (w: Fixture, role: string, kind: Kind, title: string, data: object) => flow.mutate(w.id, w.people[role], undefined, null, c => flow.create(c, kind, { title, data })) as Promise<Item>;
const act = async (w: Fixture, role: string, id: string, action: string, input: Partial<Command> = {}) => {
  const item = await db.item.findUniqueOrThrow({ where: { id } });
  return flow.mutate(w.id, w.people[role], undefined, null, c => flow.command(c, item.kind as Kind, id, { action, revision: item.revision, ...input })) as Promise<Item>;
};
function response() {
  const out = { headers: {} as Record<string, string>, body: Buffer.alloc(0) as Buffer };
  return { out, res: { setHeader: (k: string, v: string) => (out.headers[k] = v), send: (b: Buffer) => (out.body = b) } as never };
}
async function bench() {
  const w = await createProject(db, roles);
  const env = await w.item('environments', 'ENV', 'Active');
  const build = await w.item('builds', 'BLD', 'Available', { environmentId: env.id });
  const policy = await w.item('policies', 'POL', 'Published', { passRate: 95, completion: 100, design: 100, high: 0 });
  const plan = await w.item('plans', 'PLAN', 'Active', { objective: 'x' });
  const cycle = await w.item('cycles', 'CYC', 'Active', { buildId: build.id, environmentId: env.id, planId: plan.id });
  const testCase = () => w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x' });
  const slot = (caseId: string, state = 'Not Run', extra: object = {}, cycleId = cycle.id) =>
    w.item('slots', 'SLOT', state, { caseId, caseRevision: 1, cycleId, buildId: build.id, environmentId: env.id, assigneeId: w.people.QA, dataset: 'default', category: 'Functional', mandatory: false, ...extra });
  return { w, env, build, policy, plan, cycle, testCase, slot };
}
async function eligible() {
  const b = await bench();
  const req = await b.w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' });
  const test = await b.testCase();
  await db.link.create({ data: { projectId: b.w.id, sourceId: test.id, targetId: req.id, sourceRevision: 1, targetRevision: 1 } });
  const slot = await b.slot(test.id, 'Passed', { mandatory: true });
  const release = await b.w.item('releases', 'REL', 'Testing', { buildId: b.build.id, environmentId: b.env.id, policyId: b.policy.id, policyRevision: 1, requirements: [{ id: req.id, revision: 1 }], slots: [slot.id], baseline: 1, readiness: 1 });
  return { ...b, req, test, slot, release };
}

describe('FR-07-10 bulk execution', () => {
  it('applies valid rows, leaves refused rows unchanged, and replays without duplicate attempts', async () => {
    const b = await bench();
    const slots = [];
    for (let i = 0; i < 3; i++) slots.push(await b.slot((await b.testCase()).id));
    const theirs = await b.slot((await b.testCase()).id, 'Not Run', { assigneeId: b.w.people.AE });
    const api = new ExecutionsController(db, flow);
    const row = (s: Item, extra: object) => ({ slotId: s.id, revision: s.revision, action: 'record', ...extra });
    const body = { items: [row(slots[0], { outcome: 'Passed', notes: 'ok' }), row(slots[1], { outcome: 'Failed' }), { ...row(slots[2], { outcome: 'Passed', notes: 'ok' }), revision: 7 }, row(theirs, { outcome: 'Passed', notes: 'ok' })] };
    const first = (await api.bulk(b.w.id, body, as(b.w.people.QA), 'batch')) as { batchId: string; accepted: number; rejected: number; results: { status: string }[] };
    expect([first.accepted, first.rejected]).toEqual([1, 3]);
    expect(first.results.map(r => r.status)).toEqual(['accepted', 'rejected', 'rejected', 'rejected']);
    expect(await api.bulk(b.w.id, body, as(b.w.people.QA), 'batch')).toEqual(first);
    const after = await db.item.findMany({ where: { id: { in: [...slots, theirs].map(s => s.id) } }, orderBy: { createdAt: 'asc' } });
    expect(after.map(s => [s.state, s.revision, fields(s).attempt ?? 0])).toEqual([['Passed', 2, 1], ['Not Run', 1, 0], ['Not Run', 1, 0], ['Not Run', 1, 0]]);
    expect(await db.version.count({ where: { itemId: { in: after.map(s => s.id) } } })).toBe(1);
    expect((await db.event.findFirstOrThrow({ where: { projectId: b.w.id, action: 'bulk-execution' } })).detail).toMatchObject({ batchId: first.batchId, accepted: 1, rejected: 3 });
    const assign = (await api.bulk(b.w.id, { items: [{ slotId: slots[1].id, revision: 1, action: 'reassign', assigneeId: b.w.people.AE, notes: 'Cover' }] }, as(b.w.people.QL), 'assign')) as typeof first;
    expect(assign.accepted).toBe(1);
  });

  it('compares two cycles case by case', async () => {
    const b = await bench();
    const later = await b.w.item('cycles', 'CYC', 'Active', { buildId: b.build.id, environmentId: b.env.id, planId: b.plan.id });
    const cases = [await b.testCase(), await b.testCase(), await b.testCase()];
    await b.slot(cases[0].id, 'Passed');
    await b.slot(cases[0].id, 'Failed', {}, later.id);
    await b.slot(cases[1].id, 'Failed');
    await b.slot(cases[1].id, 'Passed', {}, later.id);
    await b.slot(cases[2].id, 'Passed', {}, later.id);
    const out = await new ExecutionsController(db, flow).compare(b.w.id, { a: b.cycle.id, b: later.id }, as(b.w.people.QA));
    expect(Object.fromEntries(out.rows.map(r => [r.case.id, r.change]))).toEqual({ [cases[0].id]: 'regressed', [cases[1].id]: 'fixed', [cases[2].id]: 'added' });
    expect([out.a.passRate, out.a.total, out.b.total]).toEqual([50, 2, 3]);
  });
});

describe('Workflow rules', () => {
  it('FR-07-02 starts a cycle only with current approved case versions', async () => {
    const b = await bench();
    const draft = await b.w.item('cycles', 'CYC', 'Draft', { buildId: b.build.id, environmentId: b.env.id, planId: b.plan.id });
    await expect(act(b.w, 'QL', draft.id, 'start')).rejects.toThrow(/at least one execution slot/);
    const test = await b.testCase();
    const slot = await b.slot(test.id, 'Not Run', {}, draft.id);
    await db.item.update({ where: { id: test.id }, data: { revision: 2 } });
    await expect(act(b.w, 'QL', draft.id, 'start')).rejects.toThrow(new RegExp('no longer approved: ' + slot.key));
    await db.item.update({ where: { id: test.id }, data: { revision: 1 } });
    expect((await act(b.w, 'QL', draft.id, 'start')).state).toBe('Active');
  });

  it('§6.2 needs a reason to reconsider a disposition, and new failure evidence to reopen a closed defect', async () => {
    const b = await bench();
    const bug = { severity: 'Major', priority: 'P2', notes: 'x' };
    const deferred = await b.w.item('defects', 'BUG', 'Deferred', { ...bug, reviewDate: '2099-01-01' });
    await expect(act(b.w, 'QL', deferred.id, 'triage')).rejects.toThrow(/reason/);
    expect(fields(await act(b.w, 'QL', deferred.id, 'triage', { notes: 'Now needed' })).reviewDate).toBeUndefined();

    const test = await b.testCase();
    const original = await b.slot(test.id);
    const before = await act(b.w, 'QA', original.id, 'record', { outcome: 'Failed', notes: 'Old failure' });
    await new Promise(r => setTimeout(r, 5));
    const closed = await b.w.item('defects', 'BUG', 'Closed', { ...bug, slotId: original.id, buildId: b.build.id, fixedBuildId: b.build.id, fixerId: b.w.people.DEV, retestAt: new Date().toISOString() });
    await expect(act(b.w, 'QA', closed.id, 'reopen', { slotId: before.id, notes: 'x' })).rejects.toThrow(/after the verification/);
    const rc3 = await b.w.item('builds', 'BLD', 'Available', { environmentId: b.env.id });
    const next = await b.slot(test.id, 'Not Run', { buildId: rc3.id });
    await act(b.w, 'QA', next.id, 'record', { outcome: 'Failed', notes: 'Back in RC3' });
    const reopened = await act(b.w, 'QA', closed.id, 'reopen', { slotId: next.id, notes: 'Back in RC3' });
    expect([reopened.state, fields(reopened).reopenCount]).toEqual(['Reopened', 1]);
  });

  it('FR-06-10 flags a mapping when its case is revised, and clears the flag on refresh', async () => {
    const w = await createProject(db, roles);
    const test = await create(w, 'QA', 'cases', 'C', { steps: 'x', expected: 'x' });
    await act(w, 'QA', test.id, 'submit');
    await act(w, 'QL', test.id, 'approve', { notes: 'ok' });
    const map = await create(w, 'AE', 'mappings', 'M', { externalName: 'login', caseId: test.id });
    await act(w, 'QA', test.id, 'revise', { data: { steps: 'y', expected: 'x' } });
    const read = async () => fields(await db.item.findUniqueOrThrow({ where: { id: map.id } })).needsReview;
    expect(await read()).toBe(true);
    await expect(act(w, 'AE', map.id, 'refresh')).rejects.toThrow(/reviewed case/);
    await act(w, 'QA', test.id, 'submit');
    await act(w, 'QL', test.id, 'approve', { notes: 'ok' });
    await act(w, 'AE', map.id, 'refresh');
    expect(await read()).toBe(false);
  });

  it('FR-03-07 applies project settings to new slots and defects', async () => {
    const b = await bench();
    await db.project.update({ where: { id: b.w.id }, data: { settings: { defaultDataset: 'standard', requireDefectEvidence: true } } });
    const draft = await b.w.item('cycles', 'CYC', 'Draft', { buildId: b.build.id, environmentId: b.env.id, planId: b.plan.id });
    const slot = await create(b.w, 'QL', 'slots', 'S', { caseId: (await b.testCase()).id, cycleId: draft.id, assigneeId: b.w.people.QA, category: 'Functional', mandatory: false });
    expect(fields(slot).dataset).toBe('standard');
    const bug = { severity: 'Minor', priority: 'P3', notes: 'x', buildId: b.build.id };
    await expect(create(b.w, 'QA', 'defects', 'D', bug)).rejects.toThrow(/requires a linked attempt/);
    expect((await create(b.w, 'QA', 'defects', 'D', { ...bug, steps: 'x', actual: 'y' })).state).toBe('New');
  });

  it('FR-14-03 logs an accepted regression decision and shows it on the suggestion', async () => {
    const b = await bench();
    const req = await b.w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' }, 2);
    const test = await b.testCase();
    await db.link.create({ data: { projectId: b.w.id, sourceId: test.id, targetId: req.id, sourceRevision: 1, targetRevision: 1 } });
    const decision = await create(b.w, 'QA', 'regressions', 'Keep', { caseId: test.id, decision: 'include', notes: 'Still relevant' });
    expect((await suggest(db, b.w.id)).suggestions[0].decision).toMatchObject({ decision: 'include', current: true });
    expect(await db.event.findFirst({ where: { targetId: decision.id } })).toMatchObject({ action: 'Created', actorId: b.w.people.QA });
  });
});

describe('Release safety', () => {
  it('AT-22 a Critical defect racing authorization never leaves an authorized release', async () => {
    for (let round = 0; round < 3; round++) {
      const e = await eligible();
      for (const [role, action] of [['QL', 'evaluate'], ['QL', 'review'], ['QL', 'signoff']]) await act(e.w, role, e.release.id, action);
      const settled = await Promise.allSettled([
        act(e.w, 'RM', e.release.id, 'authorize'),
        create(e.w, 'QA', 'defects', 'Critical', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: e.build.id }),
      ]);
      expect(settled[1].status).toBe('fulfilled');
      const release = await db.item.findUniqueOrThrow({ where: { id: e.release.id } });
      expect([release.state, fields(release).authorization]).toEqual(['Testing', null]);
    }
  });

  it('FR-18-02 rolls the change back when its audit record cannot be written', async () => {
    const e = await eligible();
    await expect(
      flow.mutate(e.w.id, e.w.people.QL, undefined, null, c => {
        const tx = new Proxy(c.tx, { get: (t, k) => (k === 'event' ? { create: () => Promise.reject(new Error('audit unavailable')) } : Reflect.get(t, k)) });
        return flow.command({ ...c, tx }, 'releases', e.release.id, { action: 'evaluate', revision: 1 });
      }),
    ).rejects.toThrow('audit unavailable');
    expect((await db.item.findUniqueOrThrow({ where: { id: e.release.id } })).revision).toBe(1);
    expect(await db.evaluation.count({ where: { releaseId: e.release.id } })).toBe(0);
  });

  it('FR-04-07 shows what archiving would affect', async () => {
    const e = await eligible();
    const api = new ExecutionsController(db, flow);
    for (const [kind, id] of [['requirements', e.req.id], ['cases', e.test.id], ['builds', e.build.id]]) {
      const out = await api.impact(e.w.id, kind, id, as(e.w.people.PM));
      expect([kind, out.pendingReleases.map(r => r.id)]).toEqual([kind, [e.release.id]]);
      expect(out.warning).toMatch(/invalidates/);
    }
    expect((await api.impact(e.w.id, 'requirements', e.req.id, as(e.w.people.PM))).linked.map(x => x.id)).toEqual([e.test.id]);
  });
});

describe('Exports', () => {
  it('FR-16-05 / FR-09-06 / FR-18-06 state distribution, defects, limits, staleness, context and range', async () => {
    const e = await eligible();
    await act(e.w, 'QL', e.release.id, 'evaluate');
    const bug = await create(e.w, 'QA', 'defects', 'Broken', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: e.build.id });
    await act(e.w, 'QL', e.release.id, 'evaluate');
    const api = new ExportsController(db);
    const text = async (run: (res: never) => Promise<void>) => {
      const { out, res } = response();
      await run(res);
      return out;
    };
    const csv = (await text(res => api.dataset(e.w.id, 'traceability', { release: e.release.id }, as(e.w.people.QA), res))).body.toString();
    expect(csv).toContain(`"${e.release.key}","${e.build.key} · builds","${e.policy.key} · policies r1"`);
    const audit = (await text(res => api.dataset(e.w.id, 'audit', { from: '2026-01-01' }, as(e.w.people.QL), res))).body.toString();
    expect(audit).toMatch(/"Range from","Range to","Generated"/);
    expect(audit).toMatch(/"2026-01-01","Now","\d{4}-/);

    const book = async () => (await text(res => api.evidence(e.w.id, e.release.id, 'xlsx', as(e.w.people.QA), res))).body;
    expect(readXlsx(await book(), 100)).toContainEqual(['Evaluation', 'Current']);
    // A direct data change without a new readiness revision is still caught by the fingerprint.
    await db.item.update({ where: { id: bug.id }, data: { revision: 9 } });
    expect(readXlsx(await book(), 100)).toContainEqual(['Evaluation', expect.stringContaining('STALE')]);
    const pdf = (await text(res => api.evidence(e.w.id, e.release.id, 'pdf', as(e.w.people.QA), res))).body;
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('Bounded operations', () => {
  it('NFR-06 baselines a release with 1,000 slots and refuses a foreign slot', async () => {
    const e = await eligible();
    await db.item.createMany({
      data: Array.from({ length: 999 }, (_, i) => ({ projectId: e.w.id, authorId: e.w.people.DEV, kind: 'slots', key: 'BULK-' + i, title: 's', state: 'Passed', data: { caseId: e.test.id, caseRevision: 1, cycleId: e.cycle.id, buildId: e.build.id, environmentId: e.env.id, dataset: 'd' + i, category: 'Functional', mandatory: false } })),
    });
    const slots = (await db.item.findMany({ where: { projectId: e.w.id, kind: 'slots' }, select: { id: true } })).map(s => s.id);
    const input = { buildId: e.build.id, environmentId: e.env.id, policyId: e.policy.id, requirements: [e.req.id] };
    const foreign = await bench();
    await expect(act(e.w, 'RM', e.release.id, 'baseline', { ...input, slots: [(await foreign.slot((await foreign.testCase()).id)).id] })).rejects.toThrow(/unavailable/);
    expect(fields(await act(e.w, 'RM', e.release.id, 'baseline', { ...input, slots })).slots).toHaveLength(1000);
    await act(e.w, 'QL', e.release.id, 'test');
    expect(fields(await act(e.w, 'QL', e.release.id, 'evaluate')).evaluation).toMatchObject({ readiness: 'Eligible', metrics: { total: 1000 } });
  });

  it('NFR-19 imports a 5,000-result report within the 30-second target and refuses 5,001', async () => {
    const w = await createProject(db, ['AE']);
    const report = (n: number) => ({ format: 'qualitygate', content: JSON.stringify({ results: Array.from({ length: n }, (_, i) => ({ name: 'test ' + i, outcome: 'Passed', observation: 'ok' })) }) });
    const started = Date.now();
    const run = await create(w, 'AE', 'automation', 'Large', { externalId: randomUUID(), report: report(5000) });
    expect(fields(run).results).toHaveLength(5000);
    expect(Date.now() - started).toBeLessThan(30000);
    await expect(create(w, 'AE', 'automation', 'Too large', { externalId: randomUUID(), report: report(5001) })).rejects.toThrow(/too many results/);
  });

  it('DEMO-05 removes only expired demo workspaces and keeps every other history protected', async () => {
    const seed = (demo: boolean) => db.$transaction(tx => seedWorkspace(tx, demo, demo ? undefined : 'x'), { timeout: 20000 });
    const [gone, live] = [await seed(true), await seed(true)];
    const real = await createProject(db, ['QA']);
    await real.item('cases', 'TC', 'Draft');
    await db.event.create({ data: { projectId: real.id, actorId: real.people.QA, action: 'x', target: 'x' } });
    await expect(db.event.deleteMany({ where: { projectId: gone.project.id } })).rejects.toThrow(/append-only/);
    await db.organization.update({ where: { id: gone.org.id }, data: { demoExpiresAt: new Date(Date.now() - 7200000) } });
    await expect(db.event.updateMany({ where: { projectId: gone.project.id }, data: { action: 'x' } })).rejects.toThrow(/append-only/);
    expect(await cleanupExpiredDemos(db, 50)).toBeGreaterThan(0);
    expect(await db.organization.count({ where: { id: { in: [gone.org.id, live.org.id, real.orgId] } } })).toBe(2);
    expect(await db.user.count({ where: { id: { in: Object.values(gone.actors) } } })).toBe(0);
    expect(await db.item.count({ where: { projectId: live.project.id } })).toBeGreaterThan(0);
    await expect(db.event.deleteMany({ where: { projectId: real.id } })).rejects.toThrow(/append-only/);
  });
});
