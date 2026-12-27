/**
 * Lane D — database-bound checks of the backend services added for the remaining SRS
 * modules: scoped integration tokens and CI ingestion (FR-15-01/06, FR-10-07),
 * regression suggestion traversal (FR-14-01/05/06) and case import (FR-06-09).
 * Controllers are called directly against the disposable qualitygate_test database.
 */
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Item } from '@prisma/client';
import { testDatabaseUrl } from './database';
import { as, createProject } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.ATTACHMENTS_ENABLED = 'true';
process.env.ATTACHMENTS_DIR = join(tmpdir(), 'qg-attachments-' + randomUUID());

import { Db } from '../../src/common/db';
import { AttachmentsController } from '../../src/modules/attachments.controller';
import { ImportsController } from '../../src/modules/imports.controller';
import { IntegrationsController } from '../../src/modules/integrations.controller';
import { suggest } from '../../src/modules/regression.controller';
import { WorkflowService } from '../../src/modules/workflow.service';

let db: Db;
let flow: WorkflowService;
beforeAll(() => {
  db = new Db();
  flow = new WorkflowService(db);
});
afterAll(async () => {
  await db.$disconnect();
  await rm(process.env.ATTACHMENTS_DIR!, { recursive: true, force: true });
});

const project = (roles: string[]) => createProject(db, roles);
const junit = (outcome: 'pass' | 'fail') =>
  `<testsuite name="s"><testcase classname="login" name="works">${outcome === 'fail' ? '<failure message="boom"/>' : ''}</testcase></testsuite>`;

describe('FR-15-06 integration tokens', () => {
  it('shows the value once, stores only a hash, ingests idempotently, and fails once revoked', async () => {
    const w = await project(['AE', 'QL']);
    const api = new IntegrationsController(db, flow);
    const created = await api.create(w.id, { name: 'CI', scopes: ['runs'] }, as(w.people.AE));
    expect(created.token).toMatch(/^qgt_[0-9a-f]{64}$/);
    const stored = await db.integrationToken.findUniqueOrThrow({ where: { id: created.id } });
    expect(JSON.stringify(stored)).not.toContain(created.token);
    expect((await api.list(w.id, as(w.people.AE)))[0]).not.toHaveProperty('hash');

    const body = { externalId: 'run-1', report: { format: 'junit', content: junit('pass') } };
    const first = (await api.runs('Bearer ' + created.token, 'k1', body)) as Item;
    const again = (await api.runs('Bearer ' + created.token, 'k1', body)) as Item;
    expect(again.id).toBe(first.id);
    expect(first.state).toBe('Unmatched'); // no candidate given → never evidence
    expect(await db.item.count({ where: { projectId: w.id, kind: 'automation' } })).toBe(1);
    // Same run identity with different contents is refused, not overwritten.
    await expect(api.runs('Bearer ' + created.token, 'k2', { ...body, report: { format: 'junit', content: junit('fail') } })).rejects.toThrow(/different contents/);

    await expect(api.builds('Bearer ' + created.token, undefined, { title: 'RC', reference: 'r1' })).rejects.toThrow(/not allowed/);
    await api.revoke(w.id, created.id, { reason: 'Rotated' }, as(w.people.QL));
    await expect(api.runs('Bearer ' + created.token, 'k3', body)).rejects.toThrow(/valid integration token/);
    await expect(api.runs('Bearer qgt_' + '0'.repeat(64), 'k4', body)).rejects.toThrow(/valid integration token/);
    const history = await api.history(w.id, as(w.people.QL));
    expect(history.map(h => h.action)).toEqual(expect.arrayContaining(['integration-run', 'integration-run-rejected']));
  });

  it('refuses a scope the creator does not hold, and expired tokens', async () => {
    const w = await project(['QA', 'DEV']);
    const api = new IntegrationsController(db, flow);
    await expect(api.create(w.id, { name: 'CI', scopes: ['deployments'] }, as(w.people.DEV))).rejects.toThrow();
    const t = await api.create(w.id, { name: 'Builds', scopes: ['builds'] }, as(w.people.DEV));
    const built = (await api.builds('Bearer ' + t.token, undefined, { title: 'RC1', reference: 'ref-1', commit: 'abcdef1' })) as { build: { id: string }; replayed: boolean };
    const replay = (await api.builds('Bearer ' + t.token, undefined, { title: 'RC1', reference: 'ref-1', commit: 'abcdef1' })) as typeof built;
    expect([replay.build.id, replay.replayed]).toEqual([built.build.id, true]);
    await expect(api.builds('Bearer ' + t.token, undefined, { title: 'RC1-x', reference: 'ref-1' })).rejects.toThrow(/different metadata/);
    await db.integrationToken.update({ where: { id: t.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(api.builds('Bearer ' + t.token, undefined, { title: 'RC2', reference: 'ref-2' })).rejects.toThrow(/valid integration token/);
  });
});

describe('FR-14 regression suggestions', () => {
  it('explains revised-requirement, dependency and module reasons; cycles terminate; unrelated cases are not suggested', async () => {
    const w = await project(['QL']);
    const mod = await w.item('modules', 'MOD', 'Active');
    const a = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x', moduleId: mod.id }, 2);
    const b = await w.item('requirements', 'REQ', 'Approved', { acceptance: 'x', dependsOn: [a.id] });
    // Cycle: a depends on b while b depends on a.
    await db.item.update({ where: { id: a.id }, data: { data: { acceptance: 'x', moduleId: mod.id, dependsOn: [b.id] } } });
    const direct = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x', priority: 'P1' });
    const viaDependency = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x', priority: 'P0' });
    const sameModule = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x', moduleId: mod.id, priority: 'P3' });
    const unrelated = await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x', priority: 'P0' });
    await db.link.create({ data: { projectId: w.id, sourceId: direct.id, targetId: a.id, sourceRevision: 1, targetRevision: 1 } });
    await db.link.create({ data: { projectId: w.id, sourceId: viaDependency.id, targetId: b.id, sourceRevision: 1, targetRevision: 1 } });

    const first = await suggest(db, w.id);
    const byId = new Map(first.suggestions.map(s => [s.caseId, s]));
    expect(byId.get(direct.id)?.reasons.map(r => r.type)).toEqual(['requirement-revised']);
    expect(byId.get(viaDependency.id)?.reasons[0]).toMatchObject({ type: 'dependency', depth: 1 });
    expect(byId.get(sameModule.id)?.reasons.map(r => r.type)).toEqual(['module']);
    expect(byId.has(unrelated.id)).toBe(false);
    expect(new Set(first.suggestions.map(s => s.caseId)).size).toBe(first.suggestions.length);
    // Deterministic: P1×6=24 (direct), P0×3/2=12 (dependency), P3×1=1 (module).
    expect(first.suggestions.map(s => [s.key, s.score])).toEqual([
      [direct.key, 24],
      [viaDependency.key, 12],
      [sameModule.key, 1],
    ]);
    expect((await suggest(db, w.id)).suggestions).toEqual(first.suggestions);
  });
});

describe('FR-06-09 case import', () => {
  const csv = (rows: string[][]) => rows.map(r => r.map(c => '"' + c.replace(/"/g, '""') + '"').join(',')).join('\r\n');
  it('previews without writing, refuses invalid files, and applies duplicate handling explicitly', async () => {
    const w = await project(['QA']);
    await w.item('cases', 'TC', 'Approved', { steps: 'x', expected: 'x' }, 1, 'Existing case');
    const api = new ImportsController(db, flow);
    const content = csv([
      ['Title', 'Steps', 'Expected', 'Priority'],
      ['New case', 'Do it', 'Done', 'P1'],
      ['existing  CASE', 'Do it', 'Done', 'P2'],
      ['New case', 'Again', 'Done', 'P2'],
    ]);
    const preview = await api.preview(w.id, { format: 'csv', content }, as(w.people.QA));
    expect([preview.valid, preview.duplicates, preview.invalid, preview.willCreate]).toEqual([1, 2, 0, 1]);
    expect(await db.item.count({ where: { projectId: w.id, kind: 'cases' } })).toBe(1);

    const bad = csv([
      ['Title', 'Steps', 'Expected', 'Priority'],
      ['Fine', 'x', 'y', 'P1'],
      ['Broken', 'x', 'y', 'P9'],
    ]);
    await expect(api.commit(w.id, { format: 'csv', content: bad }, as(w.people.QA), 'bad-1')).rejects.toThrow(/invalid row/);
    expect(await db.item.count({ where: { projectId: w.id, kind: 'cases' } })).toBe(1);

    const created = (await api.commit(w.id, { format: 'csv', content, duplicates: 'create' }, as(w.people.QA), 'ok-1')) as { created: unknown[] };
    expect(created.created).toHaveLength(3);
    const replay = (await api.commit(w.id, { format: 'csv', content, duplicates: 'create' }, as(w.people.QA), 'ok-1')) as { created: unknown[] };
    expect(replay.created).toHaveLength(3);
    expect(await db.item.count({ where: { projectId: w.id, kind: 'cases' } })).toBe(4);
    await expect(api.preview(w.id, { format: 'csv', content: csv([['Title', 'Shell'], ['x', 'y']]) }, as(w.people.QA))).rejects.toThrow(/Unknown column/);
  });
});

describe('FR-04-08 / FR-07-07 attachments', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  it('accepts content matching its type, serves it with nosniff, refuses spoofed types and outsiders, and removes softly', async () => {
    const w = await project(['QA', 'PM']);
    const other = await project(['QA']);
    const defect = await w.item('defects', 'BUG', 'New', { severity: 'Major', priority: 'P1', notes: 'x' });
    const api = new AttachmentsController(db);
    const saved = await api.upload(w.id, 'defects', defect.id, { name: '../../shot.png', content: png.toString('base64') }, as(w.people.QA));
    expect(saved.name).not.toContain('/');
    await expect(api.upload(w.id, 'defects', defect.id, { name: 'fake.png', content: Buffer.from('<script>').toString('base64') }, as(w.people.QA))).rejects.toThrow(/content must match/);
    await expect(api.upload(w.id, 'defects', defect.id, { name: 'run.exe', content: png.toString('base64') }, as(w.people.QA))).rejects.toThrow(/Only PNG/);
    const headers: Record<string, string> = {};
    let body: Buffer = Buffer.alloc(0);
    const res = { setHeader: (k: string, v: string) => (headers[k] = v), send: (b: Buffer) => (body = b) } as never;
    await api.download(w.id, saved.id, as(w.people.PM), res);
    expect(body.equals(png)).toBe(true);
    expect(headers['x-content-type-options']).toBe('nosniff');
    await expect(api.download(other.id, saved.id, as(other.people.QA), res)).rejects.toThrow();
    await expect(api.download(w.id, saved.id, as(other.people.QA), res)).rejects.toThrow(/unavailable/);
    await api.remove(w.id, saved.id, { reason: 'Wrong file' }, as(w.people.QA));
    expect(await api.list(w.id, 'defects', defect.id, as(w.people.PM))).toHaveLength(0);
    expect(await db.event.count({ where: { projectId: w.id, action: { in: ['attach', 'detach'] } } })).toBe(2);
  });
});
