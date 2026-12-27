/** Lane D — SRS §12.3 high-risk scenarios at service level. Not a substitute for the independent Lane U runs. */
import { harness, Journey } from './journey';
import { as, createProject } from './project';
import { AdminController } from '../../src/modules/admin.controller';
import { IntegrationsController } from '../../src/modules/integrations.controller';
import { PublicController } from '../../src/modules/public.controller';
import { fields } from '../../src/modules/readiness';
import { seedWorkspace } from '../../src/modules/workspaces/seed';

const { db, flow, read, create, act, approve, journey } = harness();
afterAll(() => db.$disconnect());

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
    ['AT-23 a new policy', async (j: Journey) => { const p = await create(j.w, 'QL', 'policies', 'Next', { passRate: 90, completion: 100, design: 100, high: 0 }); await act(j.w, 'QL', p.id, 'publish'); }],
    ['AT-42 a retired environment', (j: Journey) => act(j.w, 'PM', j.env.id, 'deactivate')],
    ['AT-24 an unavailable candidate', (j: Journey) => act(j.w, 'DEV', j.build.id, 'unavailable', { notes: 'x' })],
    ['FR-07-08 a reopened cycle', async (j: Journey) => { await act(j.w, 'QL', j.cycle.id, 'close', { notes: 'x' }); await j.authorize(); await act(j.w, 'QL', j.cycle.id, 'reopen', { notes: 'x' }); }],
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
