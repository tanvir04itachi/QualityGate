/** Lane D — P1 requirements for requirements, plans, folders, cases, import and regression scope (SRS FR-04 to FR-06, FR-14-01). */
import { randomUUID } from 'node:crypto';
import { harness } from './journey';
import { as, createProject } from './project';
import { ExecutionsController } from '../../src/modules/executions.controller';
import { ImportsController } from '../../src/modules/imports.controller';
import { InsightsController } from '../../src/modules/insights.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { fields } from '../../src/modules/readiness';
import { RegressionController, suggest } from '../../src/modules/regression.controller';

const { db, flow, read, create, act, refused, approve, journey } = harness();
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
afterAll(() => db.$disconnect());

describe('Requirements', () => {
  it('FR-04-01 needs a title and acceptance criteria, and keeps its generated key', async () => {
    const [w, other] = [await createProject(db, ['PM', 'QA']), await createProject(db, ['PM'])];
    const mod = await create(w, 'PM', 'modules', 'Cart');
    const data = { description: 'd', acceptance: 'a', type: 'Nonfunctional', priority: 'P0', moduleId: mod.id, ownerId: w.people.QA };
    const [one, two] = [await create(w, 'PM', 'requirements', 'One', data), await create(w, 'PM', 'requirements', 'Two', data)];
    expect(one).toMatchObject({ key: expect.stringMatching(/^REQ-\d+$/), state: 'Draft', data });
    expect(two.key).not.toBe(one.key);
    const bad: [string, object][] = [['', data], ['  ', data], ['x', { ...data, acceptance: undefined }], ['x', { ...data, acceptance: ' ' }], ['x', { ...data, priority: 'P9' }], ['x', { ...data, type: 'Other' }], ['x', { ...data, key: 'REQ-1' }]];
    for (const [title, body] of bad) await expect(create(w, 'PM', 'requirements', title, body)).rejects.toThrow();
    const foreign = await create(other, 'PM', 'modules', 'Cart');
    await expect(create(w, 'PM', 'requirements', 'x', { ...data, moduleId: foreign.id })).rejects.toThrow(/unavailable/);
    await expect(create(w, 'PM', 'requirements', 'x', { ...data, ownerId: other.people.PM })).rejects.toThrow(/eligible/);
    expect((await act(w, 'PM', one.id, 'revise', { title: 'Renamed', data: { acceptance: 'b' } })).key).toBe(one.key);
  });

  it('FR-04-03 / FR-06-04 a revision that leaves a field out keeps its value instead of a default', async () => {
    const w = await createProject(db, ['PM', 'QA']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'a', priority: 'P0', type: 'Nonfunctional' });
    expect(fields(await act(w, 'PM', req.id, 'revise', { data: { acceptance: 'b' } }))).toMatchObject({ acceptance: 'b', priority: 'P0', type: 'Nonfunctional' });
    const test = await create(w, 'QA', 'cases', 'C', { steps: 's', expected: 'e', priority: 'P0', type: 'Smoke', mandatory: true });
    expect(fields(await act(w, 'QA', test.id, 'revise', { data: { steps: 's2', expected: 'e' } }))).toMatchObject({ steps: 's2', priority: 'P0', type: 'Smoke', mandatory: true });
    expect(fields(await act(w, 'QA', test.id, 'revise', { data: { steps: 's2', expected: 'e', mandatory: false, priority: 'P2' } }))).toMatchObject({ priority: 'P2', type: 'Smoke', mandatory: false });
  });

  it('FR-04-07 archiving warns first, keeps the trace history and blocks the release until its scope is resolved', async () => {
    const j = await journey();
    const { id } = await j.evaluate();
    const stored = await db.evaluation.findUniqueOrThrow({ where: { id } });
    const impact = await new ExecutionsController(db, flow).impact(j.w.id, 'requirements', j.req.id, as(j.w.people.PM));
    expect(impact).toMatchObject({ linked: [{ id: j.test.id }], pendingReleases: [{ id: j.release.id }], warning: expect.stringMatching(/Pending releases/) });
    await refused(j.w, 'PM', j.req.id, 'archive', {}, /reason/);
    await act(j.w, 'PM', j.req.id, 'archive', { notes: 'Dropped' });
    expect(await db.link.count({ where: { targetId: j.req.id, removedAt: null } })).toBe(1);
    expect(await db.evaluation.findUniqueOrThrow({ where: { id } })).toEqual(stored);
    const now = await j.evaluate();
    expect([now.readiness, now.rows[0].status]).toEqual(['Blocked', 'Stale']);
    await refused(j.w, 'PM', j.release.id, 'baseline', j.scope, /approved requirements/);
    expect((await insights.projectRtm(j.w.id)).rows).toEqual([]);
    expect((await project.detail(j.w.id, 'requirements', j.req.id, as(j.w.people.QA))).incoming).toHaveLength(1);
    await expect(db.item.delete({ where: { id: j.req.id } })).rejects.toThrow();
  });
});

describe('Plans', () => {
  it('FR-05-01 refuses reversed dates and review without scope', async () => {
    const w = await createProject(db, ['PM', 'QL']);
    const req = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x' });
    const env = await create(w, 'PM', 'environments', 'QA');
    const data = { objective: 'o', inScope: 'i', outScope: 'n', testTypes: 'Functional', entry: 'e', exit: 'x', startDate: '2027-01-10', endDate: '2027-01-10', environmentId: env.id, ownerId: w.people.QL, requirements: [req.id] };
    const plan = await create(w, 'PM', 'plans', 'P', data);
    expect(plan).toMatchObject({ state: 'Draft', data });
    await expect(create(w, 'PM', 'plans', 'P', { ...data, endDate: '2027-01-09' })).rejects.toThrow(/precedes/);
    await expect(create(w, 'PM', 'plans', 'P', { ...data, startDate: '2027-02-30' })).rejects.toThrow();
    await refused(w, 'PM', plan.id, 'revise', { data: { objective: 'o', endDate: '2027-01-09' } }, /precedes/);
    const empty = await create(w, 'PM', 'plans', 'Empty', { objective: 'o' });
    await refused(w, 'PM', empty.id, 'submit', {}, /scope/);
  });

  it('FR-05-03 / FR-05-06 an unapproved plan cannot start, open cycles block completion, and an archived plan takes no cycles', async () => {
    const j = await journey();
    const draft = await create(j.w, 'PM', 'plans', 'Next', { objective: 'x', requirements: [j.req.id] });
    await refused(j.w, 'PM', draft.id, 'activate');
    const cycle = (planId: string) => create(j.w, 'QL', 'cycles', 'C', { planId, buildId: j.build.id, environmentId: j.env.id });
    await expect(cycle(draft.id)).rejects.toThrow(/approved test plan/);
    const pending = await cycle(j.plan.id);
    await act(j.w, 'QL', j.cycle.id, 'close', { notes: 'Done' });
    await refused(j.w, 'PM', j.plan.id, 'complete', {}, /outstanding cycles/);
    await refused(j.w, 'QL', pending.id, 'cancel', {}, /reason/);
    expect(await act(j.w, 'QL', pending.id, 'cancel', { notes: 'Not needed' })).toMatchObject({ state: 'Cancelled', data: { notes: 'Not needed' } });
    expect((await act(j.w, 'PM', j.plan.id, 'complete')).state).toBe('Completed');
    await expect(cycle(j.plan.id)).rejects.toThrow(/approved test plan/);
    await act(j.w, 'PM', j.plan.id, 'archive', { notes: 'Old' });
    await expect(cycle(j.plan.id)).rejects.toThrow(/Archived/);
    // A cycle prepared before its plan was archived cannot start either.
    await approve(j.w, 'PM', draft.id);
    const prepared = await cycle(draft.id);
    await create(j.w, 'QL', 'slots', 'S', { caseId: j.test.id, cycleId: prepared.id, assigneeId: j.w.people.QA, category: 'Smoke', mandatory: true });
    await act(j.w, 'PM', draft.id, 'archive', { notes: 'Old' });
    await refused(j.w, 'QL', prepared.id, 'start', {}, /plan/);
  });
});

describe('Folders and cases', () => {
  it('FR-06-01 folder names are unique within a parent, and a folder never moves beneath itself', async () => {
    const [w, other] = [await createProject(db, ['QA']), await createProject(db, ['QA'])];
    const folder = (title: string, parentId?: string) => create(w, 'QA', 'suites', title, { parentId });
    const top = await folder('Checkout');
    const child = await folder('Payment', top.id);
    const deep = await folder('Cards', child.id);
    await expect(folder('PAYMENT', top.id)).rejects.toThrow(/already exists/);
    expect(fields(await folder('Payment')).parentId).toBeUndefined();
    for (const parentId of [top.id, child.id, deep.id]) await refused(w, 'QA', top.id, 'move', { parentId }, /beneath itself/);
    await refused(w, 'QA', child.id, 'move', {}, /already exists/);
    expect(fields(await act(w, 'QA', deep.id, 'move', { parentId: top.id })).parentId).toBe(top.id);
    expect(fields(await act(w, 'QA', deep.id, 'move')).parentId).toBeNull();
    const foreign = await create(other, 'QA', 'suites', 'Foreign');
    await expect(folder('X', foreign.id)).rejects.toThrow(/unavailable/);
    await refused(w, 'QA', deep.id, 'move', { parentId: foreign.id }, /unavailable/);
  });

  it('FR-06-02 needs a title, a step and an expected result, and valid choices', async () => {
    const w = await createProject(db, ['QA']);
    const data = { scenario: 'Buy', preconditions: 'Signed in', steps: [{ action: 'Open', expected: 'Shown' }, { action: 'Pay' }], testData: 'Card', expected: 'Paid', priority: 'P0', type: 'UAT', tags: 'pay', mandatory: true };
    const test = await create(w, 'QA', 'cases', 'Pay', data);
    expect(test).toMatchObject({ key: expect.stringMatching(/^TC-\d+$/), data });
    const bad: [string, object][] = [['', data], ['x', { ...data, steps: [] }], ['x', { ...data, steps: ' ' }], ['x', { ...data, steps: [{ action: '' }] }], ['x', { ...data, steps: undefined }], ['x', { ...data, expected: undefined }], ['x', { ...data, type: 'Other' }], ['x', { ...data, priority: 'High' }], ['x', { ...data, mandatory: 'yes' }]];
    for (const [title, body] of bad) await expect(create(w, 'QA', 'cases', title, body)).rejects.toThrow();
    expect((await act(w, 'QA', test.id, 'revise', { data: { ...data, expected: 'Done' } })).key).toBe(test.key);
  });

  it('FR-06-05 a copy has its own identifier and no results; cases search, filter and sort by priority', async () => {
    const j = await journey();
    const copy = await act(j.w, 'QA', j.test.id, 'clone', { title: 'Copied' });
    expect(copy).toMatchObject({ state: 'Draft', revision: 1, title: 'Copied', data: { steps: 'v1', expected: 'x', clonedFrom: { id: j.test.id } } });
    expect(copy.key).not.toBe(j.test.key);
    expect(await db.link.count({ where: { sourceId: copy.id } })).toBe(0);
    expect(await db.item.count({ where: { projectId: j.w.id, kind: 'slots', data: { path: ['caseId'], equals: copy.id } } })).toBe(0);
    expect(await db.version.count({ where: { itemId: copy.id } })).toBe(1);
    for (const priority of ['P3', 'P0', 'P1']) await create(j.w, 'QA', 'cases', 'Sort ' + priority, { steps: 's', expected: 'e', priority });
    const list = async (q: object) => (await project.list(j.w.id, 'cases', q, as(j.w.people.QA))).items;
    expect((await list({ sort: 'priority', order: 'asc' })).map(x => fields(x).priority)).toEqual(['P0', 'P1', 'P2', 'P2', 'P3']);
    expect((await list({ sort: 'priority', order: 'desc', q: 'sort' })).map(x => x.title)).toEqual(['Sort P3', 'Sort P1', 'Sort P0']);
    expect((await list({ priority: 'P0', state: 'Draft' })).map(x => x.title)).toEqual(['Sort P0']);
    expect(await list({ q: '%' })).toEqual([]);
  });

  it('FR-06-08 every dataset is one slot, and a suggested case with datasets can join a regression cycle', async () => {
    const j = await journey();
    await expect(create(j.w, 'QA', 'cases', 'X', { steps: 's', expected: 'e', datasets: ['EN', 'EN'] })).rejects.toThrow(/unique/);
    const test = await create(j.w, 'QA', 'cases', 'Languages', { steps: 's', expected: 'e', mandatory: true, datasets: ['EN', 'BN'] });
    await approve(j.w, 'QA', test.id);
    const cycle = await create(j.w, 'QL', 'cycles', 'C', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
    const add = (dataset?: string) => create(j.w, 'QL', 'slots', 'S', { caseId: test.id, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Functional', mandatory: true, dataset });
    await add('EN');
    await add('BN');
    await expect(add('EN')).rejects.toThrow(/Duplicate/);
    for (const unknown of ['FR', undefined]) await expect(add(unknown)).rejects.toThrow(/case datasets/);
    const regression = new RegressionController(db, flow);
    const made = (await regression.cycle(j.w.id, { title: 'Regression', planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id, assigneeId: j.w.people.QA, caseIds: [test.id, j.test.id] }, as(j.w.people.QL), randomUUID())) as { slots: { id: string }[] };
    const slots = await Promise.all(made.slots.map(s => read(s.id)));
    expect(slots.map(s => [fields(s).caseId, fields(s).dataset])).toEqual([[test.id, 'EN'], [test.id, 'BN'], [j.test.id, 'default']]);
  });

  it('FR-06-10 refuses a second mapping of the same external test, even at the same moment', async () => {
    const w = await createProject(db, ['QA', 'QL', 'AE', 'DEV']);
    const test = await create(w, 'QA', 'cases', 'C', { steps: 's', expected: 'e' });
    const map = (role = 'AE', provider = 'ci') => create(w, role, 'mappings', 'M', { externalName: 'suite.test', provider, caseId: test.id });
    await expect(map()).rejects.toThrow(/reviewed case/);
    const approved = await approve(w, 'QA', test.id);
    for (const role of ['QA', 'DEV']) await expect(map(role)).rejects.toThrow(/role/);
    const both = await Promise.allSettled([map(), map('QL')]);
    expect(both.map(x => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await map('AE', 'other')).data).toMatchObject({ caseId: test.id, caseRevision: approved.revision });
    const first = await db.item.findFirstOrThrow({ where: { projectId: w.id, kind: 'mappings', data: { path: ['provider'], equals: 'ci' } } });
    await act(w, 'AE', first.id, 'retire', { notes: 'Moved' });
    expect((await map()).state).toBe('Active');
  });
});

describe('Import and regression scope', () => {
  it('AT-39 / FR-06-09 shows duplicates and bad rows first, and writes only confirmed valid rows', async () => {
    const w = await createProject(db, ['QA', 'DEV']);
    await create(w, 'QA', 'cases', 'Existing', { steps: 's', expected: 'e' });
    const imports = new ImportsController(db, flow);
    const file = (...rows: string[]) => ({ format: 'csv', content: ['Title,Steps,Expected,Priority,Mandatory', ...rows].join('\n') });
    const count = () => db.item.count({ where: { projectId: w.id, kind: 'cases' } });
    const mixed = file('Good,s,e,P1,yes', 'good ,s,e,P1,no', 'EXISTING,s,e,P1,no', ',s,e,P1,no', 'No steps,,e,P1,no', 'Bad,s,e,P7,maybe');
    const preview = await imports.preview(w.id, mixed, as(w.people.QA));
    expect(preview.rows.map(r => [r.line, r.status])).toEqual([[2, 'valid'], [3, 'duplicate'], [4, 'duplicate'], [5, 'invalid'], [6, 'invalid'], [7, 'invalid']]);
    expect(preview.rows[5].errors).toHaveLength(2);
    await expect(imports.commit(w.id, mixed, as(w.people.QA), 'k1')).rejects.toThrow(/3 invalid row/);
    await expect(imports.commit(w.id, file('A,s,e,P1,yes'), as(w.people.DEV), 'k2')).rejects.toThrow(/role/);
    expect(await count()).toBe(1);
    await imports.commit(w.id, file('Good,s,e,P1,yes', 'good ,s,e,P1,no', 'Existing,s,e,P1,no'), as(w.people.QA), 'k3');
    expect(await count()).toBe(2);
  });

  it('AT-26 / FR-14-01 suggests the linked case with its reason and leaves unrelated modules out', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL']);
    const area = async (name: string) => {
      const mod = await create(w, 'PM', 'modules', name);
      const req = await create(w, 'PM', 'requirements', name, { acceptance: 'a', moduleId: mod.id });
      await approve(w, 'PM', req.id);
      const test = await create(w, 'QA', 'cases', name, { steps: 's', expected: 'e', moduleId: mod.id });
      await approve(w, 'QA', test.id);
      await act(w, 'QA', test.id, 'link', { requirementId: req.id });
      return { req, test };
    };
    const [cart, search] = [await area('Cart'), await area('Search')];
    expect((await suggest(db, w.id)).suggestions).toEqual([]);
    await act(w, 'PM', cart.req.id, 'revise', { data: { acceptance: 'b' } });
    expect((await suggest(db, w.id)).suggestions).toEqual([]);
    await approve(w, 'PM', cart.req.id);
    const { suggestions } = await suggest(db, w.id);
    expect(suggestions.map(s => s.caseId)).toEqual([cart.test.id]);
    expect(suggestions[0].reasons).toContainEqual(expect.objectContaining({ type: 'requirement-revised', source: cart.req.key, text: expect.stringContaining(cart.req.key) }));
    expect((await read(cart.test.id)).state).toBe('Needs Review');
    expect((await read(search.test.id)).state).toBe('Approved');
  });

  it('FR-04-05 confirming a flagged case links it to the new requirement version, so the next change flags it again', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL']);
    const req = await create(w, 'PM', 'requirements', 'Gift cards', { acceptance: 'a' });
    await approve(w, 'PM', req.id);
    const test = await create(w, 'QA', 'cases', 'Balance', { steps: 's', expected: 'e' });
    await approve(w, 'QA', test.id);
    await act(w, 'QA', test.id, 'link', { requirementId: req.id });
    for (const acceptance of ['b', 'c']) {
      await act(w, 'PM', req.id, 'revise', { data: { acceptance } });
      await approve(w, 'PM', req.id);
      expect((await read(test.id)).state).toBe('Needs Review');
      const confirmed = await act(w, 'QL', test.id, 'confirm', { notes: 'Still right' });
      const targetRevision = (await read(req.id)).revision;
      expect(await db.link.findMany({ where: { sourceId: test.id, sourceRevision: confirmed.revision, removedAt: null } })).toMatchObject([{ targetId: req.id, targetRevision }]);
    }
  });
});
