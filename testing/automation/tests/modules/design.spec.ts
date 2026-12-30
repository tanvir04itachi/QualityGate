import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/people';
import { addCycle, addSlot, approve, attempt, attempts, choose, close, command, decisions, draft, fill, notes, openRecord, openSlot, phase, save, status, tick, version } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true }).getByRole('row').filter({ hasText: /[A-Z]+-\d+/ });
const matrix = (page: Page) => page.getByRole('region', { name: 'Traceability matrix' }).getByRole('row');
const row = (page: Page, title: string) => matrix(page).filter({ has: page.getByRole('button', { name: title, exact: true }) });

test('AUT-QG-04-003-V01 / AUT-QG-04-003-V02 · a changed requirement is a new version that must be reviewed again @p0', async ({ as }) => {
  const [author, lead, manager] = [await as('design-req', 'PM'), await as('design-req', 'QL'), await as('design-req', 'RM')];
  await command(author, 'Requirements', 'Req', 'Revise', fill({ Acceptance: 'The receipt also shows the tax' }));
  let dialog = await openRecord(author, 'Requirements', 'Req');
  await expect(dialog.locator('.badge').first()).toHaveText('Draft');
  await expect(dialog.locator('dl').first()).toContainText('The receipt also shows the tax');
  const approved = await version(dialog, /^v3 · approve/);
  await expect(approved.locator('dl')).toContainText(/Approved/);
  await expect(approved.locator('dl')).toContainText(/Acceptance\s*v1/);
  await expect(approved.locator('dl')).toContainText('QL fixture');
  await dialog.getByText('Compare two versions', { exact: true }).click();
  await expect(dialog.getByRole('region', { name: 'Changes between versions' })).toContainText(/Acceptance.*v1.*The receipt also shows the tax/s);
  await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  await close(dialog);

  await approve(author, lead, 'Requirements', 'Req');
  dialog = await openRecord(lead, 'Test cases', 'Case');
  await expect(dialog.locator('.badge').first()).toHaveText('Needs Review');
  await expect(dialog.getByText('A linked requirement changed', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Trace links' })).toContainText('outdated: a newer version exists');
  await close(dialog);
  await navigate(lead, 'Traceability matrix');
  await expect(row(lead, 'Req')).toContainText('Stale');
  await openSlot(lead, 'Slot');
  await expect(attempts(lead)).toHaveCount(1);
  await expect(attempts(lead)).toContainText('Passed');
  const rows = await decisions(manager);
  await expect(phase(manager)).toHaveText('Testing');
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*REQ-/s);
  await expect(manager.getByRole('button', { name: 'Record deployment', exact: true })).toHaveCount(0);
});

test('AUT-QG-04-004-V01 / AUT-QG-04-004-V02 / AUT-QG-06-007-V01 / AUT-QG-04-006-V01 / AUT-QG-04-007-V01 / AUT-QG-04-005-V01 · trace links join exact approved versions and history keeps them @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [author, lead, tester] = [await as('design-links', 'PM'), await as('design-links', 'QL'), await as('design-links', 'QA')];
  const requirements = new Repository(author, 'Requirements');
  await requirements.create({ Title: 'Refund', Acceptance: 'The refund is recorded', Priority: 'P1' });
  await requirements.create({ Title: 'Only a draft', Acceptance: 'Not reviewed yet' });
  await requirements.create({ Title: 'Dropped', Acceptance: 'Not needed' });
  await approve(author, lead, 'Requirements', 'Refund');
  await command(author, 'Requirements', 'Dropped', 'Archive', notes('Out of scope'));
  await new Repository(tester, 'Test cases').create({ Title: 'Refund case', Steps: 'Refund an order', 'Expected result': 'It is recorded' });
  // A draft case cannot be linked at all.
  let dialog = await openRecord(tester, 'Test cases', 'Refund case');
  await expect(dialog.getByRole('button', { name: 'Link requirement', exact: true })).toHaveCount(0);
  await close(dialog);
  await approve(tester, lead, 'Test cases', 'Refund case');

  dialog = await openRecord(tester, 'Test cases', 'Refund case');
  await dialog.getByRole('button', { name: 'Link requirement', exact: true }).click();
  const choices = dialog.getByRole('combobox', { name: 'Requirement', exact: true }).getByRole('option');
  await expect(choices).toHaveCount(3);
  await expect(choices.filter({ hasText: /· (Req|Refund) \(Approved\)/ })).toHaveCount(2);
  await close(dialog);
  const link = (title: string, requirement: RegExp) => command(tester, 'Test cases', title, 'Link requirement', form => choose(form, 'Requirement', requirement));
  await link('Refund case', /· Refund \(/);
  await link('Refund case', /· Req \(/);
  await link('Case', /· Refund \(/);
  await navigate(tester, 'Traceability matrix');
  for (const title of ['Req', 'Refund']) await expect(row(tester, title).getByRole('cell').nth(1).getByRole('button')).toHaveText([/^TC-\d+ v3$/, /^TC-\d+ v3$/]);
  await expect(row(tester, 'Only a draft').getByRole('cell').nth(1)).toHaveText('None');
  const results = await row(tester, 'Refund').getByRole('cell').nth(2).innerText();
  expect(results.match(/SLOT-\d+/g)).toHaveLength(1); // The new case has no result of its own.

  dialog = await openRecord(tester, 'Test cases', 'Refund case');
  await dialog.getByRole('button', { name: 'Link requirement', exact: true }).click();
  const form = dialog.getByRole('form', { name: 'Link requirement' });
  await choose(form, 'Requirement', /· Refund \(/);
  await form.getByRole('button', { name: 'Link requirement', exact: true }).click();
  await expect(form.getByRole('alert')).toHaveText('This case version is already linked to that requirement revision.');
  await close(dialog);
  dialog = await openRecord(tester, 'Test cases', 'Refund case');
  await expect(dialog.getByRole('region', { name: 'Trace links' }).getByRole('listitem')).toHaveCount(2);
  await close(dialog);

  // Removing a link changes the current picture, not the released one.
  dialog = await openRecord(tester, 'Test cases', 'Case');
  const links = dialog.getByRole('region', { name: 'Trace links' });
  await expect(links.getByRole('listitem')).toHaveCount(2);
  await links.getByRole('listitem').filter({ hasText: '· Req' }).getByRole('button', { name: /^Unlink/ }).click();
  const unlink = links.getByRole('form');
  await unlink.getByRole('button', { name: 'Unlink requirement', exact: true }).click();
  await expect(unlink.getByLabel('Notes', { exact: true })).toBeFocused();
  await unlink.getByLabel('Notes', { exact: true }).fill('Covered by the refund case');
  await unlink.getByRole('button', { name: 'Unlink requirement', exact: true }).click();
  await expect(links.getByRole('listitem')).toHaveCount(1);
  await close(dialog);
  await navigate(tester, 'Traceability matrix');
  await expect(row(tester, 'Req').getByRole('cell').nth(1).getByRole('button')).toHaveCount(1);
  await expect(row(tester, 'Req').getByRole('cell').nth(2)).toHaveText('None');
  await tester.getByRole('combobox', { name: 'Scope' }).selectOption({ index: 1 });
  await expect(row(tester, 'Refund')).toHaveCount(0);
  await expect(row(tester, 'Req').getByRole('cell').nth(1).getByRole('button')).toHaveCount(1);
  await expect(row(tester, 'Req').getByRole('cell').nth(2)).toContainText('Passed');

  // Dependencies point one way.
  const depend = async (title: string, on: RegExp) => {
    const record = await openRecord(author, 'Requirements', title);
    await record.getByRole('button', { name: 'Revise', exact: true }).click();
    const revise = record.getByRole('form', { name: 'Revise', exact: true });
    await tick(on)(revise);
    await revise.getByRole('button', { name: 'Revise', exact: true }).click();
    return { record, revise };
  };
  await requirements.create({ Title: 'Second draft', Acceptance: 'Follows the first' });
  dialog = await openRecord(author, 'Requirements', 'Only a draft');
  await dialog.getByRole('button', { name: 'Revise', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: /Second draft/ })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /Only a draft|Dropped/ })).toHaveCount(0);
  await close(dialog);
  await expect((await depend('Only a draft', /Second draft/)).record).toBeHidden();
  const circle = await depend('Second draft', /Only a draft/);
  await expect(circle.revise.getByRole('alert')).toBeVisible();
  await close(circle.record);
  dialog = await openRecord(author, 'Requirements', 'Second draft');
  await expect(dialog.getByText('Revision 1', { exact: true })).toBeVisible();
  await close(dialog);

  // Archiving can be cancelled, keeps its links, and removes the record from new work.
  dialog = await openRecord(author, 'Requirements', 'Refund');
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(dialog.getByText('What this affects')).toBeVisible();
  await expect(dialog.locator('.notice')).toContainText('Refund case');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog.locator('.badge').first()).toHaveText('Approved');
  await close(dialog);
  await command(author, 'Requirements', 'Refund', 'Archive', notes('Refunds moved elsewhere'));
  dialog = await openRecord(author, 'Requirements', 'Refund');
  await expect(dialog.locator('.badge').first()).toHaveText('Archived');
  await expect(dialog.getByRole('region', { name: 'Trace links' }).getByRole('listitem')).toHaveCount(2);
  await close(dialog);
  dialog = await draft(author, 'Test plans');
  await expect(dialog.getByRole('checkbox', { name: /· Req/ })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /Refund|Dropped/ })).toHaveCount(0);
  await close(dialog);

  // The list narrows by every filter at once.
  await navigate(author, 'Requirements');
  await author.getByRole('textbox', { name: 'Search records' }).fill('refu');
  await author.getByRole('combobox', { name: 'Filter by priority' }).selectOption('P1');
  await author.getByRole('combobox', { name: 'Filter by status' }).selectOption('Archived');
  await expect(list(author, 'Requirements')).toHaveCount(1);
  await author.getByRole('combobox', { name: 'Filter by priority' }).selectOption('P3');
  await expect(author.getByText('No matching records.')).toBeVisible();
  await author.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(list(author, 'Requirements')).toHaveCount(5);
  const key = /REQ-\d+/.exec(await list(author, 'Requirements').filter({ hasText: 'Second draft' }).innerText())![0];
  await author.getByRole('textbox', { name: 'Search records' }).fill(key);
  await expect(list(author, 'Requirements')).toHaveCount(1);
});

test('AUT-QG-05-001-V02 / AUT-QG-05-002-V01 / AUT-QG-05-002-V02 / AUT-QG-05-003-V01 / AUT-QG-05-003-V02 / AUT-QG-05-004-V01 / AUT-QG-05-005-V01 / AUT-QG-05-006-V01 / AUT-QG-05-007-V01 · a plan is reviewed, activated and completed in order @p0', async ({ as }) => {
  test.setTimeout(180_000);
  const [author, lead, tester] = [await as('design-plan', 'PM'), await as('design-plan', 'QL'), await as('design-plan', 'QA')];
  const view = 'Test plans';
  let dialog = await draft(author, view, fill({ Title: 'Autumn plan', Objective: 'Check the autumn release', 'Start date': '2031-01-12', 'End date': '2031-01-10' }));
  await expect(dialog.getByRole('checkbox', { name: /QA fixture/ })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: /DEV fixture|foreign/i })).toHaveCount(0);
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('End date precedes start date.');
  await close(dialog);
  await expect(list(author, view)).toHaveCount(1);
  for (const [title, end] of [['Same day', '2031-01-10'], ['Autumn plan', '2031-01-12']]) {
    dialog = await draft(author, view, fill({ Title: title, Objective: 'Check the autumn release', 'Start date': '2031-01-10', 'End date': end }));
    if (title === 'Autumn plan') {
      await fill({ Likelihood: '5', Impact: '5', Mitigation: 'A second tester' })(dialog);
      expect(await dialog.getByLabel('Likelihood', { exact: true }).getByRole('option').allInnerTexts()).toEqual(['Not set', '1', '2', '3', '4', '5']);
      await tick(/QA2 fixture/)(dialog);
      await choose(dialog, 'Owner', /^QL fixture/);
    }
    await save(dialog);
    await expect(dialog).toBeHidden();
  }
  dialog = await openRecord(author, view, 'Autumn plan');
  for (const text of [/Risk score\s*25/, /A second tester/, /QL fixture/, /QA2 fixture/]) await expect(dialog.locator('dl').first()).toContainText(text);
  await expect(dialog.getByRole('button', { name: 'Activate', exact: true })).toHaveCount(0);
  // An empty scope cannot be reviewed.
  await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
  await dialog.getByRole('form').getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Select requirements or modules for the plan scope.');
  await close(dialog);
  await command(author, view, 'Autumn plan', 'Revise', tick(/· Req/));

  await command(author, view, 'Autumn plan', 'Submit');
  dialog = await openRecord(author, view, 'Autumn plan');
  for (const name of ['Approve', 'Reject', 'Activate']) await expect(dialog.getByRole('button', { name, exact: true })).toHaveCount(0);
  await close(dialog);
  dialog = await openRecord(lead, view, 'Autumn plan');
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
  const reject = dialog.getByRole('form', { name: 'Reject', exact: true });
  await reject.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(reject.getByLabel('Notes', { exact: true })).toBeFocused();
  await reject.getByLabel('Notes', { exact: true }).fill('Clarify the exit gate');
  await reject.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(dialog).toBeHidden();
  dialog = await openRecord(author, view, 'Autumn plan');
  await expect(dialog.locator('.badge').first()).toHaveText('Draft');
  await expect((await version(dialog, /· reject ·/)).locator('dl')).toContainText('Clarify the exit gate');
  await close(dialog);

  // Leaving a half-typed form saves nothing.
  dialog = await openRecord(author, view, 'Autumn plan');
  await dialog.getByRole('button', { name: 'Revise', exact: true }).click();
  await dialog.getByLabel('Objective', { exact: true }).fill('Never saved');
  await close(dialog);
  await navigate(author, 'Requirements');
  dialog = await openRecord(author, view, 'Autumn plan');
  await expect(dialog.locator('dl').first()).toContainText('Check the autumn release');
  await expect(dialog).not.toContainText('Never saved');
  await close(dialog);
  await command(author, view, 'Autumn plan', 'Revise', fill({ 'Exit criteria': 'Every mandatory case has passed' }));
  await author.reload();
  dialog = await openRecord(author, view, 'Autumn plan');
  await expect(dialog.locator('dl').first()).toContainText('Every mandatory case has passed');
  await close(dialog);
  await approve(author, lead, view, 'Autumn plan');
  dialog = await openRecord(author, view, 'Autumn plan');
  await expect((await version(dialog, /· approve ·/)).locator('dl')).toContainText('QL fixture');
  await close(dialog);
  await command(author, view, 'Autumn plan', 'Activate');

  // Two cycles report into one plan.
  const cycles = new Repository(lead, 'Test cycles');
  for (const [title, count] of [['North', 2], ['South', 1]] as const) {
    await cycles.create({ Title: title, 'Test plan': /Autumn plan/, 'Candidate build': /RC1/, Environment: /QA/ });
    for (let n = 1; n <= count; n++) await expect(await addSlot(lead, title, { title: `${title} ${n}`, dataset: 'set ' + n })).toBeHidden();
    await command(lead, 'Test cycles', title, 'Start');
  }
  await attempt(tester, 'North 1', 'Passed', 'Fine');
  dialog = await openRecord(author, view, 'Autumn plan');
  const progress = dialog.getByRole('region', { name: 'Plan progress' });
  await expect(progress).toContainText('Completion 33.33% (1 of 3)');
  await expect(progress.getByRole('listitem').filter({ hasText: 'North' })).toContainText('50% (1 of 2)');
  await expect(progress.getByRole('listitem').filter({ hasText: 'South' })).toContainText('0% (0 of 1)');
  await expect(progress.getByRole('listitem')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Archive', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Complete', exact: true }).click();
  await dialog.getByRole('form').getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Close or cancel outstanding cycles.');
  await close(dialog);

  await attempt(tester, 'North 2', 'Passed', 'Fine');
  await command(lead, 'Test cycles', 'North', 'Close', notes('All answered'));
  dialog = await openRecord(lead, 'Test cycles', 'South');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.getByRole('form').getByLabel('Notes', { exact: true }).fill('The southern scope was retired');
  await dialog.getByRole('form').locator('button.primary').click();
  await expect(dialog).toBeHidden();
  await command(author, view, 'Autumn plan', 'Complete');
  await status(author, view, 'Autumn plan', 'Completed');
  dialog = await openRecord(lead, 'Test cycles', 'South');
  await expect(dialog.locator('dl').first()).toContainText('The southern scope was retired');
  await close(dialog);
  await command(author, view, 'Autumn plan', 'Archive', notes('Finished'));
  dialog = await draft(lead, 'Test cycles');
  await expect(dialog.getByLabel('Test plan', { exact: true }).getByRole('option', { name: /· Plan \(Active\)/ })).toHaveCount(1);
  await expect(dialog.getByLabel('Test plan', { exact: true })).not.toContainText('Autumn plan');
  await close(dialog);

  // A plan with a running cycle is fixed, and so is the cycle: neither takes new scope.
  dialog = await openRecord(author, view, 'Plan');
  await expect(dialog.locator('.badge').first()).toHaveText('Active');
  await expect(dialog.getByRole('button', { name: 'Revise', exact: true })).toHaveCount(0);
  await close(dialog);
  dialog = await openRecord(lead, 'Test cycles', 'Cycle');
  await expect(dialog.getByRole('region', { name: 'Cycle progress' })).toContainText('1 of 1');
  await close(dialog);
  dialog = await draft(lead, 'Execution runner');
  await expect(dialog.getByLabel('Test cycle', { exact: true })).toBeEnabled();
  await expect(dialog.getByLabel('Test cycle', { exact: true })).not.toContainText('· Cycle (');
});

test('AUT-QG-06-003-V02 / AUT-QG-06-004-V01 / AUT-QG-06-004-V02 / AUT-QG-06-005-V01 / AUT-QG-06-008-V01 · a case keeps its approved version while new ones are written @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, second, lead] = [await as('design-case', 'QA'), await as('design-case', 'QA2'), await as('design-case', 'QL')];
  const view = 'Test cases';
  await new Repository(tester, view).create({ Title: 'Late order', Steps: 'Order after six', 'Expected result': 'A message' });
  await command(tester, view, 'Late order', 'Submit');
  await command(lead, view, 'Late order', 'Reject', notes('The expected result lacks detail'));
  let dialog = await openRecord(tester, view, 'Late order');
  await expect(dialog.locator('.badge').first()).toHaveText('Rejected');
  await expect(dialog.locator('dl').first()).toContainText('The expected result lacks detail');
  for (const name of ['Approve', 'Submit']) await expect(dialog.getByRole('button', { name, exact: true })).toHaveCount(0);
  await close(dialog);
  await command(tester, view, 'Late order', 'Revise', fill({ 'Expected result': 'The next working day is shown' }));
  await approve(tester, lead, view, 'Late order');
  dialog = await openRecord(tester, view, 'Late order');
  await expect(dialog.locator('.badge').first()).toHaveText('Approved');
  await expect((await version(dialog, /^v3 · reject/)).locator('dl')).toContainText(/A message/);
  await dialog.getByText('Compare two versions', { exact: true }).click();
  await dialog.getByRole('combobox', { name: /^Earlier version/ }).selectOption('3');
  await expect(dialog.getByRole('region', { name: 'Changes between versions' })).toContainText(/A message.*The next working day is shown/s);
  await close(dialog);

  // Two people change the approved case at the same time.
  const editors = [tester, second];
  for (const [i, page] of editors.entries()) {
    const record = await openRecord(page, view, 'Case');
    await record.getByRole('button', { name: 'Revise', exact: true }).click();
    await record.getByRole('form').getByLabel('Steps', { exact: true }).fill('Step B by editor ' + i);
  }
  await Promise.all(editors.map(page => page.getByRole('dialog').getByRole('form').getByRole('button', { name: 'Revise', exact: true }).click()));
  const refused = (page: Page) => page.getByRole('dialog').getByRole('alert');
  await expect.poll(async () => (await Promise.all(editors.map(page => refused(page).count()))).reduce((a, b) => a + b, 0)).toBe(1);
  const loser = (await refused(tester).count()) ? 0 : 1;
  await expect(refused(editors[loser])).toContainText('Record changed. Refresh and try again. Your entries are kept.');
  await expect(editors[loser].getByRole('dialog').getByLabel('Steps', { exact: true })).toHaveValue('Step B by editor ' + loser);
  await close(editors[loser].getByRole('dialog'));
  dialog = await openRecord(lead, view, 'Case');
  await expect(dialog.locator('.badge').first()).toHaveText('Draft');
  await expect(dialog.getByText('Revision 4', { exact: true })).toBeVisible();
  await expect(dialog.locator('dl').first()).toContainText('Step B by editor ' + (1 - loser));
  await expect((await version(dialog, /^v3 · approve/)).locator('dl')).toContainText(/Steps\s*v1/);
  await close(dialog);
  await openSlot(lead, 'Slot');
  await expect(lead.locator('.slotHead')).toContainText('v3');
  await expect(lead.getByRole('main')).not.toContainText('Step B');
  await expect(attempts(lead)).toContainText('Passed');

  // A copy starts without results or links.
  await openSlot(tester, 'Slot');
  dialog = await openRecord(tester, view, 'Late order');
  await dialog.getByRole('button', { name: 'Clone case', exact: true }).click();
  await dialog.getByRole('form').getByLabel('Title', { exact: true }).fill('Early order');
  await dialog.getByRole('form').getByRole('button', { name: 'Clone case', exact: true }).click();
  await expect(dialog).toBeHidden();
  dialog = await openRecord(tester, view, 'Early order');
  await expect(dialog.locator('.badge').first()).toHaveText('Draft');
  await expect(dialog.locator('dl').first()).toContainText('The next working day is shown');
  await expect(dialog.getByText('Not linked to a requirement yet.')).toBeVisible();
  const copy = await dialog.locator('small').first().innerText();
  await close(dialog);
  dialog = await openRecord(tester, view, 'Late order');
  expect(await dialog.locator('small').first().innerText()).not.toBe(copy);
  await expect(dialog.locator('.badge').first()).toHaveText('Approved');
  await close(dialog);

  // An archived case leaves new work but keeps what was run.
  await addCycle(lead, 'Late cycle', [{ title: 'Late check', dataset: 'one', case: /· Late order \(/ }]);
  await attempt(tester, 'Late check', 'Passed', 'The next day is shown');
  await command(tester, view, 'Late order', 'Archive', notes('Replaced'));
  await status(tester, view, 'Late order', 'Archived');
  await navigate(tester, view);
  await tester.getByRole('combobox', { name: 'Filter by status' }).selectOption('Archived');
  await expect(list(tester, view)).toHaveCount(1);
  await openSlot(tester, 'Late check');
  await expect(tester.getByRole('main')).toContainText('Order after six');
  await expect(attempts(tester)).toContainText('The next day is shown');
  dialog = await draft(lead, 'Execution runner');
  await expect(dialog.getByLabel('Test case', { exact: true })).toBeEnabled();
  await expect(dialog.getByLabel('Test case', { exact: true })).not.toContainText('Late order');
});

test('AUT-QG-06-001-V01 / AUT-QG-06-001-V02 / AUT-QG-06-006-V02 / AUT-QG-06-011-V01 / AUT-QG-06-011-V02 / AUT-QG-06-012-V01 · folders, long lists, imports and exports stay exact @p1', async ({ as }) => {
  test.setTimeout(150_000);
  const page = await as('design-repo', 'QA');
  const folders = new Repository(page, 'Case folders');
  await folders.create({ Title: 'Checkout Regression' });
  await folders.create({ Title: 'Payments', 'Parent folder': /Checkout Regression/ });
  await folders.create({ Title: 'Archive room' });
  let dialog = await draft(page, 'Case folders', fill({ Title: 'payments' }));
  await choose(dialog, 'Parent folder', /Checkout Regression/);
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('Name already exists in this location.');
  await close(dialog);
  dialog = await openRecord(page, 'Case folders', 'Checkout Regression');
  await dialog.getByRole('button', { name: 'Move folder', exact: true }).click();
  const move = dialog.getByRole('form', { name: 'Move folder' });
  const parents = move.getByLabel('Parent folder', { exact: true });
  await expect(parents.getByRole('option')).toHaveCount(3); // Not set and the two other folders of this project.
  await expect(parents).not.toContainText('Checkout Regression');
  await choose(move, 'Parent folder', /Payments/);
  await move.getByRole('button', { name: 'Move folder', exact: true }).click();
  await expect(move.getByRole('alert')).toHaveText('A folder cannot move beneath itself or its descendant.');
  await close(dialog);
  await new Repository(page, 'Test cases').create({ Title: 'Filed case', Steps: 'Pay', 'Expected result': 'Paid', 'Case folder': /Payments/ });
  const tree = async (path: RegExp) => {
    await navigate(page, 'Case folders');
    await page.getByRole('tab', { name: 'Tree', exact: true }).click();
    await expect(page.locator('ul.tree').first()).toHaveText(path);
    await page.getByRole('tab', { name: 'Folders', exact: true }).click();
  };
  await tree(/Checkout Regression.*0 cases\s*Payments.*1 case\s*TC-\d+ · Filed case/s);
  await command(page, 'Case folders', 'Payments', 'Move folder', form => choose(form, 'Parent folder', /Archive room/));
  await page.reload();
  await tree(/Archive room.*Payments.*Filed case.*Checkout Regression|Checkout Regression.*0 cases\s*Archive room.*Payments.*Filed case/s);

  await navigate(page, 'Test cases');
  const rows = list(page, 'Test cases');
  await page.getByRole('textbox', { name: 'Search records' }).fill('Listed case');
  await expect(page.getByText('Page 1 of 5')).toBeVisible();
  await expect(rows).toHaveCount(25);
  const seen = new Set<string>();
  for (let n = 1; n <= 5; n++) {
    await expect(page.getByText(`Page ${n} of 5`)).toBeVisible();
    await expect(rows).toHaveCount(n < 5 ? 25 : 4);
    for (const text of await rows.locator('small').allInnerTexts()) seen.add(text);
    if (n < 5) await page.getByRole('button', { name: 'Next page' }).click();
  }
  expect(seen.size).toBe(104);
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByText('Page 4 of 5')).toBeVisible();
  for (const length of [199, 200]) {
    await page.getByRole('textbox', { name: 'Search records' }).fill('q'.repeat(length));
    await expect(page.getByText('No matching records.')).toBeVisible();
  }
  await page.getByRole('textbox', { name: 'Search records' }).fill('q'.repeat(201));
  await expect(page.getByText('No matching records.').or(page.getByRole('main').getByRole('alert')).first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Search records' }).fill('');
  await expect(page.getByText('Page 1 of 5')).toBeVisible();

  // Nothing is stored before the preview is confirmed.
  const watcher = await as('design-repo', 'QL');
  const count = async (text: string, expected: number) => {
    await navigate(watcher, 'Requirements');
    await navigate(watcher, 'Test cases');
    await watcher.getByRole('textbox', { name: 'Search records' }).fill(text);
    if (expected) await expect(list(watcher, 'Test cases')).toHaveCount(expected);
    else await expect(watcher.getByText('No matching records.')).toBeVisible();
  };
  await page.getByRole('tab', { name: 'Import and export', exact: true }).click();
  const input = page.getByLabel('CSV or Excel file', { exact: true });
  const csv = (body: string) => input.setInputFiles({ name: 'cases.csv', mimeType: 'text/csv', buffer: Buffer.from('title,steps,expected,priority,type\n' + body) });
  const preview = page.getByRole('region', { name: 'Import preview' }).getByRole('row');
  await csv('Imported one,Open,Opened,P1,Functional\nImported two,Close,Closed,P2,Smoke\n');
  await expect(preview).toHaveCount(3);
  await expect(page.getByText('2 rows: 2 valid, 0 with errors, 0 already in the project.')).toBeVisible();
  await count('Imported', 0);
  await page.getByRole('button', { name: /^Create 2/ }).click();
  await expect(page.getByText('2 cases were created as drafts.')).toBeVisible();
  await count('Imported', 2);
  await csv('Imported one,Open,Opened,P1,Functional\nNo steps,,Opened,P1,Functional\nWrong type,Open,Opened,P1,Sideways\nImported three,Open,Opened,P9,Functional\n');
  await expect(page.getByText('4 rows: 0 valid, 3 with errors, 1 already in the project.')).toBeVisible();
  await expect(preview.nth(1)).toContainText(/Duplicate/);
  for (const n of [2, 3, 4]) await expect(preview.nth(n)).toContainText('Invalid');
  await expect(page.getByRole('button', { name: 'Fix the rows with errors first' })).toBeDisabled();
  await count('Imported', 2);
  await csv('Imported one,Open,Opened,P1,Functional\nImported three,Open,Opened,P1,Functional\n');
  await page.getByRole('button', { name: /^Create 1/ }).click();
  await expect(page.getByText('1 case was created as drafts.').or(page.getByText('1 case was created', { exact: false })).first()).toBeVisible();
  await count('Imported', 3);

  // An exported workbook is a valid import file for the same columns, and holds this project only.
  const href = (await page.getByRole('link', { name: 'Export cases (CSV)' }).getAttribute('href'))!;
  const exported = await (await page.request.get(href)).text();
  expect(exported.match(/^"?TC-\d+/gm)).toHaveLength(109);
  expect(exported).toContain('Imported three');
  const foreign = await as('design-case', 'QA');
  expect((await foreign.request.get(href)).status()).toBe(404);
});

test('AUT-QG-06-009-V01 / AUT-QG-06-010-V01 / AUT-QG-06-013-V01 · shared steps, custom fields and mappings keep the version they were used with @p1', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, lead, engineer] = [await as('design-fields', 'QA'), await as('design-fields', 'QL'), await as('design-fields', 'AE')];
  const part = async (page: Page, tab: string) => { await navigate(page, 'Test cases'); await page.getByRole('tab', { name: tab, exact: true }).click(); };
  const add = async (page: Page, tab: string, values: Record<string, string>) => {
    await part(page, tab);
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    await fill(values)(page.getByRole('dialog'));
    await save(page.getByRole('dialog'));
    await expect(page.getByRole('dialog')).toBeHidden();
  };
  await add(tester, 'Reusable steps', { Title: 'Sign-in steps', Steps: 'Open the sign-in page' });
  await add(lead, 'Custom fields', { Title: 'QA Region', Name: 'qa_region', Type: 'choice', Options: 'North\nSouth' });
  for (const page of [tester, lead]) await part(page, 'Cases');
  let dialog = await draft(tester, 'Test cases', fill({ Title: 'Region case', Steps: 'Choose a region', 'Expected result': 'It is shown', Datasets: 'Valid\nInvalid\nValid', 'QA Region': 'North' }));
  await tick(/Sign-in steps/)(dialog);
  await save(dialog);
  await expect(dialog).toBeHidden();
  await approve(tester, lead, 'Test cases', 'Region case');
  dialog = await openRecord(tester, 'Test cases', 'Region case');
  const data = dialog.locator('dl').first();
  await expect(data).toContainText('Valid');
  await expect(data.getByText('Valid', { exact: true })).toHaveCount(1);
  await expect(data).toContainText('Invalid');
  await expect(data.getByText('Sign-in steps', { exact: false }).first()).toBeVisible();
  await close(dialog);

  // The shared set and the field change; the approved case does not.
  await part(tester, 'Reusable steps');
  await tester.getByRole('button', { name: 'Sign-in steps', exact: true }).click();
  await dialog.getByRole('button', { name: 'Revise', exact: true }).click();
  await dialog.getByRole('form').getByLabel('Steps', { exact: true }).fill('Open the new sign-in page');
  await dialog.getByRole('form').getByRole('button', { name: 'Revise', exact: true }).click();
  await expect(dialog).toBeHidden();
  await part(lead, 'Custom fields');
  await lead.getByRole('button', { name: 'QA Region', exact: true }).click();
  await lead.getByRole('dialog').getByRole('button', { name: 'Retire', exact: true }).click();
  await notes('Replaced by a longer list')(lead.getByRole('dialog').getByRole('form'));
  await lead.getByRole('dialog').getByRole('form').getByRole('button', { name: 'Retire', exact: true }).click();
  await expect(lead.getByRole('dialog')).toBeHidden();
  await part(tester, 'Cases');
  dialog = await openRecord(tester, 'Test cases', 'Region case');
  await expect(dialog.getByText('Revision 3', { exact: true })).toBeVisible();
  for (const summary of await dialog.locator('dl').first().locator('summary').all()) await summary.click();
  await expect(dialog.locator('dl').first()).toContainText('Open the sign-in page');
  await expect(dialog.locator('dl').first()).not.toContainText('Open the new sign-in page');
  await expect(dialog.locator('dl').first()).toContainText('North');
  await close(dialog);
  dialog = await draft(tester, 'Test cases');
  await expect(dialog.getByRole('checkbox', { name: /Sign-in steps/ })).toBeVisible();
  await expect(dialog.getByLabel('QA Region', { exact: true })).toHaveCount(0);
  await close(dialog);

  // One outside name points at one approved version.
  const mappings = new Repository(engineer, 'Automation mappings');
  await mappings.create({ Title: 'Checkout mapping', 'External test name': 'checkout-valid', 'Test case': /· Case \(/ });
  dialog = await draft(engineer, 'Automation mappings', fill({ Title: 'Second mapping', 'External test name': 'checkout-valid' }));
  await choose(dialog, 'Test case', /· Region case \(/);
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('This external test identifier is already mapped; retire the existing mapping first.');
  await close(dialog);
  await command(tester, 'Test cases', 'Case', 'Revise', fill({ Steps: 'A changed step' }));
  dialog = await draft(engineer, 'Automation mappings');
  await expect(dialog.getByLabel('Test case', { exact: true }).getByRole('option', { name: /Region case/ })).toHaveCount(1);
  await expect(dialog.getByLabel('Test case', { exact: true })).not.toContainText('· Case (');
  await close(dialog);
  await expect(list(engineer, 'Automation mappings')).toHaveCount(1);
  await expect(list(engineer, 'Automation mappings')).toContainText('Outdated');
});
