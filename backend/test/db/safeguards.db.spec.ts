/**
 * Lane D — deadlines crossed with the application clock, the report size limit, and the readiness
 * check that keeps a failed or missing migration from receiving traffic.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { testDatabaseUrl } from './database';
import { as, createProject } from './project';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.LOG_REQUESTS = 'false';
process.env.REPORT_MAX_RECORDS = '100';

import { clock } from '../../src/common/clock';
import { Db } from '../../src/common/db';
import { unfinishedMigrations } from '../../src/common/migrations';
import { build } from '../../src/main';
import { InsightsController } from '../../src/modules/insights.controller';
import { suggest } from '../../src/modules/regression.controller';

let app: NestExpressApplication;
let db: Db;
beforeAll(async () => {
  app = await build();
  await app.init();
  db = app.get(Db);
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => app.close());
const later = (ms: number) => { const real = Date.now; jest.spyOn(clock, 'now').mockImplementation(() => real() + ms); };
const http = () => request(app.getHttpServer());

describe('NFR-13 deadlines follow the application clock', () => {
  it('ends a demo two hours after it began, without changing any stored date', async () => {
    const entry = await http().post('/api/v1/demo/sessions').set('origin', 'http://localhost:3000').send({ role: 'QA' });
    expect(entry.status).toBe(201);
    const cookie = (entry.headers['set-cookie'] as unknown as string[]).map(c => c.split(';')[0]).join('; ');
    const orgs = async () => (await http().get('/api/v1/me').set('cookie', cookie)).body.organizations.length;
    expect(await orgs()).toBe(1);
    later(119 * 60000);
    expect(await orgs()).toBe(1);
    later(121 * 60000);
    expect(await orgs()).toBe(0);
    later(8 * 86400000);
    expect((await http().get('/api/v1/me').set('cookie', cookie)).status).toBe(401);
  });

  it('counts defect age in whole days', async () => {
    const w = await createProject(db, ['QL']);
    await w.item('defects', 'BUG', 'Assigned', { severity: 'Major', priority: 'P1' });
    const age = async () => (await new InsightsController(db).aging(w.id, as(w.people.QL))).rows[0].ageDays;
    expect(await age()).toBe(0);
    later(3 * 86400000 + 1000);
    expect(await age()).toBe(3);
  });
});

describe('NFR-08 reports read a bounded number of records', () => {
  it('answers at the limit, refuses one more with advice, and still counts work that needs no list', async () => {
    const w = await createProject(db, ['QL', 'QA']);
    const cycle = await w.item('cycles', 'CYC', 'Active', { type: 'Regression' });
    const add = (n: number, offset: number) => db.item.createMany({ data: Array.from({ length: n }, (_, i) => ({ projectId: w.id, authorId: w.people.QL, kind: 'slots', key: 'S-' + (i + offset), title: 's', state: i % 2 ? 'Failed' : 'Passed', data: { cycleId: cycle.id, assigneeId: w.people.QA, mandatory: true, category: 'Regression' } })) });
    await add(100, 0);
    const insights = new InsightsController(db);
    const me = as(w.people.QL);
    expect((await insights.dashboard(w.id, me, {})).execution).toMatchObject({ total: 100, counts: { Passed: 50, Failed: 50 } });
    await add(1, 100);
    for (const read of [() => insights.dashboard(w.id, me, {}), () => insights.rtm(w.id, me), () => insights.cycle(w.id, cycle.id, me)])
      await expect(read()).rejects.toMatchObject({ status: 413, message: 'This report covers more than 100 test slots. Choose a release, cycle or shorter period.' });
    // A narrower question is answered, and exact totals come from the database.
    expect((await insights.dashboard(w.id, me, { to: '2020-01-01' })).execution.total).toBe(0);
    expect(await insights.workload(w.id, me)).toMatchObject([{ userId: w.people.QA, completedSlots: 101, openSlots: 0 }]);
    const trends = await insights.trends(w.id, me);
    expect(trends.cycles[0]).toMatchObject({ total: 101, counts: { Passed: 51, Failed: 50 } });
    expect(trends.regression.passRate).toMatchObject({ numerator: 51, denominator: 101 });
    await db.item.createMany({ data: Array.from({ length: 101 }, (_, i) => ({ projectId: w.id, authorId: w.people.QL, kind: 'requirements', key: 'R-' + i, title: 'r', state: 'Draft', data: {} })) });
    await expect(suggest(db, w.id)).rejects.toMatchObject({ status: 413 });
  });
});

describe('NFR-21 migrations and readiness', () => {
  it('is ready on the migrated database, and not while an expected migration is missing', async () => {
    expect((await http().get('/api/v1/health/ready')).body).toEqual({ status: 'ready' });
    expect(await unfinishedMigrations(db, ['209901010000_not_applied'])).toEqual(['209901010000_not_applied']);
  });

  it('a failed migration stops the rollout, blocks the next one and keeps the service not ready', async () => {
    const root = resolve(__dirname, '..', '..');
    const folder = mkdtempSync(join(tmpdir(), 'qg-migrations-'));
    const url = new URL(testDatabaseUrl());
    const name = `qg_failed_${Date.now()}_test`;
    url.pathname = '/' + name;
    const deploy = () => execFileSync(process.execPath, [join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', join(folder, 'schema.prisma')], { cwd: root, env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe' });
    const copy = new PrismaClient({ datasources: { db: { url: url.href } } });
    try {
      cpSync(join(root, 'prisma'), folder, { recursive: true });
      await db.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
      deploy();
      expect(await unfinishedMigrations(copy as unknown as Db)).toEqual([]);
      const broken = '209901010000_broken';
      mkdirSync(join(folder, 'migrations', broken));
      writeFileSync(join(folder, 'migrations', broken, 'migration.sql'), 'ALTER TABLE "NoSuchTable" ADD COLUMN x int;');
      expect(deploy).toThrow();
      expect(await unfinishedMigrations(copy as unknown as Db)).toEqual([broken]);
      // A second attempt is refused until a person resolves the failure.
      expect(deploy).toThrow(/P3009/);
      jest.spyOn(db, '$queryRaw').mockImplementation(((...args: [TemplateStringsArray]) => copy.$queryRaw(...args)) as never);
      const res = await http().get('/api/v1/health/ready');
      expect([res.status, res.body.message]).toEqual([503, 'Database migrations are incomplete.']);
    } finally {
      jest.restoreAllMocks();
      await copy.$disconnect();
      await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60000);
});
