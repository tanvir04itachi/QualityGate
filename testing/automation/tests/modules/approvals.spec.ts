import type { Page } from '@playwright/test';
import { expect, tab, test } from '../../fixtures/people';
import { addBuild, addCycle, choose, close, command, decide, decisions, fill, freeze, next, notes, onDefect, onSlot, openRecord, openSlot, phase, readiness, release, reportDefect, step, take } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

type As = (role: string) => Promise<Page>;
const history = (page: Page) => page.getByRole('region', { name: 'Decision history' }).getByRole('row');
const both = ['QA sign-off', 'Release authorization'];

/** One change to the evidence of an authorized release, made by the person who may make it, and the record it names. */
const changes: [ids: string, scenario: string, name: string, prefix: string, change: (as: As) => Promise<unknown>][] = [
  ['AUT-QG-13-004-V01', 'apr-req', 'a new requirement revision', 'REQ-', async as => command(await as('PM'), 'Requirements', 'Req', 'Revise', form => form.getByLabel('Acceptance', { exact: true }).fill('v2'))],
  ['AUT-QG-13-004-V01', 'apr-case', 'a new test case version', 'TC-', async as => command(await as('QA'), 'Test cases', 'Case', 'Revise', form => form.getByLabel('Expected result', { exact: true }).fill('Something else'))],
  ['AUT-QG-13-004-V01', 'apr-unlink', 'a removed trace link', 'TC-', async as => {
    const page = await as('QA');
    const dialog = await openRecord(page, 'Test cases', 'Case');
    await dialog.getByRole('button', { name: /^Unlink/ }).first().click();
    const form = dialog.getByRole('form', { name: 'Unlink requirement' });
    await notes('Not covered here')(form);
    await form.getByRole('button', { name: /^Unlink/ }).click();
    await expect(form).toHaveCount(0);
  }],
  ['AUT-QG-13-004-V01 / AUT-QG-13-009-V01', 'apr-scope', 'a new scope', 'New baseline', async as => { const page = await as('PM'); await release(page); await expect(await freeze(page, /RC1/, [])).toBeHidden(); }],
  ['AUT-QG-13-009-V01', 'apr-attempt', 'a new attempt', 'SLOT-', async as => { const page = await as('QA'); await openSlot(page, 'Slot'); await onSlot(page, 'Retest'); await expect(page.getByRole('form', { name: 'Record attempt' })).toBeVisible(); }],
  ['AUT-QG-13-009-V01', 'apr-critical', 'a critical defect', 'BUG-', async as => reportDefect(await as('QA'), { title: 'Critical elsewhere', severity: 'Critical', priority: 'P3' })],
  ['AUT-QG-13-009-V01', 'apr-policy', 'a new policy', 'POL-', async as => {
    const page = await as('QL');
    await navigate(page, 'Gate policies');
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title', { exact: true }).fill('Second policy');
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog).toBeHidden();
    await command(page, 'Gate policies', 'Second policy', 'Publish');
  }],
  ['AUT-QG-13-004-V02', 'apr-severity', 'a higher defect severity', 'BUG-', async as => onDefect(await as('QL'), 'Known issue', 'Classify', fill({ Severity: 'Major', Notes: 'Worse than reported' }))],
  ['AUT-QG-13-004-V02', 'apr-priority', 'another defect priority', 'BUG-', async as => onDefect(await as('QL'), 'Known issue', 'Classify', fill({ Priority: 'P1', Notes: 'Needed sooner' }))],
  ['AUT-QG-13-004-V02', 'apr-reopen', 'a reopened defect', 'BUG-', async as => onDefect(await as('QA'), 'Known issue', 'Reopen', async form => { await choose(form, 'Evidence slot', /Later check/); await notes('Seen again')(form); })],
  ['AUT-QG-13-009-V01', 'apr-place', 'a deployment that is no longer available', 'BLD-', async as => command(await as('DEV'), 'Builds', 'RC1', 'Mark unavailable', async form => { await choose(form, 'Environment', /QA/); await notes('Host is down')(form); })],
];
for (const [ids, scenario, name, cause, change] of changes) {
  test(`${ids} / E2E-04 · ${name} withdraws both approvals @p0 @release`, async ({ as }) => {
    const manager = await as(scenario, 'RM');
    await release(manager);
    await expect(phase(manager)).toHaveText('Authorized');
    await step(manager, 'Record deployment').click();
    const confirm = manager.getByRole('dialog', { name: 'Record deployment' });
    await notes('The old confirmation')(confirm);
    await change(role => as(scenario, role));
    await confirm.locator('form button.primary').click();
    await expect(confirm.getByRole('alert')).toBeVisible();
    await manager.reload();
    const rows = await decisions(manager);
    await expect(phase(manager)).toHaveText(cause === 'New baseline' ? 'Ready for QA' : 'Testing');
    for (const decision of both) {
      await expect(rows.filter({ hasText: decision })).toHaveCount(1);
      await expect(rows.filter({ hasText: decision })).toContainText(new RegExp('Invalidated.*' + cause, 's'));
    }
    await expect(rows.filter({ hasText: 'Deployment recorded' })).toHaveCount(0);
    await expect(step(manager, 'Record deployment')).toHaveCount(0);
    if (cause !== 'New baseline') await expect(next(manager)).toContainText(/evaluate/i);
  });
}

test('AUT-QG-13-005-V01 / AUT-QG-13-009-V01 · a comment leaves both approvals in place @p1 @release', async ({ as }) => {
  const [manager, tester] = [await as('apr-comment', 'RM'), await as('apr-comment', 'QA')];
  await release(manager);
  const numbers = manager.locator('dl.context > div').filter({ hasText: 'Baseline / readiness' });
  const before = await numbers.innerText();
  await release(tester);
  await tester.getByRole('tab', { name: 'Files and discussion', exact: true }).click();
  await tester.getByRole('textbox', { name: /comment/i }).fill('The release note names the discount.');
  await tester.getByRole('button', { name: /comment/i }).last().click();
  await expect(tester.getByRole('tabpanel').getByText('The release note names the discount.').last()).toBeVisible();
  await manager.reload();
  await expect(phase(manager)).toHaveText('Authorized');
  expect(await numbers.innerText()).toBe(before);
  await expect(manager.locator('p.readiness')).toContainText('The recorded evaluation matches the current evidence.');
  const rows = await decisions(manager);
  for (const decision of both) await expect(rows.filter({ hasText: decision })).toContainText('Active');
  await expect(await take(manager, 'Record deployment', notes('Fictional deployment'))).toBeHidden();
  await expect(phase(manager)).toHaveText('Released');
});

test('AUT-QG-13-002-V01 / AUT-QG-13-010-V01 / E2E-05 · whoever submitted or signed off cannot take the next decision, whatever roles they hold @p0 @release', async ({ as }) => {
  const [submitter, lead, manager] = [await as('apr-mixed', 'DEV'), await as('apr-mixed', 'QL'), await as('apr-mixed', 'RM')];
  await decide(lead, 'Evaluate');
  await expect(await take(lead, 'Request QA review')).toBeHidden();
  const approvals = async (page: Page) => { await navigate(page, 'Overview'); await navigate(page, 'Approvals'); await expect(next(page)).toBeVisible(); };
  await approvals(submitter);
  await expect(step(submitter, 'QA sign-off')).toBeDisabled();
  await expect(next(submitter)).toContainText('You submitted this candidate build, so someone else must decide.');
  await approvals(lead);
  await expect(await take(lead, 'QA sign-off')).toBeHidden();
  await expect(step(lead, 'Authorize release')).toBeDisabled();
  await expect(next(lead)).toContainText('You gave the QA sign-off, so someone else must do this.');
  await approvals(submitter);
  await expect(step(submitter, 'Authorize release')).toBeDisabled();
  await approvals(manager);
  await expect(await take(manager, 'Authorize release')).toBeHidden();
  await approvals(lead);
  await expect(step(lead, 'Record deployment')).toBeDisabled();
  await expect(history(lead).filter({ hasText: 'QA sign-off' })).toContainText(/Active.*QL fixture/s);
  await expect(history(lead).filter({ hasText: 'Release authorization' })).toContainText(/Active.*RM fixture/s);
});

test('AUT-QG-13-001-V01 / AUT-QG-13-003-V03 · approvals name what is missing, and an auditor reads without controls @p0 @release', async ({ as }) => {
  test.setTimeout(120_000);
  const [lead, manager, auditor, tester] = [await as('apr-panel', 'QL'), await as('apr-panel', 'RM'), await as('apr-panel', 'AU'), await as('apr-panel', 'QA')];
  await openSlot(tester, 'Slot');
  await onSlot(tester, 'Retest');
  const queue = (page: Page) => page.getByRole('region', { name: 'Waiting for a decision' });
  const visit = async (page: Page) => { await navigate(page, 'Overview'); await navigate(page, 'Approvals'); await expect(next(page)).toBeVisible(); };
  // Not evaluated: only an evaluation is offered.
  await visit(lead);
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(step(lead, 'QA sign-off')).toHaveCount(0);
  await expect(step(lead, 'Request QA review')).toBeDisabled();
  await expect(next(lead)).toContainText('Evaluate this baseline first.');
  // Evaluated and failing.
  await decide(lead, 'Evaluate');
  for (const page of [lead, manager, auditor]) {
    await visit(page);
    await expect(readiness(page)).toHaveText('Blocked');
    await expect(queue(page).getByRole('row').nth(1)).toContainText(/Testing.*RC1.*QA review request.*QA Lead/s);
    const blocking = page.getByRole('region', { name: 'Blocking gates' });
    await expect(blocking.getByRole('row').filter({ hasText: 'PG-03' })).toContainText('Failed');
    await expect(blocking.getByText('Passed', { exact: true })).toHaveCount(0);
    for (const decision of both) await expect(history(page).filter({ hasText: decision })).toContainText(/Invalidated.*SLOT-.*Baseline 1.*Readiness revision 1/s);
    for (const decision of both) await expect(page.getByRole('region', { name: decision })).toContainText('No longer valid. A new decision is needed.');
  }
  await expect(next(lead)).toContainText(/blocking gates? ha(s|ve) not passed/);
  await expect(step(lead, 'Request QA review')).toBeDisabled();
  await expect(auditor.getByRole('main').getByRole('button', { name: /^(Evaluate|Request QA review|QA sign-off|Authorize release|Record deployment|Return to testing)$/ })).toHaveCount(0);
  await release(auditor);
  await expect(readiness(auditor)).toHaveText('Blocked');
  // Evaluated and passing, then changed: the evaluation is out of date.
  await openSlot(tester, 'Slot');
  const form = tester.getByRole('form', { name: 'Record attempt' });
  await form.getByLabel('Actual result').fill('Checked again');
  await form.getByRole('radio', { name: 'Passed', exact: true }).check();
  await form.getByRole('button', { name: 'Save attempt' }).click();
  await expect(tester.locator('ol.attempts > li').first()).toContainText('Checked again');
  await decide(lead, 'Evaluate');
  await expect(await take(lead, 'Request QA review')).toBeHidden();
  await visit(lead);
  await expect(step(lead, 'QA sign-off')).toBeEnabled();
  await step(lead, 'QA sign-off').click();
  await reportDefect(tester, { title: 'Just found', severity: 'Critical' });
  const dialog = lead.getByRole('dialog', { name: 'QA sign-off' });
  await dialog.locator('form button.primary').click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await lead.reload();
  await expect(step(lead, 'QA sign-off')).toHaveCount(0);
  await expect(next(lead)).toContainText('Evaluate');
  await expect(history(lead).filter({ hasText: 'QA sign-off' })).toHaveCount(1); // Still only the withdrawn one.
});

test('AUT-QG-13-007-V01 · a delegate decides for one role until it ends, and separation still holds @p1 @release', async ({ as }) => {
  test.setTimeout(150_000);
  const [lead, manager, delegate, submitter, expired] = [await as('apr-lent', 'QL'), await as('apr-lent', 'RM'), await as('apr-lent', 'DEV2'), await as('apr-lent', 'DEV'), await as('apr-lent', 'QA2')];
  await decide(lead, 'Evaluate');
  await expect(await take(lead, 'Request QA review')).toBeHidden();
  const visit = async (page: Page) => { await navigate(page, 'Overview'); await tab(page, 'Approvals', 'Decisions'); await expect(next(page)).toBeVisible(); };
  const local = (days: number) => { const d = new Date(Date.now() + days * 86_400_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
  const lend = async (page: Page, to: RegExp, days: number, role = 'QL') => {
    await tab(page, 'Approvals', 'Delegations');
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title', { exact: true }).fill('Cover');
    await dialog.getByLabel('Authority', { exact: true }).selectOption(role);
    await choose(dialog, 'Delegate to', to);
    await dialog.getByLabel('Expires', { exact: true }).fill(local(days));
    const reason = dialog.getByLabel('Notes', { exact: true });
    if (await reason.count()) await reason.fill('On leave');
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    return dialog;
  };
  await visit(expired); // Their delegation ended.
  await expect(step(expired, 'QA sign-off')).toHaveCount(0);
  await visit(delegate);
  await expect(next(delegate).getByRole('button')).toHaveCount(0);
  for (const days of [-1, 31]) {
    const dialog = await lend(lead, /^DEV2 fixture/, days);
    await expect(dialog.getByRole('alert')).toHaveText('Delegation must expire within 30 days.');
    await close(dialog);
  }
  let dialog = await lend(manager, /^DEV2 fixture/, 2); // Nobody lends a role they do not hold.
  await expect(dialog.getByRole('alert')).toBeVisible();
  await close(dialog);
  await manager.getByRole('button', { name: 'Create record', exact: true }).click(); // The form never offers yourself.
  dialog = manager.getByRole('dialog');
  await expect(dialog.getByRole('option', { name: /^DEV2 fixture/ })).toHaveCount(1);
  await expect(dialog.getByRole('option', { name: /^RM fixture/ })).toHaveCount(0);
  await close(dialog);
  await expect(await lend(lead, /^DEV2 fixture/, 2)).toBeHidden();
  await expect(await lend(lead, /^DEV fixture/, 2)).toBeHidden();
  await visit(submitter);
  await expect(step(submitter, 'QA sign-off')).toBeDisabled();
  await expect(next(submitter)).toContainText('You submitted this candidate build, so someone else must decide.');
  await visit(delegate);
  await expect(await take(delegate, 'QA sign-off')).toBeHidden();
  await expect(history(delegate).filter({ hasText: 'QA sign-off' })).toContainText(/Active.*DEV2 fixture.*for QL fixture/s);
  await expect(step(delegate, 'Authorize release')).toHaveCount(0);
  await expect(await lend(manager, /^DEV2 fixture/, 2, 'RM')).toBeHidden();
  await visit(delegate);
  await expect(step(delegate, 'Authorize release')).toBeDisabled();
  await expect(next(delegate)).toContainText('You gave the QA sign-off, so someone else must do this.');
  await visit(manager);
  await expect(await take(manager, 'Authorize release')).toBeHidden();
  await tab(lead, 'Approvals', 'Delegations');
  await expect(lead.getByRole('row').filter({ hasText: 'DLG-' })).toHaveCount(4);
});

test('AUT-QG-13-006-V01 / AUT-QG-13-011-V01 / E2E-09 · a sign-off and a critical report at the same moment never leave both standing @p0 @release', async ({ as }) => {
  const [lead, tester] = [await as('apr-race', 'QL'), await as('apr-race', 'QA')];
  await decide(lead, 'Evaluate');
  await expect(await take(lead, 'Request QA review')).toBeHidden();
  await navigate(tester, 'Defect tracker');
  await tester.getByRole('button', { name: 'Create record', exact: true }).click();
  const report = tester.getByRole('dialog');
  await report.getByLabel('Title', { exact: true }).fill('Charged twice');
  await report.getByLabel('Notes', { exact: true }).fill('One order, two charges');
  await report.getByLabel('Severity', { exact: true }).selectOption('Critical');
  await report.getByLabel('Priority', { exact: true }).selectOption('P3');
  await choose(report, 'Candidate build', /RC1/);
  await release(lead);
  await step(lead, 'QA sign-off').click();
  const sign = lead.getByRole('dialog', { name: 'QA sign-off' });
  await Promise.all([report.getByRole('button', { name: 'Create record', exact: true }).click(), sign.locator('form button.primary').click()]);
  await expect(report).toBeHidden();
  await expect.poll(async () => !(await sign.isVisible()) || (await sign.getByRole('alert').isVisible())).toBe(true);
  await lead.reload();
  await release(lead);
  await expect(phase(lead)).toHaveText('Testing');
  await expect(readiness(lead)).toHaveText('Blocked');
  await lead.getByRole('tab', { name: 'Decisions', exact: true }).click();
  await expect(lead.getByRole('tabpanel')).toContainText(/No decisions recorded yet\.|Invalidated/);
  await expect(history(lead).filter({ hasText: 'Active' })).toHaveCount(0);
});

test('AUT-QG-13-006-V02 · a confirmation and a new candidate at the same moment keep one valid order @p0 @release', async ({ as }) => {
  const [manager, project, lead, developer] = [await as('apr-swap', 'RM'), await as('apr-swap', 'PM'), await as('apr-swap', 'QL'), await as('apr-swap', 'DEV')];
  await addBuild(developer, 'RC2');
  await addCycle(lead, 'RC2 cycle', [{ title: 'RC2 slot' }], { build: /RC2/ });
  await release(project);
  await step(project, 'Change baseline').click();
  const form = project.getByRole('form', { name: 'Freeze baseline' });
  await choose(form, 'Candidate build', /RC2/);
  await choose(form, 'Environment', /· QA$/);
  await form.getByRole('checkbox', { name: /· RC2 slot/ }).check();
  await release(manager);
  await step(manager, 'Record deployment').click();
  const confirm = manager.getByRole('dialog', { name: 'Record deployment' });
  await notes('Fictional deployment of RC1')(confirm);
  await Promise.all([confirm.locator('form button.primary').click(), form.getByRole('button', { name: 'Freeze baseline', exact: true }).click()]);
  for (const box of [confirm, form]) await expect.poll(async () => !(await box.isVisible()) || (await box.getByRole('alert').isVisible())).toBe(true);
  await manager.reload();
  const rows = (await decisions(manager)).filter({ hasText: 'Deployment recorded' });
  const candidate = manager.locator('dl.context').first();
  if ((await phase(manager).innerText()) === 'Released') {
    await expect(candidate).toContainText('RC1');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Baseline 1');
  } else {
    await expect(phase(manager)).toHaveText('Ready for QA');
    await expect(candidate).toContainText('RC2');
    await expect(rows).toHaveCount(0);
  }
});
