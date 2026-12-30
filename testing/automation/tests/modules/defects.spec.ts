import type { Locator, Page } from '@playwright/test';
import { alert, expect, test } from '../../fixtures/people';
import { addBuild, addCycle, addSlot, attempt, attempts, choose, command, decisions, defectState, gate, notes, onDefect, onSlot, openDefect, openSlot, phase, release, reportDefect, result } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const both = (...steps: ((form: Locator) => Promise<unknown>)[]) => async (form: Locator) => { for (const step of steps) await step(form); };
const pick = (label: string, text: RegExp) => (form: Locator) => choose(form, label, text);
const assignee = (text: RegExp) => pick('Assigned to', text);
const evidence = (text: RegExp) => pick('Evidence slot', text);
const metric = (page: Page, label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) }).locator('strong');
async function unresolved(page: Page, count: number, critical?: number) {
  await navigate(page, 'Defect tracker');
  await expect(metric(page, 'Unresolved')).toHaveText(String(count));
  if (critical !== undefined) await expect(metric(page, 'Unresolved critical')).toHaveText(String(critical));
}
/** The actions a defect went through, oldest first, from its version list. */
async function history(page: Page, title: string, expected: string[]) {
  const dialog = await openDefect(page, title);
  const rows = dialog.locator('details').filter({ hasText: /^v\d+/ });
  await expect(rows).toHaveCount(expected.length);
  const shown = await rows.locator('summary').allInnerTexts();
  for (const [i, action] of expected.entries()) expect(shown[expected.length - 1 - i]).toContain(`v${i + 1} · ${action} · `);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
}
async function without(page: Page, title: string, names: string[]) {
  const dialog = await openDefect(page, title);
  await expect(dialog.getByRole('region', { name: 'Discussion' })).toBeVisible();
  for (const name of names) await expect(dialog.getByRole('button', { name, exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
}
/** Takes a new defect to Ready for Retest on one build. */
async function fixed(lead: Page, developer: Page, title: string, build: RegExp) {
  await onDefect(lead, title, 'Triage');
  await expect(lead.getByRole('dialog')).toBeHidden();
  await onDefect(lead, title, 'Assign', assignee(/^DEV fixture/));
  await expect(lead.getByRole('dialog')).toBeHidden();
  await onDefect(developer, title, 'Start');
  await expect(developer.getByRole('dialog')).toBeHidden();
  await onDefect(developer, title, 'Fix', both(pick('Candidate build', build), notes('Total is recalculated')));
  await expect(developer.getByRole('dialog')).toBeHidden();
  await onDefect(developer, title, 'Request retest');
  await expect(developer.getByRole('dialog')).toBeHidden();
}

test('AUT-QG-08-003-V01 / AUT-QG-08-004-V01 / AUT-QG-08-004-V02 / AUT-QG-08-006-V03 / AUT-QG-08-002-V01 · a defect goes from report to closed through the right people @p0', async ({ as }) => {
  test.setTimeout(210_000);
  const [tester, manager, developer, second, lead] = [await as('run-flow', 'QA'), await as('run-flow', 'PM'), await as('run-flow', 'DEV'), await as('run-flow', 'DEV2'), await as('run-flow', 'QL')];
  const title = 'Checkout total differs';
  await addCycle(lead, 'First candidate', [{ title: 'Failing check', dataset: 'one' }, { title: 'Second failing check', dataset: 'two' }]);
  await attempt(tester, 'Failing check', 'Failed', 'Total is 10, expected 12');
  await attempt(tester, 'Second failing check', 'Failed', 'Total is 9, expected 11');
  await openSlot(tester, 'Failing check');
  await tester.getByRole('button', { name: 'Report defect', exact: true }).click();
  const report = tester.getByRole('form', { name: 'Report defect' });
  await report.getByLabel('Title', { exact: true }).fill(title);
  await report.getByLabel('Notes', { exact: true }).fill('Seen with two items');
  await report.getByRole('button', { name: 'Report defect', exact: true }).click();
  await expect(tester.getByRole('button', { name: new RegExp('· ' + title) })).toHaveCount(1);
  await unresolved(tester, 1);
  // A second attempt and the release join the same defect; the count stays at one.
  let dialog = await openDefect(tester, title);
  await dialog.getByRole('button', { name: 'Link another attempt', exact: true }).click();
  const slots = dialog.getByRole('combobox', { name: 'Evidence slot', exact: true });
  await expect(slots.getByRole('option', { name: /Second failing check/ })).toHaveCount(1);
  await expect(slots.getByRole('option')).toHaveCount(4); // The prompt and the three slots of this project.
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await onDefect(tester, title, 'Link another attempt', evidence(/Second failing check/));
  await onDefect(manager, title, 'Link release', pick('Release', /Release/));
  await unresolved(tester, 1);
  dialog = await openDefect(tester, title);
  await expect(dialog.locator('dl').first()).toContainText(/Release/);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await openSlot(tester, 'Second failing check');
  await expect(tester.getByRole('button', { name: new RegExp('· ' + title) })).toHaveCount(1);

  await onDefect(manager, title, 'Triage');
  dialog = await openDefect(manager, title);
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  const people = dialog.getByRole('combobox', { name: 'Assigned to', exact: true });
  await expect(people.getByRole('option', { name: 'DEV2 fixture' })).toHaveCount(1);
  expect((await people.getByRole('option').allInnerTexts()).slice(1).sort()).toEqual(['DEV fixture · DEV', 'DEV2 fixture · DEV'].sort());
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await onDefect(manager, title, 'Assign', assignee(/^DEV2 fixture/));
  // KL-11: the defect goes to another developer with a reason. The present one is not offered.
  dialog = await openDefect(manager, title);
  await dialog.getByRole('button', { name: 'Reassign', exact: true }).click();
  await expect(people.getByRole('option', { name: /^DEV fixture/ })).toHaveCount(1);
  await expect(people.getByRole('option', { name: /^DEV2 fixture/ })).toHaveCount(0);
  await choose(dialog, 'Assigned to', /^DEV fixture/);
  await dialog.getByRole('form').getByRole('button', { name: 'Reassign', exact: true }).click();
  await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await onDefect(manager, title, 'Reassign', both(assignee(/^DEV fixture/), notes('DEV2 is on leave')));
  await defectState(manager, title, 'Assigned');

  await without(second, title, ['Start', 'Fix', 'Request retest']);
  await onDefect(developer, title, 'Start');
  await without(second, title, ['Fix']);
  // Work that has begun, and a finished fix, can go to another developer too. Both start again from Assigned.
  await onDefect(manager, title, 'Reassign', both(assignee(/^DEV2 fixture/), notes('DEV is suspended')));
  await defectState(manager, title, 'Assigned');
  await without(developer, title, ['Start', 'Fix']);
  await onDefect(second, title, 'Start');
  await onDefect(second, title, 'Fix', both(pick('Candidate build', /RC1/), notes('Interim correction')));
  await defectState(second, title, 'Fixed');
  await onDefect(manager, title, 'Reassign', both(assignee(/^DEV fixture/), notes('DEV is back')));
  await defectState(manager, title, 'Assigned');
  dialog = await openDefect(manager, title);
  await expect(dialog.locator('dl').first()).toContainText('DEV is back');
  await expect(dialog.locator('dl').first()).not.toContainText('Interim correction');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await onDefect(developer, title, 'Start');
  await addBuild(developer, 'RC2');
  dialog = await openDefect(developer, title);
  await dialog.getByRole('button', { name: 'Fix', exact: true }).click();
  const form = dialog.getByRole('form', { name: 'Fix', exact: true });
  await form.getByLabel('Notes', { exact: true }).fill('Checkout correction');
  await form.getByRole('button', { name: 'Fix', exact: true }).click();
  await expect(form.getByRole('combobox', { name: 'Candidate build', exact: true })).toBeFocused();
  await choose(form, 'Candidate build', /RC2/);
  await form.getByLabel('Notes', { exact: true }).fill('');
  await form.getByRole('button', { name: 'Fix', exact: true }).click();
  await expect(form.getByLabel('Notes', { exact: true })).toBeFocused();
  await form.getByLabel('Notes', { exact: true }).fill('Checkout correction');
  await form.getByRole('button', { name: 'Fix', exact: true }).click();
  await expect(dialog).toBeHidden();
  await defectState(developer, title, 'Fixed');
  await unresolved(tester, 1);
  await onDefect(developer, title, 'Request retest');
  await unresolved(tester, 1);
  await expect(metric(tester, 'Waiting for retest')).toHaveText('1');

  await addCycle(lead, 'Second candidate', [{ title: 'Retest check', dataset: 'one' }], { build: /RC2/ });
  await attempt(tester, 'Retest check', 'Passed', 'Total is 12');
  await onDefect(tester, title, 'Verify', both(evidence(/Retest check/), notes('Total is right on RC2')));
  await unresolved(tester, 0);
  await onDefect(tester, title, 'Close');
  await unresolved(tester, 0);
  dialog = await openDefect(tester, title);
  for (const text of ['Checkout correction', 'RC2', 'DEV fixture', 'Total is right on RC2']) await expect(dialog.locator('dl').first()).toContainText(text);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await history(tester, title, ['Created', 'link-attempt', 'link-release', 'triage', 'assign', 'reassign', 'start', 'reassign', 'start', 'fix', 'reassign', 'start', 'fix', 'request-retest', 'verify', 'close']);
  await openSlot(tester, 'Failing check');
  await expect(attempts(tester)).toContainText(/Failed.*Total is 10/s);
});

test('AUT-QG-08-005-V01 / AUT-QG-08-005-V03 / AUT-QG-08-003-V03 · setting a defect aside needs a reason and can be reconsidered @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, lead, developer] = [await as('run-dispose', 'QA'), await as('run-dispose', 'QL'), await as('run-dispose', 'DEV')];
  for (const title of ['To reject', 'To defer', 'First of two', 'Second of two']) {
    await reportDefect(tester, { title });
    await onDefect(lead, title, 'Triage');
  }
  await unresolved(lead, 4);
  const attemptBlank = async (title: string, action: string, fill?: (form: Locator) => Promise<unknown>) => {
    const dialog = await openDefect(lead, title);
    await dialog.getByRole('button', { name: action, exact: true }).click();
    const form = dialog.getByRole('form', { name: action, exact: true });
    if (fill) await fill(form);
    await form.getByRole('button', { name: action, exact: true }).click();
    await expect(form.getByLabel('Notes', { exact: true })).toBeFocused();
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await defectState(lead, title, 'Triaged');
  };
  const review = (form: Locator) => form.getByLabel('Review date', { exact: true }).fill('2031-02-01');
  await attemptBlank('To reject', 'Reject');
  await onDefect(lead, 'To reject', 'Reject', notes('Works as designed'));
  await attemptBlank('To defer', 'Defer', review);
  await onDefect(lead, 'To defer', 'Defer', both(review, notes('Low risk this month')));
  await defectState(lead, 'To defer', 'Deferred');
  await unresolved(lead, 3);

  // Only open defects of this project, other than the record itself, can be the original.
  const dialog = await openDefect(lead, 'First of two');
  await dialog.getByRole('button', { name: 'Mark as duplicate', exact: true }).click();
  const originals = dialog.getByRole('combobox', { name: 'Original defect', exact: true });
  await expect(originals.getByRole('option')).toHaveCount(2);
  await expect(originals.getByRole('option').last()).toContainText('Second of two');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await attemptBlank('First of two', 'Mark as duplicate', pick('Original defect', /Second of two/));
  await onDefect(lead, 'First of two', 'Mark as duplicate', both(pick('Original defect', /Second of two/), notes('Same steps')));
  await defectState(lead, 'First of two', 'Duplicate');
  await unresolved(lead, 2);
  const back = await openDefect(lead, 'Second of two');
  await back.getByRole('button', { name: 'Mark as duplicate', exact: true }).click();
  await expect(back.getByText('No eligible defect tracker exist yet.').or(back.getByText(/^No eligible/))).toBeVisible();
  await back.getByRole('button', { name: 'Close dialog' }).click();

  for (const [title, before] of [['To reject', 'reject'], ['To defer', 'defer'], ['First of two', 'duplicate']]) {
    const record = await openDefect(lead, title);
    await record.getByRole('button', { name: 'Triage', exact: true }).click();
    const form = record.getByRole('form', { name: 'Triage', exact: true });
    await form.getByRole('button', { name: 'Triage', exact: true }).click();
    await expect(form.getByLabel('Notes', { exact: true })).toBeFocused();
    await form.getByLabel('Notes', { exact: true }).fill('New information arrived');
    await form.getByRole('button', { name: 'Triage', exact: true }).click();
    await expect(record).toBeHidden();
    await history(lead, title, ['Created', 'triage', before, 'triage']);
  }
  await unresolved(lead, 4);

  // A verified defect reopens only with a later failure.
  await onDefect(lead, 'To reject', 'Assign', assignee(/^DEV fixture/));
  await onDefect(developer, 'To reject', 'Start');
  await onDefect(developer, 'To reject', 'Fix', both(pick('Candidate build', /RC1/), notes('Wording changed')));
  await onDefect(developer, 'To reject', 'Request retest');
  await onDefect(tester, 'To reject', 'Verify', both(evidence(/Slot/), notes('Fine now')));
  await onDefect(tester, 'To reject', 'Close');
  await unresolved(lead, 3);
  const closed = await openDefect(tester, 'To reject');
  await closed.getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect(closed.getByText(/^No eligible/)).toBeVisible();
  await closed.getByRole('button', { name: 'Close dialog' }).click();
  await openSlot(tester, 'Slot');
  await onSlot(tester, 'Retest');
  await attempt(tester, 'Slot', 'Failed', 'The old wording is back');
  await onDefect(tester, 'To reject', 'Reopen', both(evidence(/Slot/), notes('It came back')));
  await defectState(tester, 'To reject', 'Reopened');
  await unresolved(lead, 4);
  await onDefect(lead, 'To reject', 'Assign', assignee(/^DEV2 fixture/));
  await history(lead, 'To reject', ['Created', 'triage', 'reject', 'triage', 'assign', 'start', 'fix', 'request-retest', 'verify', 'close', 'reopen', 'assign']);
});

test('AUT-QG-08-005-V02 / AUT-QG-08-005-V04 / AUT-QG-08-005-V05 · a critical defect stays critical until a second lead agrees @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, manager, first, second, developer] = [await as('run-critical', 'QA'), await as('run-critical', 'PM'), await as('run-critical', 'QL'), await as('run-critical', 'QL2'), await as('run-critical', 'DEV')];
  await reportDefect(tester, { title: 'Data is lost', severity: 'Critical', priority: 'P2' });
  await reportDefect(tester, { title: 'Not a defect', severity: 'Critical', priority: 'P2' });
  await reportDefect(tester, { title: 'Smaller problem', severity: 'Major' });
  await reportDefect(second, { title: 'Reported by a lead', severity: 'Critical', priority: 'P2' });
  for (const title of ['Data is lost', 'Not a defect', 'Smaller problem', 'Reported by a lead']) await onDefect(manager, title, 'Triage');
  const exposure = async (count: number) => {
    await unresolved(first, 4 - (4 - count - 1), count);
    await release(first);
    await expect(gate(first, 'PG-04').getByRole('cell').nth(1)).toHaveText(String(count));
    await expect(result(first, 'PG-04')).toHaveText(count ? 'Failed' : 'Passed');
  };
  await unresolved(first, 4, 3);
  await without(manager, 'Data is lost', ['Defer']);
  const dialog = await onDefect(manager, 'Data is lost', 'Mark as duplicate', both(pick('Original defect', /Smaller problem/), notes('Looks the same')));
  await expect(dialog.getByRole('alert')).toHaveText('Canonical defect must retain the reported severity.');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await unresolved(first, 4, 3);

  // A rejection and a lower severity both wait for another lead.
  await onDefect(first, 'Not a defect', 'Reject', notes('Expected behaviour'));
  await onDefect(first, 'Data is lost', 'Classify', both(form => form.getByRole('combobox', { name: 'Severity', exact: true }).selectOption('Major'), notes('Only one screen')));
  await onDefect(first, 'Reported by a lead', 'Reject', notes('Cannot reproduce'));
  await unresolved(first, 4, 3);
  await release(first);
  await expect(gate(first, 'PG-04').getByRole('cell').nth(1)).toHaveText('3');
  for (const title of ['Not a defect', 'Data is lost']) {
    await without(first, title, ['Confirm disposition']);
    await without(tester, title, ['Confirm disposition']);
    const record = await openDefect(second, title);
    await expect(record.getByText(/Waiting for an independent QA Lead/)).toContainText('QL fixture');
    await expect(record.locator('dl').first()).toContainText('Critical');
    await record.getByRole('button', { name: 'Close dialog' }).click();
  }
  // Its reporter cannot be the second lead either.
  await without(second, 'Reported by a lead', ['Confirm disposition']);
  const blank = await openDefect(second, 'Not a defect');
  await blank.getByRole('button', { name: 'Confirm disposition', exact: true }).click();
  await blank.getByRole('form').getByRole('button', { name: 'Confirm disposition', exact: true }).click();
  await expect(blank.getByRole('form').getByLabel('Notes', { exact: true })).toBeFocused();
  await blank.getByRole('button', { name: 'Close dialog' }).click();
  await onDefect(second, 'Not a defect', 'Confirm disposition', notes('Agreed, it is expected'));
  await defectState(second, 'Not a defect', 'Rejected');
  await exposure(2);

  // The request survives the fix, so it can still be decided then.
  await onDefect(manager, 'Data is lost', 'Assign', assignee(/^DEV fixture/));
  await onDefect(developer, 'Data is lost', 'Start');
  await onDefect(developer, 'Data is lost', 'Fix', both(pick('Candidate build', /RC1/), notes('Saved in one step')));
  await exposure(2);
  await onDefect(second, 'Data is lost', 'Confirm disposition', notes('One screen only'));
  await unresolved(first, 3, 1);
  const lowered = await openDefect(first, 'Data is lost');
  await expect(lowered.locator('dl').first()).toContainText('Major');
  await expect(lowered.getByText(/Waiting for an independent QA Lead/)).toHaveCount(0);
});

test('AUT-QG-08-006-V01 / AUT-QG-08-006-V02 · only a pass on the fixed build and environment verifies a defect @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, manager, developer, lead] = [await as('run-retest', 'QA'), await as('run-retest', 'PM'), await as('run-retest', 'DEV'), await as('run-retest', 'QL')];
  await new Repository(manager, 'Environments').create({ Title: 'Second place' });
  await addBuild(developer, 'RC2');
  await command(developer, 'Builds', 'RC2', 'Record deployment', pick('Environment', /Second place/));
  const title = 'Order is lost';
  await new Repository(tester, 'Defect tracker').create({ Title: title, Notes: 'Order missing', Severity: 'Critical', Priority: 'P0', 'Candidate build': /RC1/, Environment: /QA/ });
  await fixed(manager, developer, title, /RC2/);
  await without(developer, title, ['Verify', 'Reopen', 'Close']);

  await new Repository(lead, 'Test cycles').create({ Title: 'Wrong place', 'Test plan': /Plan/, 'Candidate build': /RC2/, Environment: /Second place/ });
  await expect(await addSlot(lead, 'Wrong place', { title: 'Elsewhere check', dataset: 'one' })).toBeHidden();
  await command(lead, 'Test cycles', 'Wrong place', 'Start');
  await attempt(tester, 'Elsewhere check', 'Passed', 'Fine in the second place');
  await addCycle(lead, 'Right place', [{ title: 'Retest check', dataset: 'one' }], { build: /RC2/ });
  // RC1 passed, RC2 passed elsewhere, and the right slot has no result yet: nothing to choose.
  let dialog = await openDefect(tester, title);
  await dialog.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(dialog.getByText(/^No eligible/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await attempt(tester, 'Retest check', 'Failed', 'The order is still lost');
  dialog = await openDefect(tester, title);
  await dialog.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(dialog.getByText(/^No eligible/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await defectState(tester, title, 'Ready for Retest');
  await unresolved(tester, 1, 1);

  await onDefect(tester, title, 'Reopen', both(evidence(/Retest check/), notes('Still lost on RC2')));
  dialog = await openDefect(tester, title);
  await expect(dialog.locator('.badge').first()).toHaveText('Reopened');
  for (const text of ['Total is recalculated', 'RC2', 'Still lost on RC2', 'Retest check']) await expect(dialog.locator('dl').first()).toContainText(text);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await release(lead);
  await expect(result(lead, 'PG-04')).toHaveText('Failed');
  await history(tester, title, ['Created', 'triage', 'assign', 'start', 'fix', 'request-retest', 'reopen']);
});

test('AUT-QG-08-007-V01 · a new critical defect withdraws the approvals, whatever its priority @p0', async ({ as }) => {
  const manager = await as('run-exposure', 'RM');
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized');
  await manager.getByRole('button', { name: 'Record deployment', exact: true }).click();
  const confirm = manager.getByRole('dialog', { name: 'Record deployment' });
  await confirm.getByLabel('Notes', { exact: true }).fill('Going out');
  await reportDefect(await as('run-exposure', 'QA'), { title: 'Late critical', severity: 'Critical', priority: 'P3' });
  // The open confirmation belongs to the earlier evidence.
  await confirm.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(confirm.getByRole('alert').or(alert(manager)).first()).toBeVisible();
  await manager.reload();
  await release(manager);
  await expect(phase(manager)).toHaveText('Testing');
  await expect(result(manager, 'PG-04')).toHaveText('Failed');
  await expect(manager.getByRole('button', { name: 'Record deployment', exact: true })).toHaveCount(0);
  const rows = await decisions(manager);
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*BUG-/s);
});

test('AUT-QG-08-001-V02 / AUT-QG-08-010-V01 / AUT-QG-08-008-V01 / AUT-QG-08-008-V02 / AUT-QG-08-009-V01 · reports are complete, numbered once, filtered and moved on the board @p1', async ({ as }) => {
  test.setTimeout(150_000);
  const [tester, second, manager, developer] = [await as('run-report', 'QA'), await as('run-report', 'QA2'), await as('run-report', 'PM'), await as('run-report', 'DEV')];
  await navigate(tester, 'Defect tracker');
  await tester.getByRole('button', { name: 'Create record', exact: true }).click();
  const form = tester.getByRole('dialog');
  const values: [string, (field: Locator) => Promise<unknown>][] = [
    ['Title', f => f.fill('Checkout stops')],
    ['Notes', f => f.fill('No reaction to the button')],
    ['Candidate build', () => choose(form, 'Candidate build', /RC1/)],
  ];
  // Every required field stops the form by itself while the rest is filled.
  for (const [label, fill] of values) {
    await form.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(form.getByLabel(label, { exact: true })).toBeFocused();
    await fill(form.getByLabel(label, { exact: true }));
  }
  await expect(tester.getByRole('region', { name: 'Defect tracker', exact: true }).getByRole('row')).toHaveCount(0);

  // Severity and priority always hold a value.
  await expect(form.getByLabel('Severity', { exact: true })).toHaveValue('Minor');
  await form.getByLabel('Severity', { exact: true }).selectOption('Critical');
  await form.getByLabel('Priority', { exact: true }).selectOption('P0');

  // Two reports at the same moment.
  await reportDefect(manager, { title: 'Placeholder' });
  await navigate(second, 'Defect tracker');
  await second.getByRole('button', { name: 'Create record', exact: true }).click();
  const other = second.getByRole('dialog');
  await other.getByLabel('Title', { exact: true }).fill('Receipt is empty');
  await other.getByLabel('Notes', { exact: true }).fill('Blank page');
  await other.getByLabel('Severity', { exact: true }).selectOption('Minor');
  await other.getByLabel('Priority', { exact: true }).selectOption('P2');
  await choose(other, 'Candidate build', /RC1/);
  await Promise.all([form, other].map(d => d.getByRole('button', { name: 'Create record', exact: true }).click()));
  await expect(form).toBeHidden();
  await expect(other).toBeHidden();
  await navigate(manager, 'Defect tracker');
  const rows = manager.getByRole('region', { name: 'Defect tracker', exact: true }).getByRole('row').filter({ hasText: /BUG-/ });
  await expect(rows).toHaveCount(3);
  const keys = (await rows.allInnerTexts()).map(text => /BUG-\d+/.exec(text)![0]);
  expect(new Set(keys).size).toBe(3);

  await onDefect(manager, 'Checkout stops', 'Triage');
  await onDefect(manager, 'Checkout stops', 'Assign', assignee(/^DEV fixture/));
  await navigate(developer, 'Defect tracker');
  const list = developer.getByRole('region', { name: 'Defect tracker', exact: true }).getByRole('row').filter({ hasText: /BUG-/ });
  await expect(developer.getByRole('checkbox', { name: 'Assigned to me' })).toBeChecked();
  await expect(list).toHaveCount(1);
  await expect(list).toContainText('Checkout stops');
  await developer.getByRole('checkbox', { name: 'Assigned to me' }).uncheck();
  await expect(list).toHaveCount(3);
  await developer.getByRole('combobox', { name: 'Filter by severity' }).selectOption('Critical');
  await developer.getByRole('combobox', { name: 'Filter by priority' }).selectOption('P0');
  await developer.getByRole('combobox', { name: 'Filter by status' }).selectOption('Assigned');
  await developer.getByRole('combobox', { name: 'Filter by assigned to' }).selectOption({ label: 'DEV fixture' });
  await developer.getByRole('textbox', { name: 'Search records' }).fill('checkout');
  await expect(list).toHaveCount(1);
  await developer.getByRole('combobox', { name: 'Filter by severity' }).selectOption('Minor');
  await expect(list).toHaveCount(0);
  await developer.getByRole('button', { name: 'Clear filters', exact: true }).first().click();
  await expect(list).toHaveCount(3);

  // The board moves a card only where its status and the person allow it.
  const lane = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
  const card = (page: Page, title: string) => page.getByRole('region', { name: 'Defect board' }).getByRole('listitem').filter({ hasText: title });
  await developer.getByRole('tab', { name: 'Board', exact: true }).click();
  await card(developer, 'Checkout stops').dragTo(lane(developer, 'Resolved'));
  await expect(developer.getByText('This defect cannot move to that column', { exact: false })).toBeVisible();
  await expect(lane(developer, 'Being fixed').getByRole('listitem').filter({ hasText: 'Checkout stops' })).toContainText('Assigned');
  await card(developer, 'Checkout stops').dragTo(lane(developer, 'Being fixed'));
  await developer.getByRole('dialog').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(card(developer, 'Checkout stops')).toContainText('In Progress');
  const auditor = await as('run-report', 'AU');
  await navigate(auditor, 'Defect tracker');
  await auditor.getByRole('tab', { name: 'Board', exact: true }).click();
  await expect(card(auditor, 'Checkout stops')).toHaveAttribute('draggable', 'false');
  await expect(auditor.getByRole('button', { name: /^Change status/ })).toHaveCount(0);
  const stakeholder = await as('run-report', 'ST');
  await expect(stakeholder.getByRole('button', { name: 'Overview', exact: true })).toBeVisible();
  await expect(stakeholder.getByRole('button', { name: 'Defect tracker', exact: true })).toHaveCount(0);
  await history(developer, 'Checkout stops', ['Created', 'triage', 'assign', 'start']);

  await onDefect(manager, 'Checkout stops', 'Classify', both(async f => { await f.getByRole('combobox', { name: 'Root cause', exact: true }).selectOption({ index: 1 }); }, notes('Found in the review')));
  const record = await openDefect(manager, 'Checkout stops');
  await expect(record.locator('dl').first()).toContainText('Root cause');
  await record.getByRole('button', { name: 'Close dialog' }).click();
  await manager.getByRole('tab', { name: 'Aging', exact: true }).click();
  await expect(manager.getByRole('region', { name: 'Defect aging' }).getByRole('row').filter({ hasText: 'Checkout stops' })).toContainText(/0 days.*0 days/s);
});
