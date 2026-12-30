/** Lane D — P1 requirements for release records, notifications and comments (SRS FR-11, FR-17, AT-31, AT-41, E2E-12). */
import { randomUUID } from 'node:crypto';
import { harness, Journey } from './journey';
import { as, createProject, Fixture } from './project';
import { parseCsv } from '../../src/common/csv';
import { AdminController } from '../../src/modules/admin.controller';
import { ExportsController } from '../../src/modules/exports.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { fields } from '../../src/modules/readiness';

const { db, flow, read, create, act, refused, approve, alsoGrant, journey } = harness();
const project = new ProjectController(db, flow);
afterAll(() => db.$disconnect());

/** People notified about one record, by the event that caused it. */
const told = async (w: Fixture, targetId: string, category: string) => {
  const notices = await db.notice.findMany({ where: { projectId: w.id, targetId, category } });
  return notices.map(n => Object.keys(w.people).find(r => w.people[r] === n.userId)).sort();
};
async function inbox(w: Fixture, who: string, q: object = {}) {
  const headers: Record<string, string> = {};
  const items = await project.inbox(w.id, as(w.people[who]), q, { setHeader: (k: string, v: string) => (headers[k] = v) } as never);
  return { items, total: Number(headers['x-total-count']), unread: Number(headers['x-unread-count']) };
}

describe('Releases', () => {
  it('FR-11-01 the version is unique per project and the scope holds only its own approved requirements', async () => {
    const [j, other] = [await journey(), await journey()];
    const data = { version: '2.0', targetDate: '2027-03-01', ownerId: j.w.people.RM };
    const release = await create(j.w, 'PM', 'releases', 'Spring', data);
    expect(release).toMatchObject({ state: 'Draft', data });
    await expect(create(j.w, 'PM', 'releases', 'Again', { version: '2.0' })).rejects.toThrow(/already exists/);
    expect((await create(other.w, 'PM', 'releases', 'Spring', { version: '2.0' })).state).toBe('Draft');
    for (const bad of [{ version: '2 0' }, { targetDate: 'soon' }, { ownerId: j.w.people.QA }, { ownerId: other.w.people.PM }]) await expect(create(j.w, 'PM', 'releases', 'X', { version: '3.0', ...bad })).rejects.toThrow();
    for (const role of ['QA', 'QL', 'DEV', 'AE']) await expect(create(j.w, role, 'releases', 'X', { version: '3.0' })).rejects.toThrow(/role/);
    await act(j.w, 'PM', release.id, 'develop');
    await refused(j.w, 'PM', release.id, 'baseline', { ...j.scope, requirements: [other.req.id] }, /unavailable/);
    await act(j.w, 'PM', release.id, 'baseline', j.scope);
    expect(fields(await read(release.id)).requirements).toEqual([{ id: j.req.id, revision: (await read(j.req.id)).revision }]);
  });

  it('FR-11-01 a draft may name its approved requirement revisions, and the baseline still freezes its own scope', async () => {
    const [j, other] = [await journey(), await journey()];
    const revision = (await read(j.req.id)).revision;
    const release = await create(j.w, 'PM', 'releases', 'Planned', { version: '2.0', requirements: [j.req.id, j.req.id] });
    expect(release).toMatchObject({ state: 'Draft', data: { requirements: [{ id: j.req.id, revision }] } });
    expect(fields(release).baseline).toBeUndefined();
    const draft = await create(j.w, 'PM', 'requirements', 'Not reviewed', { acceptance: 'x' });
    const before = await db.item.count({ where: { projectId: j.w.id } });
    await expect(create(j.w, 'PM', 'releases', 'X', { version: '3.0', requirements: [draft.id] })).rejects.toThrow(/approved requirements/);
    await expect(create(j.w, 'PM', 'releases', 'X', { version: '3.0', requirements: [other.req.id] })).rejects.toThrow(/unavailable/);
    await expect(create(j.w, 'PM', 'releases', 'X', { version: '3.0', requirements: [j.test.id] })).rejects.toThrow();
    expect(await db.item.count({ where: { projectId: j.w.id } })).toBe(before);
    const second = await create(j.w, 'PM', 'requirements', 'Second', { acceptance: 'x' });
    await approve(j.w, 'PM', second.id);
    await act(j.w, 'PM', release.id, 'develop');
    await act(j.w, 'PM', release.id, 'baseline', { ...j.scope, requirements: [second.id] });
    expect(fields(await read(release.id)).requirements).toEqual([{ id: second.id, revision: (await read(second.id)).revision }]);
    const created = await db.version.findUniqueOrThrow({ where: { itemId_revision: { itemId: release.id, revision: 1 } } });
    expect(created.data).toMatchObject({ requirements: [{ id: j.req.id, revision }] });
  });

  it('FR-11-07 cancelling needs a reason, ends the decisions and can never be authorized', async () => {
    const j = await journey();
    await j.authorize();
    await refused(j.w, 'PM', j.release.id, 'cancel', {}, /reason/);
    await refused(j.w, 'QL', j.release.id, 'cancel', { notes: 'x' }, /role/);
    await act(j.w, 'PM', j.release.id, 'cancel', { notes: 'Market change' });
    expect(await j.invalidated()).toEqual(['Cancelled', null, ['Invalidated', 'Invalidated']]);
    expect(fields(await read(j.release.id)).reason).toBe('Market change');
    for (const [role, action] of [['QL', 'evaluate'], ['QL', 'signoff'], ['RM', 'authorize'], ['RM', 'deploy'], ['PM', 'develop'], ['RM', 'rollback']]) await refused(j.w, role, j.release.id, action, { notes: 'x' }, /unavailable in this state/);
    await refused(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, notes: 'x' }, /unavailable in this state/);
  });

  it('FR-11-08 / FR-11-07 / E2E-12 a production defect, the review and a rollback keep the original release record', async () => {
    const j = await journey();
    await j.authorize();
    const bug = await create(j.w, 'QA', 'defects', 'Lost receipts', { notes: 'x', severity: 'Minor', priority: 'P3', buildId: j.build.id });
    await refused(j.w, 'PM', j.release.id, 'link-defect', { defectId: bug.id }, /unavailable in this state/);
    await db.item.update({ where: { id: bug.id }, data: { state: 'Closed' } });
    // The new defect withdrew the first authorization, so the closed evidence is approved again.
    expect((await read(j.release.id)).state).toBe('Testing');
    await j.authorize();
    await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Live 10:00' });
    const { deployment, finalReport } = fields(await read(j.release.id));
    const kept = async () => expect(fields(await read(j.release.id))).toMatchObject({ deployment, finalReport });
    const found = await create(j.w, 'QA', 'defects', 'Found live', { notes: 'x', severity: 'Critical', priority: 'P0', buildId: j.build.id });
    await act(j.w, 'PM', j.release.id, 'link-defect', { defectId: found.id });
    await refused(j.w, 'PM', j.release.id, 'post-review', {}, /reason/);
    await act(j.w, 'PM', j.release.id, 'post-review', { notes: 'One critical defect' });
    expect(fields(await read(j.release.id)).postReleaseDefects).toEqual([found.id]);
    expect(fields(await read(found.id))).toMatchObject({ releaseId: j.release.id, postRelease: true });
    await kept();
    await refused(j.w, 'RM', j.release.id, 'rollback', {}, /reason/);
    await refused(j.w, 'PM', j.release.id, 'rollback', { notes: 'x' }, /role/);
    expect((await act(j.w, 'RM', j.release.id, 'rollback', { notes: 'Receipts missing' })).state).toBe('Rolled Back');
    await kept();
    const history = await db.version.findMany({ where: { itemId: j.release.id, action: { in: ['deploy', 'post-review', 'rollback'] } }, orderBy: { revision: 'asc' } });
    expect(history.map(v => v.state)).toEqual(['Released', 'Post-release Review', 'Rolled Back']);
    for (const [role, action] of [['RM', 'deploy'], ['PM', 'develop'], ['PM', 'cancel']]) await refused(j.w, role, j.release.id, action, { notes: 'x' }, /unavailable in this state/);
  });

  it('AT-41 the CSV of a blocked release has the same scope, numbers and failed reason as the screen', async () => {
    const j = await journey();
    const failed = await j.extraSlot({ mandatory: false });
    await act(j.w, 'QA', failed.id, 'record', { outcome: 'Failed', notes: 'x' });
    await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, failed.id] });
    await act(j.w, 'QL', j.release.id, 'test');
    const { report } = await project.summary(j.w.id, j.release.id, as(j.w.people.PM));
    expect(report!.readiness).toBe('Blocked');
    let body = Buffer.alloc(0) as Buffer;
    await new ExportsController(db).summary(j.w.id, j.release.id, as(j.w.people.PM), { setHeader: () => undefined, send: (b: Buffer) => (body = b) } as never);
    const [head, ...rows] = parseCsv(body.toString(), 100);
    const csv = rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    expect(csv).toEqual(report!.gates.map(g => ({ Release: j.release.key, Gate: g.key, Label: g.label, Actual: text(g.actual), Threshold: text(g.threshold), Numerator: text(g.numerator), Denominator: text(g.denominator), Result: g.result, Type: g.advisory ? 'Advisory' : 'Blocking' })));
    expect(csv.find(r => r.Gate === 'QG-02')).toMatchObject({ Actual: '50', Numerator: '1', Denominator: '2', Result: 'FAIL' });
  });
});

describe('Notifications', () => {
  it('FR-17-01 tells the intended active members about each event, once, and never the person who did it', async () => {
    const j = await journey();
    const { w } = j;
    const outsider = await db.user.create({ data: { email: randomUUID() + '@qualitygate.test', name: 'Suspended QL' } });
    await db.membership.create({ data: { orgId: w.orgId, userId: outsider.id, active: false } });
    await db.grant.create({ data: { projectId: w.id, userId: outsider.id, role: 'QL' } });
    const slot = await j.extraSlot();
    expect(await told(w, slot.id, 'assignment')).toEqual(['QA']);
    const bug = await create(w, 'QA', 'defects', 'B', { notes: 'x', severity: 'Major', priority: 'P1', buildId: j.build.id });
    await act(w, 'PM', bug.id, 'triage');
    await act(w, 'PM', bug.id, 'assign', { assigneeId: w.people.DEV });
    expect(await told(w, bug.id, 'assignment')).toEqual(['DEV']);
    await act(w, 'DEV', bug.id, 'start');
    await act(w, 'DEV', bug.id, 'fix', { buildId: j.build.id, notes: 'x' });
    await act(w, 'DEV', bug.id, 'request-retest');
    expect(await told(w, bug.id, 'retest')).toEqual(['QA', 'QL']);
    const draft = await create(w, 'QA', 'cases', 'C', { steps: 's', expected: 'e' });
    await act(w, 'QA', draft.id, 'submit');
    expect(await told(w, draft.id, 'review')).toEqual(['QL']);
    await act(w, 'QL', j.release.id, 'evaluate');
    expect(await told(w, j.release.id, 'gate')).toEqual(['RM']);
    await db.item.update({ where: { id: bug.id }, data: { state: 'Closed' } });
    await j.authorize();
    expect(await told(w, j.release.id, 'approval')).toEqual(['QL', 'RM']);
    const before = await told(w, j.release.id, 'invalidation');
    await act(w, 'PM', j.req.id, 'revise', { data: { acceptance: 'v2' } });
    expect(await told(w, j.release.id, 'invalidation')).toEqual([...before, 'QL', 'RM'].sort());
    await approve(w, 'PM', j.req.id);
    expect((await told(w, j.test.id, 'requirement-change'))).toEqual(['QA']);
    expect(await db.notice.count({ where: { userId: outsider.id } })).toBe(0);
  });

  it('FR-17-01 sends an invalidation notice only when a current evaluation or approval is withdrawn', async () => {
    const j = await journey();
    const { w } = j;
    const notices = () => told(w, j.release.id, 'invalidation');
    const defect = () => create(w, 'DEV', 'defects', 'B', { notes: 'x', severity: 'Minor', priority: 'P3', buildId: j.build.id });
    const readiness = async () => fields(await read(j.release.id)).readiness;
    // Nothing evaluated yet: the change still counts against readiness, but nobody is told.
    const start = await readiness();
    await defect();
    expect([await readiness(), await notices()]).toEqual([start + 1, []]);
    // A current evaluation is withdrawn once; the next change has nothing left to withdraw.
    await j.evaluate();
    await defect();
    expect(await notices()).toEqual(['QL', 'RM']);
    await defect();
    expect([await readiness(), await notices()]).toEqual([start + 3, ['QL', 'RM']]);
    // The same holds for a sign-off and authorization.
    await j.authorize();
    await defect();
    await defect();
    expect(await notices()).toEqual(['QL', 'QL', 'RM', 'RM']);
    expect((await j.invalidated()).slice(0, 2)).toEqual(['Testing', null]);
  });

  it('AT-31 a retried reassignment notifies only the new assignee, once, with a correct unread count', async () => {
    const j = await journey();
    const slot = await j.extraSlot();
    const unread = async (who: string) => (await project.unread(j.w.id, as(j.w.people[who]))).unread;
    const [qa, ae] = [await unread('QA'), await unread('AE')];
    const again = () => act(j.w, 'QL', slot.id, 'reassign', { assigneeId: j.w.people.AE, notes: 'Cover', revision: slot.revision }, 'reassign-1');
    await alsoGrant(j.w, 'AE', 'QA');
    expect((await again()).revision).toBe((await again()).revision);
    expect([await unread('QA'), await unread('AE')]).toEqual([qa, ae + 1]);
    // After the QL role moves to someone else, only the current QA Lead is asked to review.
    await db.membership.update({ where: { orgId_userId: { orgId: j.w.orgId, userId: j.w.people.PM } }, data: { admin: true } });
    const admin = new AdminController(db);
    await admin.grant(j.w.orgId, { projectId: j.w.id, userId: j.w.people.DEV, role: 'QL' }, as(j.w.people.PM));
    await admin.revokeGrant(j.w.orgId, { projectId: j.w.id, userId: j.w.people.QL, role: 'QL' }, as(j.w.people.PM));
    const test = await create(j.w, 'QA', 'cases', 'C', { steps: 's', expected: 'e' });
    await act(j.w, 'QA', test.id, 'submit');
    expect(await told(j.w, test.id, 'review')).toEqual(['DEV']);
  });

  it('FR-17-02 counts unread across pages, marks one or all, and never touches another person’s inbox', async () => {
    const w = await createProject(db, ['QA', 'QL']);
    await db.notice.createMany({ data: ['QA', 'QL'].flatMap(r => Array.from({ length: 60 }, (_, i) => ({ projectId: w.id, userId: w.people[r], text: 'n' + i, eventKey: randomUUID() }))) });
    const [one, two] = [await inbox(w, 'QA'), await inbox(w, 'QA', { page: 2 })];
    expect([one.items.length, two.items.length, one.total, one.unread, two.unread]).toEqual([50, 10, 60, 60, 60]);
    expect(new Set([...one.items, ...two.items].map(n => n.id)).size).toBe(60);
    const mark = (who: string, body: object) => project.read(w.id, body, as(w.people[who]));
    await mark('QA', { id: two.items[0].id });
    expect(await inbox(w, 'QA')).toMatchObject({ unread: 59, total: 60 });
    expect((await inbox(w, 'QA', { unread: 'true', page: 2 })).items).toHaveLength(9);
    const foreign = (await inbox(w, 'QL')).items[0].id;
    expect(await mark('QA', { id: foreign })).toEqual({ count: 0 });
    expect(one.items.some(n => n.id === foreign)).toBe(false);
    expect(await mark('QA', {})).toEqual({ count: 59 });
    expect([(await inbox(w, 'QA')).unread, (await inbox(w, 'QL')).unread]).toEqual([0, 60]);
    const other = await createProject(db, ['QA']);
    await expect(project.inbox(w.id, as(other.people.QA), {}, {} as never)).rejects.toThrow(/unavailable/);
  });
});

describe('Comments', () => {
  const comment = (j: Journey, role: string, targetId: string, notes: string) => create(j.w, role, 'comments', 'Comment', { targetId, notes });

  it('FR-17-03 accepts comments on this project’s requirements, cases, defects and releases, and keeps markup as text', async () => {
    const [j, other] = [await journey(), await journey()];
    await alsoGrant(j.w, 'DEV', 'QA');
    const bug = await create(j.w, 'QA', 'defects', 'B', { notes: 'x', severity: 'Minor', priority: 'P3', buildId: j.build.id });
    const text = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    for (const target of [j.req, j.test, bug, j.release]) expect(await comment(j, 'QA', target.id, text)).toMatchObject({ state: 'Posted', authorId: j.w.people.QA, createdAt: expect.any(Date), data: { targetId: target.id, notes: text } });
    await expect(comment(j, 'QA', other.req.id, 'x')).rejects.toThrow(/unavailable/);
    await expect(comment(j, 'QA', j.build.id, 'x')).rejects.toThrow(/supported/);
    await expect(comment(j, 'QA', j.req.id, '  ')).rejects.toThrow();
    const reader = await db.user.create({ data: { email: randomUUID() + '@qualitygate.test', name: 'Reader' } });
    await db.membership.create({ data: { orgId: j.w.orgId, userId: reader.id } });
    await db.grant.createMany({ data: ['ST', 'AU'].map(role => ({ projectId: j.w.id, userId: reader.id, role })) });
    j.w.people.READER = reader.id;
    await expect(comment(j, 'READER', j.req.id, 'x')).rejects.toThrow(/role/);
    await expect(project.list(j.w.id, 'comments', {}, as(other.w.people.PM))).rejects.toThrow(/unavailable/);
  });

  it('FR-17-04 only the author corrects a comment, the first text stays, and archiving the record keeps both', async () => {
    const j = await journey();
    const note = await comment(j, 'QA', j.test.id, 'Frist');
    for (const role of ['PM', 'QL', 'DEV']) await refused(j.w, role, note.id, 'correct', { notes: 'x' }, /author/);
    await refused(j.w, 'QA', note.id, 'correct', {}, /reason/);
    await act(j.w, 'QA', j.test.id, 'archive', { notes: 'Old' });
    expect((await act(j.w, 'QA', note.id, 'correct', { notes: 'First' })).state).toBe('Edited');
    const shown = await project.detail(j.w.id, 'comments', note.id, as(j.w.people.PM));
    expect(shown.versions.map(v => [v.state, (v.data as { notes: string }).notes, v.actorId])).toEqual([['Edited', 'First', j.w.people.QA], ['Posted', 'Frist', j.w.people.QA]]);
    expect((await project.list(j.w.id, 'comments', { targetId: j.test.id }, as(j.w.people.PM))).items.map(c => c.id)).toEqual([note.id]);
    expect(await db.event.count({ where: { targetId: note.id, action: 'correct', actorId: j.w.people.QA } })).toBe(1);
  });
});
