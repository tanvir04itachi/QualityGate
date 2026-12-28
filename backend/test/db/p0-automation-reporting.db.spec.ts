/** Lane D — P0 requirements for regression comparison, automation evidence, dashboards, public reports and audit (SRS FR-14 to FR-18). */
import { harness, Journey } from './journey';
import { as } from './project';
import { AdminController } from '../../src/modules/admin.controller';
import { ExecutionsController } from '../../src/modules/executions.controller';
import { ExportsController } from '../../src/modules/exports.controller';
import { InsightsController } from '../../src/modules/insights.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { PublicController } from '../../src/modules/public.controller';
import { fields } from '../../src/modules/readiness';
import { RegressionController } from '../../src/modules/regression.controller';

const { db, flow, read, create, act, refused, journey } = harness();
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
const publicApi = new PublicController(db);
afterAll(() => db.$disconnect());

function response() {
  const out = { body: Buffer.alloc(0) as Buffer };
  return { out, res: { setHeader: () => undefined, send: (b: Buffer) => (out.body = b) } as never };
}
const NAME = 'checkout.keeps the order';
const junit = (cases = `<testcase classname="checkout" name="keeps the order" time="1.5"/>`) => `<testsuite>${cases}</testsuite>`;
/** The journey release rebaselined to contain one open automation slot. */
async function automated() {
  const j = await journey();
  const slot = await j.extraSlot({ category: 'Automation' });
  await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, slot.id] });
  await act(j.w, 'QL', j.release.id, 'test');
  const map = (caseId = j.test.id, externalName = NAME) => create(j.w, 'AE', 'mappings', 'Map', { externalName, provider: 'ci', caseId });
  const upload = (content: string, extra: object = {}, format = 'junit', role = 'AE') =>
    create(j.w, role, 'automation', 'Run', { provider: 'ci', externalId: 'run-1', suite: 'smoke', commit: 'abc1234', buildId: j.build.id, environmentId: j.env.id, report: { format, content }, ...extra });
  return { ...j, auto: slot, map, upload };
}

describe('Automation evidence', () => {
  it('FR-15-01 / FR-15-08 refuses malformed, oversized and entity-bearing reports, and stores script text as data', async () => {
    const j = await automated();
    const entity = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///c:/windows/win.ini">]><testsuite><testcase name="&e;"/></testsuite>`;
    const bad: [string, string][] = [
      ['junit', '<testsuite><testcase name="a"></testsuite>'], ['junit', '<html/>'], ['junit', junit('')], ['junit', entity], ['junit', junit(`<!--${'x'.repeat(2097152)}-->`)], ['junit', '<testsuite>' + '<testsuite>'.repeat(30)],
      ['qualitygate', '{'], ['qualitygate', '{"results":[]}'], ['qualitygate', '{"results":[{"name":"a","outcome":"Great","observation":"x"}]}'], ['qualitygate', '{"results":[{"name":"a","outcome":"Passed","observation":"x","run":"rm"}]}'],
      ['playwright', '[]'], ['playwright', 'null'],
    ];
    for (const [format, content] of bad) await expect(j.upload(content, {}, format)).rejects.toThrow(/report/i);
    await expect(j.upload(junit(), {}, 'shell')).rejects.toThrow();
    for (const role of ['QA', 'DEV', 'PM', 'RM']) await expect(j.upload(junit(), {}, 'junit', role)).rejects.toThrow(/role/);
    expect(await db.item.count({ where: { projectId: j.w.id, kind: 'automation' } })).toBe(0);
    const text = '$(touch pwned); <script>alert(1)</script>';
    const report = JSON.stringify({ suites: [{ title: text, specs: [{ title: 'spec', tests: [{ results: [{ status: 'failed', duration: 5, error: { message: text } }] }] }] }], config: { globalSetup: text } });
    const run = await j.upload(report, {}, 'playwright');
    expect(fields(run).results).toEqual([{ name: text + ' › spec', outcome: 'Failed', observation: text, duration: 0.005, attempts: 1 }]);
    expect(JSON.stringify(run)).not.toContain('globalSetup');
  });

  it('FR-15-02 records the run metadata, and a run without a deployed candidate is never evidence', async () => {
    const j = await automated();
    await j.map();
    const run = await j.upload(junit());
    expect(run).toMatchObject({ state: 'Imported', data: { externalId: 'run-1', provider: 'ci', commit: 'abc1234', buildId: j.build.id, environmentId: j.env.id, suite: 'smoke', results: [{ name: NAME, outcome: 'Passed', duration: 1.5, attempts: 1 }] } });
    const env2 = await create(j.w, 'PM', 'environments', 'Elsewhere');
    const missing: object[] = [{ buildId: undefined }, { environmentId: undefined }, { environmentId: env2.id }];
    for (const [n, extra] of missing.entries()) {
      const lost = await j.upload(junit(), { externalId: 'lost-' + n, ...extra });
      expect([lost.state, fields(lost).matches[NAME].status]).toEqual(['Unmatched', 'quarantined']);
      await refused(j.w, 'QL', lost.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /Unmatched/);
    }
    expect((await read(j.auto.id)).state).toBe('Not Run');
  });

  it('FR-15-03 / AT-28 / E2E-11 quarantines unknown, ambiguous, outdated and wrongly mapped results', async () => {
    const j = await automated();
    const other = await create(j.w, 'QA', 'cases', 'Other', { steps: 's', expected: 'e' });
    await expect(j.map(other.id)).rejects.toThrow(/reviewed case/);
    await act(j.w, 'QA', other.id, 'submit');
    await act(j.w, 'QL', other.id, 'approve', { notes: 'ok' });
    const status = async (externalId: string) => {
      const run = await j.upload(junit(), { externalId });
      return { run, status: fields(run).matches[NAME].status };
    };
    const unknown = await status('unknown');
    expect(unknown.status).toBe('unmapped');
    await refused(j.w, 'AE', unknown.run.id, 'accept-mapped', {}, /No unaccepted mapped/);
    await j.map(other.id);
    const wrong = await status('wrong');
    expect(wrong.status).toBe('no-slot');
    for (const { run } of [unknown, wrong]) await refused(j.w, 'AE', run.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /mapped to a different case/);
    await expect(j.map()).rejects.toThrow(/already mapped/);
    await j.w.item('mappings', 'MAP', 'Active', { externalName: NAME, provider: 'ci', caseId: j.test.id, caseRevision: j.test.revision });
    const twice = await status('twice');
    expect(twice.status).toBe('ambiguous');
    await refused(j.w, 'QL', twice.run.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /Quarantined/);
    expect((await read(j.auto.id)).state).toBe('Not Run');
    expect((await j.evaluate()).metrics).toMatchObject({ passed: 1, total: 2, passRate: 50 });
  });

  it('FR-15-03 / AT-28 / E2E-11 an unmapped result is never evidence; mapping its reviewed case makes the same run acceptable', async () => {
    const j = await automated();
    const run = await j.upload(junit());
    const evidence = async () => [await read(j.auto.id), (await j.evaluate()).metrics];
    const before = await evidence();
    for (const role of ['AE', 'QL']) await refused(j.w, role, run.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /not mapped/);
    expect(await evidence()).toEqual(before);
    // The same test name from another provider is a different external test.
    await create(j.w, 'AE', 'mappings', 'Other CI', { externalName: NAME, provider: 'local', caseId: j.test.id });
    await refused(j.w, 'AE', run.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /not mapped/);
    const map = await j.map();
    await act(j.w, 'AE', map.id, 'retire', { notes: 'Wrong provider' });
    await refused(j.w, 'AE', run.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /not mapped/);
    await j.map();
    expect(await act(j.w, 'AE', run.id, 'accept', { externalName: NAME, slotId: j.auto.id })).toMatchObject({ state: 'Accepted' });
    expect((await j.evaluate()).metrics).toMatchObject({ passed: 2, total: 2, passRate: 100 });
  });

  it('FR-15-04 / AT-27 / E2E-10 returns the first run for an identical report and refuses different content', async () => {
    const j = await automated();
    await j.map();
    const run = await j.upload(junit());
    expect((await j.upload(junit())).id).toBe(run.id);
    await expect(j.upload(junit(`<testcase classname="checkout" name="keeps the order"><failure message="x"/></testcase>`))).rejects.toMatchObject({ status: 409 });
    await act(j.w, 'AE', run.id, 'accept-mapped');
    const after = await read(j.auto.id);
    expect((await j.upload(junit())).id).toBe(run.id);
    await refused(j.w, 'AE', run.id, 'accept-mapped', {});
    const once = (key: string, outcome: 'Failed' | 'Passed', revision: number) => act(j.w, 'QL', j.auto.id, 'correct', { outcome, notes: 'x', revision }, key);
    const corrected = await once('same-key', 'Failed', after.revision);
    expect((await once('same-key', 'Failed', after.revision)).revision).toBe(corrected.revision);
    await expect(once('same-key', 'Passed', after.revision)).rejects.toThrow(/already used/);
    expect([await db.item.count({ where: { projectId: j.w.id, kind: 'automation' } }), fields(await read(j.auto.id)).attempt]).toEqual([1, 2]);
  });

  it('FR-15-05 / E2E-11 counts a result only after an AE or QL accepts it for the current candidate', async () => {
    const j = await automated();
    await j.map();
    const passing = async () => (await j.evaluate()).metrics;
    const run = await j.upload(junit());
    expect(fields(run).matches[NAME]).toMatchObject({ status: 'mapped', slotId: j.auto.id });
    expect(await passing()).toMatchObject({ passed: 1, passRate: 50, completion: 50 });
    for (const role of ['QA', 'DEV', 'PM', 'RM']) await refused(j.w, role, run.id, 'accept-mapped', {}, /role/);
    await refused(j.w, 'AE', run.id, 'accept', { externalName: NAME, slotId: j.slot.id }, /automation slot/);
    expect(await act(j.w, 'AE', run.id, 'accept-mapped')).toMatchObject({ state: 'Accepted', data: { accepted: { [NAME]: { slotId: j.auto.id, actor: j.w.people.AE } } } });
    expect(await passing()).toMatchObject({ total: 2, passed: 2, passRate: 100, completion: 100 });
    await j.authorize();
    // The next build's run can neither fill the current candidate's slot nor disturb its approval.
    const rc2 = await create(j.w, 'DEV', 'builds', 'RC2');
    await act(j.w, 'DEV', rc2.id, 'deploy', { environmentId: j.env.id });
    const later = await j.upload(junit(), { externalId: 'run-2', buildId: rc2.id });
    await refused(j.w, 'AE', later.id, 'accept', { externalName: NAME, slotId: j.auto.id }, /candidate/);
    expect((await read(j.release.id)).state).toBe('Authorized');
  });
});

describe('Regression', () => {
  it('FR-14-04 shows the earlier pass next to the new candidate without counting it', async () => {
    const j = await journey();
    const rc2 = await create(j.w, 'DEV', 'builds', 'RC2');
    await act(j.w, 'DEV', rc2.id, 'deploy', { environmentId: j.env.id });
    const slot = await j.extraSlot({ category: 'Functional' }, rc2.id);
    await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, buildId: rc2.id, slots: [slot.id] });
    await act(j.w, 'QL', j.release.id, 'test');
    const history = await new RegressionController(db, flow).history(j.w.id, j.test.id, as(j.w.people.QA), j.release.id);
    expect(history.runs.map(r => [r.slotId, r.state, r.build?.id])).toEqual(expect.arrayContaining([[j.slot.id, 'Passed', j.build.id], [slot.id, 'Not Run', rc2.id]]));
    const compared = await new ExecutionsController(db, flow).compare(j.w.id, { a: j.cycle.id, b: fields(slot).cycleId }, as(j.w.people.QA));
    expect([compared.a.passRate, compared.b.passRate, compared.rows]).toEqual([100, 0, [expect.objectContaining({ a: expect.objectContaining({ state: 'Passed' }), b: expect.objectContaining({ state: 'Not Run' }) })]]);
    expect((await j.evaluate()).metrics).toMatchObject({ total: 1, passed: 0, passRate: 0 });
  });
});

describe('Dashboards', () => {
  it('FR-16-01 gives the same numbers, with denominators, on every screen and export', async () => {
    const j = await journey();
    const failed = await j.extraSlot({ mandatory: false });
    await act(j.w, 'QA', failed.id, 'record', { outcome: 'Failed', notes: 'x' });
    await create(j.w, 'QA', 'defects', 'B', { severity: 'Major', priority: 'P2', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, failed.id] });
    await act(j.w, 'QL', j.release.id, 'test');
    const pm = as(j.w.people.PM);
    const board = await insights.dashboard(j.w.id, pm, { release: j.release.id });
    const evaluated = await j.evaluate();
    const report = (await project.summary(j.w.id, j.release.id, pm)).report!;
    expect(board.execution).toMatchObject({ counts: { Passed: 1, Failed: 1 }, total: 2, completion: { value: 100, numerator: 2, denominator: 2 }, passRate: { value: 50, numerator: 1, denominator: 2 } });
    expect(board.defects).toMatchObject({ unresolved: 1, bySeverity: { Critical: 0, Major: 1, Minor: 0, Trivial: 0 } });
    expect(board.coverage).toEqual({ requirements: 1, designed: 1, executed: 1, verified: 0 });
    for (const m of [report.metrics, evaluated.metrics]) expect(m).toMatchObject({ total: 2, passed: 1, passRate: 50, completion: 100, outcomes: { Passed: 1, Failed: 1 }, coverage: board.coverage });
    expect(report.gates.find(g => g.key === 'QG-02')).toMatchObject({ numerator: 1, denominator: 2 });
    expect((await insights.rtm(j.w.id, pm, j.release.id)).coverage).toEqual({ design: { value: 100, numerator: 1, denominator: 1 }, execution: { value: 100, numerator: 1, denominator: 1 }, verification: { value: 0, numerator: 0, denominator: 1 } });
    expect((await project.list(j.w.id, 'slots', { state: 'Failed' }, pm)).total).toBe(1);
    const { out, res } = response();
    await new ExportsController(db).summary(j.w.id, j.release.id, pm, res);
    expect(out.body.toString()).toMatch(/QG-02.*50.*95.*1.*2.*FAIL/);
  });

  it('FR-16-02 filters by release, build, cycle, environment and date; an empty scope is N/A', async () => {
    const j = await journey();
    const rc2 = await create(j.w, 'DEV', 'builds', 'RC2');
    await act(j.w, 'DEV', rc2.id, 'deploy', { environmentId: j.env.id });
    const slot = await j.extraSlot({}, rc2.id);
    const show = async (q: object) => (await insights.dashboard(j.w.id, as(j.w.people.PM), q)).execution;
    expect((await show({})).total).toBe(2);
    for (const q of [{ release: j.release.id }, { build: j.build.id }, { cycle: j.cycle.id }]) expect(await show(q)).toMatchObject({ total: 1, passRate: { value: 100 } });
    for (const q of [{ build: rc2.id }, { cycle: fields(slot).cycleId, environment: j.env.id }]) expect(await show(q)).toMatchObject({ total: 1, passRate: { value: 0 } });
    const today = new Date().toISOString().slice(0, 10);
    expect((await show({ from: today, to: today })).total).toBe(2);
    const env2 = await create(j.w, 'PM', 'environments', 'Empty');
    for (const q of [{ environment: env2.id }, { to: '2020-01-01' }]) expect(await show(q)).toMatchObject({ total: 0, completion: { value: null, denominator: 0 }, passRate: { value: null, denominator: 0 } });
    const foreign = await journey();
    await expect(show({ release: foreign.release.id })).rejects.toThrow(/Not Found/);
  });

  it('FR-16-04 one protected failure shows Blocked with its cause while every rate is 100%', async () => {
    const j = await journey();
    const bug = await create(j.w, 'QA', 'defects', 'Data loss', { severity: 'Critical', priority: 'P3', notes: 'x', buildId: j.build.id });
    const board = await insights.dashboard(j.w.id, as(j.w.people.PM), { release: j.release.id });
    expect(board.execution.passRate.value).toBe(100);
    expect(board.readiness).toEqual({ status: 'Blocked', failing: [expect.objectContaining({ key: 'PG-04', result: 'FAIL' })] });
    expect(board.defects.unverifiedCritical).toEqual([{ id: bug.id, key: bug.key, state: 'New', title: 'Data loss' }]);
  });
});

describe('Public reports and audit', () => {
  async function released() {
    const j = await journey();
    await db.membership.update({ where: { orgId_userId: { orgId: j.w.orgId, userId: j.w.people.PM } }, data: { admin: true } });
    await j.authorize();
    return j;
  }
  const publish = (j: Journey, extra: object = {}, role = 'QL') => publicApi.publish(j.w.id, as(j.w.people[role]), { releaseId: j.release.id, reviewed: true, ...extra });

  it('FR-16-07 / AT-30 / E2E-14 publishes reviewed totals only, unchanged by later work, until revoked', async () => {
    const j = await released();
    const { res } = response();
    await expect(publish(j)).rejects.toThrow(/approval/);
    for (const role of ['QL', 'RM']) await expect(publicApi.consent(j.w.orgId, as(j.w.people[role]), { enabled: true })).rejects.toThrow(/Forbidden/);
    await publicApi.consent(j.w.orgId, as(j.w.people.PM), { enabled: true });
    await expect(publish(j)).rejects.toThrow(/Released evidence/);
    await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Internal note' });
    await expect(publish(j, { reviewed: false })).rejects.toThrow();
    await expect(publish(j, {}, 'QA')).rejects.toThrow(/role/);
    const [first, second] = [await publish(j), await publish(j)];
    const shown = await publicApi.read(first.publicKey, res);
    expect(Object.keys(shown).sort()).toEqual(['asOf', 'evidenceAt', 'generatedAt', 'metrics', 'notice', 'project', 'readiness', 'release']);
    expect(shown.metrics).toEqual({ slots: 1, passed: 1, completion: 100, passRate: 100, verification: 100 });
    expect(JSON.stringify(shown)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-|@|fixture"?,|Internal note|token|storageKey/i);
    await create(j.w, 'QA', 'defects', 'Later', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: j.build.id });
    await act(j.w, 'QA', j.slot.id, 'retest');
    expect(await publicApi.read(first.publicKey, res)).toEqual(shown);
    await publicApi.revoke(j.w.id, first.publicKey, as(j.w.people.QL));
    await expect(publicApi.read(first.publicKey, res)).rejects.toThrow(/Not Found/);
    await publicApi.consent(j.w.orgId, as(j.w.people.PM), { enabled: false });
    await publicApi.consent(j.w.orgId, as(j.w.people.PM), { enabled: true });
    await expect(publicApi.read(second.publicKey, res)).rejects.toThrow(/Not Found/);
  });

  it('FR-18-01 records who, what, when, why and the state change for every controlled action', async () => {
    const j = await released();
    const { w } = j;
    const owner = as(w.people.PM);
    await act(w, 'RM', j.release.id, 'deploy', { notes: 'Go live' });
    const bug = await create(w, 'QA', 'defects', 'B', { severity: 'Minor', priority: 'P3', notes: 'x', buildId: j.build.id });
    await act(w, 'PM', bug.id, 'triage');
    await new ExportsController(db).dataset(w.id, 'defects', {}, owner, response().res);
    const admin = new AdminController(db);
    const grant = { projectId: w.id, userId: w.people.QA, role: 'AE' };
    await admin.grant(w.orgId, grant, owner);
    await admin.revokeGrant(w.orgId, grant, owner);
    await admin.status(w.orgId, { userId: w.people.AE, active: false }, owner);
    await publicApi.consent(w.orgId, owner, { enabled: true });
    await publish(j);
    const events = await db.event.findMany({ where: { projectId: w.id } });
    const expected: [string, string | null, string, string | null, object | null][] = [
      ['approve', j.req.id, 'QL', 'Reviewed', { kind: 'requirements', fromState: 'In Review', toState: 'Approved' }],
      ['approve', j.test.id, 'QL', 'Reviewed', { kind: 'cases', fromState: 'In Review', toState: 'Approved' }],
      ['record', j.slot.id, 'QA', 'ok', { fromState: 'Not Run', toState: 'Passed' }],
      ['triage', bug.id, 'PM', null, { fromState: 'New', toState: 'Triaged' }],
      ['deploy', j.build.id, 'DEV', null, { fromState: 'Registered', toState: 'Available' }],
      ['publish', j.policy.id, 'QL', null, { fromState: 'Draft', toState: 'Published' }],
      ['baseline', j.release.id, 'PM', null, { fromState: 'In Development', toState: 'Ready for QA' }],
      ['signoff', j.release.id, 'QL', null, { fromState: 'QA Review', toState: 'Release Review' }],
      ['authorize', j.release.id, 'RM', null, { fromState: 'Release Review', toState: 'Authorized' }],
      ['deploy', j.release.id, 'RM', 'Go live', { fromState: 'Authorized', toState: 'Released' }],
      ['export', null, 'PM', null, { format: 'csv' }],
      ['Granted AE', null, 'PM', null, null],
      ['Revoked AE', null, 'PM', null, null],
      ['Membership suspended', null, 'PM', null, null],
      ['Published aggregate snapshot', null, 'QL', null, null],
    ];
    for (const [action, targetId, role, reason, detail] of expected) {
      const found = events.filter(e => e.action === action && e.targetId === targetId);
      expect([action, found]).toEqual([action, [expect.objectContaining({ projectId: w.id, actorId: w.people[role], reason, target: expect.stringMatching(/./), createdAt: expect.any(Date), detail: detail && expect.objectContaining(detail) })]]);
      if (detail && 'toState' in detail) expect(found[0].detail).toMatchObject({ fromRevision: expect.any(Number), toRevision: expect.any(Number) });
    }
    expect((await db.orgEvent.findMany({ where: { orgId: w.orgId }, orderBy: { createdAt: 'asc' } })).map(e => [e.action, e.actorId])).toEqual(['Project roles granted', 'Project role revoked', 'Membership suspended', 'Public reports enabled'].map(a => [a, w.people.PM]));
  });
});
