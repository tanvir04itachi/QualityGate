import { expect, test, type Locator, type Page } from '@playwright/test';
import { actor, fixture } from '../../fixtures/actors';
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

test('E2E-01 / E2E-02 / E2E-03 · a failed candidate is fixed, retested and released by distinct people @p0 @release', async ({ browser, baseURL }, info) => {
  test.setTimeout(300_000);
  const pages: Record<string, Page> = {};
  try {
    for (const role of ['PM', 'QA', 'QL', 'DEV', 'RM']) {
      pages[role] = await (await browser.newContext({ baseURL })).newPage();
      await actor(pages[role], fixture(info, 'blank'), role);
    }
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
    await release(QL, 'Evaluate');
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
    await release(QL, 'Evaluate');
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
  } finally {
    await Promise.all(Object.values(pages).map(page => page.context().close()));
  }
});
