/** Lane D — P1 requirements for organizations, projects, environments, builds and audit search (SRS FR-02-01, FR-03, FR-10, FR-18-04). */
import { randomUUID } from 'node:crypto';
import { harness } from './journey';
import { as, createProject, Fixture } from './project';
import { AdminController } from '../../src/modules/admin.controller';
import { AuthController } from '../../src/modules/auth.controller';
import { InsightsController } from '../../src/modules/insights.controller';
import { PlatformController } from '../../src/modules/platform.controller';
import { ProjectController } from '../../src/modules/project.controller';
import { ActorRequest } from '../../src/common/guard';
import { fields } from '../../src/modules/readiness';

const { db, flow, read, create, act, refused, approve, journey } = harness();
const admin = new AdminController(db);
const project = new ProjectController(db, flow);
const insights = new InsightsController(db);
const auth = new AuthController(db, undefined as never);
afterAll(() => db.$disconnect());

const makeOwner = (w: Fixture, role: string) => db.membership.update({ where: { orgId_userId: { orgId: w.orgId, userId: w.people[role] } }, data: { admin: true } });
const key = () => 'K' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
const move = (w: Fixture, role: string, state: string) => admin.projectState(w.orgId, as(w.people[role]), { projectId: w.id, state, reason: 'Planned' });

describe('Organizations', () => {
  it('FR-02-01 a platform administrator creates an organization once per slug and becomes its administrator', async () => {
    const user = await db.user.create({ data: { email: randomUUID() + '@qualitygate.test', name: 'Platform', platformAdmin: true } });
    const platform = { actor: { id: user.id, name: 'P', email: user.email, platformAdmin: true } } as unknown as ActorRequest;
    const slug = 'o' + randomUUID();
    const org = await admin.newOrg(platform, { name: 'New', slug });
    expect(await db.membership.findMany({ where: { orgId: org.id } })).toEqual([expect.objectContaining({ userId: user.id, admin: true, active: true })]);
    await expect(admin.newOrg(platform, { name: 'Again', slug })).rejects.toMatchObject({ code: 'P2002' });
    for (const bad of ['Upper', '1st', 'a b', 'a', '']) await expect(admin.newOrg(platform, { name: 'Bad', slug: bad })).rejects.toThrow();
    const w = await createProject(db, ['PM']);
    await expect(admin.newOrg(as(w.people.PM), { name: 'X', slug: slug + 'x' })).rejects.toThrow(/Forbidden/);
  });

  it('FR-02-01 a suspended organization cannot read or change data until it is restored', async () => {
    const w = await createProject(db, ['PM']);
    await makeOwner(w, 'PM');
    const req = await create(w, 'PM', 'requirements', 'Kept', { acceptance: 'x' });
    const user = await db.user.create({ data: { email: randomUUID() + '@qualitygate.test', name: 'Platform', platformAdmin: true } });
    const platform = { actor: { id: user.id, platformAdmin: true } } as unknown as ActorRequest;
    const status = (active: boolean) => new PlatformController(db).organizationStatus(w.orgId, platform, { active, reason: 'Contract' });
    await status(false);
    await expect(create(w, 'PM', 'requirements', 'Blocked', { acceptance: 'x' })).rejects.toThrow(/unavailable/);
    await expect(act(w, 'PM', req.id, 'submit')).rejects.toThrow(/unavailable/);
    await expect(project.list(w.id, 'requirements', {}, as(w.people.PM))).rejects.toThrow(/unavailable/);
    await expect(admin.project(w.orgId, { name: 'X', key: key() }, as(w.people.PM))).rejects.toThrow(/Not Found/);
    expect((await auth.me(as(w.people.PM))).organizations).toEqual([]);
    await status(true);
    expect((await act(w, 'PM', req.id, 'submit')).state).toBe('In Review');
  });
});

describe('Projects', () => {
  it('FR-03-01 an administrator creates a Draft project with a PM; keys are unique per tenant', async () => {
    const [w, other] = [await createProject(db, ['PM', 'QA']), await createProject(db, ['PM'])];
    await makeOwner(w, 'QA');
    await makeOwner(other, 'PM');
    const input = { name: 'Store', description: 'Web shop', platform: 'Web', key: key() };
    const made = await admin.project(w.orgId, { ...input, pmUserId: w.people.PM }, as(w.people.QA));
    expect(made).toMatchObject({ ...input, orgId: w.orgId, state: 'Draft' });
    expect(await db.grant.findMany({ where: { projectId: made.id }, select: { userId: true, role: true } })).toEqual([{ userId: w.people.PM, role: 'PM' }]);
    await expect(admin.project(w.orgId, input, as(w.people.QA))).rejects.toMatchObject({ code: 'P2002' });
    expect((await admin.project(other.orgId, input, as(other.people.PM))).key).toBe(input.key);
    // Being a PM of one project is not authority to create another.
    await expect(admin.project(w.orgId, { ...input, key: key() }, as(w.people.PM))).rejects.toThrow(/Not Found/);
    await expect(admin.project(w.orgId, { ...input, key: key(), pmUserId: other.people.PM }, as(w.people.QA))).rejects.toThrow(/active organization member/);
    for (const bad of ['lower', '1ABC', 'A', 'TOOLONGPROJECTKEY']) await expect(admin.project(w.orgId, { ...input, key: bad }, as(w.people.QA))).rejects.toThrow();
  });

  it('FR-03-03 module names are unique; an archived module is out of new work and keeps its links', async () => {
    const w = await createProject(db, ['PM', 'QA', 'DEV']);
    const [mod, build] = [await create(w, 'PM', 'modules', 'Checkout'), await create(w, 'DEV', 'builds', 'RC1')];
    await expect(create(w, 'PM', 'modules', 'CHECKOUT')).rejects.toThrow(/already exists/);
    await expect(create(w, 'QA', 'modules', 'Cart')).rejects.toThrow(/role/);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x', moduleId: mod.id });
    await refused(w, 'PM', mod.id, 'archive', {}, /reason/);
    await act(w, 'PM', mod.id, 'archive', { notes: 'Merged' });
    const uses: [string, 'requirements' | 'cases' | 'plans' | 'defects' | 'suites' | 'modules', object][] = [
      ['PM', 'requirements', { acceptance: 'x', moduleId: mod.id }], ['QA', 'cases', { steps: 's', expected: 'e', moduleId: mod.id }], ['PM', 'plans', { objective: 'x', modules: [mod.id] }],
      ['QA', 'defects', { notes: 'x', severity: 'Minor', priority: 'P2', buildId: build.id, moduleId: mod.id }], ['QA', 'suites', { moduleId: mod.id }], ['PM', 'modules', { dependsOn: [mod.id] }],
    ];
    for (const [role, kind, data] of uses) await expect(create(w, role, kind, 'New ' + kind, data)).rejects.toThrow(/Archived/);
    expect(fields(await read(req.id)).moduleId).toBe(mod.id);
    expect((await project.list(w.id, 'requirements', { moduleId: mod.id }, as(w.people.QA))).items.map(i => i.id)).toEqual([req.id]);
  });

  it('FR-03-04 / §6.3 allows only the listed project transitions, by an administrator or the project’s PM', async () => {
    const states = ['Active', 'On Hold', 'Completed', 'Archived'];
    const allowed: Record<string, string[]> = { Draft: ['Active', 'Archived'], Active: ['On Hold', 'Completed'], 'On Hold': ['Active', 'Completed'], Completed: ['Active', 'Archived'], Archived: [] };
    const w = await createProject(db, ['PM', 'QA']);
    const wrong: string[] = [];
    for (const [from, next] of Object.entries(allowed))
      for (const to of states) {
        await db.project.update({ where: { id: w.id }, data: { state: from } });
        const ok = await move(w, 'PM', to).then(() => true, () => false);
        if (ok !== next.includes(to)) wrong.push(`${from} → ${to}: ${ok}`);
      }
    expect(wrong).toEqual([]);
    await db.project.update({ where: { id: w.id }, data: { state: 'Active' } });
    await expect(move(w, 'QA', 'On Hold')).rejects.toThrow(/Forbidden/);
    await expect(admin.projectState(w.orgId, as(w.people.PM), { projectId: w.id, state: 'On Hold' })).rejects.toThrow(/reason/);
  });

  it('FR-03-04 / AT-04 On Hold and Archived projects stay readable and refuse new work; open work blocks archiving', async () => {
    const j = await journey();
    await move(j.w, 'PM', 'Completed');
    await expect(move(j.w, 'PM', 'Archived')).rejects.toThrow(/active cycles and releases/);
    await move(j.w, 'PM', 'Active');
    await act(j.w, 'QL', j.cycle.id, 'close', { notes: 'Done' });
    await move(j.w, 'PM', 'Completed');
    await expect(move(j.w, 'PM', 'Archived')).rejects.toThrow(/active cycles and releases/);
    await move(j.w, 'PM', 'Active');
    await act(j.w, 'PM', j.release.id, 'cancel', { notes: 'Dropped' });
    const readOnly = async () => {
      await expect(create(j.w, 'PM', 'requirements', 'New', { acceptance: 'x' })).rejects.toThrow(/read-only/);
      await expect(create(j.w, 'QA', 'comments', 'C', { targetId: j.req.id, notes: 'x' })).rejects.toThrow(/read-only/);
      await refused(j.w, 'PM', j.req.id, 'archive', { notes: 'x' }, /read-only/);
      expect((await project.detail(j.w.id, 'slots', j.slot.id, as(j.w.people.QA))).state).toBe('Passed');
    };
    await move(j.w, 'PM', 'On Hold');
    await readOnly();
    await move(j.w, 'PM', 'Completed');
    await move(j.w, 'PM', 'Archived');
    await readOnly();
  });

  it('FR-03-05 the overview counts only this project, and shows active members and the open release', async () => {
    const [j, other] = [await journey(), await journey()];
    const show = (who: string, w = j.w) => insights.overview(w.id, as(w.people[who]));
    const seen = await show('PM');
    expect(seen.counts).toMatchObject({ requirements: { Approved: 1 }, cases: { Approved: 1 }, slots: { Passed: 1 }, cycles: { Active: 1 }, releases: { Testing: 1 } });
    expect(seen.currentRelease).toMatchObject({ id: j.release.id });
    expect(seen.activity).toHaveLength(10);
    expect((await show('QA')).activity).toEqual([]);
    await expect(insights.overview(j.w.id, as(other.w.people.PM))).rejects.toThrow(/unavailable/);
    await makeOwner(j.w, 'PM');
    await admin.status(j.w.orgId, { userId: j.w.people.AE, active: false }, as(j.w.people.PM));
    expect((await show('PM')).members.map(m => m.id).sort()).toEqual(Object.entries(j.w.people).filter(([r]) => r !== 'AE').map(([, id]) => id).sort());
    const empty = await createProject(db, ['PM']);
    expect(await show('PM', empty)).toMatchObject({ counts: {}, currentRelease: null, activity: [] });
  });

  it('FR-03-06 an archived project leaves the default listing and stays open to its members', async () => {
    const w = await createProject(db, ['PM', 'QA']);
    const req = await create(w, 'PM', 'requirements', 'R', { acceptance: 'x' });
    const listed = async (query: object = {}) => (await auth.me(as(w.people.QA), query)).organizations.flatMap(o => o.projects.map(p => p.id));
    expect(await listed()).toEqual([w.id]);
    await move(w, 'PM', 'Completed');
    await move(w, 'PM', 'Archived');
    expect(await listed()).toEqual([]);
    expect(await listed({ archived: 'true' })).toEqual([w.id]);
    expect((await project.detail(w.id, 'requirements', req.id, as(w.people.QA))).title).toBe('R');
    await expect(db.project.delete({ where: { id: w.id } })).rejects.toThrow();
  });
});

describe('Environments and builds', () => {
  it('FR-10-01 environment names are unique per project, and only a safe HTTPS address is accepted', async () => {
    const [w, other] = [await createProject(db, ['PM']), await createProject(db, ['PM'])];
    const env = await create(w, 'PM', 'environments', 'Staging', { type: 'UAT', url: 'https://staging.example.test/app' });
    expect(env).toMatchObject({ state: 'Active', data: { type: 'UAT', url: 'https://staging.example.test/app' } });
    await expect(create(w, 'PM', 'environments', 'STAGING')).rejects.toThrow(/already exists/);
    expect((await create(other, 'PM', 'environments', 'Staging')).state).toBe('Active');
    for (const url of ['http://staging.example.test', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.test', 'staging', '//x.test', 'https://user:secret@staging.example.test'])
      await expect(create(w, 'PM', 'environments', 'Env ' + randomUUID(), { url })).rejects.toThrow();
    expect((await act(w, 'PM', env.id, 'deactivate')).state).toBe('Inactive');
  });

  it('FR-10-02 a build is registered once, and correcting its notes keeps its identity', async () => {
    const [w, other] = [await createProject(db, ['DEV', 'QA']), await createProject(db, ['DEV'])];
    const data = { reference: 'ci-42', commit: 'abc1234', branch: 'main', artifact: 'shop.zip', notes: 'First' };
    const build = await create(w, 'DEV', 'builds', '1.0.0-rc1', data);
    expect(build).toMatchObject({ authorId: w.people.DEV, state: 'Registered', data });
    for (const [title, extra] of [['1.0.0-RC1', {}], ['b', { reference: 'ci-42' }], ['c', { commit: 'abc1234' }]] as const) await expect(create(w, 'DEV', 'builds', title, extra)).rejects.toThrow(/already registered/);
    expect((await create(other, 'DEV', 'builds', '1.0.0-rc1', data)).key).toBe(build.key);
    await expect(create(w, 'DEV', 'builds', 'd', { commit: 'not-a-hash' })).rejects.toThrow();
    await refused(w, 'QA', build.id, 'correct', { notes: 'x' }, /role/);
    const after = await act(w, 'DEV', build.id, 'correct', { notes: 'Corrected' });
    expect(after).toMatchObject({ id: build.id, key: build.key, title: build.title, state: 'Registered', data: { ...data, notes: 'Corrected' } });
    await expect(act(w, 'DEV', build.id, 'revise', { data: { reference: 'other' } })).rejects.toThrow(/Unknown/);
  });
});

describe('Audit search', () => {
  it('FR-18-04 filters by action, target, actor and date with stable pages, and still names a removed member', async () => {
    const w = await createProject(db, ['PM', 'QA', 'QL', 'AU']);
    await makeOwner(w, 'PM');
    const test = await create(w, 'QA', 'cases', 'C', { steps: 's', expected: 'e' });
    await approve(w, 'QA', test.id);
    const at = new Date('2026-01-05T12:00:00Z');
    await db.event.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ projectId: w.id, actorId: w.people.PM, action: 'Seeded', target: 'OLD-' + (i % 3), createdAt: at })) });
    const search = async (q: object, who = 'AU') => {
      const headers: Record<string, string> = {};
      const items = await project.audit(w.id, as(w.people[who]), q, { setHeader: (k: string, v: string) => (headers[k] = v) } as never);
      return { items, total: Number(headers['x-total-count']) };
    };
    const pages = [await search({ action: 'seeded' }), await search({ action: 'seeded', page: 2 }), await search({ action: 'seeded', page: 3 })];
    expect(pages.map(p => [p.items.length, p.total])).toEqual([[50, 120], [50, 120], [20, 120]]);
    expect(new Set(pages.flatMap(p => p.items.map(e => e.id))).size).toBe(120);
    expect((await search({ target: 'old-1' })).total).toBe(40);
    expect((await search({ from: '2026-01-05', to: '2026-01-05' })).total).toBe(120);
    expect((await search({ to: '2026-01-04' })).total).toBe(0);
    expect((await search({ target: test.key, action: 'approve' })).items).toEqual([expect.objectContaining({ actorId: w.people.QL, reason: 'Reviewed' })]);
    await admin.status(w.orgId, { userId: w.people.QA, active: false }, as(w.people.PM));
    expect((await search({ actorId: w.people.QA, action: 'submit' })).items).toEqual([expect.objectContaining({ target: test.key, actor: { name: 'QA fixture' } })]);
    const other = await createProject(db, ['AU']);
    expect(await db.event.count({ where: { projectId: other.id } })).toBe(0);
    await expect(project.audit(w.id, as(other.people.AU), {}, {} as never)).rejects.toThrow(/unavailable/);
    await expect(search({ from: 'yesterday' })).rejects.toThrow();
  });
});
