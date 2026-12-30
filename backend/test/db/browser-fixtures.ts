/** Setup only. Playwright uses the UI for its actions and assertions. */
import { writeFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { prepareTestDatabase } from './database';
import { harness, roles } from './journey';
import { createProject } from './project';
import { seedWorkspace } from '../../src/modules/workspaces/seed';
import { SlotSpec, Workspace, many } from './workspace';

const workflows = ['eligible', 'separation', 'deployment', 'draft', 'invalid', 'reject', 'freeze', 'notices', 'revoked', 'results', 'trace', 'regression', 'audit', 'availability', 'signed-result', 'signed-defect', 'signoff', 'blank', 'lifecycle', 'transitions', 'filters', 'refresh', 'switcher', 'keyboard', 'history'];
/** Empty projects for one test each: a member per role, two administrators, a second tester and somebody from another organization. */
const teams = ['invite', 'recovery', 'sessions', 'password', 'profile', 'security', 'suspend', 'tenant', 'grants', 'admins', 'templates', 'projects', 'modules'].map(name => 'team-' + name);
/** A release in Testing with one passed slot, for one test each, with a second tester, lead and developer. */
const runs = ['attempts', 'assign', 'race', 'close', 'reopen', 'skips', 'signed', 'correct', 'replay', 'testers', 'files', 'flow', 'dispose', 'critical', 'retest', 'report', 'exposure'].map(name => 'run-' + name)
  .concat(['req', 'links', 'plan', 'case', 'repo', 'fields'].map(name => 'design-' + name))
  .concat(['trace', 'build', 'change', 'life', 'deploy', 'confirm', 'retire-build', 'retire-env'].map(name => 'rel-' + name))
  .concat(['policy', 'rules', 'eval', 'snap'].map(name => 'gate-' + name))
  .concat(['req', 'case', 'unlink', 'scope', 'attempt', 'critical', 'policy', 'place', 'severity', 'priority', 'reopen', 'comment', 'mixed', 'lent', 'race', 'swap', 'panel'].map(name => 'apr-' + name))
  .concat(['reg-flow', 'reg-rank', 'auto-map', 'auto-signed', 'auto-token', 'auto-flaky', 'rep-read', 'rep-public', 'ntf-events', 'ntf-talk', 'aud-read', 'rel-callback', 'run-twice', 'scr-main', 'rep-outage', 'aud-kinds', 'reg-module', 'rep-long']);
/** These start with a current authorization. */
const authorized = ['run-signed', 'run-reopen', 'run-exposure', 'design-req', 'design-links', 'rel-change', 'rel-deploy', 'rel-retire-build', 'rel-retire-env', 'gate-policy', 'gate-snap', 'rep-read', 'rep-public', 'rep-outage', 'aud-read', 'rel-callback']
  .concat(['req', 'case', 'unlink', 'scope', 'attempt', 'critical', 'policy', 'place', 'severity', 'priority', 'reopen', 'comment', 'swap', 'panel'].map(name => 'apr-' + name));
workflows.push(...teams, ...runs, 'scr-empty');

async function main() {
  const password = process.env.QG_QA_PASSWORD;
  const manifest = process.env.QG_BROWSER_FIXTURES;
  if (!password || !manifest || !process.env.TEST_DATABASE_URL) throw new Error('Use the isolated browser fixture runner.');
  const selected = process.env.QG_FIXTURE_SET?.split(',') ?? ['tenants', 'gates', ...workflows];
  if (selected.some(name => !['base', 'clean', 'tenants', 'gates', ...workflows].includes(name))) throw new Error('Unknown workbook fixture selection.');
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
    const scenarios: Record<string, { users: Record<string, string>; tokens?: Record<string, string> }> = {};
    /** One more person in a fixture organization, with a project role or as an administrator. */
    async function join(w: { id: string; orgId: string; people: Record<string, string> }, key: string, access: { role?: string; admin?: boolean }) {
      const user = await db.user.create({ data: {
        name: key + ' fixture', email: `${key.toLowerCase()}-${randomUUID()}@qualitygate.test`,
        memberships: { create: { orgId: w.orgId, admin: access.admin ?? false } },
        ...(access.role ? { grants: { create: { projectId: w.id, role: access.role } } } : {}),
      } });
      w.people[key] = user.id;
    }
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
      const repaired = await create(j.w, 'QA', 'defects', tenant + ' repaired', { notes: 'Suggests its case', severity: 'Minor', priority: 'P3', buildId: j.build.id, slotId: j.slot.id });
      await db.item.update({ where: { id: repaired.id }, data: { state: 'Fixed' } });
      await join(j.w, 'AU', { role: 'AU' });
      const users: Record<string, string> = {};
      for (const [role, id] of Object.entries(j.w.people)) {
        const { email } = await db.user.update({ where: { id }, data: { passwordHash, name: tenant + ' ' + role }, select: { email: true } });
        users[role] = email;
      }
      scenarios['tenant/' + tenant] = { users };
    }
    for (const scenario of selected.includes('gates') ? ['all-pass', 'PG-01', 'PG-02', 'PG-03', 'PG-04', 'mixed', 'empty', 'all-skipped', 'high-1', 'high-2', 'high-3'] : []) {
      const w = await Workspace.create(db);
      const requirement = await w.requirement();
      const test = await w.testCase();
      await w.link(test, requirement);
      const slots = ['PG-02', 'empty'].includes(scenario) ? [] : await w.slots(
        scenario === 'mixed' ? many([94, { state: 'Passed' }], [2, { state: 'Failed' }], [1, { state: 'Blocked' }], [1, { state: 'Not Run' }], [2, { state: 'Skipped', skipApproved: true }]) :
        scenario === 'all-skipped' ? many([3, { state: 'Skipped', skipApproved: true }]) :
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
    if (selected.includes('gates')) {
      // Counts that sit just below, on and just above a limit.
      const passed = (total: number, count: number, category: SlotSpec['category'] = 'Functional'): [number, SlotSpec][] => [[count, { state: 'Passed', category }], [total - count, { state: 'Failed', category }]];
      const counted: Record<string, { slots: [number, SlotSpec][]; designed?: number; requirements?: number; rules?: Record<string, number> }> = {
        'rate-9499': { slots: passed(10000, 9499) }, 'rate-9500': { slots: passed(10000, 9500) }, 'rate-9501': { slots: passed(10000, 9501) }, 'rate-1899': { slots: passed(1999, 1899) },
        'design-99': { slots: passed(5, 5), requirements: 100, designed: 99 }, 'design-100': { slots: passed(5, 5), requirements: 100, designed: 100 },
        // The totals pass in both. Only the categories differ, and an automated result that was never accepted is Not Run.
        'groups-below': { slots: [...passed(100, 99, 'Smoke'), ...passed(100, 97, 'Regression'), [94, { state: 'Passed', category: 'Automation' }], [6, { state: 'Not Run', category: 'Automation' }], ...passed(700, 700)], rules: { smoke: 100, regression: 98, automation: 95, completion: 90 } },
        'groups-on': { slots: [...passed(100, 100, 'Smoke'), ...passed(100, 98, 'Regression'), ...passed(100, 95, 'Automation')], rules: { smoke: 100, regression: 98, automation: 95 } },
      };
      for (const [name, { slots, requirements = 1, designed = requirements, rules = {} }] of Object.entries(counted)) {
        const w = await Workspace.create(db, { passRate: 95, completion: 100, design: 100, high: 2, ...rules });
        const test = await w.testCase();
        const scope = [];
        for (let n = 0; n < requirements; n++) {
          scope.push(await w.requirement());
          if (n < designed) await w.link(test, scope[n]);
        }
        await w.release(scope, await w.slots(many(...slots), test));
        const { email } = await db.user.update({ where: { id: w.actorId }, data: { passwordHash }, select: { email: true } });
        await db.grant.create({ data: { projectId: w.projectId, userId: w.actorId, role: 'QL' } });
        scenarios['gates/' + name] = { users: { QL: email } };
      }
      // One requirement per trace result, with the outcomes that decide it.
      const w = await Workspace.create(db);
      const requirements = [], slots: string[] = [];
      for (const [title, ...states] of [['Traced pass', 'Passed'], ['Traced second pass', 'Passed', 'Passed'], ['Traced failure', 'Failed', 'Blocked', 'Passed'], ['Traced block', 'Blocked', 'Not Run'], ['Traced untested', 'Not Run'], ['Traced incomplete', 'Passed', 'Not Run'], ['Traced uncovered'], ['Traced stale', 'Failed']] as [string, ...SlotSpec['state'][]][]) {
        const requirement = await w.requirement();
        await db.item.update({ where: { id: requirement.id }, data: { title } });
        for (const state of states) {
          const test = await w.testCase();
          await w.link(test, requirement);
          slots.push(...await w.slots([{ state, mandatory: true }], test));
          if (title === 'Traced stale') await db.item.update({ where: { id: test.id }, data: { revision: 2 } });
        }
        requirements.push(requirement);
      }
      await w.release(requirements, slots);
      const { email } = await db.user.update({ where: { id: w.actorId }, data: { passwordHash }, select: { email: true } });
      await db.grant.create({ data: { projectId: w.projectId, userId: w.actorId, role: 'QL' } });
      scenarios['gates/trace'] = { users: { QL: email } };
    }
    for (const browser of ['chromium', 'firefox', 'webkit']) {
      for (const scenario of workflows.filter(name => selected.includes(name))) {
        // The full journey starts with members only; everything else is entered on the screens.
        const j = ['blank', 'scr-empty', ...teams].includes(scenario) ? ({ w: await createProject(db, roles) } as Awaited<ReturnType<typeof journey>>) : await journey();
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
        if (scenario === 'scr-empty') { await join(j.w, 'AU', { role: 'AU' }); await join(j.w, 'OA', { admin: true }); }
        const tokens: Record<string, string> = {};
        if (scenario === 'history') await join(j.w, 'OA', { admin: true });
        if (runs.includes(scenario)) {
          await join(j.w, 'QA2', { role: 'QA' });
          await join(j.w, 'QL2', { role: 'QL' });
          await join(j.w, 'DEV2', { role: 'DEV' });
          for (const role of ['ST', 'AU']) await join(j.w, role, { role });
          if (scenario === 'apr-mixed') {
            await alsoGrant(j.w, 'DEV', 'QL', 'RM');
            await alsoGrant(j.w, 'QL', 'RM');
          }
          if (scenario === 'apr-lent') await db.item.create({ data: {
            projectId: j.w.id, authorId: j.w.people.QL, kind: 'delegations', key: 'DLG-EXPIRED', title: 'Last month', state: 'Active',
            data: { role: 'QL', delegateId: j.w.people.QA2, expiresAt: '2026-01-31T00:00:00.000Z', notes: 'Expired fixture' },
          } });
          if (scenario === 'reg-flow') {
            for (const [title, mandatory] of [['Mandatory case', true], ['Optional case', false], ['Unrelated case', false]] as const) {
              const added = await create(j.w, 'QA', 'cases', title, { steps: 'Pay', expected: 'Paid', mandatory });
              await approve(j.w, 'QA', added.id);
              if (title !== 'Unrelated case') await act(j.w, 'QA', added.id, 'link', { requirementId: j.req.id });
            }
          }
          if (scenario === 'reg-rank') {
            // Req is what changes. First and Second depend on it, Second also on First, and Third only on Second.
            const chain: Record<string, string> = { Req: j.req.id };
            for (const [title, dependsOn, priorities] of [['First', ['Req'], ['P0', 'P2', 'P1']], ['Second', ['Req', 'First'], ['P1']], ['Third', ['Second'], ['P1']]] as const) {
              const added = await create(j.w, 'PM', 'requirements', title + ' dependent', { acceptance: 'Works', dependsOn: dependsOn.map(name => chain[name]) });
              await approve(j.w, 'PM', added.id);
              chain[title] = added.id;
              for (const [n, priority] of priorities.entries()) {
                const test = await create(j.w, 'QA', 'cases', `${title} case ${n + 1}`, { steps: 'Pay', expected: 'Paid', priority });
                await approve(j.w, 'QA', test.id);
                await act(j.w, 'QA', test.id, 'link', { requirementId: added.id });
              }
            }
          }
          if (['auto-map', 'auto-signed', 'auto-flaky'].includes(scenario)) {
            const cycle = await create(j.w, 'QL', 'cycles', 'Automation', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
            const automated: Record<string, string> = {};
            for (const title of scenario === 'auto-flaky' ? ['Two mixed', 'Three mixed', 'Three equal', 'Old failure'] : ['Automated']) {
              const test = title === 'Automated' ? j.test : await create(j.w, 'QA', 'cases', title, { steps: 'Pay', expected: 'Paid' });
              if (title !== 'Automated') await approve(j.w, 'QA', test.id);
              automated[title] = (await create(j.w, 'QL', 'slots', title + ' slot', { caseId: test.id, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Automation', mandatory: true })).id;
              if (scenario !== 'auto-map') await create(j.w, 'AE', 'mappings', title, { externalName: title, provider: 'runner', caseId: test.id });
            }
            await act(j.w, 'QL', cycle.id, 'start');
            const run = async (n: number, outcomes: Record<string, string>) => {
              const added = await create(j.w, 'AE', 'automation', 'Run ' + n, { provider: 'runner', externalId: 'run-' + n, suite: 'checkout', buildId: j.build.id, environmentId: j.env.id, results: Object.entries(outcomes).map(([name, outcome]) => ({ name, outcome, observation: 'Runner notes' })) });
              for (const name of Object.keys(outcomes)) await act(j.w, 'AE', added.id, 'accept', { externalName: name, slotId: automated[name] });
            };
            if (scenario === 'auto-flaky') {
              const lines: Record<string, string> = { 'Two mixed': 'PF', 'Three mixed': 'PFP', 'Three equal': 'PPP', 'Old failure': 'FPPPPP' };
              for (let n = 0; n < 6; n++) await run(n + 1, Object.fromEntries(Object.entries(lines).filter(([, line]) => line[n]).map(([name, line]) => [name, line[n] === 'P' ? 'Passed' : 'Failed'])));
            }
            if (scenario === 'auto-signed') {
              await run(1, { Automated: 'Passed' });
              await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: [j.slot.id, automated.Automated] });
              await act(j.w, 'QL', j.release.id, 'test');
              await j.authorize();
            }
          }
          if (scenario === 'rep-read') {
            for (const [n, title] of ['=1+1', '+SUM(A1)', '-2', '@name'].entries()) await create(j.w, 'QA', 'defects', title, { severity: 'Minor', priority: 'P3', notes: 'Harmless text ' + n, buildId: j.build.id });
            // Two of five finished defects were opened again.
            for (let n = 1; n <= 5; n++) {
              const added = await create(j.w, 'QA', 'defects', 'Finished ' + n, { severity: 'Minor', priority: 'P3', notes: 'Trend fixture', buildId: j.build.id });
              await db.item.update({ where: { id: added.id }, data: { state: 'Closed', data: { ...(added.data as object), reopenCount: n < 3 ? 1 : 0 } } });
            }
          }
          if (['rep-public', 'rep-outage', 'aud-read', 'scr-main'].includes(scenario)) await join(j.w, 'OA', { admin: true });
          if (scenario === 'aud-read') for (let n = 1; n <= 40; n++) await create(j.w, 'PM', 'modules', 'Recorded module ' + n);
          if (scenario === 'scr-main') {
            // One record for every screen that the journey leaves empty.
            const defect = await create(j.w, 'QA', 'defects', 'Known defect', { severity: 'Minor', priority: 'P3', notes: 'Screen fixture', buildId: j.build.id, slotId: j.slot.id, requirementId: j.req.id });
            await db.item.update({ where: { id: defect.id }, data: { state: 'Fixed', data: { ...(defect.data as object), assigneeId: j.w.people.DEV, fixerId: j.w.people.DEV } } });
            await create(j.w, 'AE', 'automation', 'Nightly run', { provider: 'runner', externalId: 'nightly', suite: 'checkout', buildId: j.build.id, environmentId: j.env.id, results: [{ name: 'pay', outcome: 'Passed', observation: 'Runner notes' }] });
          }
          if (['apr-severity', 'apr-priority', 'apr-reopen'].includes(scenario)) {
            const known = await create(j.w, 'QA', 'defects', 'Known issue', { severity: 'Minor', priority: 'P3', notes: 'Accepted before sign-off', buildId: j.build.id, slotId: j.slot.id, requirementId: j.req.id });
            if (scenario === 'apr-reopen') {
              await db.item.update({ where: { id: known.id }, data: { state: 'Closed' } });
              // The failure that justifies reopening lies outside the release baseline.
              const cycle = await create(j.w, 'QL', 'cycles', 'Later cycle', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
              const later = await create(j.w, 'QL', 'slots', 'Later check', { caseId: j.test.id, cycleId: cycle.id, assigneeId: j.w.people.QA, category: 'Regression', mandatory: false });
              await act(j.w, 'QL', cycle.id, 'start');
              await act(j.w, 'QA', later.id, 'record', { outcome: 'Failed', notes: 'Seen again' });
            }
          }
          if (scenario === 'reg-module') {
            const area = await create(j.w, 'PM', 'modules', 'Checkout area');
            const added = await create(j.w, 'PM', 'requirements', 'Placed requirement', { acceptance: 'v1', moduleId: area.id });
            await approve(j.w, 'PM', added.id);
            for (const [title, moduleId] of [['Linked case', undefined], ['Neighbour case', area.id], ['Distant case', undefined]] as const) {
              const test = await create(j.w, 'QA', 'cases', title, { steps: 'Pay', expected: 'Paid', moduleId });
              await approve(j.w, 'QA', test.id);
              if (title === 'Linked case') await act(j.w, 'QA', test.id, 'link', { requirementId: added.id });
            }
          }
          if (authorized.includes(scenario)) await j.authorize();
          if (['rep-read', 'rep-public', 'rep-outage'].includes(scenario)) await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Fictional deployment' });
          if (scenario === 'design-links') await act(j.w, 'RM', j.release.id, 'deploy', { notes: 'Fictional deployment' });
          if (scenario === 'design-repo') for (let n = 1; n <= 104; n++) await j.w.item('cases', 'TC', 'Draft', { steps: 'Open', expected: 'Opened' }, 1, 'Listed case ' + String(n).padStart(3, '0'));
          if (scenario === 'rep-long') for (let n = 1; n <= 120; n++) await j.w.item('cases', 'TC', 'Draft', { steps: 'Open', expected: 'Opened' }, 1, 'Long list case ' + n);
          if (['run-skips', 'run-testers'].includes(scenario)) {
            const cycle = await create(j.w, 'QL', 'cycles', 'Ten slots', { planId: j.plan.id, buildId: j.build.id, environmentId: j.env.id });
            const slots = [];
            for (let n = 1; n <= 10; n++) {
              slots.push(await create(j.w, 'QL', 'slots', 'Slot of ten ' + n, {
                caseId: j.test.id, cycleId: cycle.id, category: 'Functional', dataset: 'set ' + n, mandatory: n < 10,
                assigneeId: scenario === 'run-testers' && n > 4 ? j.w.people.QA2 : j.w.people.QA,
              }));
            }
            await act(j.w, 'QL', cycle.id, 'start');
            for (const slot of scenario === 'run-skips' ? slots.slice(0, 9) : slots.slice(0, 5)) await act(j.w, slots.indexOf(slot) > 3 && scenario === 'run-testers' ? 'QA2' : 'QA', slot.id, 'record', { outcome: 'Passed', notes: 'Observed' });
            if (scenario === 'run-skips') await act(j.w, 'PM', j.release.id, 'baseline', { ...j.scope, slots: slots.map(s => s.id) });
            if (scenario === 'run-skips') await act(j.w, 'QL', j.release.id, 'test');
          }
        }
        if (teams.includes(scenario)) {
          await db.organization.update({ where: { id: j.w.orgId }, data: { name: `${browser} ${scenario}` } });
          await db.project.update({ where: { id: j.w.id }, data: { name: `${browser} ${scenario} project` } });
          await join(j.w, 'OA', { admin: true });
          await join(j.w, 'OA2', { admin: true });
          await join(j.w, 'QA2', { role: 'QA' });
          const foreign = await createProject(db, ['QA']);
          await db.organization.update({ where: { id: foreign.orgId }, data: { name: `${browser} ${scenario} foreign` } });
          await db.user.update({ where: { id: foreign.people.QA }, data: { name: 'Foreign fixture' } });
          j.w.people.B = foreign.people.QA;
        }
        if (scenario === 'team-recovery') {
          tokens.expired = randomBytes(32).toString('hex');
          await db.ticket.create({ data: { kind: 'reset', userId: j.w.people.QA2, hash: createHash('sha256').update(tokens.expired).digest('hex'), expiresAt: new Date(Date.now() - 1000) } });
        }
        if (scenario === 'team-invite') {
          tokens.expired = randomBytes(32).toString('hex');
          const late = await db.user.create({ data: { name: 'Late invitee', email: `late-${randomUUID()}@qualitygate.test`, active: false, memberships: { create: { orgId: j.w.orgId } } } });
          await db.ticket.create({ data: { kind: 'invite', orgId: j.w.orgId, userId: late.id, hash: createHash('sha256').update(tokens.expired).digest('hex'), expiresAt: new Date(Date.now() - 1000) } });
        }
        const users: Record<string, string> = {};
        for (const [role, id] of Object.entries(j.w.people)) {
          const { email } = await db.user.update({ where: { id }, data: { passwordHash }, select: { email: true } });
          users[role] = email;
        }
        scenarios[browser + '/' + scenario] = { users, ...(Object.keys(tokens).length ? { tokens } : {}) };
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
