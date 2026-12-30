import type { Page } from '@playwright/test';
import { alert, expect, test } from '../../fixtures/people';
import { addCycle, addSlot, attempt, attempts, choose, command, decide, decisions, gate, notes, onSlot, openSlot, phase, release, result } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const save = (page: Page) => page.getByRole('button', { name: 'Save attempt', exact: true });
const metric = (page: Page, label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) });
/** Answers one matching request only after the server has carried it out. */
async function loseAnswer(page: Page, url: string | RegExp) {
  let calls = 0;
  await page.route(url, async route => {
    if (route.request().method() !== 'POST' || calls++) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  return () => calls;
}

test('AUT-QG-07-003-V02 / AUT-QG-07-005-V01 / AUT-QG-07-008-V01 · an outcome needs an observation, and a retest keeps the failure @p0', async ({ as }) => {
  const lead = await as('run-attempts', 'QL');
  await addCycle(lead, 'Attempts', [{ title: 'Checkout', dataset: 'one' }, { title: 'Blocked check', dataset: 'two' }, { title: 'Skipped check', dataset: 'three', optional: true }]);
  const tester = await as('run-attempts', 'QA');
  for (const [title, outcome, observation] of [['Checkout', 'Failed', 'Checkout error'], ['Blocked check', 'Blocked', 'Environment unavailable'], ['Skipped check', 'Skipped', 'Not needed this time']]) {
    await openSlot(tester, title);
    const form = tester.getByRole('form', { name: 'Record attempt' });
    await expect(form.getByRole('radio', { checked: true })).toHaveCount(0);
    await form.getByLabel('Actual result').fill('Outcome missing');
    await save(tester).click();
    await expect(form.getByRole('radio').first()).toBeFocused();
    await form.getByRole('radio', { name: outcome, exact: true }).check();
    await form.getByLabel('Actual result').fill('');
    await save(tester).click();
    await expect(form.getByLabel('Actual result')).toBeFocused();
    await form.getByLabel('Actual result').fill('   ');
    await save(tester).click();
    await expect(form.getByRole('alert')).toHaveText('Describe what you observed.');
    await expect(attempts(tester)).toHaveCount(0);
    await form.getByLabel('Actual result').fill(observation);
    await save(tester).click();
    await expect(attempts(tester)).toHaveCount(1);
    await expect(attempts(tester)).toContainText(outcome);
    await expect(attempts(tester)).toContainText(observation);
    await expect(attempts(tester)).toContainText('QA fixture');
  }

  // The defect takes its references from the failed attempt.
  await openSlot(tester, 'Checkout');
  await tester.getByRole('button', { name: 'Report defect', exact: true }).click();
  const report = tester.getByRole('form', { name: 'Report defect' });
  await expect(report.getByLabel('Actual result', { exact: true })).toHaveValue('Checkout error');
  await report.getByLabel('Title', { exact: true }).fill('Checkout stops');
  await report.getByLabel('Notes', { exact: true }).fill('Seen on the first try');
  await report.getByRole('button', { name: 'Report defect', exact: true }).click();
  await expect(tester.getByRole('button', { name: /BUG-\d+ · Checkout stops/ })).toHaveCount(1);
  await tester.getByRole('button', { name: /BUG-\d+ · Checkout stops/ }).click();
  const defect = tester.getByRole('dialog');
  for (const text of ['RC1', 'Checkout', 'Case', 'Req']) await expect(defect.locator('dl').first()).toContainText(text);
  await defect.getByRole('button', { name: 'Close dialog' }).click();
  await expect(metric(tester, 'Unresolved').locator('strong')).toHaveText('1');

  await openSlot(tester, 'Checkout');
  await onSlot(tester, 'Retest');
  await expect(tester.locator('.slotHead')).toContainText('In Progress');
  await attempt(tester, 'Checkout', 'Passed', 'The order completes');
  await expect(attempts(tester)).toHaveCount(2);
  await expect(attempts(tester).first()).toContainText('Passed');
  await expect(attempts(tester).last()).toContainText('Failed');
  await expect(attempts(tester).last()).toContainText('Checkout error');
  await expect(tester.locator('.slotHead')).toContainText('Passed');
  await expect(tester.locator('.slotHead')).toContainText('2 of 3'); // The skip still waits for approval.
});

test('AUT-QG-07-006-V01 · only the assigned tester records, and a new assignee takes over @p0', async ({ as }) => {
  const lead = await as('run-assign', 'QL');
  await addCycle(lead, 'Assigned', [{ title: 'Owned check', dataset: 'one' }]);
  const second = await as('run-assign', 'QA2');
  const developer = await as('run-assign', 'DEV');
  for (const page of [second, developer, lead]) {
    await openSlot(page, 'Owned check');
    await expect(page.getByRole('form', { name: 'Record attempt' })).toHaveCount(0);
    await expect(page.getByText('Only the assigned tester', { exact: false })).toContainText('QA fixture');
  }
  const first = await as('run-assign', 'QA');
  await openSlot(first, 'Owned check');
  await expect(save(first)).toBeVisible();
  await onSlot(lead, 'Reassign', async form => {
    await choose(form, 'Assigned to', /^QA2 fixture/);
    await notes('First tester is away')(form);
  });
  await expect(lead.locator('.slotHead')).toContainText('QA2 fixture');
  // The first tester's open form is no longer accepted.
  await first.getByRole('form', { name: 'Record attempt' }).getByLabel('Actual result').fill('Late result');
  await first.getByRole('radio', { name: 'Passed', exact: true }).check();
  await save(first).click();
  await expect(alert(first)).toBeVisible();
  await attempt(second, 'Owned check', 'Passed', 'Checked by the second tester');
  await expect(attempts(second)).toHaveCount(1);
  await expect(attempts(second)).toContainText('QA2 fixture');
  await navigate(lead, 'Audit history');
  const history = lead.getByRole('region', { name: 'Audit history' }).getByRole('row');
  await lead.getByRole('textbox', { name: 'Filter by action' }).fill('reassign');
  await expect(history.filter({ hasText: 'First tester is away' })).toContainText('QL fixture');
});

test('AUT-QG-07-007-V01 · the second of two answers to one slot is refused @p0', async ({ as }) => {
  const lead = await as('run-race', 'QL');
  await addCycle(lead, 'Race', [{ title: 'Shared check', dataset: 'one' }]);
  const windows = [await as('run-race', 'QA'), await as('run-race', 'QA')];
  for (const [i, page] of windows.entries()) {
    await openSlot(page, 'Shared check');
    await page.getByRole('form', { name: 'Record attempt' }).getByLabel('Actual result').fill('Window ' + i);
    await page.getByRole('radio', { name: i ? 'Failed' : 'Passed', exact: true }).check();
  }
  await Promise.all(windows.map(page => save(page).click()));
  await expect.poll(async () => (await Promise.all(windows.map(page => alert(page).count()))).reduce((a, b) => a + b, 0)).toBe(1);
  const loser = (await alert(windows[0]).count()) ? 0 : 1;
  await expect(alert(windows[loser])).toContainText(/refresh|unavailable/i);
  const winner = windows[1 - loser];
  await winner.reload();
  await openSlot(winner, 'Shared check');
  await expect(attempts(winner)).toHaveCount(1);
  await expect(attempts(winner)).toContainText('Window ' + (1 - loser));
  await expect(winner.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /Shared check/ })).toHaveCount(1);
});

test('AUT-QG-07-002-V01 / AUT-QG-07-002-V02 / AUT-QG-07-001-V02 / AUT-QG-07-010-V01 · a cycle holds each exact slot once and closes when all are answered @p0', async ({ as }) => {
  const developer = await as('run-close', 'DEV');
  await new Repository(developer, 'Builds').create({ Title: 'RC9 undeployed' });
  await new Repository(await as('run-close', 'QA'), 'Test cases').create({ Title: 'Draft case', Steps: 'Open', 'Expected result': 'Opened' });
  const lead = await as('run-close', 'QL');
  await addCycle(lead, 'Undeployed', [{ title: 'Never started', dataset: 'one' }], { build: /RC9/, start: false });
  const cycles = new Repository(lead, 'Test cycles');
  await cycles.open('Undeployed');
  await cycles.dialog.getByRole('button', { name: 'Start', exact: true }).click();
  await cycles.dialog.getByRole('form').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(cycles.dialog.getByRole('alert')).toHaveText('Deploy build to cycle environment first.');
  await cycles.close();

  await addCycle(lead, 'Frozen', [{ title: 'Smoke check', category: 'Smoke' }, { title: 'Functional check', category: 'Functional' }, { title: 'Other data', category: 'Smoke', dataset: 'other' }], { start: false });
  const duplicate = await addSlot(lead, 'Frozen', { title: 'Second smoke check', category: 'Smoke' });
  await expect(duplicate.getByRole('alert')).toHaveText('Duplicate execution slot.');
  await expect(duplicate.getByRole('combobox', { name: 'Test case', exact: true })).not.toContainText('Draft case');
  await expect(duplicate.getByRole('combobox', { name: 'Assigned to', exact: true })).not.toContainText('DEV fixture');
  await expect(duplicate.getByRole('combobox', { name: 'Test cycle', exact: true })).not.toContainText('· Cycle (');
  await duplicate.getByRole('button', { name: 'Close dialog' }).click();
  await command(lead, 'Test cycles', 'Frozen', 'Start');
  await openSlot(lead, 'Smoke check');
  for (const text of ['v3', 'Mandatory', 'Smoke', 'RC1', 'default', 'QA fixture', '0 of 3']) await expect(lead.locator('.slotHead')).toContainText(text);

  const close = async (blocked: boolean) => {
    await cycles.open('Frozen');
    await cycles.dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const form = cycles.dialog.getByRole('form', { name: 'Close', exact: true });
    await form.getByLabel('Notes', { exact: true }).fill('Every check has an answer');
    await form.getByRole('button', { name: 'Close', exact: true }).click();
    if (!blocked) return expect(cycles.dialog).toBeHidden();
    await expect(form.getByRole('alert')).toHaveText('Complete every slot before closing.');
    await cycles.close();
  };
  await close(true);
  const tester = await as('run-close', 'QA');
  await attempt(tester, 'Smoke check', 'Passed', 'Smoke is fine');
  await attempt(tester, 'Functional check', 'Failed', 'Function is broken');
  await close(true);
  await attempt(tester, 'Other data', 'Blocked', 'Data is missing');
  await close(false);
  await openSlot(tester, 'Functional check');
  await expect(tester.getByText('This cycle is closed, so results cannot be changed.')).toBeVisible();
  for (const name of ['Retest', 'Save attempt']) await expect(tester.getByRole('button', { name, exact: true })).toHaveCount(0);
  await openSlot(lead, 'Functional check');
  await expect(lead.getByRole('button', { name: 'Correct result', exact: true })).toHaveCount(0);
});

test('AUT-QG-07-010-V02 · cancelling and reopening a cycle need a reason, and reopening withdraws the approvals @p0', async ({ as }) => {
  const lead = await as('run-reopen', 'QL');
  const cycles = new Repository(lead, 'Test cycles');
  const change = async (title: string, action: string, reason: string) => {
    await cycles.open(title);
    await cycles.dialog.getByRole('button', { name: action, exact: true }).click();
    const form = cycles.dialog.getByRole('form', { name: action, exact: true });
    const confirm = form.locator('button.primary'); // A form that cancels a cycle has two buttons with that name.
    await confirm.click();
    await expect(form.getByLabel('Notes', { exact: true })).toBeFocused();
    await form.getByLabel('Notes', { exact: true }).fill(reason);
    await confirm.click();
    await expect(cycles.dialog).toBeHidden();
    await cycles.open(title);
    await expect(cycles.dialog.locator('dl').first()).toContainText(reason);
  };
  await addCycle(lead, 'Dropped', [{ title: 'Dropped check', dataset: 'one' }]);
  await change('Dropped', 'Cancel', 'Scope was dropped');
  await expect(cycles.dialog.locator('.badge').first()).toHaveText('Cancelled');
  await expect(cycles.dialog.locator('details').filter({ hasText: /^v\d+ · /  })).toHaveCount(3);
  await cycles.close();
  await change('Cycle', 'Close', 'Everything passed');
  await expect(cycles.dialog.locator('.badge').first()).toHaveText('Closed');
  await cycles.close();
  await change('Cycle', 'Reopen', 'One more retest is needed');
  await expect(cycles.dialog.locator('.badge').first()).toHaveText('Active');
  await cycles.close();
  const manager = await as('run-reopen', 'RM');
  const rows = await decisions(manager);
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText('Invalidated');
  await expect(manager.getByRole('button', { name: 'Record deployment', exact: true })).toHaveCount(0);
});

test('AUT-QG-07-004-V01 / AUT-QG-07-004-V02 · an optional skip counts after approval, a mandatory one never @p0', async ({ as }) => {
  const tester = await as('run-skips', 'QA');
  await attempt(tester, 'Slot of ten 10', 'Skipped', 'Printer not available');
  const lead = await as('run-skips', 'QL');
  const figures = async (completion: string, rate: string) => {
    await release(lead);
    await expect(gate(lead, 'QG-01')).toContainText(completion);
    await expect(gate(lead, 'QG-02')).toContainText(rate);
  };
  await figures('9 of 10', '9 of 10');
  await expect(result(lead, 'QG-01')).toHaveText('Failed');
  await openSlot(lead, 'Slot of ten 10');
  await expect(lead.getByText('This skip waits for a QA Lead', { exact: false })).toBeVisible();
  await onSlot(lead, 'Approve skip', notes('The printer is out of scope'));
  await expect(lead.getByText('Skip approved by a QA Lead.')).toBeVisible();
  await figures('10 of 10', '9 of 9');
  await expect(result(lead, 'QG-01')).toHaveText('Passed');
  await navigate(lead, 'Audit history');
  await lead.getByRole('textbox', { name: 'Filter by action' }).fill('approve-skip');
  await expect(lead.getByRole('region', { name: 'Audit history' }).getByRole('row').filter({ hasText: 'The printer is out of scope' })).toContainText('QL fixture');

  await openSlot(tester, 'Slot of ten 9');
  await onSlot(tester, 'Retest');
  await attempt(tester, 'Slot of ten 9', 'Skipped', 'Skipped without approval');
  await openSlot(lead, 'Slot of ten 9');
  await expect(lead.getByText('A mandatory case that is skipped never passes the gate.')).toBeVisible();
  await expect(lead.getByRole('button', { name: 'Approve skip', exact: true })).toHaveCount(0);
  await figures('9 of 10', '8 of 9');
  await expect(result(lead, 'PG-03')).toHaveText('Failed');
});

test('AUT-QG-07-005-V02 / AUT-QG-12-004-V02 · retesting a passed slot withdraws the approvals, even when it passes again @p0', async ({ as }) => {
  const tester = await as('run-signed', 'QA');
  const manager = await as('run-signed', 'RM');
  await release(manager);
  await expect(manager.locator('.readiness')).toContainText('Eligible');
  await expect(manager.getByRole('button', { name: 'Record deployment', exact: true })).toBeEnabled();
  await openSlot(tester, 'Slot');
  await onSlot(tester, 'Retest');
  await expect(tester.locator('.slotHead')).toContainText('In Progress');
  await release(manager);
  await expect(result(manager, 'PG-03')).toHaveText('Failed');
  await expect(gate(manager, 'QG-02')).toContainText('0 of 1');
  await attempt(tester, 'Slot', 'Passed', 'Passed a second time');
  await expect(attempts(tester)).toHaveCount(2);
  const rows = await decisions(manager);
  await expect(result(manager, 'PG-03')).toHaveCount(0);
  for (const name of ['QA sign-off', 'Release authorization']) {
    await expect(rows.filter({ hasText: name })).toHaveCount(1);
    await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*SLOT-/s);
  }
  await expect(phase(manager)).toHaveText('Testing');
  await manager.getByRole('tab', { name: 'Gates', exact: true }).click();
  await expect(result(manager, 'PG-03')).toHaveText('Passed');
  await expect(manager.locator('.readiness')).not.toContainText('matches the current evidence');
  await expect(manager.getByRole('button', { name: 'Record deployment', exact: true })).toHaveCount(0);
});

test('AUT-QG-07-005-V03 · a lead corrects a wrong outcome with a reason and keeps the original @p0', async ({ as }) => {
  const tester = await as('run-correct', 'QA');
  await openSlot(tester, 'Slot');
  await expect(tester.getByRole('button', { name: 'Correct result', exact: true })).toHaveCount(0);
  const lead = await as('run-correct', 'QL');
  await openSlot(lead, 'Slot');
  await lead.getByRole('button', { name: 'Correct result', exact: true }).click();
  const form = lead.getByRole('form', { name: 'Correct result' });
  await form.getByLabel('Outcome', { exact: true }).selectOption('Failed');
  await form.getByRole('button', { name: 'Correct result', exact: true }).click();
  await expect(form.getByLabel('Notes', { exact: true })).toBeFocused();
  await form.getByLabel('Notes', { exact: true }).fill('The wrong outcome was entered: the total differs');
  await form.getByRole('button', { name: 'Correct result', exact: true }).click();
  await expect(attempts(lead)).toHaveCount(2);
  await expect(attempts(lead).first()).toContainText(/Failed.*The wrong outcome was entered.*QL fixture.*correction/s);
  await expect(attempts(lead).last()).toContainText(/Passed.*ok.*QA fixture/s);
  await expect(attempts(lead).last()).not.toContainText('correction');
  await release(lead);
  await expect(result(lead, 'PG-03')).toHaveText('Failed');
});

test('AUT-QG-07-011-V01 / AUT-QG-07-011-V02 / AUT-QG-12-003-V01 · completion and pass rate follow the counted slots, and no slot means no rate @p0', async ({ as }) => {
  const lead = await as('gates/mixed', 'QL');
  await release(lead);
  await expect(gate(lead, 'QG-01')).toContainText(/99.*99 of 100/s);
  await expect(result(lead, 'QG-01')).toHaveText('Failed');
  await expect(gate(lead, 'QG-02')).toContainText(/95\.92.*94 of 98/s);
  await navigate(lead, 'Overview');
  for (const [state, count] of [['Passed', 94], ['Failed', 2], ['Blocked', 1], ['Not Run', 1], ['Skipped', 2]]) {
    await expect(lead.getByRole('listitem').filter({ hasText: new RegExp('^' + state) }).first()).toContainText(count + ' of 100');
  }
  const empty = await as('gates/empty', 'QL');
  await release(empty);
  for (const key of ['QG-01', 'QG-02']) await expect(gate(empty, key)).toContainText('No evidence');
  await expect(result(empty, 'PG-02')).toHaveText('Failed');
  const skipped = await as('gates/all-skipped', 'QL');
  await release(skipped);
  await expect(gate(skipped, 'QG-01')).toContainText(/100.*3 of 3/s);
  await expect(result(skipped, 'QG-01')).toHaveText('Passed');
  await expect(gate(skipped, 'QG-02')).toContainText('No evidence');
  await expect(result(skipped, 'PG-02')).toHaveText('Failed');
  await expect(skipped.locator('.readiness')).toContainText('Blocked');
  const full = await as('gates/all-pass', 'QL');
  await release(full);
  await expect(gate(full, 'QG-01')).toContainText('5 of 5');
  await expect(result(full, 'QG-01')).toHaveText('Passed');
});

test('AUT-QG-07-014-V01 / AUT-QG-07-007-V02 / AUT-QG-13-006-V03 / E2E-10 · repeating an operation after a lost answer has one effect @p0', async ({ as }) => {
  const lead = await as('run-replay', 'QL');
  const tester = await as('run-replay', 'QA');
  await openSlot(tester, 'Slot');
  await onSlot(tester, 'Retest');
  const form = tester.getByRole('form', { name: 'Record attempt' });
  await form.getByLabel('Actual result').fill('Sent twice');
  await form.getByRole('radio', { name: 'Passed', exact: true }).check();
  const sent = await loseAnswer(tester, /\/records\/slots\/[^/]+\/commands$/);
  await save(tester).click();
  await expect(alert(tester)).toBeVisible();
  await expect(tester.getByText(/recorded as Passed/)).toHaveCount(0);
  await expect(form.getByLabel('Actual result')).toHaveValue('Sent twice');
  await save(tester).click();
  await expect(attempts(tester)).toHaveCount(2);
  expect(sent()).toBe(2);
  await tester.reload();
  await openSlot(tester, 'Slot');
  await expect(attempts(tester)).toHaveCount(2);
  await expect(attempts(tester).filter({ hasText: 'Sent twice' })).toHaveCount(1);

  // One report sent again under the same identity stays one run.
  const engineer = await as('run-replay', 'AE');
  const runs = new Repository(engineer, 'Automation runs');
  const values = { Title: 'Nightly run', Provider: 'nightly', 'External run ID': 'nightly-1', 'Candidate build': /RC1/, Environment: /QA/, 'Test results (JSON or JUnit XML)': '[{"name":"checkout","outcome":"Passed","observation":"Total is right"}]' };
  await runs.create(values);
  await runs.create(values);
  await expect(engineer.getByRole('region', { name: 'Automation runs', exact: true }).getByRole('button', { name: 'Nightly run', exact: true })).toHaveCount(1);

  const manager = await as('run-replay', 'RM');
  await lead.reload(); // Opened before the retest.
  await decide(lead, 'Evaluate');
  await decide(lead, 'Request QA review');
  await decide(lead, 'QA sign-off');
  await decide(manager, 'Authorize release');
  await release(manager);
  await manager.getByRole('button', { name: 'Record deployment', exact: true }).click();
  const dialog = manager.getByRole('dialog', { name: 'Record deployment' });
  await dialog.getByLabel('Notes', { exact: true }).fill('Fictional deployment');
  const confirmed = await loseAnswer(manager, /\/records\/releases\/[^/]+\/commands$/);
  await dialog.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(confirmed()).toBe(2);
  const rows = await decisions(manager);
  await expect(phase(manager)).toHaveText('Released');
  await expect(rows.filter({ hasText: 'Deployment recorded' })).toHaveCount(1);
  await navigate(lead, 'Audit history');
  await lead.getByRole('textbox', { name: 'Search by record key' }).fill('REL-');
  await lead.getByRole('textbox', { name: 'Filter by action' }).fill('deploy');
  await expect(lead.getByRole('region', { name: 'Audit history' }).getByRole('row')).toHaveCount(2);
});

test('AUT-QG-07-012-V01 / AUT-QG-07-013-V01 · a tester filter and a mixed batch count each slot once @p1', async ({ as }) => {
  const lead = await as('run-testers', 'QL');
  const cycles = new Repository(lead, 'Test cycles');
  await cycles.open('Ten slots');
  const progress = cycles.dialog.getByRole('region', { name: 'Cycle progress' });
  await expect(progress).toContainText(/Completion 50.*5 of 10/s);
  for (const [name, text] of [['QA fixture', /4 of 4/], ['QA2 fixture', /1 of 6/]] as const) {
    await progress.getByLabel('Tester').selectOption({ label: name });
    await expect(progress).toContainText(text);
  }
  await progress.getByLabel('Tester').selectOption('');
  await expect(progress).toContainText('5 of 10');
  await cycles.close();

  // QA2 selects two of their own slots and one that belongs to somebody else.
  const tester = await as('run-testers', 'QA2');
  await navigate(tester, 'Execution runner');
  await tester.getByRole('checkbox', { name: 'Assigned to me' }).uncheck();
  await choose(tester, 'Filter by test cycle', /Ten slots/);
  await tester.getByRole('button', { name: 'Select several', exact: true }).click();
  const slot = (n: number) => tester.getByRole('region', { name: 'Test slots' }).getByRole('listitem').filter({ hasText: new RegExp(`Slot of ten ${n}(?!\\d)`) });
  for (const n of [6, 7, 4]) await slot(n).getByRole('checkbox').check();
  await tester.getByLabel('Outcome for all', { exact: true }).selectOption('Passed');
  await tester.getByLabel('What was observed', { exact: true }).fill('Checked together');
  await tester.getByRole('button', { name: 'Apply to 3', exact: true }).click();
  const outcome = tester.getByRole('status').filter({ hasText: 'refused' });
  await expect(outcome.getByRole('heading')).toHaveText('2 saved, 1 refused');
  await expect(outcome.getByRole('listitem').filter({ hasText: 'Rejected' })).toContainText('This slot belongs to another tester.');
  await tester.getByRole('button', { name: 'Stop selecting', exact: true }).click();
  await openSlot(tester, 'Slot of ten 4');
  await expect(attempts(tester)).toHaveCount(1);
  await openSlot(tester, 'Slot of ten 6');
  await expect(attempts(tester)).toHaveCount(1);
  await expect(attempts(tester)).toContainText('Checked together');
  await expect(tester.locator('.slotHead')).toContainText('7 of 10');
});

test('AUT-QG-07-009-V01 / AUT-QG-04-008-V01 · evidence files are checked, counted and private @p1', async ({ as }) => {
  const tester = await as('run-files', 'QA');
  await openSlot(tester, 'Slot');
  const files = tester.getByRole('region', { name: 'Files' });
  const input = files.getByLabel('Attach a file', { exact: true });
  const text = (name: string, body: string | Buffer) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(body) });
  await input.setInputFiles(text('large.txt', Buffer.alloc(2 * 1024 * 1024 + 1, 'a')));
  await expect(files.getByRole('alert')).toBeVisible();
  await input.setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: Buffer.from('<script>not a picture</script>') });
  await expect(files.getByRole('alert')).toContainText('the content must match the file type');
  await expect(files.getByRole('listitem')).toHaveCount(0);
  for (let n = 1; n <= 5; n++) {
    await input.setInputFiles(text(`evidence-${n}.txt`, 'Observed line ' + n));
    await expect(files.getByRole('listitem')).toHaveCount(n);
  }
  await expect(input).toHaveCount(0);
  const link = (await files.getByRole('link', { name: 'evidence-3.txt', exact: true }).getAttribute('href'))!;
  const own = await tester.request.get(link);
  expect(await own.text()).toBe('Observed line 3');
  expect(own.headers()['content-disposition']).toContain('attachment');
  const foreign = await as('run-close', 'QA2');
  expect((await foreign.request.get(link)).status()).toBe(404);
  const lead = await as('run-files', 'QL');
  expect((await lead.request.get(link)).status()).toBe(200);

  const manager = await as('run-files', 'PM');
  const requirements = new Repository(manager, 'Requirements');
  await requirements.open('Req');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  await requirements.dialog.getByLabel('Attach a file', { exact: true }).setInputFiles({ name: 'scope.pdf', mimeType: 'application/pdf', buffer: pdf });
  const scope = (await requirements.dialog.getByRole('link', { name: 'scope.pdf', exact: true }).getAttribute('href'))!;
  expect(Buffer.compare(await (await manager.request.get(scope)).body(), pdf)).toBe(0);
  expect((await foreign.request.get(scope)).status()).toBe(404);
});
