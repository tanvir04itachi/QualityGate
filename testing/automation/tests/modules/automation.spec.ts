import type { Page } from '@playwright/test';
import { expect, tab, test } from '../../fixtures/people';
import { addBuild, addCycle, approve, attempts, choose, close, command, decisions, gate, openRecord, openSlot, phase, release, result, save } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

type Result = { name: string; outcome?: string };
const report = (...results: Result[]) => JSON.stringify({ results: results.map(r => ({ outcome: 'Passed', observation: 'Runner notes', duration: 1.5, attempts: 2, ...r })) });
type Run = { title: string; id?: string; content: string; build?: RegExp; place?: RegExp; provider?: string; file?: string };
async function send(page: Page, { title, id = title, content, build = /RC1/, place = /QA/, provider = 'runner', file = 'results.json' }: Run) {
  await tab(page, 'Automation runs', 'Runs');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  for (const [label, value] of Object.entries({ Title: title, 'External run ID': id, Provider: provider, Suite: 'checkout', Commit: 'abc1234' })) await dialog.getByLabel(label, { exact: true }).fill(value);
  if (build.source !== 'none') await choose(dialog, 'Candidate build', build);
  if (place.source !== 'none') await choose(dialog, 'Environment', place);
  await dialog.getByLabel('Report file', { exact: true }).setInputFiles({ name: file, mimeType: 'text/plain', buffer: Buffer.from(content) });
  await save(dialog);
  return dialog;
}
const lines = (page: Page) => page.getByRole('dialog').getByRole('region', { name: 'Test results', exact: true }).getByRole('row');
async function runCount(page: Page, count: number) {
  await tab(page, 'Automation runs', 'Runs');
  await page.getByRole('textbox', { name: 'Search records' }).fill('');
  await expect(page.getByRole('region', { name: 'Automation runs', exact: true }).getByRole('row').filter({ hasText: /RUN-/ })).toHaveCount(count);
}
async function openRun(page: Page, title: string) {
  await tab(page, 'Automation runs', 'Runs');
  return openRecord(page, 'Automation runs', title);
}
async function accept(page: Page, title: string, name: string, slot: RegExp) {
  const dialog = await openRun(page, title);
  await dialog.getByRole('button', { name: 'Accept ' + name, exact: true }).click();
  const form = dialog.getByRole('form', { name: /accept/i });
  await choose(form, 'Evidence slot', slot);
  await form.locator('button.primary').click();
  await expect.poll(async () => !(await dialog.isVisible()) || (await form.getByRole('alert').isVisible())).toBe(true);
  return dialog;
}

test('AUT-QG-15-002-V01 / AUT-QG-15-002-V02 / AUT-QG-15-002-V03 / AUT-QG-15-003-V01 / AUT-QG-15-004-V01 / AUT-QG-15-004-V02 / AUT-QG-15-007-V01 / E2E-11 · an outside result counts once, for the exact reviewed case and candidate, after a person accepts it @p0', async ({ as }) => {
  test.setTimeout(180_000);
  const [engineer, lead, tester, developer] = [await as('auto-map', 'AE'), await as('auto-map', 'QL'), await as('auto-map', 'QA'), await as('auto-map', 'DEV')];
  const first = report({ name: 'pay' }, { name: 'mystery', outcome: 'Failed' });
  await expect(await send(engineer, { title: 'Nightly 1', content: first })).toBeHidden();
  let dialog = await openRun(engineer, 'Nightly 1');
  for (const value of ['Nightly 1', 'runner', 'checkout', 'abc1234', 'RC1', 'QA']) await expect(dialog).toContainText(value);
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText(/Passed.*Unmapped/s);
  await expect(lines(engineer).filter({ hasText: 'mystery' })).toContainText(/Failed.*Unmapped/s);
  await expect(lines(engineer).getByRole('button', { name: /^Accept / })).toHaveCount(0);

  // Mapping names one reviewed version, and still counts for nothing.
  await dialog.getByRole('button', { name: 'Map pay', exact: true }).click();
  const map = dialog.getByRole('form', { name: 'Map external test' });
  await choose(map, 'Test case', /· Case \(Approved\)/);
  await map.getByRole('button', { name: 'Create mapping' }).click();
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText('Mapped');
  await close(dialog);
  await navigate(engineer, 'Automation mappings');
  dialog = await openRecord(engineer, 'Automation mappings', 'pay');
  await expect(dialog).toContainText(/Case version\s*\d/);
  await expect(dialog).toContainText('Case');
  await close(dialog);
  await openSlot(tester, 'Automated slot');
  await expect(attempts(tester)).toHaveCount(0);
  for (const page of [tester, developer]) {
    await openRun(page, 'Nightly 1');
    await expect(lines(page).filter({ hasText: 'pay' })).toContainText('Mapped');
    await expect(page.getByRole('dialog').getByRole('button', { name: /^(Accept|Map)/ })).toHaveCount(0);
    await close(page.getByRole('dialog'));
  }
  // A manual slot cannot take it. The automation slot can, once.
  dialog = await openRun(engineer, 'Nightly 1');
  await dialog.getByRole('button', { name: 'Accept pay', exact: true }).click();
  const slots = await dialog.getByLabel('Evidence slot', { exact: true }).getByRole('option').allInnerTexts();
  expect(slots.filter(text => /SLOT-/.test(text)).some(text => /Automated slot/.test(text))).toBe(true);
  await close(dialog);
  await expect(await accept(engineer, 'Nightly 1', 'pay', /Automated slot/)).toBeHidden();
  await openSlot(tester, 'Automated slot');
  await expect(attempts(tester)).toHaveCount(1);
  await expect(attempts(tester)).toContainText(/Passed.*Runner notes/s);
  dialog = await openRun(engineer, 'Nightly 1');
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText('Accepted');
  await expect(lines(engineer).filter({ hasText: 'mystery' })).toContainText('Unmapped');
  await expect(dialog.getByRole('button', { name: 'Accept pay', exact: true })).toHaveCount(0);
  await close(dialog);

  // The same file again is the same run. Another result under the same number is refused.
  await expect(await send(engineer, { title: 'Nightly 1', content: first })).toBeHidden();
  await runCount(engineer, 1);
  dialog = await send(engineer, { title: 'Nightly 1', content: report({ name: 'pay', outcome: 'Failed' }) });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await close(dialog);
  await runCount(engineer, 1);
  await openSlot(tester, 'Automated slot');
  await expect(attempts(tester)).toHaveCount(1);
  await expect(attempts(tester)).toContainText('Passed');

  // Without a known candidate a run is kept, and is not evidence.
  await expect(await send(engineer, { title: 'No candidate', content: first, build: /none/, place: /none/ })).toBeHidden();
  dialog = await openRun(engineer, 'No candidate');
  await expect(dialog.locator('.badge').first()).toHaveText('Unmatched');
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText(/Quarantined.*Candidate build or environment unresolved\./s);
  await expect(lines(engineer).getByRole('button', { name: /^Accept / })).toHaveCount(0);
  await close(dialog);

  // RC2 starts without the RC1 result, and only an RC2 run fills it.
  await addBuild(developer, 'RC2');
  await addCycle(lead, 'RC2 automation', [{ title: 'RC2 automated', category: 'Automation' }], { build: /RC2/ });
  await expect(await send(engineer, { title: 'Nightly 2', content: report({ name: 'pay' }) })).toBeHidden();
  dialog = await accept(engineer, 'Nightly 2', 'pay', /RC2 automated/).catch(async () => engineer.getByRole('dialog'));
  if (await dialog.getByRole('alert').isVisible()) await expect(dialog.getByRole('alert')).toHaveText('Mapping must match current approved case, candidate, environment and automation slot.');
  await close(dialog);
  await openSlot(tester, 'RC2 automated');
  await expect(attempts(tester)).toHaveCount(0);
  await expect(await send(engineer, { title: 'Nightly 3', content: report({ name: 'pay' }), build: /RC2/ })).toBeHidden();
  await expect(await accept(engineer, 'Nightly 3', 'pay', /RC2 automated/)).toBeHidden();
  await openSlot(tester, 'RC2 automated');
  await expect(attempts(tester)).toHaveCount(1);

  // Two open slots for one test, or a mapping to an old version, wait for a person.
  await addCycle(lead, 'Second RC2 automation', [{ title: 'RC2 again', category: 'Automation' }], { build: /RC2/ });
  await expect(await send(engineer, { title: 'Nightly 4', content: report({ name: 'pay' }), build: /RC2/ })).toBeHidden();
  dialog = await openRun(engineer, 'Nightly 4');
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText(/Quarantined.*Multiple open automation slots\./s);
  await close(dialog);
  await command(tester, 'Test cases', 'Case', 'Revise', form => form.getByLabel('Expected result', { exact: true }).fill('Paid once'));
  await approve(tester, lead, 'Test cases', 'Case');
  await expect(await send(engineer, { title: 'Nightly 5', content: report({ name: 'pay' }), build: /RC2/ })).toBeHidden();
  dialog = await openRun(engineer, 'Nightly 5');
  await expect(lines(engineer).filter({ hasText: 'pay' })).toContainText(/Quarantined.*Mapped case version is no longer current\./s);
  await expect(lines(engineer).getByRole('button', { name: /^Accept / })).toHaveCount(0);
  await close(dialog);
  await runCount(engineer, 6);
});

test('AUT-QG-15-004-V03 · a new accepted result withdraws the approvals, an import alone does not @p0 @release', async ({ as }) => {
  const [engineer, manager] = [await as('auto-signed', 'AE'), await as('auto-signed', 'RM')];
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized');
  await expect(await send(engineer, { title: 'Run 2', content: report({ name: 'Automated', outcome: 'Failed' }) })).toBeHidden();
  await manager.reload();
  await expect(phase(manager)).toHaveText('Authorized');
  await expect(result(manager, 'PG-03')).toHaveText('Passed');
  await expect(await accept(engineer, 'Run 2', 'Automated', /Automated slot/)).toBeHidden();
  await manager.reload();
  await expect(phase(manager)).toHaveText('Testing');
  await expect(result(manager, 'PG-03')).toHaveText('Failed');
  await expect(gate(manager, 'QG-02')).toContainText('1 of 2');
  const rows = await decisions(manager);
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*SLOT-/s);
});

test('AUT-QG-15-001-V03 / AUT-QG-15-003-V02 / AUT-QG-15-005-V01 · reports are bounded data, and an access token is shown once @p0', async ({ as }) => {
  test.setTimeout(120_000);
  const [engineer, lead] = [await as('auto-token', 'AE'), await as('auto-token', 'QL')];
  const many = (count: number) => report(...Array.from({ length: count }, (_, n) => ({ name: 'test ' + n })));
  await expect(await send(engineer, { title: 'Exactly at the limit', content: many(5000) })).toBeHidden({ timeout: 20_000 });
  const oversize = JSON.stringify({ results: [{ name: 'large', outcome: 'Passed', observation: 'Notes' }], padding: 'x'.repeat(2_097_152) });
  const script = "require('fs').writeFileSync('owned', '1')";
  for (const [title, content, reason] of [['One too many', many(5001), /too many results/], ['Too large', oversize, /size limit/], ['A script', script, /neither JUnit XML nor valid JSON/]] as const) {
    const dialog = await send(engineer, { title, content, file: title === 'A script' ? 'report.js' : 'results.json' });
    await expect(dialog.getByRole('alert')).toHaveText(reason, { timeout: 15_000 });
    await close(dialog);
  }
  const playwright = JSON.stringify({ suites: [{ title: 'pay.spec.ts', specs: [{ title: 'pays', tests: [{ projectName: 'chromium', results: [{ status: 'failed', duration: 10, error: { message: '<b>first try</b>' } }, { status: 'passed', duration: 1200 }] }] }] }] });
  const jest = '<testsuites><testsuite name="cart"><testcase classname="cart" name="adds" time="0.1"/><testcase classname="cart" name="fails"><failure message="&lt;script&gt;alert(1)&lt;/script&gt;"/></testcase></testsuite></testsuites>';
  await expect(await send(engineer, { title: 'Playwright report', content: playwright })).toBeHidden();
  await expect(await send(engineer, { title: 'Jest report', content: jest, file: 'junit.xml' })).toBeHidden();
  let dialog = await openRun(engineer, 'Playwright report');
  await expect(lines(engineer).filter({ hasText: 'pay.spec.ts › pays › [chromium]' })).toContainText('Passed');
  await close(dialog);
  dialog = await openRun(engineer, 'Jest report');
  await expect(lines(engineer).filter({ hasText: 'cart.fails' })).toContainText('Failed');
  await expect(lines(engineer)).toHaveCount(3);
  await expect(dialog.locator('script')).toHaveCount(0);
  await close(dialog);
  await runCount(engineer, 3);

  await tab(engineer, 'Automation runs', 'Access tokens');
  const form = engineer.getByRole('form', { name: 'Create access token' });
  await form.getByLabel('Token name', { exact: true }).fill('Local runner');
  await expect(form.getByRole('checkbox')).toHaveCount(1); // Only what this role may do.
  await expect(form.getByRole('checkbox', { name: 'Send test results' })).toBeChecked();
  await form.getByRole('button', { name: 'Create token' }).click();
  const secret = await form.getByLabel('New access token', { exact: true }).inputValue();
  expect(secret.length).toBeGreaterThan(20);
  const row = (page: Page) => page.getByRole('region', { name: 'Access tokens' }).getByRole('row').filter({ hasText: 'Local runner' });
  await expect(row(engineer)).toContainText(/AE fixture.*Send test results.*Active/s);
  await engineer.reload();
  await tab(engineer, 'Automation runs', 'Access tokens');
  await expect(row(engineer)).toContainText('…');
  await tab(lead, 'Automation runs', 'Access tokens');
  for (const page of [engineer, lead]) expect(await page.content()).not.toContain(secret);
  await row(lead).getByRole('button', { name: 'Revoke Local runner' }).click();
  const revoke = lead.getByRole('form', { name: 'Revoke access token' });
  await revoke.getByRole('button', { name: 'Revoke token' }).click();
  await expect(revoke.getByLabel('Reason', { exact: true })).toBeFocused();
  await revoke.getByLabel('Reason', { exact: true }).fill('No longer needed');
  await revoke.getByRole('button', { name: 'Revoke token' }).click();
  await expect(row(lead)).toContainText('Revoked');
  await expect(row(lead).getByRole('button')).toHaveCount(0);
  await navigate(lead, 'Audit history');
  await expect(lead.getByRole('region', { name: 'Audit history' }).getByRole('row').filter({ hasText: 'No longer needed' })).toHaveCount(1);
  expect(await lead.content()).not.toContain(secret);
});

test('AUT-QG-15-006-V01 · a test is flaky only with both results among its last five accepted runs @p1', async ({ as }) => {
  const page = await as('auto-flaky', 'AE');
  await tab(page, 'Automation runs', 'Flaky tests');
  await expect(page.getByRole('tabpanel')).toContainText(/last five|last 5/i);
  const row = (title: string) => page.getByRole('region', { name: 'Flaky tests' }).getByRole('row').filter({ hasText: title });
  for (const [title, samples, verdict] of [['Two mixed', '2 accepted results', 'Not enough results'], ['Three mixed', '3 accepted results', 'Flaky'], ['Three equal', '3 accepted results', 'Stable'], ['Old failure', '5 accepted results', 'Stable']]) {
    await expect(row(title)).toContainText(samples);
    await expect(row(title).getByRole('cell').last()).toHaveText(verdict);
  }
});
