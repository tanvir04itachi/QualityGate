/** Lane D — P1 requirements for execution, defects, traceability and flaky tests (SRS FR-07 to FR-09, FR-15-07). */
import { randomUUID } from 'node:crypto';
import { harness } from './journey';
import { as, createProject } from './project';
import { InsightsController } from '../../src/modules/insights.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { fields } from '../../src/modules/readiness';

const { db, flow, read, create, act, refused, matrix, journey } = harness();
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
afterAll(() => db.$disconnect());

describe('Execution', () => {
  it('FR-07-03 a slot starts Not Run, and each result stores tester, time, build, environment and observation', async () => {
    const j = await journey();
    const slot = await j.extraSlot();
    expect([slot.state, fields(slot).attempt]).toEqual(['Not Run', undefined]);
    await refused(j.w, 'QA', slot.id, 'record', { notes: 'x' }, /outcome/);
    const outcomes = ['Failed', 'Blocked', 'Skipped', 'Passed'] as const;
    for (const outcome of outcomes) {
      await act(j.w, 'QA', slot.id, 'record', { outcome, notes: 'Saw ' + outcome });
      if (outcome !== 'Passed') expect((await act(j.w, 'QA', slot.id, 'retest')).state).toBe('In Progress');
    }
    const attempts = await db.version.findMany({ where: { itemId: slot.id, action: 'record' }, orderBy: { revision: 'asc' } });
    expect(attempts).toEqual(outcomes.map((state, i) => expect.objectContaining({ state, actorId: j.w.people.QA, createdAt: expect.any(Date), data: expect.objectContaining({ buildId: j.build.id, environmentId: j.env.id, observation: 'Saw ' + state, attempt: i + 1 }) })));
  });

  it('FR-07-07 / FR-08-02 one defect may cover several attempts and is counted once', async () => {
    const j = await journey();
    const [a, b] = [await j.extraSlot(), await j.extraSlot({ category: 'Smoke' })];
    for (const s of [a, b]) await act(j.w, 'QA', s.id, 'record', { outcome: 'Failed', notes: 'x' });
    const failed = await read(a.id);
    const bug = await create(j.w, 'QA', 'defects', 'B', { notes: 'x', severity: 'Major', priority: 'P1', buildId: j.build.id, slotId: a.id, requirementId: j.req.id });
    expect(fields(bug)).toMatchObject({ caseId: j.test.id, caseRevision: fields(a).caseRevision, cycleId: fields(a).cycleId, environmentId: j.env.id, attemptRevision: failed.revision });
    await refused(j.w, 'QA', bug.id, 'link-attempt', { slotId: a.id }, /already linked/);
    await act(j.w, 'QA', bug.id, 'link-attempt', { slotId: b.id });
    expect(fields(await read(bug.id)).attempts).toHaveLength(2);
    for (const s of [a, b]) expect((await project.list(j.w.id, 'defects', { slotId: s.id }, as(j.w.people.QA))).items.map(d => d.id)).toEqual([bug.id]);
    expect((await project.list(j.w.id, 'defects', { slotId: j.slot.id }, as(j.w.people.QA))).total).toBe(0);
    expect((await insights.dashboard(j.w.id, as(j.w.people.QA), {})).defects).toMatchObject({ unresolved: 1, bySeverity: { Major: 1 } });
    expect((await j.evaluate()).metrics.high).toBe(1);
  });
});

describe('Defects', () => {
  it('FR-08-01 stores the full report with its reporter and refuses missing or invalid fields', async () => {
    const w = await createProject(db, ['QA', 'DEV', 'PM', 'RM']);
    const [mod, env, build] = [await create(w, 'PM', 'modules', 'Cart'), await create(w, 'PM', 'environments', 'QA'), await create(w, 'DEV', 'builds', 'RC1')];
    const data = { notes: 'n', severity: 'Major', priority: 'P1', buildId: build.id, environmentId: env.id, moduleId: mod.id, preconditions: 'p', steps: 's', expected: 'e', actual: 'a' };
    const [one, two] = [await create(w, 'QA', 'defects', 'One', data), await create(w, 'QA', 'defects', 'Two', data)];
    expect(one).toMatchObject({ key: expect.stringMatching(/^BUG-\d+$/), state: 'New', authorId: w.people.QA, data });
    expect(two.key).not.toBe(one.key);
    for (const field of ['notes', 'severity', 'priority', 'buildId']) await expect(create(w, 'QA', 'defects', 'X', { ...data, [field]: undefined })).rejects.toThrow();
    for (const bad of [{ severity: 'Huge' }, { priority: 'P7' }, { buildId: 'RC1' }, { reporter: w.people.PM }]) await expect(create(w, 'QA', 'defects', 'X', { ...data, ...bad })).rejects.toThrow();
    await expect(create(w, 'QA', 'defects', ' ', data)).rejects.toThrow();
    await expect(create(w, 'RM', 'defects', 'X', data)).rejects.toThrow(/role/);
  });

  it('FR-08-02 a standalone defect is allowed, and every link to another project is refused', async () => {
    const [j, other] = [await journey(), await journey()];
    const data = { notes: 'n', severity: 'Minor', priority: 'P2', buildId: j.build.id };
    const bug = await create(j.w, 'QA', 'defects', 'Alone', data);
    expect(fields(bug).attempts).toBeUndefined();
    const foreign = { buildId: other.build.id, environmentId: other.env.id, requirementId: other.req.id, releaseId: other.release.id, slotId: other.slot.id };
    for (const [field, id] of Object.entries(foreign)) await expect(create(j.w, 'QA', 'defects', 'X', { ...data, [field]: id })).rejects.toThrow(/unavailable/);
    await refused(j.w, 'QA', bug.id, 'link-attempt', { slotId: other.slot.id }, /unavailable/);
    await refused(j.w, 'PM', bug.id, 'link-release', { releaseId: other.release.id }, /unavailable/);
    expect(fields(await act(j.w, 'PM', bug.id, 'link-release', { releaseId: j.release.id }))).toMatchObject({ releaseId: j.release.id, postRelease: false });
  });

  it('FR-08-08 lists, filters and sorts this project’s defects, with comments and the full status history', async () => {
    const [j, other] = [await journey(), await journey()];
    const report = (x: typeof j, title: string, severity: string, priority: string) => create(x.w, 'QA', 'defects', title, { notes: 'n', severity, priority, buildId: x.build.id });
    const bugs = [await report(j, 'Slow page', 'Minor', 'P3'), await report(j, 'Lost order', 'Major', 'P0'), await report(j, 'Lost cart', 'Major', 'P1')];
    await report(other, 'Lost foreign', 'Major', 'P0');
    const list = async (q: object) => (await project.list(j.w.id, 'defects', q, as(j.w.people.PM))).items.map(i => i.title);
    expect(await list({ sort: 'priority', order: 'asc' })).toEqual(['Lost order', 'Lost cart', 'Slow page']);
    expect(await list({ severity: 'Major', q: 'lost', sort: 'title', order: 'asc' })).toEqual(['Lost cart', 'Lost order']);
    await act(j.w, 'PM', bugs[1].id, 'triage');
    await act(j.w, 'PM', bugs[1].id, 'assign', { assigneeId: j.w.people.DEV });
    expect(await list({ assigneeId: j.w.people.DEV, state: 'Assigned' })).toEqual(['Lost order']);
    expect((await project.list(j.w.id, 'defects', { mine: 'true' }, as(j.w.people.DEV))).total).toBe(1);
    const comment = await create(j.w, 'DEV', 'comments', 'Note', { targetId: bugs[1].id, notes: 'Looking' });
    expect((await project.list(j.w.id, 'comments', { targetId: bugs[1].id }, as(j.w.people.PM))).items.map(c => c.id)).toEqual([comment.id]);
    const shown = await project.detail(j.w.id, 'defects', bugs[1].id, as(j.w.people.QA));
    expect(shown.versions.map(v => [v.state, v.actorId])).toEqual([['Assigned', j.w.people.PM], ['Triaged', j.w.people.PM], ['New', j.w.people.QA]]);
    await expect(project.list(j.w.id, 'defects', { reporter: 'x' }, as(j.w.people.PM))).rejects.toThrow();
  });

  it('FR-08-09 ages defects from the report and from the current state, and counts post-release ones', async () => {
    const j = await journey();
    const { w } = j;
    const day = 86400000;
    const ago = (days: number) => new Date(Date.now() - days * day - 60000);
    const aged = async (state: string, created: number, changes: [string, number][]) => {
      const bug = await w.item('defects', 'BUG', state, { severity: 'Minor', priority: 'P3', buildId: j.build.id }, changes.length);
      await db.item.update({ where: { id: bug.id }, data: { createdAt: ago(created) } });
      await db.version.createMany({ data: changes.map(([s, d], i) => ({ itemId: bug.id, revision: i + 1, state: s, title: 'B', data: {}, actorId: w.people.QA, action: 'fixture', createdAt: ago(d) })) });
      return bug.id;
    };
    // Classifying at day 5 keeps the state entered at day 9.
    const old = await aged('Triaged', 40, [['New', 40], ['Triaged', 9], ['Triaged', 5]]);
    const fresh = await aged('New', 2, [['New', 2]]);
    await aged('Closed', 90, [['Closed', 80]]);
    const aging = await insights.aging(w.id, as(w.people.QA));
    expect(aging.rows.map(r => [r.id, r.ageDays, r.daysInState])).toEqual([[old, 40, 9], [fresh, 2, 2]]);
    expect(aging.buckets).toEqual({ '0-2': 1, '3-7': 0, '8-30': 0, '31+': 1 });
    await matrix('defects', { New: ['classify'] }, ['close', 'verify', 'fix', 'assign']);
    await act(w, 'PM', fresh, 'classify', { rootCause: 'Code', notes: 'x' });
    await refused(w, 'PM', fresh, 'classify', { notes: 'x' }, /root cause/);
    expect((await project.list(w.id, 'defects', { rootCause: 'Code' }, as(w.people.QA))).items.map(i => i.id)).toEqual([fresh]);
    // Close the two open fixtures so the release can be authorized, then report against the released record.
    await db.item.updateMany({ where: { id: { in: [old, fresh] } }, data: { state: 'Closed' } });
    await j.authorize();
    await act(w, 'RM', j.release.id, 'deploy', { notes: 'Live' });
    const found = { notes: 'n', severity: 'Minor', priority: 'P3', buildId: j.build.id };
    await create(w, 'QA', 'defects', 'Direct', { ...found, releaseId: j.release.id });
    const later = await create(w, 'QA', 'defects', 'Later', found);
    await act(w, 'PM', later.id, 'link-release', { releaseId: j.release.id });
    expect((await insights.trends(w.id, as(w.people.QA))).postRelease).toEqual([expect.objectContaining({ id: j.release.id, defects: 2 })]);
  });
});

describe('Traceability', () => {
  it('FR-09-01 names the requirement revision, case version and defects for the project and for a release', async () => {
    const j = await journey();
    const bare = await create(j.w, 'PM', 'requirements', 'Bare', { acceptance: 'x' });
    await act(j.w, 'PM', bare.id, 'submit');
    await act(j.w, 'QL', bare.id, 'approve', { notes: 'ok' });
    const bug = await create(j.w, 'QA', 'defects', 'B', { notes: 'x', severity: 'Minor', priority: 'P3', buildId: j.build.id, requirementId: j.req.id });
    const covered = { id: j.req.id, revision: (await read(j.req.id)).revision, status: 'Passed', cases: [expect.objectContaining({ id: j.test.id, revision: fields(j.slot).caseRevision })], slots: [expect.objectContaining({ id: j.slot.id, state: 'Passed' })], defects: [expect.objectContaining({ id: bug.id, state: 'New' })] };
    const rows = async (release?: string) => (await insights.rtm(j.w.id, as(j.w.people.PM), release)).rows;
    expect(await rows()).toEqual([expect.objectContaining(covered), expect.objectContaining({ id: bare.id, status: 'Uncovered', cases: [] })]);
    expect(await rows(j.release.id)).toEqual([expect.objectContaining(covered)]);
  });

  it('AT-15 / FR-09-05 reports 80% designed, 60% executed and 40% verified separately', async () => {
    const w = await createProject(db, ['QA']);
    for (const outcome of ['Passed', 'Passed', 'Failed', 'Not Run', null]) {
      const req = await w.item('requirements', 'REQ', 'Approved');
      if (!outcome) continue;
      const test = await w.item('cases', 'TC', 'Approved');
      await db.link.create({ data: { projectId: w.id, sourceId: test.id, targetId: req.id, sourceRevision: 1, targetRevision: 1 } });
      await w.item('slots', 'S', outcome, { caseId: test.id, caseRevision: 1, mandatory: true });
    }
    expect((await insights.rtm(w.id, as(w.people.QA))).coverage).toEqual({ design: { value: 80, numerator: 4, denominator: 5 }, execution: { value: 60, numerator: 3, denominator: 5 }, verification: { value: 40, numerator: 2, denominator: 5 } });
  });
});

describe('Flaky tests', () => {
  it('FR-15-07 flags mixed results only within the last 5 comparable accepted runs, from 3 runs up', async () => {
    const w = await createProject(db, ['AE', 'QA']);
    const env = randomUUID();
    let clock = Date.now() - 86400000;
    /** Outcomes in the order they were accepted: P or F. */
    const runs = async (outcomes: string, extra: object = {}, caseId?: string) => {
      const id = caseId ?? (await w.item('cases', 'TC', 'Approved')).id;
      const data = { caseId: id, caseRevision: 1, environmentId: env, dataset: 'default', category: 'Automation', ...extra };
      const slot = await w.item('slots', 'S', 'Passed', data);
      await db.version.createMany({ data: [...outcomes].map((o, i) => ({ itemId: slot.id, revision: i + 1, state: o === 'P' ? 'Passed' : 'Failed', title: 'S', data, actorId: w.people.AE, action: 'Automation accepted', createdAt: new Date((clock += 1000)) })) });
      return id;
    };
    const [mixed, two, steady, recovered] = [await runs('PFP'), await runs('PF'), await runs('PPPPP'), await runs('FPPPPP')];
    // Different environments, datasets and case versions are not comparable with each other.
    const [byEnv, byData, byVersion] = [await runs('PPP'), await runs('PPP', { dataset: 'EN' }), await runs('PPP')];
    await runs('FFF', { environmentId: randomUUID() }, byEnv);
    await runs('FFF', { dataset: 'BN' }, byData);
    await runs('FFF', { caseRevision: 2 }, byVersion);
    const { rows, definition } = await insights.flaky(w.id, as(w.people.QA));
    expect(definition).toMatch(/last 5.*at least 3/);
    const seen = (id: string) => rows.filter(r => r.caseId === id).map(r => [r.flaky, r.samples, r.insufficient]);
    expect(seen(mixed)).toEqual([[true, 3, false]]);
    expect(seen(two)).toEqual([[false, 2, true]]);
    expect(seen(steady)).toEqual([[false, 5, false]]);
    expect(seen(recovered)).toEqual([[false, 5, false]]);
    for (const id of [byEnv, byData, byVersion]) expect(seen(id)).toEqual([[false, 3, false], [false, 3, false]]);
  });
});
