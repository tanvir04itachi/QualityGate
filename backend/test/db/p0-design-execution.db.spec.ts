/** Lane D — P0 requirements for design records, execution, defects and traceability (SRS FR-04 to FR-09, §6.2, §6.3). */
import { randomUUID } from 'node:crypto';
import { harness } from './journey';
import { as, createProject, Fixture } from './project';
import { InsightsController } from '../../src/modules/insights.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { RegressionController } from '../../src/modules/regression.controller';
import { fields } from '../../src/modules/readiness';

const { db, flow, read, create, act, refused, approve, alsoGrant, matrix, journey } = harness();
const insights = new InsightsController(db);
const project = new ProjectController(db, flow);
afterAll(() => db.$disconnect());

describe('Requirements', () => {
  it('FR-04-02 allows only the listed requirement transitions', () =>
    matrix('requirements', { Draft: ['submit', 'revise', 'archive'], 'In Review': ['approve', 'reject', 'archive'], Approved: ['revise', 'archive'], Rejected: ['revise', 'archive'], Archived: [] },
      ['submit', 'approve', 'reject', 'revise', 'archive', 'activate', 'complete'], async () => ({ acceptance: 'x' }), { notes: 'x', data: { acceptance: 'y' } }));

  it('FR-04-02 only an independent PM or QL reviews, and a rejection needs a correction', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL', 'DEV', 'RM', 'AE']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x' });
    await act(w, 'PM', req.id, 'submit');
    await refused(w, 'PM', req.id, 'approve', { notes: 'x' }, /independent reviewer/);
    for (const role of ['QA', 'DEV', 'RM', 'AE']) await refused(w, role, req.id, 'approve', { notes: 'x' }, /role/);
    await refused(w, 'QL', req.id, 'reject', {}, /reason/);
    expect((await act(w, 'QL', req.id, 'reject', { notes: 'Unclear' })).state).toBe('Rejected');
    await refused(w, 'PM', req.id, 'submit');
    await act(w, 'PM', req.id, 'revise', { data: { acceptance: 'clear' } });
    expect((await approve(w, 'PM', req.id)).state).toBe('Approved');
  });

  it('FR-04-03 a change to approved content is a new revision; the approval stays with the old one', async () => {
    const w = await createProject(db, ['PM', 'QL']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'old' });
    const approved = await approve(w, 'PM', req.id);
    const revised = await act(w, 'PM', req.id, 'revise', { data: { acceptance: 'new' } });
    expect([revised.state, revised.revision > approved.revision]).toEqual(['Draft', true]);
    const approvals = await db.version.findMany({ where: { itemId: req.id, state: 'Approved' } });
    expect(approvals).toMatchObject([{ revision: approved.revision, actorId: w.people.QL, action: 'approve', data: { acceptance: 'old' } }]);
    await expect(db.version.update({ where: { itemId_revision: { itemId: req.id, revision: approved.revision } }, data: { title: 'x' } })).rejects.toThrow(/append-only/);
  });

  it('FR-04-04 / FR-06-06 links exact reviewed revisions, many to many, once per pair', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL']);
    const other = await createProject(db, ['PM', 'QA', 'QL']);
    const ready = async (x: Fixture, kind: 'requirements' | 'cases') => {
      const author = kind === 'cases' ? 'QA' : 'PM';
      const item = await create(x, author, kind, randomUUID(), kind === 'cases' ? { steps: 's', expected: 'e' } : { acceptance: 'a' });
      return approve(x, author, item.id);
    };
    const [r1, r2, c1, c2, foreign] = [await ready(w, 'requirements'), await ready(w, 'requirements'), await ready(w, 'cases'), await ready(w, 'cases'), await ready(other, 'requirements')];
    for (const [c, r] of [[c1, r1], [c1, r2], [c2, r1]]) await act(w, 'QA', c.id, 'link', { requirementId: r.id });
    expect(await db.link.findMany({ where: { projectId: w.id, sourceId: c1.id }, select: { sourceRevision: true, targetRevision: true } })).toEqual(Array(2).fill({ sourceRevision: c1.revision, targetRevision: r1.revision }));
    await refused(w, 'QA', c1.id, 'link', { requirementId: r1.id }, /already linked/);
    await refused(w, 'QA', c1.id, 'link', { requirementId: foreign.id }, /unavailable/);
    const draft = await create(w, 'PM', 'requirements', 'Draft', { acceptance: 'a' });
    await refused(w, 'QA', c1.id, 'link', { requirementId: draft.id }, /approved requirement/);
    await act(w, 'PM', r2.id, 'archive', { notes: 'x' });
    await refused(w, 'QA', c2.id, 'link', { requirementId: r2.id }, /approved requirement/);
    const unreviewed = await create(w, 'QA', 'cases', 'Draft case', { steps: 's', expected: 'e' });
    await refused(w, 'QA', unreviewed.id, 'link', { requirementId: r1.id });
    expect(await db.link.count({ where: { projectId: w.id } })).toBe(3);
  });
});

describe('Plans', () => {
  it('FR-05-02 / §6.3 allows only the listed plan transitions', () =>
    matrix('plans', { Draft: ['submit', 'revise', 'archive'], 'In Review': ['approve', 'reject', 'archive'], Approved: ['activate', 'revise', 'archive'], Active: ['complete'], Completed: ['archive'], Archived: [] },
      ['submit', 'approve', 'reject', 'revise', 'archive', 'activate', 'complete'], async w => ({ objective: 'x', requirements: [(await w.item('requirements', 'REQ', 'Approved')).id] }), { notes: 'x', data: { objective: 'y' } }));

  it('FR-05-02 assigns only eligible testers, and only another QL approves', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL', 'DEV']);
    const outsider = await createProject(db, ['QA']);
    const req = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' });
    const data = { objective: 'x', requirements: [req.id] };
    await expect(create(w, 'PM', 'plans', 'P', { ...data, testers: [outsider.people.QA] })).rejects.toThrow(/eligible project member/);
    await expect(create(w, 'PM', 'plans', 'P', { ...data, testers: [w.people.DEV] })).rejects.toThrow(/eligible project member/);
    const plan = await create(w, 'QL', 'plans', 'P', { ...data, testers: [w.people.QA] });
    await act(w, 'QL', plan.id, 'submit');
    await refused(w, 'QL', plan.id, 'approve', { notes: 'x' }, /independent reviewer/);
    await alsoGrant(w, 'DEV', 'QL');
    await refused(w, 'DEV', plan.id, 'reject', {}, /reason/);
    expect(fields(await act(w, 'DEV', plan.id, 'reject', { notes: 'Add risks' })).reviewNote).toBe('Add risks');
    await act(w, 'QL', plan.id, 'submit');
    expect((await act(w, 'DEV', plan.id, 'approve', { notes: 'ok' })).state).toBe('Approved');
  });

  it('FR-05-04 shows progress from every cycle of the plan, and refuses another project’s plan', async () => {
    const j = await journey();
    const second = await j.extraSlot();
    const progress = () => insights.plan(j.w.id, j.plan.id, as(j.w.people.PM));
    expect(await progress()).toMatchObject({ total: 2, remaining: 1, completion: { value: 50, numerator: 1, denominator: 2 }, cycles: [{ total: 1 }, { total: 1 }] });
    await act(j.w, 'QA', second.id, 'record', { outcome: 'Failed', notes: 'x' });
    expect(await progress()).toMatchObject({ remaining: 0, completion: { value: 100 }, passRate: { value: 50 } });
    const foreign = await journey();
    await expect(create(j.w, 'QL', 'cycles', 'X', { planId: foreign.plan.id, buildId: j.build.id, environmentId: j.env.id })).rejects.toThrow(/unavailable/);
  });

  it('FR-05-05 later plan and case edits never change a running cycle', async () => {
    const j = await journey();
    const frozen = await db.item.findMany({ where: { projectId: j.w.id, kind: 'slots' } });
    expect(fields(j.cycle).planRevision).toBe((await read(j.plan.id)).revision);
    // An active plan is fixed; new scope goes into a new plan.
    await refused(j.w, 'PM', j.plan.id, 'revise', { data: { objective: 'y', requirements: [] } });
    await expect(create(j.w, 'QL', 'slots', 'Late', { caseId: j.test.id, cycleId: j.cycle.id, assigneeId: j.w.people.QA, category: 'Smoke', mandatory: true })).rejects.toThrow(/open cycle/);
    await act(j.w, 'QA', j.test.id, 'revise', { data: { steps: 'v2', expected: 'x' } });
    expect(await db.item.findMany({ where: { projectId: j.w.id, kind: 'slots' } })).toEqual(frozen);
  });
});

describe('Test cases', () => {
  it('FR-06-03 allows only the listed case transitions', () =>
    matrix('cases', { Draft: ['submit', 'revise', 'archive'], 'In Review': ['approve', 'reject', 'archive'], Approved: ['revise', 'archive'], Rejected: ['revise', 'archive'], 'Needs Review': ['confirm', 'revise', 'archive'], Archived: [] },
      ['submit', 'approve', 'reject', 'revise', 'archive', 'confirm', 'activate', 'complete'], async () => ({ steps: 's', expected: 'e' }), { notes: 'x', data: { steps: 'x', expected: 'y' } }));

  it('FR-06-04 / AT-07 an edited case keeps the executed steps, needs a new review and invalidates the approval', async () => {
    const j = await journey();
    await j.authorize();
    const executed = fields(j.slot).caseRevision;
    const v2 = await act(j.w, 'QA', j.test.id, 'revise', { data: { steps: 'v2', expected: 'x' } });
    expect(v2.state).toBe('Draft');
    expect((await db.version.findUniqueOrThrow({ where: { itemId_revision: { itemId: j.test.id, revision: executed } } })).data).toMatchObject({ steps: 'v1' });
    expect(await read(j.slot.id)).toMatchObject({ state: 'Passed', data: { caseRevision: executed } });
    expect((await j.invalidated()).slice(0, 2)).toEqual(['Testing', null]);
    await approve(j.w, 'QA', j.test.id);
    expect((await j.evaluate()).readiness).toBe('Blocked');
  });

  it('FR-06-06 removing a link keeps the evaluation that relied on it', async () => {
    const j = await journey();
    const { id } = await j.evaluate();
    const before = await db.evaluation.findUniqueOrThrow({ where: { id } });
    await act(j.w, 'QA', j.test.id, 'unlink', { requirementId: j.req.id, notes: 'Wrong case' });
    expect(await db.evaluation.findUniqueOrThrow({ where: { id } })).toEqual(before);
    expect(await db.link.findFirstOrThrow({ where: { projectId: j.w.id } })).toMatchObject({ removedBy: j.w.people.QA });
    expect((await j.evaluate()).rows[0]).toMatchObject({ status: 'Uncovered', design: false });
  });

  it('FR-06-07 an archived case is out of new cycles but stays with its executions', async () => {
    const j = await journey();
    await refused(j.w, 'QA', j.test.id, 'archive', {}, /reason/);
    await act(j.w, 'QA', j.test.id, 'archive', { notes: 'Obsolete' });
    const next = await create(j.w, 'QL', 'cycles', 'Next', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
    await expect(create(j.w, 'QL', 'slots', 'S', { caseId: j.test.id, cycleId: next.id, assigneeId: j.w.people.QA, category: 'Functional', mandatory: true })).rejects.toThrow(/reviewed case/);
    expect((await read(j.slot.id)).state).toBe('Passed');
    const shown = await project.detail(j.w.id, 'cases', j.test.id, as(j.w.people.QA));
    expect([shown.state, shown.versions.some(v => v.state === 'Approved')]).toEqual(['Archived', true]);
  });
});

describe('Execution', () => {
  it('FR-07-01 / §6.3 allows only the listed cycle transitions', () =>
    matrix('cycles', { Draft: ['start', 'cancel'], Active: ['close', 'cancel'], Closed: ['reopen'], Cancelled: [] }, ['start', 'close', 'cancel', 'reopen'], async () => ({}), { notes: 'x' }));

  it('FR-07-01 / FR-07-02 binds a cycle to one plan, build and environment, and refuses duplicate or unreviewed cases', async () => {
    const j = await journey();
    const foreign = await journey();
    const refs = { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id };
    for (const type of ['Smoke', 'Functional', 'Regression', 'UAT', 'Release Candidate', 'Hotfix', 'Custom']) expect((await create(j.w, 'QL', 'cycles', type, { ...refs, type })).state).toBe('Draft');
    await expect(create(j.w, 'QL', 'cycles', 'X', { ...refs, type: 'Other' })).rejects.toThrow();
    for (const key of ['planId', 'buildId', 'environmentId'] as const) {
      const id = { planId: foreign.plan.id, buildId: foreign.build.id, environmentId: foreign.env.id }[key];
      await expect(create(j.w, 'QL', 'cycles', 'X', { ...refs, [key]: id })).rejects.toThrow(/unavailable/);
      await expect(create(j.w, 'QL', 'cycles', 'X', { ...refs, [key]: undefined })).rejects.toThrow();
    }
    const cycle = await create(j.w, 'QL', 'cycles', 'New', refs);
    const add = (caseId: string, extra: object = {}) => create(j.w, 'QL', 'slots', 'S', { caseId, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Functional', mandatory: true, ...extra });
    await add(j.test.id);
    await expect(add(j.test.id)).rejects.toThrow(/Duplicate/);
    await add(j.test.id, { category: 'Smoke' });
    const draft = await create(j.w, 'QA', 'cases', 'Draft', { steps: 's', expected: 'e' });
    await expect(add(draft.id)).rejects.toThrow(/reviewed case/);
    await expect(add(foreign.test.id)).rejects.toThrow(/unavailable/);
    await expect(add(j.test.id, { category: 'Regression', assigneeId: j.w.people.DEV })).rejects.toThrow(/eligible/);
  });

  it('FR-07-04 / AT-10 needs a reason for every result, and only an approved optional skip counts', async () => {
    const j = await journey();
    const [mandatory, optional] = [await j.extraSlot(), await j.extraSlot({ category: 'Smoke', mandatory: false })];
    for (const outcome of ['Failed', 'Blocked', 'Skipped', 'Passed'] as const) {
      await refused(j.w, 'QA', mandatory.id, 'record', { outcome }, /reason or observation/);
      await expect(act(j.w, 'QA', mandatory.id, 'record', { outcome, notes: undefined })).rejects.toThrow();
    }
    for (const s of [mandatory, optional]) await act(j.w, 'QA', s.id, 'record', { outcome: 'Skipped', notes: 'Not possible' });
    await refused(j.w, 'QL', mandatory.id, 'approve-skip', { notes: 'x' }, /Mandatory/);
    await refused(j.w, 'QA', optional.id, 'approve-skip', { notes: 'x' }, /role/);
    await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, optional.id] });
    await act(j.w, 'QL', j.release.id, 'test');
    expect(await j.evaluate()).toMatchObject({ readiness: 'Blocked', metrics: { completion: 50, passRate: 50 } });
    await act(j.w, 'QL', optional.id, 'approve-skip', { notes: 'Agreed' });
    expect(await j.evaluate()).toMatchObject({ readiness: 'Eligible', metrics: { completion: 100, passRate: 100 } });
    await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, mandatory.id] });
    await act(j.w, 'QL', j.release.id, 'test');
    expect((await j.evaluate()).gates).toContainEqual(expect.objectContaining({ key: 'PG-03', result: 'FAIL' }));
  });

  it('FR-07-06 only the assignee records; a QL correction is appended with its reason', async () => {
    const j = await journey();
    const slot = await j.extraSlot();
    await alsoGrant(j.w, 'PM', 'QA');
    for (const role of ['PM', 'AE']) await refused(j.w, role, slot.id, 'record', { outcome: 'Passed', notes: 'x' }, /another tester/);
    await refused(j.w, 'QA', slot.id, 'reassign', { assigneeId: j.w.people.AE, notes: 'x' }, /role/);
    await refused(j.w, 'QL', slot.id, 'reassign', { assigneeId: j.w.people.AE }, /reason/);
    await act(j.w, 'QL', slot.id, 'reassign', { assigneeId: j.w.people.AE, notes: 'On leave' });
    await refused(j.w, 'QA', slot.id, 'record', { outcome: 'Passed', notes: 'x' }, /another tester/);
    await refused(j.w, 'AE', slot.id, 'record', { outcome: 'Passed', notes: 'x', revision: 1 }, /Refresh/);
    await act(j.w, 'AE', slot.id, 'record', { outcome: 'Passed', notes: 'First' });
    await refused(j.w, 'QL', slot.id, 'correct', { outcome: 'Failed' }, /reason/);
    await act(j.w, 'QL', slot.id, 'correct', { outcome: 'Failed', notes: 'Wrong data' });
    expect(await db.version.findMany({ where: { itemId: slot.id, action: { in: ['record', 'correct'] } }, orderBy: { revision: 'asc' }, select: { state: true, actorId: true } })).toEqual([
      { state: 'Passed', actorId: j.w.people.AE },
      { state: 'Failed', actorId: j.w.people.QL },
    ]);
    expect(await db.event.findFirstOrThrow({ where: { targetId: slot.id, action: 'correct' } })).toMatchObject({ actorId: j.w.people.QL, reason: 'Wrong data' });
  });

  it('FR-07-08 closes only finished cycles, blocks edits after closing and needs reasons', async () => {
    const j = await journey();
    const open = fields(await j.extraSlot()).cycleId;
    await refused(j.w, 'QL', open, 'close', { notes: 'x' }, /Complete every slot/);
    await refused(j.w, 'QL', open, 'cancel', {}, /reason/);
    await refused(j.w, 'QA', open, 'cancel', { notes: 'x' }, /role/);
    await act(j.w, 'QL', open, 'cancel', { notes: 'Not needed' });
    await act(j.w, 'QL', j.cycle.id, 'close', { notes: 'Done' });
    await refused(j.w, 'QA', j.slot.id, 'retest', {}, /closed/);
    await refused(j.w, 'QL', j.slot.id, 'correct', { outcome: 'Failed', notes: 'x' }, /closed/);
    await refused(j.w, 'QL', j.cycle.id, 'reopen', {}, /reason/);
    await j.authorize();
    await act(j.w, 'QL', j.cycle.id, 'reopen', { notes: 'Repeat' });
    expect((await j.invalidated()).slice(0, 2)).toEqual(['Testing', null]);
  });

  it('FR-07-09 follows BR-12 to BR-17 for counts, tester filter and empty scope', async () => {
    const w = await createProject(db, ['QL', 'QA', 'AE']);
    const cycle = await w.item('cycles', 'CYC', 'Active');
    const add = (state: string, who: string, extra: object = {}) => w.item('slots', 'S', state, { cycleId: cycle.id, assigneeId: w.people[who], mandatory: false, ...extra });
    const show = (assignee?: string) => insights.cycle(w.id, cycle.id, as(w.people.QL), assignee);
    expect(await show()).toMatchObject({ total: 0, completion: { value: null, denominator: 0 }, passRate: { value: null } });
    for (const state of ['Passed', 'Passed', 'Failed', 'Blocked', 'Not Run']) await add(state, 'QA');
    await add('In Progress', 'AE');
    await add('Skipped', 'AE');
    await add('Skipped', 'AE', { skipApproved: true });
    expect(await show()).toMatchObject({
      counts: { Passed: 2, Failed: 1, Blocked: 1, 'Not Run': 1, 'In Progress': 1, Skipped: 2 }, total: 8, remaining: 2,
      completion: { value: 62.5, numerator: 5, denominator: 8 }, passRate: { numerator: 2, denominator: 7 }, approvedSkips: 1,
    });
    expect(await show(w.people.QA)).toMatchObject({ total: 5, passRate: { value: 40 } });
  });
});

describe('Defects', () => {
  it('FR-08-03 / §6.2 allows only the listed defect transitions', () =>
    matrix('defects', {
      New: ['triage'], Triaged: ['assign', 'reject', 'duplicate', 'defer'], Assigned: ['start', 'reassign'], 'In Progress': ['fix', 'reassign'], Fixed: ['request-retest', 'reassign'], 'Ready for Retest': ['verify', 'reopen'],
      Verified: ['close', 'reopen'], Closed: ['reopen'], Reopened: ['assign'], Rejected: ['triage'], Deferred: ['triage'], Duplicate: ['triage'],
    }, ['triage', 'assign', 'reassign', 'reject', 'duplicate', 'defer', 'start', 'fix', 'request-retest', 'verify', 'reopen', 'close'],
    async w => ({ severity: 'Minor', priority: 'P2', assigneeId: w.people.DEV }), { notes: 'x', reviewDate: '2027-01-01' }));

  it('FR-08-04 triage needs a PM or QL, reasons, and a valid canonical defect', async () => {
    const j = await journey();
    const foreign = await journey();
    const report = (w: Fixture, buildId: string) => create(w, 'QA', 'defects', randomUUID(), { severity: 'Minor', priority: 'P2', notes: 'x', buildId });
    const [a, b, other] = [await report(j.w, j.build.id), await report(j.w, j.build.id), await report(foreign.w, foreign.build.id)];
    for (const role of ['QA', 'DEV', 'AE', 'RM']) await refused(j.w, role, a.id, 'triage', {}, /role/);
    for (const x of [a, b]) await act(j.w, 'PM', x.id, 'triage');
    for (const action of ['reject', 'defer']) await refused(j.w, 'PM', a.id, action, {}, /reason/);
    await refused(j.w, 'PM', a.id, 'duplicate', { duplicateId: b.id }, /reason/);
    await refused(j.w, 'PM', a.id, 'defer', { notes: 'x' }, /review date/);
    await refused(j.w, 'PM', a.id, 'duplicate', { duplicateId: a.id, notes: 'x' }, /canonical/);
    await refused(j.w, 'PM', a.id, 'duplicate', { duplicateId: other.id, notes: 'x' }, /unavailable/);
    await act(j.w, 'PM', a.id, 'duplicate', { duplicateId: b.id, notes: 'Same' });
    await refused(j.w, 'PM', b.id, 'duplicate', { duplicateId: a.id, notes: 'x' }, /canonical/);
    await refused(j.w, 'PM', b.id, 'assign', { assigneeId: j.w.people.QA }, /eligible/);
  });

  it('FR-08-04 / KL-11 a PM or QL hands an assigned defect to another active developer, with a reason', async () => {
    const j = await journey();
    await alsoGrant(j.w, 'RM', 'DEV');
    const second = j.w.people.RM;
    const bug = await create(j.w, 'QA', 'defects', 'Handover', { severity: 'Minor', priority: 'P2', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', bug.id, 'triage');
    await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
    const to = { assigneeId: second, notes: 'On leave' };
    for (const role of ['DEV', 'QA', 'RM']) await refused(j.w, role, bug.id, 'reassign', to, /role/);
    await refused(j.w, 'PM', bug.id, 'reassign', { assigneeId: second }, /reason/);
    await refused(j.w, 'PM', bug.id, 'reassign', { ...to, assigneeId: j.w.people.QA }, /eligible/);
    await refused(j.w, 'PM', bug.id, 'reassign', { ...to, assigneeId: j.w.people.DEV }, /another developer/);
    // The developer being suspended is the case that used to leave the defect stuck.
    await db.user.update({ where: { id: j.w.people.DEV }, data: { active: false } });
    expect(await act(j.w, 'QL', bug.id, 'reassign', to)).toMatchObject({ state: 'Assigned', data: { assigneeId: second, reason: 'On leave' } });
    expect((await db.version.findMany({ where: { itemId: bug.id }, orderBy: { revision: 'asc' } })).map(v => v.action)).toEqual(['Created', 'triage', 'assign', 'reassign']);
    expect(await db.notice.count({ where: { userId: second, targetId: bug.id, category: 'assignment' } })).toBe(1);
    await db.user.update({ where: { id: j.w.people.DEV }, data: { active: true } });
    await refused(j.w, 'DEV', bug.id, 'start', {}, /assigned developer/);
  });

  it.each(['In Progress', 'Fixed'])('FR-08-04 / KL-11 a defect in %s goes back to Assigned with the next developer and without the earlier fix', async from => {
    const j = await journey();
    await alsoGrant(j.w, 'RM', 'DEV');
    const second = j.w.people.RM;
    const bug = await create(j.w, 'QA', 'defects', 'Handover', { severity: 'Minor', priority: 'P2', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', bug.id, 'triage');
    await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
    await act(j.w, 'DEV', bug.id, 'start');
    if (from === 'Fixed') await act(j.w, 'DEV', bug.id, 'fix', { buildId: j.build.id, notes: 'First fix' });
    const to = { assigneeId: second, notes: 'Suspended' };
    for (const role of ['DEV', 'QA', 'RM']) await refused(j.w, role, bug.id, 'reassign', to, /role/);
    await refused(j.w, 'PM', bug.id, 'reassign', { assigneeId: second }, /reason/);
    await refused(j.w, 'PM', bug.id, 'reassign', { ...to, assigneeId: j.w.people.DEV }, /another developer/);
    await db.user.update({ where: { id: j.w.people.DEV }, data: { active: false } });
    const moved = await act(j.w, 'PM', bug.id, 'reassign', to);
    expect(moved).toMatchObject({ state: 'Assigned', data: { assigneeId: second, reason: 'Suspended' } });
    for (const field of ['fixedBuildId', 'fixerId', 'fixNotes']) expect(moved.data).not.toHaveProperty(field);
    const versions = await db.version.findMany({ where: { itemId: bug.id }, orderBy: { revision: 'asc' } });
    expect(versions.map(v => v.action)).toEqual(['Created', 'triage', 'assign', 'start', ...(from === 'Fixed' ? ['fix'] : []), 'reassign']);
    if (from === 'Fixed') expect(JSON.stringify(versions.at(-2))).toContain('First fix');
    expect(await db.notice.count({ where: { userId: second, targetId: bug.id, category: 'assignment' } })).toBe(1);
    await db.user.update({ where: { id: j.w.people.DEV }, data: { active: true } });
    await refused(j.w, 'DEV', bug.id, 'start', {}, /assigned developer/);
    await act(j.w, 'RM', bug.id, 'start');
    expect(await act(j.w, 'RM', bug.id, 'fix', { buildId: j.build.id, notes: 'Second fix' })).toMatchObject({ state: 'Fixed', data: { fixerId: second, fixNotes: 'Second fix' } });
  });

  it('FR-08-05 / FR-08-06 / AT-13 needs a complete fix and independent evidence; a failed retest reopens and still blocks', async () => {
    const j = await journey();
    const retest = await j.extraSlot();
    const bug = await create(j.w, 'QA', 'defects', 'Critical', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', bug.id, 'triage');
    await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
    await alsoGrant(j.w, 'PM', 'DEV');
    await refused(j.w, 'PM', bug.id, 'start', {}, /assigned developer/);
    await act(j.w, 'DEV', bug.id, 'start');
    await refused(j.w, 'DEV', bug.id, 'fix', { notes: 'x' }, /build/);
    await refused(j.w, 'DEV', bug.id, 'fix', { buildId: j.build.id }, /reason/);
    await act(j.w, 'DEV', bug.id, 'fix', { buildId: j.build.id, notes: 'Saved' });
    expect((await j.evaluate()).metrics.critical).toBe(1);
    await act(j.w, 'DEV', bug.id, 'request-retest');
    await alsoGrant(j.w, 'DEV', 'QA', 'QL');
    await refused(j.w, 'QA', bug.id, 'verify', { notes: 'x' }, /slots/);
    await refused(j.w, 'QA', bug.id, 'verify', { slotId: retest.id, notes: 'x' }, /retest evidence/);
    await act(j.w, 'QA', retest.id, 'record', { outcome: 'Failed', notes: 'Still broken' });
    await refused(j.w, 'QA', bug.id, 'verify', { slotId: retest.id, notes: 'x' }, /retest evidence/);
    await refused(j.w, 'DEV', bug.id, 'reopen', { slotId: retest.id, notes: 'x' }, /independent tester/);
    expect(await act(j.w, 'QA', bug.id, 'reopen', { slotId: retest.id, notes: 'Still broken' })).toMatchObject({ state: 'Reopened', data: { reopenCount: 1 } });
    expect(await j.evaluate()).toMatchObject({ readiness: 'Blocked', metrics: { critical: 1 } });
    expect((await db.version.findMany({ where: { itemId: bug.id }, orderBy: { revision: 'asc' } })).map(v => v.state)).toEqual(['New', 'Triaged', 'Assigned', 'In Progress', 'Fixed', 'Ready for Retest', 'Reopened']);
  });

  it('BR-13 / FR-08-06 a pass in another environment does not verify a defect, except one reported after release', async () => {
    const j = await journey();
    const other = await create(j.w, 'RM', 'environments', 'Second environment', {});
    await act(j.w, 'DEV', j.build.id, 'deploy', { environmentId: other.id });
    const cycle = await create(j.w, 'QL', 'cycles', 'Elsewhere', { planId: j.plan.id, buildId: j.build.id, environmentId: other.id });
    const elsewhere = await create(j.w, 'QL', 'slots', 'Elsewhere', { caseId: j.test.id, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Functional', mandatory: true });
    await act(j.w, 'QL', cycle.id, 'start');
    await act(j.w, 'QA', elsewhere.id, 'record', { outcome: 'Passed', notes: 'ok' });
    const fixed = async (extra: object) => {
      const bug = await create(j.w, 'QA', 'defects', 'Bug', { severity: 'Major', priority: 'P1', notes: 'x', buildId: j.build.id, ...extra });
      await act(j.w, 'PM', bug.id, 'triage');
      await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
      await act(j.w, 'DEV', bug.id, 'start');
      await act(j.w, 'DEV', bug.id, 'fix', { buildId: j.build.id, notes: 'x' });
      await act(j.w, 'DEV', bug.id, 'request-retest');
      return bug.id;
    };
    const bug = await fixed({ environmentId: j.env.id });
    await refused(j.w, 'QA', bug, 'verify', { slotId: elsewhere.id, notes: 'ok' }, /environment where the defect was reported/);
    expect(await act(j.w, 'QA', bug, 'verify', { slotId: j.slot.id, notes: 'ok' })).toMatchObject({ state: 'Verified' });
    expect(await act(j.w, 'QA', await fixed({}), 'verify', { slotId: elsewhere.id, notes: 'ok' })).toMatchObject({ state: 'Verified' });
    const late = await fixed({ environmentId: j.env.id });
    await db.item.update({ where: { id: late }, data: { data: { ...(await read(late)).data as object, postRelease: true } } });
    expect(await act(j.w, 'QA', late, 'verify', { slotId: elsewhere.id, notes: 'ok' })).toMatchObject({ state: 'Verified' });
  });

  it('FR-08-07 reopening a verified critical defect invalidates the authorization in the same step', async () => {
    const j = await journey();
    const retest = await j.extraSlot();
    const bug = await create(j.w, 'QA', 'defects', 'Critical', { severity: 'Critical', priority: 'P0', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', bug.id, 'triage');
    await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
    await act(j.w, 'DEV', bug.id, 'start');
    await act(j.w, 'DEV', bug.id, 'fix', { buildId: j.build.id, notes: 'x' });
    await act(j.w, 'DEV', bug.id, 'request-retest');
    await act(j.w, 'QA', retest.id, 'record', { outcome: 'Passed', notes: 'ok' });
    await act(j.w, 'QA', bug.id, 'verify', { slotId: retest.id, notes: 'ok' });
    await j.authorize();
    // This slot is outside the baseline, so only the defect itself can invalidate the release.
    await act(j.w, 'QA', retest.id, 'retest');
    await act(j.w, 'QA', retest.id, 'record', { outcome: 'Failed', notes: 'Broken again' });
    expect((await read(j.release.id)).state).toBe('Authorized');
    await act(j.w, 'QA', bug.id, 'reopen', { slotId: retest.id, notes: 'Broken again' });
    expect((await j.invalidated()).slice(0, 2)).toEqual(['Testing', null]);
    expect((await j.evaluate()).readiness).toBe('Blocked');
    await refused(j.w, 'QL', j.release.id, 'review', {}, /passing evaluation/);
  });
});

describe('Traceability', () => {
  it('FR-09-02 / FR-09-03 / FR-09-05 separates design, execution and verification, with the §6 precedence', async () => {
    const w = await createProject(db, ['PM', 'QA']);
    const empty = await insights.projectRtm(w.id);
    expect(empty.coverage).toEqual({ design: { value: null, numerator: 0, denominator: 0 }, execution: { value: null, numerator: 0, denominator: 0 }, verification: { value: null, numerator: 0, denominator: 0 } });
    const row = async (states: string[], link: { from?: number; to?: number } = {}) => {
      const req = await w.item('requirements', 'REQ', 'Approved');
      for (const state of states) {
        const test = await w.item('cases', 'TC', 'Approved');
        await db.link.create({ data: { projectId: w.id, sourceId: test.id, targetId: req.id, sourceRevision: link.from ?? 1, targetRevision: link.to ?? 1 } });
        if (state) await w.item('slots', 'S', state, { caseId: test.id, caseRevision: 1, mandatory: true });
      }
      return (await insights.projectRtm(w.id)).rows.find(r => r.id === req.id);
    };
    expect(await row([])).toMatchObject({ status: 'Uncovered', design: false });
    expect(await row([''])).toMatchObject({ status: 'Untested', design: true, executed: false, verified: false });
    expect(await row(['Not Run'])).toMatchObject({ status: 'Untested', design: true, executed: false, verified: false });
    expect(await row(['Passed'])).toMatchObject({ status: 'Passed', executed: true, verified: true });
    expect(await row(['Passed', 'Not Run'])).toMatchObject({ status: 'Incomplete', executed: true, verified: false });
    expect(await row(['Passed', 'Blocked'])).toMatchObject({ status: 'Blocked', verified: false });
    expect(await row(['Blocked', 'Failed', 'Passed'])).toMatchObject({ status: 'Failed', verified: false });
    expect(await row(['Passed'], { to: 9 })).toMatchObject({ status: 'Stale', design: false, verified: false });
    expect((await insights.projectRtm(w.id)).coverage.design).toEqual({ value: 75, numerator: 6, denominator: 8 });
  });

  it('FR-09-03 / FR-09-04 opens every linked record, keeps past results after a revision, and shows outsiders nothing', async () => {
    const j = await journey();
    const bug = await create(j.w, 'QA', 'defects', 'B', { severity: 'Minor', priority: 'P2', notes: 'x', buildId: j.build.id, slotId: j.slot.id, requirementId: j.req.id });
    const [row] = (await insights.projectRtm(j.w.id)).rows;
    const linked = [['requirements', row.id], ['cases', row.cases[0].id], ['slots', row.slots[0].id], ['defects', row.defects[0].id]];
    expect(linked.map(x => x[1])).toEqual([j.req.id, j.test.id, j.slot.id, bug.id]);
    const outsider = await createProject(db, ['PM']);
    for (const [kind, id] of linked) {
      expect((await project.detail(j.w.id, kind, id, as(j.w.people.QA))).id).toBe(id);
      await expect(project.detail(j.w.id, kind, id, as(outsider.people.PM))).rejects.toThrow(/unavailable/);
      await expect(project.detail(outsider.id, kind, id, as(outsider.people.PM))).rejects.toThrow(/Not Found/);
    }
    await act(j.w, 'QA', j.test.id, 'revise', { data: { steps: 'v2', expected: 'x' } });
    expect((await insights.projectRtm(j.w.id)).rows[0].status).toBe('Stale');
    const history = await new RegressionController(db, flow).history(j.w.id, j.test.id, as(j.w.people.QA));
    expect(history.runs).toMatchObject([{ slotId: j.slot.id, state: 'Passed', sameCaseVersion: false }]);
  });
});
