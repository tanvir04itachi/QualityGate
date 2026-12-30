import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/people';
import { addBuild, approve, attempt, choose, command, gate, notes, onDefect, openSlot, release } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const suggested = (page: Page) => page.getByRole('region', { name: 'Suggested regression cases' }).getByRole('row').filter({ hasText: /TC-/ });
const row = (page: Page, title: string) => suggested(page).filter({ has: page.getByRole('button', { name: title, exact: true }) });
async function impact(page: Page) {
  await navigate(page, 'Overview');
  await navigate(page, 'Regression impact');
  await expect(page.getByRole('region', { name: 'Suggested regression cases' })).toBeVisible();
}

test('AUT-QG-14-001-V02 / AUT-QG-14-002-V02 / AUT-QG-14-003-V01 · a fix suggests linked cases, and the new candidate starts without the old results @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, developer, manager, lead] = [await as('reg-flow', 'QA'), await as('reg-flow', 'DEV'), await as('reg-flow', 'PM'), await as('reg-flow', 'QL')];
  await impact(tester);
  await expect(tester.getByText('No linked case needs to run again.')).toBeVisible();
  await openSlot(tester, 'Slot');
  await tester.getByRole('button', { name: 'Report defect', exact: true }).click();
  const report = tester.getByRole('form', { name: 'Report defect' });
  await report.getByLabel('Title', { exact: true }).fill('Receipt total differs');
  await report.getByLabel('Notes', { exact: true }).fill('Off by one');
  await report.getByRole('button', { name: 'Report defect', exact: true }).click();
  await expect(report).toHaveCount(0);
  await onDefect(manager, 'Receipt total differs', 'Triage');
  await onDefect(manager, 'Receipt total differs', 'Assign', form => choose(form, 'Assigned to', /^DEV fixture/));
  await onDefect(developer, 'Receipt total differs', 'Start');
  await addBuild(developer, 'RC2');
  await onDefect(developer, 'Receipt total differs', 'Fix', async form => { await choose(form, 'Candidate build', /RC2/); await notes('Rounded once')(form); });

  await impact(tester);
  await expect(suggested(tester)).toHaveCount(3);
  await expect(row(tester, 'Case')).toContainText(/BUG-\d+ is Fixed; its failing case should be re-run\./);
  for (const title of ['Mandatory case', 'Optional case']) await expect(row(tester, title)).toContainText(/BUG-\d+ fix touches a requirement this case covers\./);
  await expect(row(tester, 'Unrelated case')).toHaveCount(0);
  await expect(tester.getByText(/Only explicit links, module assignments and declared dependencies are used\./)).toBeVisible();

  const dialog = tester.getByRole('dialog');
  await row(tester, 'Mandatory case').getByRole('button', { name: /^Decide/ }).click();
  await expect(dialog.getByRole('radio', { name: 'Exclude' })).toHaveCount(0);
  await expect(dialog).toContainText('A mandatory case cannot be excluded.');
  await dialog.getByLabel('Reason', { exact: true }).fill('Covers the total');
  await dialog.getByRole('button', { name: 'Save decision' }).click();
  await expect(dialog).toBeHidden();
  await expect(row(tester, 'Mandatory case')).toContainText('Included');
  await row(tester, 'Optional case').getByRole('button', { name: /^Decide/ }).click();
  await dialog.getByRole('radio', { name: 'Exclude' }).check();
  await dialog.getByRole('button', { name: 'Save decision' }).click();
  await expect(dialog.getByLabel('Reason', { exact: true })).toBeFocused();
  await dialog.getByLabel('Reason', { exact: true }).fill('Only the layout');
  await dialog.getByRole('button', { name: 'Save decision' }).click();
  await expect(dialog).toBeHidden();
  await expect(row(tester, 'Optional case')).toContainText('Excluded');
  await expect(tester.getByRole('button', { name: 'Create regression cycle' })).toHaveCount(0);

  await impact(lead);
  await lead.getByRole('button', { name: 'Create regression cycle' }).click();
  const form = lead.getByRole('form', { name: 'Create regression cycle' });
  await expect(form.getByRole('checkbox', { name: /Optional case/ })).toHaveCount(0);
  const mandatory = form.getByRole('checkbox', { name: /Mandatory case/ });
  await mandatory.click();
  await expect(mandatory).toBeChecked();
  await form.getByLabel('Title', { exact: true }).fill('RC2 regression');
  await choose(form, 'Test plan', /Plan/);
  await choose(form, 'Candidate build', /RC2/);
  await choose(form, 'Environment', /QA/);
  await choose(form, 'Assigned to', /^QA fixture/);
  await form.getByRole('button', { name: 'Create cycle' }).click();
  await expect(form).toHaveCount(0);
  if (await lead.getByRole('dialog').isVisible()) await lead.getByRole('button', { name: 'Close dialog' }).click();
  await command(lead, 'Test cycles', 'RC2 regression', 'Start');

  // Both candidates side by side: the earlier pass stays, and does not count for RC2.
  const earlier = async (...lines: [string, string][]) => {
    await impact(tester);
    await row(tester, 'Case').getByRole('button', { name: /^Results of/ }).click();
    const rows = tester.getByRole('region', { name: 'Earlier results' }).getByRole('row').filter({ hasText: /SLOT-/ });
    await expect(rows).toHaveCount(lines.length);
    for (const [build, state] of lines) await expect(rows.filter({ hasText: build }).locator('.badge').first()).toHaveText(state);
    await choose(tester.getByRole('dialog'), 'Show which results count for', /· Release$/);
    await expect(rows.filter({ hasText: 'RC1' }).getByRole('cell').last()).toHaveText('Yes');
    await expect(rows.filter({ hasText: 'RC2' }).getByRole('cell').last()).toHaveText('No');
    await tester.getByRole('button', { name: 'Close dialog' }).click();
  };
  await earlier(['RC1', 'Passed'], ['RC2', 'Not Run']);
  await attempt(tester, 'Case', 'Failed', 'Still off by one');
  await earlier(['RC1', 'Passed'], ['RC2', 'Failed']);
  await release(lead);
  await expect(gate(lead, 'QG-02')).toContainText('1 of 1');
});

test('AUT-QG-14-004-V02 · suggestions follow priority and dependency, in the same order every time @p1', async ({ as }) => {
  test.setTimeout(120_000);
  const [manager, lead, tester] = [await as('reg-rank', 'PM'), await as('reg-rank', 'QL'), await as('reg-rank', 'QA')];
  await command(manager, 'Requirements', 'Req', 'Revise', form => form.getByLabel('Acceptance', { exact: true }).fill('v2'));
  await command(manager, 'Requirements', 'Req', 'Submit');
  await command(lead, 'Requirements', 'Req', 'Approve', notes('Reviewed'));
  const order = async () => { await impact(tester); await expect(suggested(tester).first()).toBeVisible(); return suggested(tester).locator('button.link').allInnerTexts(); };
  const first = await order();
  expect(first).toHaveLength(6); // Second is reached twice and listed once.
  expect(first.indexOf('First case 1')).toBeLessThan(first.indexOf('First case 3'));
  expect(first.indexOf('First case 3')).toBeLessThan(first.indexOf('First case 2'));
  const reason = (title: string) => row(tester, title).getByRole('listitem');
  await expect(reason('First case 1')).toHaveText(/^REQ-\d+ depends on changed REQ-\d+ \(REQ-\d+ → REQ-\d+\)\.$/);
  await expect(reason('Second case 1')).toHaveText(/\(REQ-\d+ → REQ-\d+\)\.$/); // By the shortest path.
  await expect(reason('Third case 1')).toHaveText(/\(REQ-\d+ → REQ-\d+ → REQ-\d+\)\.$/);
  expect(await order()).toEqual(first);
  await command(tester, 'Test cases', 'First case 2', 'Revise', form => form.getByLabel('Priority', { exact: true }).selectOption('P0'));
  await impact(tester);
  await expect(row(tester, 'First case 2')).toContainText('P0');
  const changed = await order();
  expect(changed.indexOf('First case 2')).toBeLessThan(changed.indexOf('First case 3'));
});

test('AUT-QG-14-001-V01 · a changed requirement also suggests the cases of its module, with the module as the reason @p0', async ({ as }) => {
  const [planner, lead] = [await as('reg-module', 'PM'), await as('reg-module', 'QL')];
  await command(planner, 'Requirements', 'Placed requirement', 'Revise', form => form.getByLabel('Acceptance', { exact: true }).fill('v2'));
  await approve(planner, lead, 'Requirements', 'Placed requirement');
  await navigate(lead, 'Regression impact');
  const rows = lead.getByRole('region', { name: 'Suggested regression cases' }).getByRole('row').filter({ hasText: /TC-/ });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Linked case' })).toContainText(/REQ-\d+ revised to r\d+; case linked at r3/);
  await expect(rows.filter({ hasText: 'Neighbour case' })).toContainText(/TC-\d+ v3.*Neighbour case.*In module MOD-\d+, affected by a change in MOD-\d+\./s);
});
