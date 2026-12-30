import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/people';
import { addCycle, addSlot, approve, attempt, attempts, choose, close, command, decisions, defectState, draft, fill, freeze, gate, notes, onDefect, onSlot, openRecord, openSlot, phase, release, reportDefect, result, save } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const metric = (page: Page, label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) });
const matrix = (page: Page) => page.getByRole('region', { name: 'Traceability matrix' }).getByRole('row');
const row = (page: Page, title: string) => matrix(page).filter({ has: page.getByRole('button', { name: title, exact: true }) });
async function coverage(page: Page, design: string, execution: string, verification: string) {
  for (const [label, text] of [['Design coverage', design], ['Execution coverage', execution], ['Verification coverage', verification]]) await expect(metric(page, label)).toContainText(text);
}
async function trace(page: Page, baseline?: string) {
  await navigate(page, 'Traceability matrix');
  const scope = page.getByRole('combobox', { name: 'Scope' });
  const option = scope.getByRole('option', { name: baseline ? new RegExp(baseline + ' baseline') : /^Whole project/ });
  await expect(option).toHaveCount(1);
  await scope.selectOption((await option.getAttribute('value'))!);
}

test('AUT-QG-09-001-V02 / AUT-QG-09-002-V01 / AUT-QG-16-002-V02 · each requirement shows its strongest result, and three coverages count apart @p0', async ({ as }) => {
  const page = await as('gates/trace', 'QL');
  for (const baseline of [undefined, 'releases']) {
    await trace(page, baseline);
    for (const [title, status] of [['pass', 'Passed'], ['second pass', 'Passed'], ['failure', 'Failed'], ['block', 'Blocked'], ['untested', 'Untested'], ['incomplete', 'Incomplete'], ['uncovered', 'Uncovered'], ['stale', 'Stale']]) {
      await expect(row(page, 'Traced ' + title).getByRole('cell').last()).toHaveText(status);
    }
    // Eight requirements: six designed, five executed, two verified.
    await coverage(page, '6 of 8', '5 of 8', '2 of 8');
    await expect(metric(page, 'Design coverage')).toContainText('75%');
    await expect(metric(page, 'Execution coverage')).toContainText('62.5%');
    await expect(metric(page, 'Verification coverage')).toContainText('25%');
  }
  await page.getByRole('combobox', { name: 'Filter by trace result' }).selectOption('Stale');
  await expect(row(page, 'Traced stale')).toHaveCount(1);
  await expect(matrix(page)).toHaveCount(2);
  await navigate(page, 'Quality summary');
  await expect(page.getByRole('main')).toContainText('6 of 8');
});

test('AUT-QG-09-002-V02 / AUT-QG-09-002-V03 / AUT-QG-09-002-V04 / AUT-QG-09-003-V01 / AUT-QG-09-004-V01 · coverage follows current outcomes and never counts a requirement twice @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [manager, lead, tester, auditor] = [await as('rel-trace', 'PM'), await as('rel-trace', 'QL'), await as('rel-trace', 'QA'), await as('rel-trace', 'AU')];
  await new Repository(manager, 'Requirements').create({ Title: 'Refund', Acceptance: 'The refund is recorded' });
  await approve(manager, lead, 'Requirements', 'Refund');
  await trace(tester);
  await coverage(tester, '1 of 2', '1 of 2', '1 of 2');
  for (const title of ['Refund case', 'Second refund case']) {
    await new Repository(tester, 'Test cases').create({ Title: title, Steps: 'Refund an order', 'Expected result': 'It is recorded' });
    await approve(tester, lead, 'Test cases', title);
  }
  await command(tester, 'Test cases', 'Refund case', 'Link requirement', form => choose(form, 'Requirement', /· Refund \(/));
  await trace(tester);
  await expect(row(tester, 'Refund')).toContainText('Untested');
  await coverage(tester, '2 of 2', '1 of 2', '1 of 2');
  await addCycle(lead, 'Refund cycle', [
    { title: 'Refund check', dataset: 'one', case: /· Refund case \(/ },
    { title: 'Second refund check', dataset: 'one', case: /· Second refund case \(/ },
    { title: 'Optional refund check', dataset: 'two', case: /· Second refund case \(/, optional: true },
  ]);
  await attempt(tester, 'Refund check', 'Failed', 'Nothing is recorded');
  await trace(tester);
  await expect(row(tester, 'Refund')).toContainText('Failed');
  await coverage(tester, '2 of 2', '2 of 2', '1 of 2');
  await openSlot(tester, 'Refund check');
  await onSlot(tester, 'Retest');
  await attempt(tester, 'Refund check', 'Passed', 'It is recorded');
  await trace(tester);
  await coverage(tester, '2 of 2', '2 of 2', '2 of 2');
  await expect(row(tester, 'Refund').getByRole('cell').nth(2).getByRole('button')).toHaveCount(1); // Two attempts, one slot.

  // A second linked case takes the verification back until all of it has passed.
  await command(tester, 'Test cases', 'Second refund case', 'Link requirement', form => choose(form, 'Requirement', /· Refund \(/));
  const requirements = await as('rel-trace', 'RM');
  await release(requirements);
  await expect(await freeze(requirements, /RC1/, [/· Refund check/, /· Second refund check/, /· Optional refund check/], [/REQ-\d+ · Refund/])).toBeHidden();
  const verified = async (status: string, count: string) => {
    await trace(tester, 'Release');
    await expect(row(tester, 'Refund').getByRole('cell').last()).toHaveText(status);
    await coverage(tester, '2 of 2', '2 of 2', count);
  };
  await verified('Incomplete', '1 of 2');
  await attempt(tester, 'Second refund check', 'Failed', 'Wrong amount');
  await verified('Failed', '1 of 2');
  await openSlot(tester, 'Second refund check');
  await onSlot(tester, 'Retest');
  await attempt(tester, 'Second refund check', 'Passed', 'Right amount');
  await verified('Incomplete', '1 of 2');
  await attempt(tester, 'Optional refund check', 'Skipped', 'No printer');
  await verified('Incomplete', '1 of 2');
  await openSlot(lead, 'Optional refund check');
  await onSlot(lead, 'Approve skip', notes('Out of scope'));
  await expect(lead.getByRole('form', { name: 'Approve skip' })).toHaveCount(0); // Saved before the other window reads.
  await verified('Passed', '2 of 2');

  // An auditor follows every link and changes nothing; another organization finds nothing.
  await openSlot(tester, 'Refund check');
  await tester.getByRole('button', { name: 'Report defect', exact: true }).click();
  const report = tester.getByRole('form', { name: 'Report defect' });
  await fill({ Title: 'Refund is slow', Notes: 'Ten seconds' })(report);
  await report.getByRole('button', { name: 'Report defect', exact: true }).click();
  const foreign = await as('rel-build', 'QA');
  for (const [column, view] of [[0, 'requirements'], [1, 'cases'], [2, 'slots'], [3, 'defects']] as const) {
    await trace(auditor);
    const link = row(auditor, 'Refund').getByRole('cell').nth(column).getByRole('button').first();
    const name = (await link.innerText()).trim();
    await link.click();
    await expect(auditor.getByRole('main')).toContainText(column ? name.split(' ')[0] : 'Refund');
    for (const command of ['Revise', 'Archive', 'Retest', 'Triage', 'Create record']) await expect(auditor.getByRole('main').getByRole('button', { name: command, exact: true })).toHaveCount(0);
    expect(auditor.url()).toContain(view);
    const url = auditor.url();
    if (await auditor.getByRole('dialog').isVisible()) await close(auditor.getByRole('dialog'));
    if (column) continue;
    await foreign.goto(url);
    await expect(foreign.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(foreign.locator('body')).not.toContainText('Refund');
  }
  for (const [baseline, included] of [[undefined, 'Refund is slow'], ['Release', undefined]] as const) {
    await trace(auditor, baseline);
    const href = (await auditor.getByRole('link', { name: 'Export matrix (CSV)' }).getAttribute('href'))!;
    const file = await (await auditor.request.get(href)).text();
    expect(file.match(/REQ-\d+/g)!.length).toBeGreaterThanOrEqual(2);
    for (const text of await matrix(auditor).locator('small').allInnerTexts()) expect(file).toContain(text.split(' · ')[0]);
    if (included) expect(file).toMatch(/BUG-\d+/);
    expect((await foreign.request.get(href)).status()).toBe(404);
  }
});

test('AUT-QG-10-001-V01 / AUT-QG-10-001-V02 / AUT-QG-10-002-V02 / AUT-QG-10-003-V01 / AUT-QG-10-003-V03 / AUT-QG-10-005-V01 · a build counts only where it was deployed @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [manager, developer, lead] = [await as('rel-build', 'PM'), await as('rel-build', 'DEV'), await as('rel-build', 'QL')];
  const environments = new Repository(manager, 'Environments');
  await environments.create({ Title: 'QA-Lab', Type: 'QA', Address: 'https://example.invalid/qa' });
  let dialog = await openRecord(manager, 'Environments', 'QA-Lab');
  await expect(dialog.locator('.badge').first()).toHaveText('Active');
  await expect(dialog.getByRole('link', { name: 'https://example.invalid/qa' })).toHaveAttribute('rel', /noopener/);
  await close(dialog);
  dialog = await draft(manager, 'Environments', fill({ Title: 'qa-lab' }));
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('Environment name already exists in this project.');
  for (const url of ['http://example.invalid', 'not an address']) {
    await fill({ Title: 'Another place', Address: url })(dialog);
    await save(dialog);
    await expect(dialog.getByLabel('Address', { exact: true })).toBeFocused();
  }
  await fill({ Address: '' })(dialog);
  await save(dialog);
  await expect(dialog).toBeHidden();

  await new Repository(developer, 'Builds').create({ Title: 'RC2', Reference: 'store:rc2' });
  dialog = await draft(developer, 'Builds');
  await save(dialog);
  await expect(dialog.getByLabel('Title', { exact: true })).toBeFocused();
  await fill({ Title: 'rc2' })(dialog);
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText('This build version is already registered.');
  await close(dialog);
  const names = developer.getByRole('region', { name: 'Builds', exact: true }).getByRole('row').filter({ hasText: /BLD-/ });
  await expect(names).toHaveCount(2);

  // Registered is not deployed.
  dialog = await openRecord(developer, 'Builds', 'RC2');
  await expect(dialog.locator('.badge').first()).toHaveText('Registered');
  await expect(dialog.getByText('Not deployed to any environment yet', { exact: false })).toBeVisible();
  await close(dialog);
  await new Repository(lead, 'Test cycles').create({ Title: 'RC2 at QA', 'Test plan': /Plan/, 'Candidate build': /RC2/, Environment: /· QA \(/ });
  await expect(await addSlot(lead, 'RC2 at QA', { title: 'RC2 check' })).toBeHidden();
  const start = async (allowed: boolean) => {
    const record = await openRecord(lead, 'Test cycles', 'RC2 at QA');
    await record.getByRole('button', { name: 'Start', exact: true }).click();
    await record.getByRole('form').getByRole('button', { name: 'Start', exact: true }).click();
    if (allowed) return expect(record).toBeHidden();
    await expect(record.getByRole('alert')).toHaveText('Deploy build to cycle environment first.');
    await close(record);
  };
  await start(false);
  const deploy = (action: string, place: RegExp) => command(developer, 'Builds', 'RC2', action, async form => { await choose(form, 'Environment', place); await notes('Fictional ' + action.toLowerCase())(form); });
  await deploy('Record deployment', /QA-Lab/);
  await start(false);
  await deploy('Record deployment', /· QA \(/);
  await start(true);
  const places = async (expected: [string, string][]) => {
    const record = await openRecord(developer, 'Builds', 'RC2');
    const rows = record.getByRole('region', { name: 'Deployments' }).getByRole('listitem');
    await expect(rows).toHaveCount(expected.length);
    for (const [place, status] of expected) await expect(rows.filter({ hasText: new RegExp(`· ${place}(?!-)`) })).toContainText(new RegExp(`DEV fixture.*${status}`, 's'));
    await close(record);
  };
  await places([['QA', 'Available'], ['QA-Lab', 'Available']]);
  const manage = await as('rel-build', 'RM');
  const candidate = async (offered: string[]) => {
    await release(manage);
    await manage.getByRole('button', { name: 'Change baseline', exact: true }).click();
    const form = manage.getByRole('form', { name: 'Freeze baseline' });
    await choose(form, 'Candidate build', /RC2/);
    // The form can open on the earlier list and is corrected as soon as the new one arrives.
    const options = form.getByRole('combobox', { name: 'Environment', exact: true }).getByRole('option');
    await expect.poll(async () => (await options.allInnerTexts()).slice(1).map(text => text.split(' · ')[1]).sort()).toEqual(offered);
    await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  };
  await candidate(['QA', 'QA-Lab']);
  await deploy('Mark unavailable', /· QA \(/);
  await places([['QA', 'Unavailable'], ['QA-Lab', 'Available']]);
  await candidate(['QA-Lab']);
  await deploy('Remove deployment', /· QA \(/);
  await places([['QA', 'Removed'], ['QA-Lab', 'Available']]);
  await candidate(['QA-Lab']);
  dialog = await openRecord(developer, 'Builds', 'RC2');
  await expect(dialog.locator('.badge').first()).toHaveText('Available');
  await close(dialog);

  // Naming a defect on a build says nothing about whether it is fixed.
  await reportDefect(lead, { title: 'Critical total', severity: 'Critical', build: /RC2/ });
  await onDefect(manager, 'Critical total', 'Triage');
  await onDefect(manager, 'Critical total', 'Assign', form => choose(form, 'Assigned to', /^DEV fixture/));
  await onDefect(developer, 'Critical total', 'Start');
  dialog = await openRecord(developer, 'Builds', 'RC2');
  await dialog.getByRole('button', { name: 'Associate work', exact: true }).click();
  const work = dialog.getByRole('form', { name: 'Associate work' });
  await expect(work.getByLabel('Requirement', { exact: true }).getByRole('option')).toHaveCount(2); // Not set, and this project's one.
  await choose(work, 'Requirement', /· Req \(/);
  await choose(work, 'Defect', /Critical total/);
  await work.getByRole('button', { name: 'Associate work', exact: true }).click();
  await expect(dialog).toBeHidden();
  dialog = await openRecord(developer, 'Builds', 'RC2');
  await expect(dialog.locator('dl').filter({ hasText: 'Critical total' }).first()).toContainText('Req');
  await close(dialog);
  await defectState(developer, 'Critical total', 'In Progress');
  await onDefect(developer, 'Critical total', 'Fix', async form => { await choose(form, 'Candidate build', /RC2/); await notes('Rounded once')(form); });
  await defectState(developer, 'Critical total', 'Fixed');
  await release(lead);
  await expect(gate(lead, 'PG-04').getByRole('cell').nth(1)).toHaveText('1');
  await expect(result(lead, 'PG-04')).toHaveText('Failed');
});

for (const [scenario, view, title, role] of [['rel-retire-build', 'Builds', 'RC1', 'DEV'], ['rel-retire-env', 'Environments', 'QA', 'RM']] as const) {
  test(`AUT-QG-10-003-V02 · ${view.toLowerCase()}: taking the candidate out of use withdraws the authorization @p0`, async ({ as }) => {
    const manager = await as(scenario, 'RM');
    await release(manager);
    await expect(phase(manager)).toHaveText('Authorized');
    await manager.getByRole('button', { name: 'Record deployment', exact: true }).click();
    const confirm = manager.getByRole('dialog', { name: 'Record deployment' });
    await confirm.getByLabel('Notes', { exact: true }).fill('Going out');
    await command(await as(scenario, role), view, title, role === 'DEV' ? 'Retire' : 'Deactivate', role === 'DEV' ? notes('Superseded') : undefined);
    await confirm.getByRole('button', { name: 'Record deployment', exact: true }).click();
    await expect(confirm.getByRole('alert')).toBeVisible();
    await manager.reload();
    const rows = await decisions(manager);
    await expect(phase(manager)).toHaveText('Testing');
    for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(new RegExp(`Invalidated.*${role === 'DEV' ? 'BLD' : 'ENV'}-`, 's'));
    await expect(rows.filter({ hasText: 'Deployment recorded' })).toHaveCount(0);
    await manager.getByRole('tab', { name: 'Gates', exact: true }).click();
    await expect(result(manager, 'PG-01')).toHaveText('Failed');
    await openSlot(manager, 'Slot');
    await expect(attempts(manager)).toContainText('Passed');
    const record = await openRecord(manager, view, title);
    await expect(record.locator('.badge').first()).toHaveText(role === 'DEV' ? 'Retired' : 'Inactive');
  });
}
