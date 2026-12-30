import type { Locator, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { choosePassword, expect, grant, invite, openOrganization, secret, signIn, tab, test } from '../../fixtures/people';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing five open windows slows WebKit from about 30 seconds to over five minutes. Failures still keep a screenshot.
test.use({ trace: 'off' });

/** Options carry generated keys, so they are chosen by the part a person recognizes. */
async function choose(scope: Page | Locator, label: string, text: RegExp) {
  const select = scope.getByRole('combobox', { name: label, exact: true });
  const option = select.getByRole('option', { name: text });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
}

const roleOf: Record<string, string> = { QA: 'QA Engineer', QL: 'QA Lead', DEV: 'Developer', RM: 'Release Manager' };

/** A new organization and project, with every member invited and granted a role on the screens. */
async function start(visitor: () => Promise<Page>) {
  const tag = randomUUID().slice(0, 8);
  const owner = await visitor();
  await signIn(owner, 'pa@qualitygate.test');
  await tab(owner, 'Platform operations', 'Organizations');
  await owner.getByRole('button', { name: 'Create organization', exact: true }).click();
  const organization = owner.getByRole('dialog', { name: 'Create organization' });
  await organization.getByLabel('Organization name', { exact: true }).fill('Journey ' + tag);
  await organization.getByLabel('Short name', { exact: true }).fill('journey-' + tag);
  await organization.getByRole('button', { name: 'Create organization', exact: true }).click();
  await expect(organization).toBeHidden();
  await openOrganization(owner, 'Journey ' + tag);

  const pages: Record<string, Page> = {};
  const addresses: Record<string, string> = {};
  for (const role of ['PM', 'QA', 'QL', 'DEV', 'RM']) {
    addresses[role] = `${role.toLowerCase()}-${tag}@example.test`;
    const link = await invite(owner, role + ' fixture', addresses[role]);
    pages[role] = await visitor();
    await choosePassword(pages[role], link, secret(), 'Accept invitation');
    await expect(pages[role].getByRole('status')).toHaveText('Your account is ready. Sign in to continue.');
  }
  await tab(owner, 'Members & projects', 'Projects');
  await owner.getByRole('button', { name: 'Create project', exact: true }).click();
  const project = owner.getByRole('dialog', { name: 'Create project' });
  await project.getByLabel('Project name', { exact: true }).fill('Checkout store');
  await project.getByLabel('Project key', { exact: true }).fill('STORE');
  // An account counts as a member only after its invitation was accepted.
  await project.getByLabel('Project Manager', { exact: true }).selectOption({ label: 'PM fixture' });
  await project.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(project).toBeHidden();
  for (const [role, name] of Object.entries(roleOf)) {
    await grant(owner, role + ' fixture', name);
    await expect(owner.getByRole('button', { name: `Remove ${name} from ${role} fixture`, exact: true })).toBeVisible();
  }
  for (const [role, page] of Object.entries(pages)) await signIn(page, addresses[role]);
  await tab(pages.PM, 'Project modules', 'Project settings');
  const phase = pages.PM.getByRole('form', { name: 'Change project status' });
  await phase.getByLabel('Next status', { exact: true }).selectOption('Active');
  await phase.getByLabel('Reason', { exact: true }).fill('The team is complete.');
  await phase.getByRole('button', { name: 'Change status', exact: true }).click();
  await expect(phase.getByRole('heading')).toContainText('Active');
  return { owner, pages };
}

test('AUT-QG-11-008-V01 / AUT-QG-08-011-V01 / AUT-QG-13-008-V01 / E2E-01 / E2E-02 / E2E-03 · a new organization fixes, retests and releases a failed candidate with distinct people @p0 @release', async ({ visitor }) => {
  test.setTimeout(420_000);
  const { owner, pages } = await start(visitor);
  {
    const { PM, QA, QL, DEV, RM } = pages;
    const repo = (page: Page, view: string) => new Repository(page, view);
    /** Runs one command from a record's dialog, filling its form first. */
    async function command(page: Page, view: string, title: string, action: string, fill?: (dialog: Locator) => Promise<unknown>) {
      const r = repo(page, view);
      await r.open(title);
      await r.dialog.getByRole('button', { name: action, exact: true }).click();
      const form = r.dialog.getByRole('form', { name: action, exact: true });
      if (fill) await fill(form);
      await form.getByRole('button', { name: action, exact: true }).click();
      await expect(r.dialog).toBeHidden();
    }
    const notes = (text: string) => (form: Locator) => form.getByLabel('Notes', { exact: true }).fill(text);
    const release = async (page: Page, action: string, text?: string) => {
      await navigate(page, 'Releases');
      await page.getByRole('button', { name: action, exact: true }).click();
      if (action === 'Evaluate') return;
      const dialog = page.getByRole('dialog', { name: action });
      if (text) await dialog.getByLabel('Notes', { exact: true }).fill(text);
      await dialog.getByRole('button', { name: action, exact: true }).click();
      await expect(dialog).toBeHidden();
    };
    const phase = (page: Page) => page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]');
    const gate = (page: Page, key: string) => page.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ has: page.getByText(key, { exact: true }) });

    // E2E-01: reviewed scope, candidate, cycle and baseline.
    await repo(PM, 'Requirements').create({ Title: 'Checkout total', Acceptance: 'The receipt total equals the cart total.' });
    await command(PM, 'Requirements', 'Checkout total', 'Submit');
    await command(QL, 'Requirements', 'Checkout total', 'Approve', notes('Acceptance is testable.'));
    await repo(QA, 'Test cases').create({ Title: 'Receipt total', Steps: 'Pay for one item', 'Expected result': 'Totals match' });
    await command(QA, 'Test cases', 'Receipt total', 'Submit');
    await command(QL, 'Test cases', 'Receipt total', 'Approve', notes('Covers the acceptance.'));
    await command(QA, 'Test cases', 'Receipt total', 'Link requirement', form => choose(form, 'Requirement', /Checkout total/));
    const plans = repo(PM, 'Test plans');
    await navigate(PM, 'Test plans');
    await PM.getByRole('button', { name: 'Create record', exact: true }).click();
    await plans.dialog.getByLabel('Title', { exact: true }).fill('Checkout plan');
    await plans.dialog.getByLabel('Objective', { exact: true }).fill('Verify the total');
    await plans.dialog.getByRole('checkbox', { name: /Checkout total/ }).check();
    await plans.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(plans.dialog).toBeHidden();
    await command(PM, 'Test plans', 'Checkout plan', 'Submit');
    await command(QL, 'Test plans', 'Checkout plan', 'Approve', notes('Scope is complete.'));
    await command(PM, 'Test plans', 'Checkout plan', 'Activate');
    await repo(RM, 'Environments').create({ Title: 'Staging' });
    await repo(QL, 'Gate policies').create({ Title: 'Standard gates' });
    await command(QL, 'Gate policies', 'Standard gates', 'Publish');

    async function candidate(name: string, commit: string) {
      await repo(DEV, 'Builds').create({ Title: name, Commit: commit });
      await command(DEV, 'Builds', name, 'Record deployment', form => choose(form, 'Environment', /Staging/));
      const cycles = repo(QL, 'Test cycles');
      await navigate(QL, 'Test cycles');
      await QL.getByRole('button', { name: 'Create record', exact: true }).click();
      await cycles.dialog.getByLabel('Title', { exact: true }).fill(name + ' cycle');
      await choose(cycles.dialog, 'Test plan', /Checkout plan/);
      await choose(cycles.dialog, 'Candidate build', new RegExp(name));
      await choose(cycles.dialog, 'Environment', /Staging/);
      await cycles.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
      await expect(cycles.dialog).toBeHidden();
      await navigate(QL, 'Execution runner');
      await QL.getByRole('button', { name: 'Create record', exact: true }).click();
      const slot = QL.getByRole('dialog');
      await slot.getByLabel('Title', { exact: true }).fill(name + ' slot');
      await choose(slot, 'Test case', /Receipt total/);
      await choose(slot, 'Test cycle', new RegExp(name + ' cycle'));
      await choose(slot, 'Assigned to', /QA fixture/);
      await slot.getByRole('button', { name: 'Create record', exact: true }).click();
      await expect(slot).toBeHidden();
      await command(QL, 'Test cycles', name + ' cycle', 'Start');
    }
    async function freeze(button: string, name: string) {
      await navigate(PM, 'Releases');
      await PM.getByRole('button', { name: button, exact: true }).click();
      const form = PM.getByRole('form', { name: 'Freeze baseline' });
      await choose(form, 'Candidate build', new RegExp(name));
      await choose(form, 'Environment', /Staging/);
      await choose(form, 'Gate policy', /Standard gates/);
      await form.getByRole('checkbox', { name: /Checkout total/ }).check();
      await form.getByRole('checkbox', { name: new RegExp(name + ' slot') }).check();
      await form.getByRole('button', { name: 'Freeze baseline' }).click();
      await expect(form).toBeHidden();
      await expect(phase(PM)).toHaveText('Ready for QA');
      await release(QL, 'Start testing');
      await expect(phase(QL)).toHaveText('Testing');
    }
    async function record(name: string, outcome: string) {
      await navigate(QA, 'Execution runner');
      await choose(QA, 'Filter by test cycle', new RegExp(name + ' cycle'));
      await QA.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: new RegExp(name + ' slot') }).click();
      const form = QA.getByRole('form', { name: 'Record attempt' });
      await form.getByLabel('Actual result').fill(`${name} total observed`);
      await form.getByRole('radio', { name: outcome, exact: true }).check();
      await form.getByRole('button', { name: 'Save attempt' }).click();
      await expect(QA.locator('ol.attempts > li')).toHaveCount(1);
    }
    await candidate('Alpha', 'aaaaaaa');
    await repo(PM, 'Releases').create({ Title: 'Winter release', Version: '1.0' });
    await PM.reload();
    await release(PM, 'Start development');
    await freeze('Freeze baseline', 'Alpha');

    // E2E-02: the mandatory check fails, a Critical defect blocks, and the fix is proven on the new candidate.
    await record('Alpha', 'Failed');
    await QA.getByRole('button', { name: 'Report defect', exact: true }).click();
    const report = QA.getByRole('form', { name: 'Report defect' });
    await report.getByLabel('Title', { exact: true }).fill('Total is wrong');
    await report.getByLabel('Notes', { exact: true }).fill('The receipt adds tax twice.');
    await report.getByLabel('Severity', { exact: true }).selectOption('Critical');
    await report.getByLabel('Priority', { exact: true }).selectOption('P0');
    await report.getByRole('button', { name: 'Report defect', exact: true }).click();
    await expect(report).toBeHidden();
    await navigate(QL, 'Releases');
    await expect(gate(QL, 'PG-04').getByRole('cell').last()).toHaveText('Failed'); // The page has the newest evidence.
    await release(QL, 'Evaluate');
    await expect(QL.getByText('Evaluated: Blocked').first()).toBeVisible();
    for (const key of ['PG-03', 'PG-04']) await expect(gate(QL, key).getByRole('cell').last()).toHaveText('Failed');
    await expect(QL.getByRole('button', { name: 'Request QA review', exact: true })).toBeDisabled();
    await command(PM, 'Defect tracker', 'Total is wrong', 'Triage');
    await command(PM, 'Defect tracker', 'Total is wrong', 'Assign', form => choose(form, 'Assigned to', /DEV fixture/));
    await command(DEV, 'Defect tracker', 'Total is wrong', 'Start');
    await candidate('Beta', 'bbbbbbb');
    await command(DEV, 'Defect tracker', 'Total is wrong', 'Fix', async form => {
      await choose(form, 'Candidate build', /Beta/);
      await notes('Tax is applied once.')(form);
    });
    await command(DEV, 'Defect tracker', 'Total is wrong', 'Request retest');
    await freeze('Change baseline', 'Beta');
    await expect(gate(QL, 'PG-04').getByRole('cell').last()).toHaveText('Failed');
    await record('Beta', 'Passed');
    await command(QA, 'Defect tracker', 'Total is wrong', 'Verify', async form => {
      await choose(form, 'Evidence slot', /Beta slot/);
      await notes('The total is right on Beta.')(form);
    });
    await command(QA, 'Defect tracker', 'Total is wrong', 'Close');

    // E2E-03: sign-off, authorization by someone else, then a recorded deployment.
    await navigate(QL, 'Releases');
    await expect(QL.locator('.readiness')).toContainText('Eligible'); // The page has the newest evidence.
    await release(QL, 'Evaluate');
    await expect(QL.getByText('Evaluated: Eligible').first()).toBeVisible();
    await expect(QL.locator('.readiness')).toContainText('Eligible');
    await release(QL, 'Request QA review');
    await release(QL, 'QA sign-off', 'Checked the Beta evidence.');
    await expect(QL.getByRole('button', { name: 'Record deployment', exact: true })).toHaveCount(0);
    await release(RM, 'Authorize release', 'Approved for the winter window.');
    await expect(phase(RM)).toHaveText('Authorized');
    await release(RM, 'Record deployment', 'Fictional deployment confirmed.');
    await expect(phase(RM)).toHaveText('Released');
    await RM.reload();
    await expect(phase(RM)).toHaveText('Released');
    await RM.getByRole('tab', { name: 'Decisions' }).click();
    const history = RM.getByRole('region', { name: 'Decision history' });
    await expect(history.getByRole('row').filter({ hasText: 'QA sign-off' })).toContainText('QL fixture');
    await expect(history.getByRole('row').filter({ hasText: 'Release authorization' })).toContainText('RM fixture');
    await RM.getByRole('tab', { name: 'Baseline and scope' }).click();
    const baselines = RM.getByRole('heading', { name: 'Baselines', exact: true }).locator('..').getByRole('listitem');
    await expect(baselines).toHaveCount(2);
    await expect(baselines.first()).toContainText('Beta');
    await expect(baselines.last()).toContainText('Alpha');
    await expect(baselines.last()).toContainText('Historical');

    // The failed Alpha attempt is still there, exactly as recorded.
    await navigate(QA, 'Execution runner');
    await choose(QA, 'Filter by test cycle', /Alpha cycle/);
    await QA.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /Alpha slot/ }).click();
    await expect(QA.locator('ol.attempts > li')).toHaveCount(1);
    await expect(QA.locator('ol.attempts > li')).toContainText('Failed');
    await expect(QA.locator('ol.attempts > li')).toContainText('Alpha total observed');

    // FR-06-07: archiving the case keeps the executed version readable, with a warning.
    await command(QA, 'Test cases', 'Receipt total', 'Archive', notes('Replaced by a wider check.'));
    await navigate(QA, 'Execution runner');
    await choose(QA, 'Filter by test cycle', /Alpha cycle/);
    await QA.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /Alpha slot/ }).click();
    await expect(QA.getByText(/^This case is archived\. The slot keeps version \d+/)).toBeVisible();
    await expect(QA.getByText('Pay for one item', { exact: true })).toBeVisible();
    await expect(QA.locator('ol.attempts > li')).toContainText('Failed');

    // E2E-01: every step reached the people it concerns, and nobody else.
    const inbox = async (page: Page, text: RegExp, count: number) => {
      await navigate(page, 'Notifications');
      await expect(page.getByRole('listitem').filter({ hasText: text })).toHaveCount(count);
    };
    await inbox(QL, /REQ-\d+ · Submit/, 1);
    await inbox(QA, /REQ-\d+ · Submit/, 0);
    await inbox(QA, /Assignment.*SLOT-\d+ · Created/s, 2);
    await inbox(DEV, /SLOT-\d+/, 0);
    await inbox(DEV, /Assignment.*BUG-\d+ · Assign/s, 1);
    await inbox(QA, /Retest.*BUG-\d+/s, 1);
    await inbox(RM, /Approval.*REL-\d+ · QA sign-off/s, 1);
    await inbox(DEV, /Approval.*REL-\d+/s, 0);

    // The setup is in the organization audit; the work is in the project audit under each person's name.
    await tab(owner, 'Members & projects', 'Audit');
    const setup = owner.getByRole('region', { name: 'Organization audit' }).getByRole('row');
    for (const [event, times] of [['Organization created', 1], ['Invitation issued', 5], ['Invitation accepted', 5], ['Project created', 1], ['Project roles granted', 4]] as const)
      await expect(setup.filter({ hasText: event })).toHaveCount(times);
    await expect(setup.filter({ hasText: 'Project roles granted' }).filter({ hasText: 'QA fixture' })).toHaveCount(1);
    await navigate(PM, 'Audit history');
    const work = PM.getByRole('region', { name: 'Audit history' }).getByRole('row');
    for (const [action, key, name] of [['approve', 'REQ-', 'QL fixture'], ['record', 'SLOT-', 'QA fixture'], ['fix', 'BUG-', 'DEV fixture'], ['authorize', 'REL-', 'RM fixture'], ['deploy', 'REL-', 'RM fixture']]) {
      await PM.getByRole('textbox', { name: 'Search by record key' }).fill(key);
      await PM.getByRole('textbox', { name: 'Filter by action' }).fill(action);
      await expect(work.nth(1)).toContainText(name);
      await expect(work.nth(1)).toContainText(key);
    }
  }
});
