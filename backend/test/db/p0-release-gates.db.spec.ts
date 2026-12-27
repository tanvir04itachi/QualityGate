/** Lane D — P0 requirements for builds, release baselines, gates and approvals (SRS FR-10 to FR-13, §6.4 to §6.6). */
import { harness, Journey } from './journey';
import { as, createProject } from './project';
import { InsightsController } from '../../src/modules/insights.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { fields } from '../../src/modules/readiness';

const { db, flow, read, create, act, refused, alsoGrant, matrix, journey } = harness();
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
afterAll(() => db.$disconnect());

const critical = (j: Journey) => create(j.w, 'QA', 'defects', 'Critical', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: j.build.id });
const approvals = (j: Journey) => project.approvals(j.w.id, j.release.id, as(j.w.people.PM));
const rules = { passRate: 95, completion: 100, design: 100, high: 0 };
/** Replaces the release policy and freezes a new baseline on it. */
async function withPolicy(j: Journey, data: object) {
  const policy = await create(j.w, 'QL', 'policies', 'Other', data);
  await act(j.w, 'QL', policy.id, 'publish');
  await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, policyId: policy.id });
  await act(j.w, 'QL', j.release.id, 'test');
}

describe('Builds and environments', () => {
  it('FR-10-03 / FR-10-06 separates registration from deployment, per environment', async () => {
    const j = await journey();
    const env2 = await create(j.w, 'PM', 'environments', 'Staging');
    const build = await create(j.w, 'DEV', 'builds', 'RC2');
    expect([build.state, fields(build).deployments]).toEqual(['Registered', undefined]);
    const cycle = await create(j.w, 'QL', 'cycles', 'C', { planId: j.plan.id, buildId: build.id, environmentId: j.env.id });
    await create(j.w, 'QL', 'slots', 'S', { caseId: j.test.id, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Functional', mandatory: true });
    await refused(j.w, 'QL', cycle.id, 'start', {}, /Deploy build/);
    await refused(j.w, 'QL', build.id, 'deploy', { environmentId: j.env.id }, /role/);
    for (const e of [j.env, env2]) await act(j.w, 'DEV', build.id, 'deploy', { environmentId: e.id });
    const one = await act(j.w, 'DEV', build.id, 'unavailable', { environmentId: j.env.id, notes: 'Down' });
    expect(one.state).toBe('Available');
    expect(fields(one).deployments).toEqual([
      expect.objectContaining({ environmentId: env2.id, status: 'Available', actor: j.w.people.DEV, at: expect.stringMatching(/^\d{4}-.*Z$/) }),
      expect.objectContaining({ environmentId: j.env.id, status: 'Unavailable', notes: 'Down' }),
    ]);
    await refused(j.w, 'QL', cycle.id, 'start', {}, /Deploy build/);
    const none = await act(j.w, 'DEV', build.id, 'remove', { environmentId: env2.id, notes: 'Gone' });
    expect(none.state).toBe('Registered');
    await act(j.w, 'DEV', build.id, 'deploy', { environmentId: j.env.id });
    expect((await act(j.w, 'QL', cycle.id, 'start')).state).toBe('Active');
  });

  it('FR-10-04 links a build to defects of its own project without resolving them', async () => {
    const [j, other] = [await journey(), await journey()];
    const [bug, foreign] = [await critical(j), await critical(other)];
    await refused(j.w, 'DEV', j.build.id, 'associate', { defectId: foreign.id }, /unavailable/);
    await refused(j.w, 'DEV', j.build.id, 'associate', { requirementId: other.req.id }, /unavailable/);
    const linked = await act(j.w, 'DEV', j.build.id, 'associate', { defectId: bug.id, requirementId: j.req.id });
    expect(fields(linked)).toMatchObject({ fixedDefects: [bug.id], requirementIds: [j.req.id] });
    expect(await read(bug.id)).toEqual(bug);
    expect((await j.evaluate()).metrics.critical).toBe(1);
  });

  it('FR-10-05 a retired build cannot become a candidate, and its results stay', async () => {
    const j = await journey();
    await j.authorize();
    await refused(j.w, 'DEV', j.build.id, 'retire', {}, /reason/);
    await act(j.w, 'DEV', j.build.id, 'retire', { notes: 'Replaced' });
    expect((await j.invalidated()).slice(0, 2)).toEqual(['Testing', null]);
    await refused(j.w, 'PM', j.release.id, 'baseline', j.scope, /available candidate/);
    await refused(j.w, 'DEV', j.build.id, 'deploy', { environmentId: j.env.id }, /state/);
    expect((await read(j.slot.id)).state).toBe('Passed');
  });
});

describe('Baselines', () => {
  it('FR-11-02 accepts only an available candidate, active environment, published policy and approved scope', async () => {
    const j = await journey();
    const env2 = await create(j.w, 'PM', 'environments', 'Other');
    const [undeployed, draftPolicy, draftReq] = [await create(j.w, 'DEV', 'builds', 'RC2'), await create(j.w, 'QL', 'policies', 'D', rules), await create(j.w, 'PM', 'requirements', 'D', { acceptance: 'x' })];
    const attempt = (extra: object, reason: RegExp) => refused(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, ...extra }, reason);
    await attempt({ buildId: undeployed.id }, /available candidate/);
    await attempt({ environmentId: env2.id }, /available candidate/);
    await attempt({ policyId: draftPolicy.id }, /published policy/);
    await attempt({ requirements: [draftReq.id] }, /approved requirements/);
    await attempt({ slots: [j.slot.id, (await j.extraSlot({ category: 'Functional' })).id] }, /Duplicate canonical/);
    await act(j.w, 'DEV', j.build.id, 'deploy', { environmentId: env2.id });
    await attempt({ environmentId: env2.id }, /environment mismatch/);
    await refused(j.w, 'QL', j.release.id, 'baseline', j.scope, /role/);
  });

  it('FR-11-03 / FR-11-05 / E2E-06 a new candidate starts with no evidence; earlier decisions stay visible but unusable', async () => {
    const j = await journey();
    const bug = await create(j.w, 'QA', 'defects', 'Known', { severity: 'Minor', priority: 'P3', notes: 'x', buildId: j.build.id });
    await j.authorize();
    const rc2 = await create(j.w, 'DEV', 'builds', 'RC2');
    await act(j.w, 'DEV', rc2.id, 'deploy', { environmentId: j.env.id });
    await refused(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, buildId: rc2.id }, /candidate or environment mismatch/);
    const slot = await j.extraSlot({ category: 'Functional' }, rc2.id);
    const next = await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, buildId: rc2.id, slots: [slot.id] });
    expect([next.state, fields(next).baseline, fields(next).signoff, fields(next).authorization]).toEqual(['Ready for QA', 2, null, null]);
    expect((await approvals(j)).decisions).toEqual([
      expect.objectContaining({ type: 'signoff', status: 'Invalidated', baseline: 1, invalidatedReason: 'New baseline' }),
      expect.objectContaining({ type: 'authorization', status: 'Invalidated', baseline: 1, invalidatedReason: 'New baseline' }),
    ]);
    const old = await db.version.findFirstOrThrow({ where: { itemId: j.release.id, state: 'Authorized' } });
    expect(old.data).toMatchObject({ baseline: 1, buildId: j.build.id, slots: [j.slot.id], requirements: [{ id: j.req.id }] });
    expect((old.data as { defects: object[] }).defects).toEqual([]);
    await act(j.w, 'QL', j.release.id, 'test');
    expect(await j.evaluate()).toMatchObject({ readiness: 'Blocked', metrics: { total: 1, passed: 0, completion: 0, passRate: 0 } });
    expect((await read(j.slot.id)).state).toBe('Passed');
    await refused(j.w, 'QL', j.release.id, 'review', {}, /passing evaluation/);
    // The associations known when the new baseline was frozen belong to that baseline's own candidate.
    expect(fields(next).defects.map((d: { id: string }) => d.id)).not.toContain(bug.id);
  });

  it('FR-11-04 allows only the release transitions of §6.4', () =>
    matrix('releases', {
      Draft: ['develop', 'cancel'], 'In Development': ['baseline', 'cancel'], 'Ready for QA': ['test', 'baseline', 'cancel'], Testing: ['evaluate', 'review', 'baseline', 'cancel'],
      'QA Review': ['evaluate', 'signoff', 'reject', 'baseline', 'cancel'], 'Release Review': ['evaluate', 'authorize', 'reject', 'baseline', 'cancel'], Authorized: ['evaluate', 'deploy', 'baseline', 'cancel'],
      Released: ['post-review', 'rollback'], 'Post-release Review': ['complete', 'rollback'], Completed: ['rollback'], 'Rolled Back': [], Cancelled: [],
    }, ['develop', 'baseline', 'test', 'evaluate', 'review', 'signoff', 'authorize', 'deploy', 'reject', 'cancel', 'post-review', 'complete', 'rollback']));

  it('FR-11-09 compares two releases without mixing their evidence', async () => {
    const j = await journey();
    await j.authorize();
    await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Done' });
    const b = await create(j.w, 'PM', 'releases', 'Next', { version: '2.0' });
    await act(j.w, 'PM', b.id, 'develop');
    const slot = await j.extraSlot();
    await act(j.w, 'PM', b.id, 'baseline', { ...j.scope, slots: [slot.id] });
    const shown = await insights.compare(j.w.id, as(j.w.people.PM), { a: j.release.id, b: b.id });
    expect(shown.a).toMatchObject({ version: '1.0', state: 'Released', historical: true, readiness: 'Eligible', metrics: { total: 1, passed: 1 } });
    expect(shown.b).toMatchObject({ version: '2.0', historical: false, readiness: 'Blocked', metrics: { total: 1, passed: 0 } });
    expect(shown.gates).toContainEqual({ key: 'PG-03', a: 'PASS', b: 'FAIL' });
  });
});

describe('Policies and gates', () => {
  it('FR-12-01 / FR-12-07 / FR-12-09 refuses invalid, oversized or protected rules, and edits to a published policy', async () => {
    const w = await createProject(db, ['QL', 'QA', 'PM', 'RM']);
    const leaf = { metric: 'passRate', operator: '>=', threshold: 95, label: 'Pass rate' };
    const nest = (depth: number): object => (depth === 1 ? { operator: 'AND', rules: [leaf] } : { operator: 'OR', rules: [nest(depth - 1)] });
    const group = (rule: object) => ({ blockingGroup: { operator: 'AND', rules: [rule] } });
    const invalid: Record<string, object> = {
      'protected threshold': { critical: 1 }, 'protected gate key': { 'PG-04': 1 }, 'rate above 100': { passRate: 101 }, 'negative rate': { completion: -1 }, 'fractional count': { high: 1.5 },
      'text threshold': { passRate: '95%' }, 'unknown metric': group({ ...leaf, metric: 'velocity' }), 'protected metric': group({ ...leaf, metric: 'critical', operator: '<=', threshold: 1 }),
      'unknown operator': group({ ...leaf, operator: '!=' }), 'threshold above 100': group({ ...leaf, threshold: 101 }), 'fractional defects': group({ ...leaf, metric: 'openHigh', threshold: 0.5 }),
      'unlabelled rule': group({ ...leaf, label: '' }), 'empty group': { blockingGroup: { operator: 'OR', rules: [] } }, 'unknown group': { blockingGroup: { operator: 'XOR', rules: [leaf] } },
      '51 rules': { blockingGroup: { operator: 'AND', rules: [{ operator: 'AND', rules: Array(26).fill(leaf) }, { operator: 'AND', rules: Array(25).fill(leaf) }] } },
      'six levels': { advisoryGroup: nest(6) },
    };
    const accepted: string[] = [];
    for (const [name, extra] of Object.entries(invalid)) await create(w, 'QL', 'policies', name, { ...rules, ...extra }).then(() => accepted.push(name), () => undefined);
    expect(accepted).toEqual([]);
    for (const role of ['PM', 'RM', 'QA']) await expect(create(w, role, 'policies', 'X', rules)).rejects.toThrow(/role/);
    // A cycle cannot be expressed in JSON, so the depth limit is what stops endless nesting.
    const policy = await create(w, 'QL', 'policies', 'Limits', { ...rules, advisoryGroup: nest(4), blockingGroup: { operator: 'AND', rules: Array(50).fill(leaf) } });
    await act(w, 'QL', policy.id, 'revise', { data: { ...rules, passRate: 90 } });
    await refused(w, 'QL', policy.id, 'revise', { data: { ...rules, critical: 1 } });
    await act(w, 'QL', policy.id, 'publish');
    await refused(w, 'QL', policy.id, 'revise', { data: rules }, /state/);
    const next = await create(w, 'QL', 'policies', 'Next', rules);
    await act(w, 'QL', next.id, 'publish');
    expect(await read(policy.id)).toMatchObject({ state: 'Superseded', data: { passRate: 90 } });
  });

  it('AT-18 / FR-12-07 one protected failure blocks even the most permissive policy', async () => {
    const j = await journey();
    await withPolicy(j, { passRate: 0, completion: 0, design: 0, high: 1000 });
    await critical(j);
    const report = await j.evaluate();
    expect(report.gates.filter((g: { result: string }) => g.result !== 'PASS')).toEqual([expect.objectContaining({ key: 'PG-04', actual: 1, threshold: 0, result: 'FAIL' })]);
    expect(report.readiness).toBe('Blocked');
    await refused(j.w, 'QL', j.release.id, 'review', {}, /passing evaluation/);
  });

  it('FR-12-04 / FR-12-06 stores each evaluation; repeating it changes nothing, and history is not recomputed', async () => {
    const j = await journey();
    const [first, second] = [await j.evaluate(), await j.evaluate()];
    expect(second.id).not.toBe(first.id);
    for (const key of ['fingerprint', 'readiness', 'gates', 'metrics']) expect(second[key]).toEqual(first[key]);
    const open = () => project.evaluation(j.w.id, first.id, as(j.w.people.PM));
    const stored = await open();
    expect(stored).toMatchObject({ baseline: 1, policyId: j.policy.id, policyRevision: (await read(j.policy.id)).revision, fingerprint: first.fingerprint, outcome: 'Eligible', trigger: 'manual', actorId: j.w.people.QL, createdAt: expect.any(Date) });
    expect((stored.result as { gates: object[] }).gates).toContainEqual(expect.objectContaining({ key: 'QG-02', label: 'Pass rate (%)', actual: 100, threshold: 95, numerator: 1, denominator: 1, result: 'PASS' }));
    await critical(j);
    expect((await j.evaluate()).readiness).toBe('Blocked');
    expect(await open()).toEqual(stored);
    const { revision } = await read(j.release.id);
    for (const extra of [{ metrics: { passRate: 100 } }, { readiness: 'Eligible' }, { evaluation: {} }])
      await expect(project.change(j.w.id, 'releases', j.release.id, { action: 'evaluate', revision, ...extra }, as(j.w.people.QL))).rejects.toThrow(/Unrecognized/);
  });

  it('FR-12-05 / FR-13-07 shows blocked reasons, the next approver and why a decision was invalidated', async () => {
    const j = await journey();
    await j.authorize();
    expect(await approvals(j)).toMatchObject({ pendingApprover: expect.stringContaining('Release Manager'), currentReadiness: 'Eligible', blocking: [], evaluation: { current: true } });
    const bug = await critical(j);
    const after = await approvals(j);
    expect(after).toMatchObject({ release: { state: 'Testing' }, pendingApprover: expect.stringContaining('QA Lead'), currentReadiness: 'Blocked', evaluation: null, signoff: null, authorization: null });
    expect(after.blocking.map((g: { key: string }) => g.key)).toEqual(expect.arrayContaining(['PG-04']));
    expect(after.decisions.map((d: { status: string; invalidatedReason: string }) => [d.status, d.invalidatedReason])).toEqual(Array(2).fill(['Invalidated', 'Evidence changed · ' + bug.key]));
    expect((await project.summary(j.w.id, j.release.id, as(j.w.people.PM))).evaluation).toBeNull();
  });

  it('FR-12-11 an acknowledgement needs a reason and never changes the outcome', async () => {
    const j = await journey();
    await withPolicy(j, { ...rules, advisoryGroup: { operator: 'AND', rules: [{ metric: 'smoke', operator: '>=', threshold: 100, label: 'Smoke' }] } });
    await refused(j.w, 'QL', j.release.id, 'acknowledge', { notes: 'x' }, /Evaluate/);
    await critical(j);
    const report = await j.evaluate();
    await refused(j.w, 'QL', j.release.id, 'acknowledge', {}, /reason/);
    for (const role of ['PM', 'QA', 'DEV']) await refused(j.w, role, j.release.id, 'acknowledge', { notes: 'x' }, /role/);
    for (const role of ['QL', 'RM']) await act(j.w, role, j.release.id, 'acknowledge', { notes: 'Seen by ' + role });
    const shown = await approvals(j);
    expect(shown.acknowledgements).toEqual(['QL', 'RM'].map(role => expect.objectContaining({ actor: j.w.people[role], reason: 'Seen by ' + role, baseline: 2, evaluationId: report.id })));
    expect(shown.currentReadiness).toBe('Blocked');
    await refused(j.w, 'QL', j.release.id, 'review', {}, /passing evaluation/);
    await act(j.w, 'QA', j.slot.id, 'retest');
    await refused(j.w, 'QL', j.release.id, 'acknowledge', { notes: 'x' }, /Evaluate/);
  });
});

describe('Approvals', () => {
  it('FR-13-01 / AT-19 a failed or unknown gate blocks sign-off and stores no decision', async () => {
    const j = await journey();
    await refused(j.w, 'QL', j.release.id, 'review', {}, /evaluation/);
    await withPolicy(j, { ...rules, regression: 98 });
    expect(await j.evaluate()).toMatchObject({ readiness: 'Blocked', gates: expect.arrayContaining([expect.objectContaining({ key: 'QG-06', actual: null, result: 'UNKNOWN' })]) });
    await refused(j.w, 'QL', j.release.id, 'review', {}, /passing evaluation/);
    expect(await approvals(j)).toMatchObject({ blocking: [{ key: 'QG-06', result: 'UNKNOWN' }], signoff: null, decisions: [] });
  });

  it('FR-13-02 / E2E-05 sign-off names the exact evaluation, needs an eligible reviewer, and a rejection needs a reason', async () => {
    const j = await journey();
    const { id: stale } = await j.evaluate();
    const { id: current, fingerprint } = await j.evaluate();
    await act(j.w, 'QL', j.release.id, 'review');
    await refused(j.w, 'QL', j.release.id, 'signoff', { evaluationId: stale }, /no longer current/);
    for (const role of ['QA', 'PM', 'DEV', 'AE', 'RM']) await refused(j.w, role, j.release.id, 'signoff', {}, /role/);
    await alsoGrant(j.w, 'DEV', 'QL', 'RM');
    await refused(j.w, 'DEV', j.release.id, 'signoff', {}, /submitter/);
    await refused(j.w, 'QL', j.release.id, 'reject', {}, /reason/);
    await act(j.w, 'QL', j.release.id, 'reject', { notes: 'Check logs' });
    expect(await approvals(j)).toMatchObject({ release: { state: 'Testing' }, signoff: null, decisions: [{ type: 'rejection', actor: j.w.people.QL, remarks: 'Check logs', evaluationId: current }] });
    await refused(j.w, 'RM', j.release.id, 'authorize', {}, /state/);
    const again = await j.evaluate();
    expect(again.fingerprint).toBe(fingerprint);
    await act(j.w, 'QL', j.release.id, 'review');
    const signed = await act(j.w, 'QL', j.release.id, 'signoff', { evaluationId: again.id, notes: 'Good' });
    expect(fields(signed).signoff).toMatchObject({ actor: j.w.people.QL, evaluationId: again.id, fingerprint, baseline: 1, time: expect.any(String) });
  });

  it('FR-11-06 / FR-13-06 deployment is a separate confirmation, recorded once with its candidate', async () => {
    const j = await journey();
    await refused(j.w, 'RM', j.release.id, 'deploy', { notes: 'x' }, /state/);
    await j.authorize();
    expect(await read(j.release.id)).toMatchObject({ state: 'Authorized' });
    expect(fields(await read(j.release.id)).deployment).toBeUndefined();
    await refused(j.w, 'RM', j.release.id, 'deploy', {}, /reason/);
    await refused(j.w, 'QL', j.release.id, 'deploy', { notes: 'x' }, /role/);
    const { build } = { build: await read(j.build.id) };
    const released = await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Released by hand' });
    expect(released).toMatchObject({ state: 'Released', data: { buildId: j.build.id, deployment: { actor: j.w.people.RM, notes: 'Released by hand', time: expect.stringMatching(/Z$/) } } });
    // Confirmation records an external action; it does not touch the build.
    expect(await read(j.build.id)).toEqual(build);
    await refused(j.w, 'RM', j.release.id, 'deploy', { notes: 'x' }, /state/);
  });

  const another = async (j: Journey) => {
    const c = await create(j.w, 'QA', 'cases', 'Another', { steps: 's', expected: 'e' });
    await act(j.w, 'QA', c.id, 'submit');
    return act(j.w, 'QL', c.id, 'approve', { notes: 'ok' });
  };
  it.each([
    ['a revised requirement', j => act(j.w, 'PM', j.req.id, 'revise', { data: { acceptance: 'v2' } })],
    ['a revised case', j => act(j.w, 'QA', j.test.id, 'revise', { data: { steps: 'v2', expected: 'x' } })],
    ['a started retest', j => act(j.w, 'QA', j.slot.id, 'retest')],
    ['a corrected result', j => act(j.w, 'QL', j.slot.id, 'correct', { outcome: 'Passed', notes: 'x' })],
    ['a new critical defect', critical],
    ['a new high-priority defect on the candidate', j => create(j.w, 'QA', 'defects', 'B', { severity: 'Minor', priority: 'P1', notes: 'x', buildId: j.build.id })],
    ['a removed trace link', j => act(j.w, 'QA', j.test.id, 'unlink', { requirementId: j.req.id, notes: 'x' })],
    ['a new trace link to a scoped requirement', async j => { const c = await another(j); return act(j.w, 'QA', c.id, 'link', { requirementId: j.req.id }); }],
    ['a retired candidate', j => act(j.w, 'DEV', j.build.id, 'retire', { notes: 'x' })],
  ] as [string, (j: Journey) => Promise<unknown>][])('E2E-04 %s invalidates the authorization with a reason', async (_name, change) => {
    const j = await journey();
    await j.authorize();
    await change(j);
    const shown = await approvals(j);
    expect([shown.release.state, shown.signoff, shown.authorization]).toEqual(['Testing', null, null]);
    expect(shown.decisions.map((d: { status: string; invalidatedReason: string }) => [d.status, d.invalidatedReason])).toEqual(Array(2).fill(['Invalidated', expect.stringMatching(/^Evidence changed · /)]));
    await refused(j.w, 'RM', j.release.id, 'deploy', { notes: 'x' }, /state/);
  });

  it('E2E-04 a comment or unrelated work leaves the authorization usable', async () => {
    const j = await journey();
    await j.authorize();
    const before = await read(j.release.id);
    for (const target of [j.release, j.slot, j.req]) await create(j.w, 'QA', 'comments', 'Note', { targetId: target.id, notes: 'Looks good' });
    await another(j);
    await create(j.w, 'PM', 'requirements', 'Later', { acceptance: 'x' });
    expect(await read(j.release.id)).toEqual(before);
    expect((await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Done' })).state).toBe('Released');
  });

  it('BR-20 / §6.6 a sign-off never carries over to different evidence', async () => {
    const j = await journey();
    for (const [role, action] of [['QL', 'evaluate'], ['QL', 'review'], ['QL', 'signoff']]) await act(j.w, role, j.release.id, action);
    // Evidence altered behind the workflow: the decision itself must still be bound to what was signed.
    await db.item.update({ where: { id: j.slot.id }, data: { revision: { increment: 1 } } });
    await act(j.w, 'RM', j.release.id, 'evaluate');
    await refused(j.w, 'RM', j.release.id, 'authorize', {}, /sign-off/);
  });
});

describe('Races', () => {
  const settle = (...work: Promise<unknown>[]) => Promise.allSettled(work).then(r => r.map(x => x.status));

  it('AT-24 / E2E-09 a deployment racing a critical defect or a candidate change never uses a stale authorization', async () => {
    const changes: ((j: Journey) => Promise<unknown>)[] = [critical, critical, j => act(j.w, 'DEV', j.build.id, 'unavailable', { notes: 'x' }), j => act(j.w, 'PM', j.release.id, 'baseline', j.scope)];
    await Promise.all(changes.map(async change => {
      const j = await journey();
      await j.authorize();
      const { revision } = await read(j.release.id);
      const [deployed] = await settle(act(j.w, 'RM', j.release.id, 'deploy', { notes: 'x', revision }), change(j));
      const after = await read(j.release.id);
      if (deployed === 'fulfilled') expect([after.state, fields(after).finalReport.readiness]).toEqual(['Released', 'Eligible']);
      else expect([['Testing', 'Ready for QA'].includes(after.state), fields(after).authorization]).toEqual([true, null]);
    }));
  });

  it('E2E-09 a decision made from a stale view is refused with a refresh message', async () => {
    const j = await journey();
    await j.evaluate();
    await act(j.w, 'QL', j.release.id, 'review');
    const { revision } = await read(j.release.id);
    await critical(j);
    await refused(j.w, 'QL', j.release.id, 'signoff', { revision }, /Refresh and try again/);
  });

  it('AT-38 a requirement change racing authorization never leaves an active stale approval', async () => {
    await Promise.all([0, 1, 2].map(async () => {
      const j = await journey();
      for (const [role, action] of [['QL', 'evaluate'], ['QL', 'review'], ['QL', 'signoff']]) await act(j.w, role, j.release.id, action);
      const { revision } = await read(j.release.id);
      const [, revised] = await settle(act(j.w, 'RM', j.release.id, 'authorize', { revision }), act(j.w, 'PM', j.req.id, 'revise', { data: { acceptance: 'v2' } }));
      expect(revised).toBe('fulfilled');
      await act(j.w, 'PM', j.req.id, 'submit');
      await act(j.w, 'QL', j.req.id, 'approve', { notes: 'ok' });
      const [state, authorization, decisions] = await j.invalidated();
      expect([state, authorization, decisions.includes('Active')]).toEqual(['Testing', null, false]);
      expect((await j.evaluate()).rows[0]).toMatchObject({ current: false, status: 'Stale' });
    }));
  });
});
