/**
 * Lane D — project settings, requirement search, risk and workload, trends, mentions, preferences and optional email
 * (SRS FR-03-07, FR-04-06, FR-05-07, FR-16-06, FR-17-05, FR-17-06, DEMO-06, BR-02, BR-03, BR-09, BR-13).
 */
import { createServer, Server, Socket } from 'node:net';
import { AddressInfo } from 'node:net';
import { harness } from './journey';
import { as, createProject, Fixture } from './project';
import { AuthController } from '../../src/modules/auth.controller';
import { InsightsController } from '../../src/modules/insights.controller';
import { sendPendingEmail } from '../../src/modules/notifications';
import { ProjectController } from '../../src/modules/project.controller';
import { fields } from '../../src/modules/readiness';
import { SecurityController } from '../../src/modules/security.controller';
import { seedWorkspace } from '../../src/modules/workspaces/seed';
import { config } from '../../src/config/env';

const { db, flow, read, create, act, refused, approve, journey } = harness();
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
const security = new SecurityController(db, undefined as never);
afterAll(() => db.$disconnect());

const list = (w: Fixture, q: object, who = 'QA') => project.list(w.id, 'requirements', q, as(w.people[who]));
const notices = (w: Fixture, who: string, category: string) => db.notice.count({ where: { projectId: w.id, userId: w.people[who], category } });

describe('Project configuration', () => {
  it('FR-03-07 validates milestone dates and keeps module dependencies inside one project and free of cycles', async () => {
    const [w, other] = [await createProject(db, ['PM', 'QA']), await createProject(db, ['PM'])];
    const milestone = await create(w, 'PM', 'milestones', 'Beta', { date: '2027-02-28' });
    expect(fields(milestone).date).toBe('2027-02-28');
    for (const date of [undefined, 'soon', '2027-02-30', '2027-13-01']) await expect(create(w, 'PM', 'milestones', 'Bad', { date })).rejects.toThrow(/date/);
    await expect(create(w, 'QA', 'milestones', 'No', { date: '2027-02-28' })).rejects.toThrow(/role/);
    const foreignRelease = await create(other, 'PM', 'releases', 'R', { version: '1' });
    await expect(create(w, 'PM', 'milestones', 'Foreign', { date: '2027-02-28', releaseId: foreignRelease.id })).rejects.toThrow(/unavailable/);
    const [base, mid, foreign] = [await create(w, 'PM', 'modules', 'Base'), await create(w, 'PM', 'modules', 'Mid'), await create(other, 'PM', 'modules', 'Foreign')];
    await act(w, 'PM', mid.id, 'depend', { data: { dependsOn: [base.id] } });
    expect(fields(await read(mid.id)).dependsOn).toEqual([base.id]);
    await refused(w, 'PM', base.id, 'depend', { data: { dependsOn: [mid.id] } }, /circular|cycle/i);
    await refused(w, 'PM', base.id, 'depend', { data: { dependsOn: [base.id] } }, /itself/);
    await refused(w, 'PM', base.id, 'depend', { data: { dependsOn: [foreign.id] } }, /unavailable/);
    await expect(create(w, 'PM', 'modules', 'New', { dependsOn: [foreign.id] })).rejects.toThrow(/unavailable/);
  });
});

describe('Requirements repository', () => {
  it('FR-04-06 combines search with module, status and priority filters, and compares two revisions', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL']);
    const [pay, stock] = [await create(w, 'PM', 'modules', 'Payment'), await create(w, 'PM', 'modules', 'Stock')];
    const make = (title: string, priority: string, moduleId: string) => create(w, 'PM', 'requirements', title, { acceptance: 'v1', priority, moduleId });
    const wanted = await make('Refund total', 'P1', pay.id);
    await make('Refund note', 'P2', pay.id);
    await make('Refund stock', 'P1', stock.id);
    const draft = await make('Refund draft', 'P1', pay.id);
    await approve(w, 'PM', wanted.id);
    const found = async (q: object) => (await list(w, q)).items.map(i => i.title).sort();
    expect(await found({ q: 'refund', moduleId: pay.id, priority: 'P1' })).toEqual(['Refund draft', 'Refund total']);
    expect(await found({ q: 'refund', moduleId: pay.id, priority: 'P1', state: 'Approved' })).toEqual(['Refund total']);
    expect(await found({ q: draft.key })).toEqual(['Refund draft']);
    expect(await list(w, { q: 'refund', moduleId: stock.id, state: 'Approved' })).toEqual({ total: 0, items: [] });
    expect((await list(w, { q: '%' })).total).toBe(0);
    await expect(list(w, { status: 'Approved' })).rejects.toThrow();
    await act(w, 'PM', wanted.id, 'revise', { title: 'Refund total and tax', data: { acceptance: 'v2' } });
    const last = (await read(wanted.id)).revision;
    const compared = await project.compare(w.id, 'requirements', wanted.id, { from: 1, to: last }, as(w.people.QA));
    expect(compared.changes).toEqual(expect.arrayContaining([{ field: 'title', from: 'Refund total', to: 'Refund total and tax' }, { field: 'acceptance', from: 'v1', to: 'v2' }]));
    expect(compared.changes.map(c => c.field)).not.toContain('priority');
    await expect(project.compare(w.id, 'requirements', wanted.id, { from: 1, to: 99 }, as(w.people.QA))).rejects.toThrow(/unavailable/);
    const other = await createProject(db, ['QA']);
    await expect(project.compare(other.id, 'requirements', wanted.id, { from: 1, to: 2 }, as(other.people.QA))).rejects.toThrow();
  });
});

describe('Risk, workload and trends', () => {
  it('FR-05-07 derives the risk score from the 1 to 5 scale only', async () => {
    const w = await createProject(db, ['PM', 'QL']);
    const plan = await create(w, 'PM', 'plans', 'Risky', { objective: 'x', likelihood: 4, impact: 5, mitigation: 'Pair review', ownerId: w.people.QL });
    expect(fields(plan)).toMatchObject({ riskScore: 20, mitigation: 'Pair review', ownerId: w.people.QL });
    expect(fields(await create(w, 'PM', 'plans', 'Unrated', { objective: 'x', likelihood: 4 })).riskScore).toBeUndefined();
    for (const bad of [{ likelihood: 0 }, { impact: 6 }, { likelihood: 2.5 }, { riskScore: 25 }]) await expect(create(w, 'PM', 'plans', 'Bad', { objective: 'x', ...bad })).rejects.toThrow();
    await act(w, 'PM', plan.id, 'revise', { data: { objective: 'x', impact: 2 } });
    expect(fields(await read(plan.id)).riskScore).toBe(8);
  });

  it('FR-05-07 / FR-16-06 counts actual assignments, including open work left with a former member', async () => {
    const j = await journey();
    await j.extraSlot();
    const bug = await create(j.w, 'QA', 'defects', 'Bug', { severity: 'Minor', priority: 'P3', notes: 'x', buildId: j.build.id });
    await act(j.w, 'PM', bug.id, 'triage');
    await act(j.w, 'PM', bug.id, 'assign', { assigneeId: j.w.people.DEV });
    const work = async () => Object.fromEntries((await insights.workload(j.w.id, as(j.w.people.PM))).map(r => [r.name, [r.openSlots, r.completedSlots, r.openDefects, r.former]]));
    expect(await work()).toEqual({ 'QA fixture': [1, 1, 0, false], 'DEV fixture': [0, 0, 1, false] });
    await db.grant.deleteMany({ where: { projectId: j.w.id, userId: j.w.people.QA } });
    expect(await work()).toEqual({ 'QA fixture': [1, 1, 0, true], 'DEV fixture': [0, 0, 1, false] });
    await db.membership.updateMany({ where: { userId: j.w.people.DEV }, data: { active: false } });
    expect((await work())['DEV fixture']).toEqual([0, 0, 1, true]);
  });

  it('FR-16-06 states definitions and the period covered, and reports empty and small samples honestly', async () => {
    const empty = await createProject(db, ['PM']);
    expect(await insights.trends(empty.id, as(empty.people.PM))).toMatchObject({
      period: { from: null, to: null }, cycles: [], regression: { passRate: { value: null, denominator: 0 } }, reopenRate: { value: null, numerator: 0, denominator: 0, smallSample: true }, postRelease: [],
    });
    const j = await journey();
    await j.w.item('defects', 'BUG', 'Closed', { severity: 'Minor', reopenCount: 1, releaseId: j.release.id, postRelease: true });
    for (let i = 0; i < 4; i++) await j.w.item('defects', 'BUG', 'Closed', { severity: 'Minor' });
    await j.w.item('defects', 'BUG', 'New', { severity: 'Minor' });
    const t = await insights.trends(j.w.id, as(j.w.people.PM));
    expect(t.reopenRate).toEqual({ value: 20, numerator: 1, denominator: 5, smallSample: false });
    expect(t.postRelease).toEqual([expect.objectContaining({ id: j.release.id, defects: 1 })]);
    expect(t.cycles).toEqual([expect.objectContaining({ id: j.cycle.id, completion: { value: 100, numerator: 1, denominator: 1 } })]);
    expect(Object.keys(t.definitions).sort()).toEqual(['completion', 'passRate', 'postRelease', 'reopenRate']);
    const items = await db.item.findMany({ where: { projectId: j.w.id, kind: { in: ['cycles', 'slots', 'defects'] } }, orderBy: { createdAt: 'asc' } });
    expect(t.period.from).toEqual(items[0].createdAt);
    expect(t.period.to!.getTime()).toBeGreaterThanOrEqual(items.at(-1)!.createdAt.getTime());
  });
});

describe('Mentions and preferences', () => {
  it('FR-17-05 tells only active project members, and honours mutes for non-critical topics only', async () => {
    const [j, other] = [await journey(), await createProject(db, ['QA'])];
    const mention = (ids: string[]) => create(j.w, 'PM', 'comments', 'Note', { targetId: j.req.id, notes: 'Please look', mentions: ids });
    await mention([j.w.people.QA, j.w.people.PM, other.people.QA]);
    expect([await notices(j.w, 'QA', 'mention'), await notices(j.w, 'PM', 'mention')]).toEqual([1, 0]);
    expect(await db.notice.count({ where: { userId: other.people.QA } })).toBe(0);
    await db.membership.updateMany({ where: { userId: j.w.people.DEV }, data: { active: false } });
    await mention([j.w.people.DEV]);
    expect(await notices(j.w, 'DEV', 'mention')).toBe(0);
    for (const muted of [['approval'], ['mention', 'gate'], ['invalidation'], ['unknown']]) await expect(security.preferences(as(j.w.people.QA), { muted })).rejects.toThrow();
    await security.preferences(as(j.w.people.QA), { muted: ['mention'] });
    await mention([j.w.people.QA]);
    expect(await notices(j.w, 'QA', 'mention')).toBe(1);
    // A mute that was stored some other way still cannot hide a critical topic.
    await db.user.update({ where: { id: j.w.people.RM }, data: { preferences: { muted: ['approval', 'review'] } } });
    for (const action of ['evaluate', 'review', 'signoff']) await act(j.w, 'QL', j.release.id, action);
    expect(await notices(j.w, 'RM', 'approval')).toBeGreaterThan(0);
  });
});

/** Just enough SMTP to accept one message per connection, or to refuse every recipient. */
function mailbox(refuse = false) {
  const received: string[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer(socket => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    let body = false, buffer = '';
    socket.write('220 test\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString();
      for (let end; (end = buffer.indexOf(body ? '\r\n.\r\n' : '\r\n')) >= 0; ) {
        const text = buffer.slice(0, end);
        buffer = buffer.slice(end + (body ? 5 : 2));
        if (body) { received.push(text); body = false; socket.write('250 stored\r\n'); }
        else if (/^RCPT/i.test(text) && refuse) socket.write('550 refused\r\n');
        else if (/^DATA/i.test(text)) { body = true; socket.write('354 go\r\n'); }
        else if (/^QUIT/i.test(text)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  const start = () => new Promise<number>(done => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));
  const stop = () => { sockets.forEach(s => s.destroy()); return new Promise(done => server.close(done)); };
  return { received, start, stop };
}

describe('Optional email', () => {
  const settings = config();
  const original = { ...settings };
  afterEach(() => void Object.assign(settings, original));
  const status = async (w: Fixture, who: string) => (await db.notice.findMany({ where: { projectId: w.id, userId: w.people[who] }, orderBy: { createdAt: 'desc' } })).map(n => n.emailStatus);
  /** The workflow starts a delivery by itself, so wait for whichever run handles the notices. */
  async function settled(w: Fixture, who: string) {
    for (let i = 0; i < 100; i++) {
      const now = await status(w, who);
      if (!now.includes('pending')) return now;
      await sendPendingEmail(db);
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error('Email was never attempted.');
  }
  const mention = (w: Fixture, target: string) => create(w, 'PM', 'comments', 'Note', { targetId: target, notes: 'Look', mentions: [w.people.QA] });

  it('FR-17-06 sends one short message without evidence, and respects the person’s choice', async () => {
    const box = mailbox();
    const w = await createProject(db, ['PM', 'QA']);
    const req = await create(w, 'PM', 'requirements', 'Secret title', { acceptance: 'Confidential text' });
    await mention(w, req.id);
    expect(await status(w, 'QA')).toEqual([null]);
    Object.assign(settings, { EMAIL_ENABLED: true, SMTP_PORT: await box.start() });
    try {
      await mention(w, req.id);
      expect(await settled(w, 'QA')).toEqual(['sent', null]);
      const { email } = await db.user.findUniqueOrThrow({ where: { id: w.people.QA } });
      const mine = box.received.filter(m => m.includes(email));
      expect(mine).toHaveLength(1);
      expect(mine[0]).not.toMatch(/Secret title|Confidential/);
      await db.user.update({ where: { id: w.people.QA }, data: { preferences: { email: false } } });
      await mention(w, req.id);
      expect(await status(w, 'QA')).toEqual([null, 'sent', null]);
    } finally {
      await box.stop();
    }
  });

  it('FR-17-06 keeps the workflow going when mail fails, shows the failure and never retries it', async () => {
    const box = mailbox(true);
    const w = await createProject(db, ['PM', 'QA']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x' });
    Object.assign(settings, { EMAIL_ENABLED: true, SMTP_PORT: await box.start() });
    await mention(w, req.id);
    expect(await settled(w, 'QA')).toEqual(['failed']);
    await box.stop();
    // Nothing listens now: the comment is still saved and the inbox still works.
    expect((await mention(w, req.id)).state).toBe('Posted');
    expect(await settled(w, 'QA')).toEqual(['failed', 'failed']);
    const inbox = await project.inbox(w.id, as(w.people.QA), {}, { setHeader: () => undefined } as never);
    expect(inbox.map(n => n.emailStatus)).toEqual(['failed', 'failed']);
    const again = mailbox();
    Object.assign(settings, { SMTP_PORT: await again.start() });
    await sendPendingEmail(db);
    await again.stop();
    expect(await status(w, 'QA')).toEqual(['failed', 'failed']);
    expect(again.received).toEqual([]);
  });

  it('DEMO-06 a demo never queues email, and BR-03 shows its times in Asia/Dhaka', async () => {
    const demo = await db.$transaction(tx => seedWorkspace(tx, true), { timeout: 20000 });
    Object.assign(settings, { EMAIL_ENABLED: true, SMTP_PORT: 1 });
    const w = { id: demo.project.id, orgId: demo.org.id, people: demo.actors } as unknown as Fixture;
    const req = await db.item.findFirstOrThrow({ where: { projectId: w.id, kind: 'requirements' } });
    await mention(w, req.id);
    expect(await db.notice.count({ where: { projectId: w.id } })).toBeGreaterThan(0);
    expect(await db.notice.count({ where: { projectId: w.id, emailStatus: { not: null } } })).toBe(0);
    const me = await new AuthController(db, undefined as never).me(as(demo.actors.QA));
    expect(me.organizations[0].projects).toEqual([expect.objectContaining({ id: w.id, timezone: 'Asia/Dhaka' })]);
  });
});

describe('Business rules', () => {
  it('BR-02 gives simultaneous records distinct keys and never reuses one', async () => {
    const w = await createProject(db, ['PM']);
    const made = await Promise.all(Array.from({ length: 8 }, (_, i) => create(w, 'PM', 'requirements', 'R' + i, { acceptance: 'x' })));
    expect(new Set(made.map(i => i.key)).size).toBe(8);
    await act(w, 'PM', made[0].id, 'archive', { notes: 'Dropped' });
    const next = await create(w, 'PM', 'requirements', 'Later', { acceptance: 'x' });
    expect(made.map(i => i.key)).not.toContain(next.key);
    expect(Number(next.key.split('-')[1])).toBeGreaterThan(Math.max(...made.map(i => Number(i.key.split('-')[1]))));
  });

  it('BR-09 / BR-13 a retest, a scoped link change or a lost deployment each withdraw a current authorization', async () => {
    const changes: [string, (j: Awaited<ReturnType<typeof journey>>) => Promise<unknown>][] = [
      ['retest', j => act(j.w, 'QA', j.slot.id, 'retest')],
      ['unlink', j => act(j.w, 'QA', j.test.id, 'unlink', { requirementId: j.req.id, notes: 'Wrong case' })],
      ['deployment', j => act(j.w, 'DEV', j.build.id, 'unavailable', { environmentId: j.env.id, notes: 'Down' })],
    ];
    for (const [name, change] of changes) {
      const j = await journey();
      await j.authorize();
      await change(j);
      expect([name, await j.invalidated()]).toEqual([name, ['Testing', null, ['Invalidated', 'Invalidated']]]);
      await refused(j.w, 'RM', j.release.id, 'deploy', { notes: 'x' }, /unavailable in this state/);
    }
  });
});
