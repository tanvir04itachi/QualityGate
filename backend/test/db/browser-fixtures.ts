/** Setup only. Playwright uses the UI for its actions and assertions. */
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { prepareTestDatabase } from './database';
import { harness, roles } from './journey';
import { createProject } from './project';
import { seedWorkspace } from '../../src/modules/workspaces/seed';
import { Workspace, many } from './workspace';

const workflows = ['eligible', 'separation', 'deployment', 'draft', 'invalid', 'reject', 'freeze', 'notices', 'revoked', 'results', 'trace', 'regression', 'audit', 'availability', 'signed-result', 'signed-defect', 'signoff', 'blank', 'lifecycle', 'transitions', 'filters', 'refresh', 'switcher', 'keyboard'];

async function main() {
  const password = process.env.QG_QA_PASSWORD;
  const manifest = process.env.QG_BROWSER_FIXTURES;
  if (!password || !manifest || !process.env.TEST_DATABASE_URL) throw new Error('Use the isolated browser fixture runner.');
  const selected = process.env.QG_FIXTURE_SET?.split(',') ?? ['tenants', 'gates', ...workflows];
  if (selected.some(name => !['base', 'tenants', 'gates', ...workflows].includes(name))) throw new Error('Unknown workbook fixture selection.');
  await prepareTestDatabase();
  const { db, journey, act, alsoGrant, create, approve } = harness();
  try {
    const passwordHash = await hash(password);
    const seeded = await db.$transaction(tx => seedWorkspace(tx, false, passwordHash));
    await db.item.create({ data: {
      projectId: seeded.project.id, authorId: seeded.actors.PM, kind: 'modules',
      key: 'MOD-SMOKE', title: 'Checkout module fixture', state: 'Active', data: {},
    } });
    await db.project.create({ data: {
      orgId: seeded.org.id, key: 'EMPTY', name: 'Stakeholder fixture', state: 'Active',
      grants: { create: ['QA', 'PM', 'ST'].map(role => ({ userId: seeded.actors[role], role: 'ST' })) },
    } });
    const scenarios: Record<string, { users: Record<string, string> }> = {};
    for (const tenant of selected.includes('tenants') ? ['Atlas', 'Boreal'] : []) {
      const j = await journey(tenant);
      await db.organization.update({ where: { id: j.w.orgId }, data: { name: tenant + ' organization' } });
      await db.project.update({ where: { id: j.w.id }, data: { name: tenant + ' project' } });
      const defect = await create(j.w, 'QA', 'defects', tenant + ' defect', {
        notes: tenant + ' private reproduction notes', severity: 'Minor', priority: 'P3',
        buildId: j.build.id, slotId: j.slot.id, requirementId: j.req.id,
      });
      await act(j.w, 'PM', defect.id, 'triage');
      await act(j.w, 'PM', defect.id, 'assign', { assigneeId: j.w.people.DEV });
      await create(j.w, 'AE', 'automation', tenant + ' run', {
        provider: 'workbook', externalId: tenant + '-run', suite: 'checkout',
        buildId: j.build.id, environmentId: j.env.id,
        results: [{ name: tenant + ' imported result', outcome: 'Passed', observation: tenant + ' runner notes' }],
      });
      await act(j.w, 'QL', j.release.id, 'evaluate');
      const users: Record<string, string> = {};
      for (const [role, id] of Object.entries(j.w.people)) {
        const { email } = await db.user.update({ where: { id }, data: { passwordHash, name: tenant + ' ' + role }, select: { email: true } });
        users[role] = email;
      }
      scenarios['tenant/' + tenant] = { users };
    }
    for (const scenario of selected.includes('gates') ? ['all-pass', 'PG-01', 'PG-02', 'PG-03', 'PG-04', 'mixed', 'empty', 'high-1', 'high-2', 'high-3'] : []) {
      const w = await Workspace.create(db);
      const requirement = await w.requirement();
      const test = await w.testCase();
      await w.link(test, requirement);
      const slots = ['PG-02', 'empty'].includes(scenario) ? [] : await w.slots(
        scenario === 'mixed' ? many([94, { state: 'Passed' }], [2, { state: 'Failed' }], [1, { state: 'Blocked' }], [1, { state: 'Not Run' }], [2, { state: 'Skipped', skipApproved: true }]) :
        scenario === 'PG-03' ? many([20, { state: 'Passed' }], [1, { state: 'Failed', mandatory: true }]) :
        many([5, { state: 'Passed', mandatory: true }]), test);
      await w.release([requirement], slots);
      if (scenario === 'PG-01') await db.item.update({ where: { id: w.build.id }, data: { state: 'Registered', data: {} } });
      if (scenario === 'PG-04') await w.defect('New', 'Critical', 'P3');
      if (scenario.startsWith('high-')) {
        for (let i = 0; i < Number(scenario.slice(-1)); i++) await w.defect('New', 'Major', 'P1');
      }
      const { email } = await db.user.update({ where: { id: w.actorId }, data: { passwordHash }, select: { email: true } });
      await db.grant.create({ data: { projectId: w.projectId, userId: w.actorId, role: 'QL' } });
      scenarios['gates/' + scenario] = { users: { QL: email } };
    }
    for (const browser of ['chromium', 'firefox', 'webkit']) {
      for (const scenario of workflows.filter(name => selected.includes(name))) {
        // The full journey starts with members only; everything else is entered on the screens.
        const j = scenario === 'blank' ? ({ w: await createProject(db, roles) } as Awaited<ReturnType<typeof journey>>) : await journey();
        if (scenario === 'separation') {
          await alsoGrant(j.w, 'QL', 'RM');
          await act(j.w, 'QL', j.release.id, 'evaluate');
          await act(j.w, 'QL', j.release.id, 'review');
        }
        if (['reject', 'deployment', 'signoff'].includes(scenario)) {
          await act(j.w, 'QL', j.release.id, 'evaluate');
          await act(j.w, 'QL', j.release.id, 'review');
          if (scenario === 'deployment') await act(j.w, 'QL', j.release.id, 'signoff');
        }
        if (scenario === 'draft') {
          await create(j.w, 'PM', 'releases', 'Future draft', { version: '2.0' });
          const cancelled = await create(j.w, 'PM', 'releases', 'Cancelled draft', { version: '2.1' });
          await act(j.w, 'RM', cancelled.id, 'cancel', { notes: 'Cancelled fixture' });
        }
        if (scenario === 'freeze') {
          const release = await create(j.w, 'PM', 'releases', 'Baseline draft', { version: '2.0' });
          await act(j.w, 'PM', release.id, 'develop');
        }
        if (scenario === 'notices') {
          await db.notice.deleteMany({ where: { userId: j.w.people.QA, projectId: j.w.id } });
          await db.notice.createMany({ data: Array.from({ length: 52 }, (_, i) => ({
            userId: j.w.people.QA, projectId: j.w.id, text: 'Workbook notice ' + (i + 1),
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
          })) });
        }
        if (scenario === 'revoked') {
          await j.authorize();
          await db.membership.update({ where: { orgId_userId: { orgId: j.w.orgId, userId: j.w.people.PM } }, data: { admin: true } });
        }
        if (['availability', 'signed-result', 'signed-defect'].includes(scenario)) await j.authorize();
        if (scenario === 'results') {
          const datasets = ['Passed', 'Failed', 'Blocked', 'Skipped'];
          const cycle = await create(j.w, 'QL', 'cycles', 'Workbook outcomes', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
          for (const dataset of datasets) {
            await create(j.w, 'QL', 'slots', 'Scenario for ' + dataset, {
              caseId: j.test.id, cycleId: cycle.id, assigneeId: j.w.people.QA,
              category: 'Functional', mandatory: dataset !== 'Skipped', dataset,
            });
          }
          await act(j.w, 'QL', cycle.id, 'start');
        }
        if (scenario === 'trace') {
          const uncovered = await create(j.w, 'PM', 'requirements', 'Uncovered requirement', { acceptance: 'No linked case in this fixture' });
          await approve(j.w, 'PM', uncovered.id);
          await create(j.w, 'QA', 'defects', 'Linked evidence defect', { severity: 'Minor', priority: 'P3', notes: 'For trace verification', buildId: j.build.id, slotId: j.slot.id, requirementId: j.req.id });
        }
        if (scenario === 'regression') {
          await create(j.w, 'QA', 'cases', 'Unrelated case', { steps: 'Open a different feature', expected: 'Other feature responds' });
        }
        if (scenario === 'audit') {
          await j.authorize();
          await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Fictional deployment verified' });
          const auditor = await db.user.create({ data: {
            name: 'Auditor fixture', email: `browser-au-${randomUUID()}@qualitygate.test`, passwordHash,
            memberships: { create: { orgId: j.w.orgId } },
            grants: { create: { projectId: j.w.id, role: 'AU' } },
          } });
          j.w.people.AU = auditor.id;
        }
        if (scenario === 'transitions') {
          // One defect parked in each state, so every role's visible actions can be read without changing it.
          const states = ['New', 'Triaged', 'Assigned', 'In Progress', 'Fixed', 'Ready for Retest', 'Verified', 'Closed', 'Reopened', 'Deferred', 'Rejected', 'Duplicate'];
          for (const state of states) {
            const defect = await create(j.w, 'QA', 'defects', 'Defect in ' + state, { notes: 'State fixture', severity: 'Minor', priority: 'P3', buildId: j.build.id });
            const data = { ...(defect.data as Record<string, string>), assigneeId: j.w.people.DEV, fixerId: j.w.people.DEV };
            await db.item.update({ where: { id: defect.id }, data: { state, data } });
          }
        }
        if (scenario === 'filters') {
          const second = await create(j.w, 'DEV', 'builds', 'RC2');
          await act(j.w, 'DEV', second.id, 'deploy', { environmentId: j.env.id });
          await j.extraSlot({}, second.id);
          await create(j.w, 'PM', 'environments', 'Unused');
          await create(j.w, 'QA', 'defects', 'Receipt shows markup', { severity: 'Minor', priority: 'P3', notes: 'Comment fixture', buildId: j.build.id });
        }
        if (scenario === 'switcher') {
          const other = await journey('Second');
          await db.organization.update({ where: { id: j.w.orgId }, data: { name: 'First organization' } });
          await db.organization.update({ where: { id: other.w.orgId }, data: { name: 'Second organization' } });
          await db.user.update({ where: { id: j.w.people.QA }, data: { name: 'Shared tester' } });
          await db.membership.create({ data: { orgId: other.w.orgId, userId: j.w.people.QA } });
          await db.membership.create({ data: { orgId: other.w.orgId, userId: j.w.people.PM, admin: true } });
          await db.grant.create({ data: { projectId: other.w.id, userId: j.w.people.QA, role: 'QA' } });
        }
        if (scenario === 'invalid') {
          await create(j.w, 'DEV', 'builds', 'Undeployed RC2');
          const release = await create(j.w, 'PM', 'releases', 'Invalid baseline', { version: '3.0' });
          await act(j.w, 'PM', release.id, 'develop');
        }
        const users: Record<string, string> = {};
        for (const [role, id] of Object.entries(j.w.people)) {
          const { email } = await db.user.update({ where: { id }, data: { passwordHash }, select: { email: true } });
          users[role] = email;
        }
        scenarios[browser + '/' + scenario] = { users };
      }
    }
    await writeFile(manifest, JSON.stringify(scenarios), { flag: 'wx' });
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Could not prepare isolated browser fixtures:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
