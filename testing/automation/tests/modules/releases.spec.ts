import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/people';
import { addBuild, addCycle, attempt, attempts, choose, close, decide, decisions, draft, fill, freeze, gate, next, notes, openRecord, openRelease, openSlot, phase, readiness, release, reportDefect, result, save, step, version } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const show = (page: Page, tab: string) => page.getByRole('tab', { name: tab, exact: true }).click();
/** Takes a step whose dialog must stay open with the reason. */
async function refusedStep(page: Page, action: string, reason: string | RegExp) {
  await step(page, action).click();
  const dialog = page.getByRole('dialog', { name: action });
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(reason);
  await close(dialog);
}

test('AUT-QG-11-001-V02 / AUT-QG-11-002-V03 / AUT-QG-11-003-V01 · a release reaches Testing only with its own evidence, and review only when every gate passes @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [manager, lead, tester, developer] = [await as('rel-life', 'PM'), await as('rel-life', 'QL'), await as('rel-life', 'QA'), await as('rel-life', 'DEV')];
  await new Repository(manager, 'Requirements').create({ Title: 'Not approved yet', Acceptance: 'Still being written' });
  await addBuild(developer, 'RC2');
  // Release list: a used version is refused, and only approved requirements of this project are offered.
  await release(manager);
  await manager.getByRole('button', { name: 'All releases', exact: true }).click();
  await manager.getByRole('button', { name: 'Create record', exact: true }).click();
  let dialog = manager.getByRole('dialog');
  await fill({ Title: 'Next release', Version: '1.0' })(dialog);
  const scope = dialog.getByRole('checkbox', { name: /REQ-/ });
  await expect(scope).toHaveCount(1);
  await expect(dialog.getByRole('checkbox', { name: /Not approved yet/ })).toHaveCount(0);
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('Release version already exists in this project.');
  await fill({ Version: '2.0' })(dialog);
  await scope.check();
  await save(dialog);
  await expect(dialog).toBeHidden();
  await expect(manager.getByRole('region', { name: 'Releases', exact: true }).getByRole('row').filter({ hasText: /REL-/ })).toHaveCount(2);

  await openRelease(manager, 'Next release');
  await expect(phase(manager)).toHaveText('Draft');
  await step(manager, 'Develop').or(step(manager, 'Start development')).click();
  dialog = manager.getByRole('dialog');
  await dialog.locator('form button.primary').click();
  await expect(phase(manager)).toHaveText('In Development');
  await expect(step(manager, 'Test').or(step(manager, 'Start testing'))).toHaveCount(0);

  // No slot, no baseline; a slot of another candidate is not offered.
  await addCycle(lead, 'RC2 cycle', [{ title: 'RC2 slot' }], { build: /RC2/, start: false });
  await openRelease(manager, 'Next release');
  const form = await freeze(manager, /RC2/, []);
  await expect(form.getByRole('alert')).toHaveText('Select at least one requirement and one test slot.');
  await expect(form.getByRole('checkbox', { name: /SLOT-/ })).toHaveCount(1);
  await expect(form.getByRole('checkbox', { name: /· RC2 slot/ })).toBeVisible();
  await form.getByRole('checkbox', { name: /· RC2 slot/ }).check();
  await form.getByRole('button', { name: 'Freeze baseline', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(phase(manager)).toHaveText('Ready for QA');

  await openRelease(lead, 'Next release');
  const testing = await next(lead).getByRole('button').filter({ hasText: /test/i }).innerText();
  await refusedStep(lead, testing, 'Open the scoped cycles first.');
  await expect(phase(lead)).toHaveText('Ready for QA');
  await navigate(lead, 'Test cycles');
  dialog = await openRecord(lead, 'Test cycles', 'RC2 cycle');
  await dialog.getByRole('button', { name: 'Start', exact: true }).click();
  await dialog.getByRole('form').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(dialog).toBeHidden();
  await openRelease(lead, 'Next release');
  await step(lead, testing).click();
  await lead.getByRole('dialog').getByRole('button', { name: testing, exact: true }).click();
  await expect(phase(lead)).toHaveText('Testing');

  // The phase and the readiness are separate: a failure blocks the release without moving it.
  await attempt(tester, 'RC2 slot', 'Failed', 'Total is wrong');
  await openRelease(lead, 'Next release');
  await expect(gate(lead, 'QG-01')).toContainText('1 of 1');
  await step(lead, 'Evaluate').click();
  await expect(lead.getByText('Evaluated: Blocked').first()).toBeVisible();
  await expect(phase(lead)).toHaveText('Testing');
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(step(lead, 'Request QA review').or(step(lead, 'Review'))).toBeDisabled();
  await openSlot(tester, 'RC2 slot');
  await tester.getByRole('button', { name: 'Retest', exact: true }).click();
  await tester.getByRole('form', { name: 'Retest' }).getByRole('button', { name: 'Retest', exact: true }).click();
  await attempt(tester, 'RC2 slot', 'Passed', 'Total is right');
  await openRelease(lead, 'Next release');
  await expect(readiness(lead)).toHaveText('Eligible'); // The new result has arrived.
  await step(lead, 'Evaluate').click();
  await expect(lead.getByText('Evaluated: Eligible').first()).toBeVisible();
  await expect(phase(lead)).toHaveText('Testing');
  const review = step(lead, 'Request QA review').or(step(lead, 'Review'));
  await review.click();
  await lead.getByRole('dialog').locator('form button.primary').click();
  await expect(phase(lead)).toHaveText('QA Review');
  await show(lead, 'Decisions');
  await expect(lead.getByRole('tabpanel')).toContainText('No decisions recorded yet.');
});

test('AUT-QG-11-004-V01 / AUT-QG-10-004-V01 / AUT-QG-11-009-V01 / E2E-06 · a new candidate starts without the results of the old one @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [manager, lead, tester, developer] = [await as('rel-change', 'RM'), await as('rel-change', 'QL'), await as('rel-change', 'QA'), await as('rel-change', 'DEV')];
  await addBuild(developer, 'RC2');
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized');
  // RC1 has passed. With RC2 as candidate its slot cannot be chosen.
  await step(manager, 'Change baseline').click();
  let form = manager.getByRole('form', { name: 'Freeze baseline' });
  await expect(form.getByRole('checkbox', { name: /· Slot/ })).toBeChecked();
  await choose(form, 'Candidate build', /RC2/);
  await choose(form, 'Environment', /· QA$/);
  await expect(form.getByText('No test slots exist for this build and environment.')).toBeVisible();
  await form.getByRole('button', { name: 'Freeze baseline', exact: true }).click();
  await expect(form.getByRole('alert')).toHaveText('Select at least one requirement and one test slot.');
  await close(manager.getByRole('dialog'));
  await expect(phase(manager)).toHaveText('Authorized');

  await addCycle(lead, 'RC2 cycle', [{ title: 'RC2 slot' }], { build: /RC2/ });
  await release(manager);
  form = await freeze(manager, /RC2/, [/· RC2 slot/]);
  await expect(form).toBeHidden();
  await expect(phase(manager)).toHaveText('Ready for QA');
  await expect(manager.locator('dl.context').first()).toContainText('RC2');
  await release(lead);
  const testing = await next(lead).getByRole('button').filter({ hasText: /test/i }).innerText();
  await step(lead, testing).click();
  await lead.getByRole('dialog').getByRole('button', { name: testing, exact: true }).click();
  await expect(phase(lead)).toHaveText('Testing');
  await show(lead, 'Baseline and scope');
  const scope = lead.getByRole('region', { name: 'Baseline scope' });
  await expect(scope.getByRole('row').nth(1)).toContainText('Not Run');
  await expect(scope.getByRole('row').nth(1)).not.toContainText('Passed');
  await expect(lead.getByRole('listitem').filter({ hasText: 'Baseline 2' })).toContainText(/RC2.*Current/s);
  await expect(lead.getByRole('listitem').filter({ hasText: 'Baseline 1' })).toContainText(/RC1.*Historical/s);
  await decide(lead, 'Evaluate');
  await show(lead, 'Gates');
  await expect(result(lead, 'PG-03')).toHaveText('Failed');
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(next(lead)).toContainText(/blocking gates? ha(s|ve) not passed/);

  // The earlier evaluations and approvals stay as they were, but no longer count.
  const rows = await decisions(lead);
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*New baseline.*Baseline 1/s);
  await show(lead, 'Evaluations');
  const stored = lead.getByRole('region', { name: 'Evaluation history' }).getByRole('row').filter({ hasText: 'Baseline 1' });
  await expect(stored.first()).toContainText('Eligible');
  await stored.first().getByRole('button').click();
  await expect(lead.getByRole('region', { name: 'Stored gate results' }).getByRole('row').filter({ hasText: 'PG-03' })).toContainText('Passed');
  await close(lead.getByRole('dialog'));
  await openSlot(tester, 'Slot');
  await expect(attempts(tester)).toHaveCount(1);
  await expect(attempts(tester)).toContainText('Passed');

  // The same evidence on the new candidate opens the gates again.
  await attempt(tester, 'RC2 slot', 'Passed', 'Checked on RC2');
  await decide(lead, 'Evaluate');
  await expect(readiness(lead)).toHaveText('Eligible');
  await expect(phase(lead)).toHaveText('Testing');
});

test('AUT-QG-11-005-V01 / AUT-QG-11-006-V02 · one deployment is recorded once, and what follows never rewrites it @p0', async ({ as }) => {
  test.setTimeout(120_000);
  const [manager, tester, auditor] = [await as('rel-deploy', 'RM'), await as('rel-deploy', 'QA'), await as('rel-deploy', 'AU')];
  const second = await as('rel-deploy', 'RM');
  await release(manager);
  await release(second);
  for (const page of [manager, second]) await step(page, 'Record deployment').click();
  const [first, repeat] = [manager, second].map(page => page.getByRole('dialog', { name: 'Record deployment' }));
  await expect(first).toContainText('QualityGate does not deploy anything');
  await first.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(first.getByLabel('Notes', { exact: true })).toBeFocused();
  await expect(phase(manager)).toHaveText('Authorized');
  await notes('Deployed on the fictional host')(first);
  await first.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(first).toBeHidden();
  await expect(phase(manager)).toHaveText('Released');
  await notes('Deployed again')(repeat);
  await repeat.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(repeat.getByRole('alert')).toBeVisible();

  const recorded = async (page: Page) => {
    await page.reload();
    const rows = (await decisions(page)).filter({ hasText: 'Deployment recorded' });
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(/RM fixture.*Baseline 1.*Deployed on the fictional host/s);
    await expect(page.locator('dl.context').first()).toContainText(/RC1.*Deployment recorded.*20\d\d.*RM fixture/s);
  };
  await recorded(manager);
  await expect(step(manager, 'Record deployment')).toHaveCount(0);

  await reportDefect(tester, { title: 'Receipt is missing' });
  await release(manager);
  await step(manager, 'Link production defect').click();
  let dialog = manager.getByRole('dialog', { name: 'Link production defect' });
  await choose(dialog, 'Defect', /Receipt is missing/);
  const reason = dialog.getByLabel('Notes', { exact: true });
  if (await reason.count()) await reason.fill('Found by a customer');
  await dialog.locator('form button.primary').click();
  await expect(dialog).toBeHidden();
  await step(manager, 'Start post-release review').click();
  dialog = manager.getByRole('dialog', { name: 'Start post-release review' });
  await notes('Watching the first week')(dialog);
  await dialog.locator('form button.primary').click();
  await expect(phase(manager)).toHaveText('Post-release Review');
  await recorded(manager);
  await step(manager, 'Complete').click();
  dialog = manager.getByRole('dialog', { name: 'Complete' });
  await dialog.locator('form button.primary').click();
  await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused();
  await notes('One receipt defect')(dialog);
  await dialog.locator('form button.primary').click();
  await expect(phase(manager)).toHaveText('Completed');
  await recorded(manager);
  await step(manager, 'Record rollback').click();
  dialog = manager.getByRole('dialog', { name: 'Record rollback' });
  await dialog.locator('form button.primary').click();
  await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused();
  await notes('Receipts are required by law')(dialog);
  await dialog.locator('form button.primary').click();
  await expect(phase(manager)).toHaveText('Rolled Back');
  await recorded(auditor);
  await expect(next(auditor).getByRole('button')).toHaveCount(0);
  await expect(readiness(auditor)).toHaveText('Eligible');
  await show(auditor, 'History');
  for (const [action, reason] of [['post-review', 'Watching the first week'], ['complete', 'One receipt defect'], ['rollback', 'Receipts are required by law']]) {
    await expect(await version(auditor.getByRole('tabpanel'), new RegExp('· ' + action + ' ·'))).toContainText(reason);
  }
});

test('AUT-QG-11-005-V02 / AUT-QG-11-006-V01 · without current decisions nothing is recorded, and a cancelled release stays cancelled @p0', async ({ as }) => {
  test.setTimeout(120_000);
  const [manager, lead, developer] = [await as('rel-confirm', 'RM'), await as('rel-confirm', 'QL'), await as('rel-confirm', 'DEV')];
  const waits = async (stage: string, reason: RegExp) => {
    await release(manager);
    await expect(phase(manager)).toHaveText(stage);
    await expect(step(manager, 'Record deployment')).toHaveCount(0);
    await expect(next(manager)).toContainText(reason);
    await show(manager, 'Decisions');
    await expect(manager.getByRole('tabpanel')).not.toContainText('Deployment recorded');
  };
  await decide(lead, 'Evaluate');
  await waits('Testing', /QA/);
  const review = next(lead).getByRole('button').filter({ hasText: /review/i });
  await review.click();
  await lead.getByRole('dialog').locator('form button.primary').click();
  await expect(phase(lead)).toHaveText('QA Review');
  await waits('QA Review', /sign off/i);
  await next(lead).getByRole('button').filter({ hasText: /sign/i }).click();
  await lead.getByRole('dialog').locator('form button.primary').click();
  await expect(phase(lead)).toHaveText('Release Review');
  await waits('Release Review', /authori/i);
  await next(manager).getByRole('button').filter({ hasText: /^Authorize/ }).click();
  await manager.getByRole('dialog').locator('form button.primary').click();
  await expect(phase(manager)).toHaveText('Authorized');

  // The evidence changes while the confirmation is open.
  await step(manager, 'Record deployment').click();
  const confirm = manager.getByRole('dialog', { name: 'Record deployment' });
  await notes('Going out')(confirm);
  await reportDefect(developer, { title: 'Login breaks', severity: 'Critical', priority: 'P0' });
  await confirm.getByRole('button', { name: 'Record deployment', exact: true }).click();
  await expect(confirm.getByRole('alert')).toBeVisible();
  await manager.reload();
  await waits('Testing', /Evaluate|QA/);
  await expect((await decisions(manager)).filter({ hasText: 'Release authorization' })).toContainText(/Invalidated.*BUG-/s);

  await step(manager, 'Cancel release').click();
  const dialog = manager.getByRole('dialog', { name: 'Cancel release' });
  await dialog.locator('form button.primary').click();
  await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused();
  await notes('Discontinued candidate')(dialog);
  await dialog.locator('form button.primary').click();
  await expect(manager.getByText('This release was cancelled. Its records stay readable.')).toBeVisible();
  await manager.reload();
  await expect(manager.getByText('This release was cancelled. Its records stay readable.')).toBeVisible();
  await expect(next(manager).getByRole('button')).toHaveCount(0);
  await show(manager, 'Decisions');
  const rows = manager.getByRole('region', { name: 'Decision history' }).getByRole('row');
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText('Invalidated');
  await show(manager, 'History');
  await expect(await version(manager.getByRole('tabpanel'), /· cancel ·/)).toContainText('Discontinued candidate');
  // The cycle may serve another release, so its results stay.
  await openSlot(lead, 'Slot');
  await expect(attempts(lead)).toContainText('Passed');
  await draft(lead, 'Test cycles').then(close);
});
