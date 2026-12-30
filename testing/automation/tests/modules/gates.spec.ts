import type { Locator, Page } from '@playwright/test';
import { expect, tab, test } from '../../fixtures/people';
import { choose, close, command, decide, decisions, draft, fill, gate, notes, openRecord, phase, readiness, release, reportDefect, result, save, status, step, take } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const limits = { 'Pass rate (%)': '95', 'Completion (%)': '100', 'Design coverage (%)': '100', 'Maximum open high-priority defects': '0' };
const condition = (form: Locator, name: string) => form.getByRole('group', { name, exact: true });
/** Fills one rule of a condition. */
async function rule(group: Locator, n: number, measure: string, threshold: string, comparison = 'at least') {
  await group.getByLabel('Measure of rule ' + n, { exact: true }).selectOption({ label: measure });
  await group.getByLabel('Comparison of rule ' + n, { exact: true }).selectOption({ label: comparison });
  await group.getByLabel('Threshold of rule ' + n, { exact: true }).fill(threshold);
}
const observedAt = (page: Page, key: string) => gate(page, key).getByRole('cell').nth(1);

test('AUT-QG-12-006-V01 / AUT-QG-12-006-V02 · the pass rate is judged on exact counts, not on the rounded number @p0 @release', async ({ as }) => {
  for (const [scenario, shown, outcome, counts] of [
    ['rate-9499', '94.99%', 'Failed', '9499 of 10000'], ['rate-9500', '95%', 'Passed', '9500 of 10000'], ['rate-9501', '95.01%', 'Passed', '9501 of 10000'], ['rate-1899', '94.99%', 'Failed', '1899 of 1999'],
  ]) {
    const page = await as('gates/' + scenario, 'QL');
    await navigate(page, 'Quality gates');
    await expect(result(page, 'QG-02')).toHaveText(outcome);
    await expect(observedAt(page, 'QG-02')).toHaveText(shown + counts);
    await expect(gate(page, 'QG-02').getByRole('cell').nth(2)).toHaveText('At least 95%');
    await expect(readiness(page)).toHaveText(outcome === 'Failed' ? 'Blocked' : 'Eligible');
    if (outcome === 'Failed') await expect(step(page, 'Request QA review')).toBeDisabled();
  }
});

test('AUT-QG-12-003-V04 / AUT-QG-12-003-V05 · design coverage and each test category have their own exact limit @p0', async ({ as }) => {
  for (const [scenario, shown, outcome] of [['design-99', '99%99 of 100', 'Failed'], ['design-100', '100%100 of 100', 'Passed']]) {
    const page = await as('gates/' + scenario, 'QL');
    await navigate(page, 'Quality gates');
    await expect(observedAt(page, 'QG-04')).toHaveText(shown);
    await expect(result(page, 'QG-04')).toHaveText(outcome);
    await expect(readiness(page)).toHaveText(outcome === 'Failed' ? 'Blocked' : 'Eligible');
  }
  for (const [scenario, outcome, counts] of [['groups-below', 'Failed', ['99 of 100', '97 of 100', '94 of 100']], ['groups-on', 'Passed', ['100 of 100', '98 of 100', '95 of 100']]] as const) {
    const page = await as('gates/' + scenario, 'QL');
    await navigate(page, 'Quality gates');
    for (const [i, key] of ['QG-05', 'QG-06', 'QG-07'].entries()) {
      await expect(observedAt(page, key)).toContainText(counts[i]);
      await expect(result(page, key)).toHaveText(outcome);
    }
    // The overall rate passes in both, so nothing is carried from one category to another.
    await expect(result(page, 'QG-02')).toHaveText('Passed');
    await expect(readiness(page)).toHaveText(outcome === 'Failed' ? 'Blocked' : 'Eligible');
  }
});

test('AUT-QG-12-001-V01 / AUT-QG-12-001-V03 / AUT-QG-12-005-V01 / AUT-QG-12-002-V02 / AUT-QG-12-008-V02 / AUT-QG-13-004-V03 · a new policy version replaces the old one, withdraws approvals and cannot weaken a protected gate @p0 @release', async ({ as }) => {
  test.setTimeout(150_000);
  const [lead, manager] = [await as('gate-policy', 'QL'), await as('gate-policy', 'RM')];
  let dialog = await draft(lead, 'Gate policies', fill({ Title: 'Version two', ...limits }));
  // Protected gates are not on the form, and no condition can name them.
  await expect(dialog.getByText(/critical|protected|PG-0|waive/i)).toHaveCount(0);
  const advisory = condition(dialog, 'Advisory condition');
  await advisory.getByRole('button', { name: 'Add a condition' }).click();
  const measures = await advisory.getByLabel('Measure of rule 1', { exact: true }).getByRole('option').allInnerTexts();
  expect(measures).toEqual(['Execution completion (%)', 'Pass rate (%)', 'Design coverage (%)', 'Verification coverage (%)', 'Open high-priority defects', 'Smoke pass rate (%)', 'Regression pass rate (%)', 'Automation pass rate (%)']);
  await rule(advisory, 1, 'Smoke pass rate (%)', '100');
  await save(dialog);
  await expect(dialog).toBeHidden();
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized'); // A draft changes nothing.

  for (const page of [manager, await as('gate-policy', 'DEV')]) {
    await navigate(page, 'Gate policies');
    await expect(page.getByRole('button', { name: 'Create record', exact: true })).toHaveCount(0);
    dialog = await openRecord(page, 'Gate policies', 'Version two');
    await expect(dialog).toContainText('Pass rate (%)95');
    for (const action of ['Publish', 'Revise']) await expect(dialog.getByRole('button', { name: action, exact: true })).toHaveCount(0);
    await close(dialog);
  }
  await status(lead, 'Gate policies', 'Version two', 'Draft');
  await command(lead, 'Gate policies', 'Version two', 'Publish');
  await status(lead, 'Gate policies', 'Version two', 'Published');
  for (const title of ['Policy', 'Version two']) {
    dialog = await openRecord(lead, 'Gate policies', title);
    await expect(dialog.locator('.badge').first()).toHaveText(title === 'Policy' ? 'Superseded' : 'Published');
    for (const action of ['Publish', 'Revise']) await expect(dialog.getByRole('button', { name: action, exact: true })).toHaveCount(0);
    await close(dialog);
  }

  // The decision was made under the first version.
  const rows = await decisions(manager);
  await expect(phase(manager)).toHaveText('Testing');
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText(/Invalidated.*POL-/s);
  await decide(lead, 'Evaluate');
  await expect(result(lead, 'PG-01')).toHaveText('Failed');
  await expect(step(lead, 'Request QA review')).toBeDisabled();
  await release(manager);
  const form = manager.getByRole('form', { name: 'Freeze baseline' });
  await step(manager, 'Change baseline').click();
  await choose(form, 'Gate policy', /Version two/);
  await form.getByRole('button', { name: 'Freeze baseline', exact: true }).click();
  await expect(form).toBeHidden();
  await release(lead);
  await expect(await take(lead, 'Start testing')).toBeHidden();
  await expect(step(lead, 'Acknowledge advisory risk')).toHaveCount(0); // Nothing is evaluated for this baseline yet.
  await decide(lead, 'Evaluate');
  await expect(readiness(lead)).toHaveText('Eligible');
  await expect(phase(lead)).toHaveText('Testing');
  const warning = lead.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ hasText: 'Advisory' }).filter({ hasText: 'Unknown' });
  await expect(warning).toHaveCount(1);

  // Knowing about a risk is recorded, and changes no result.
  dialog = await take(lead, 'Acknowledge advisory risk');
  await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused();
  await notes('No smoke suite exists yet')(dialog);
  await dialog.locator('form button.primary').click();
  await expect(dialog).toBeHidden();
  await expect(warning).toHaveCount(1);
  await expect((await decisions(manager)).filter({ hasText: 'Baseline 2' })).toHaveCount(0);
  await expect(manager.getByRole('tabpanel')).toContainText(/No smoke suite exists yet.*QL fixture.*baseline 2/s);
  await reportDefect(lead, { title: 'Payment is lost', severity: 'Critical', priority: 'P3' });
  await release(lead);
  await expect(result(lead, 'PG-04')).toHaveText('Failed');
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(step(lead, 'Acknowledge advisory risk')).toHaveCount(0);
  await decide(lead, 'Evaluate');
  await expect(await take(lead, 'Acknowledge advisory risk', notes('Known as well'))).toBeHidden();
  await release(lead);
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(result(lead, 'PG-04')).toHaveText('Failed');
  await expect(step(lead, 'Request QA review')).toBeDisabled();
});

test('AUT-QG-12-001-V02 / AUT-QG-12-007-V01 / AUT-QG-12-007-V02 · limits and conditions accept only what they can mean @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const lead = await as('gate-rules', 'QL');
  const dialog = await draft(lead, 'Gate policies', fill({ Title: 'Bounds', ...limits }));
  const refused = async (field: string, values: string[]) => {
    const input = dialog.getByLabel(field, { exact: true });
    const valid = await input.inputValue();
    for (const value of values) {
      await input.fill(value);
      await save(dialog);
      await expect(input).toBeFocused();
      expect(await input.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    }
    await input.fill(valid);
  };
  for (const field of ['Pass rate (%)', 'Completion (%)', 'Design coverage (%)', 'Smoke pass rate (%)']) await refused(field, ['-1', '101']);
  await refused('Maximum open high-priority defects', ['-1', '1.5']);
  const blocking = condition(dialog, 'Blocking condition');
  await blocking.getByRole('button', { name: 'Add a condition' }).click();
  await expect(blocking.getByLabel('Comparison of rule 1', { exact: true }).getByRole('option')).toHaveText(['at least', 'more than', 'at most', 'less than', 'exactly']);
  await expect(blocking.getByRole('button', { name: 'Remove rule 1', exact: true })).toBeDisabled(); // A condition is never empty.
  const threshold = blocking.getByLabel('Threshold of rule 1', { exact: true });
  for (const [measure, value] of [['Pass rate (%)', '101'], ['Pass rate (%)', '-1'], ['Open high-priority defects', '1.5']]) {
    await rule(blocking, 1, measure, value);
    await save(dialog);
    await expect(threshold).toBeFocused();
    expect(await threshold.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  }
  // Four groups and the rule inside make five levels. The form offers no sixth.
  await rule(blocking, 1, 'Pass rate (%)', '95');
  for (let level = 1; level < 4; level++) await blocking.getByRole('button', { name: 'Add group', exact: true }).first().click();
  await expect(blocking.getByRole('button', { name: 'Add group', exact: true })).toHaveCount(3);
  await expect(blocking.getByRole('group', { name: /level 4$/ })).toBeVisible();
  const leaves = blocking.getByLabel(/^Threshold of rule/);
  const add = blocking.getByRole('button', { name: 'Add rule', exact: true }).last();
  for (let n = await leaves.count(); n < 50; n++) await add.click();
  await expect(leaves).toHaveCount(50);
  await expect(blocking.getByRole('button', { name: /^Add (rule|group)$/, disabled: false })).toHaveCount(0);
  await fill({ 'Pass rate (%)': '0', 'Completion (%)': '0', 'Design coverage (%)': '100', 'Maximum open high-priority defects': '0' })(dialog);
  await save(dialog);
  await expect(dialog).toBeHidden();
  await command(lead, 'Gate policies', 'Bounds', 'Publish');

  for (const [title, combine] of [['Both', 'All of these hold'], ['Either', 'Any of these holds']]) {
    const form = await draft(lead, 'Gate policies', fill({ Title: title, 'Pass rate (%)': '0', 'Completion (%)': '0', 'Design coverage (%)': '0', 'Maximum open high-priority defects': '9' }));
    const group = condition(form, 'Blocking condition');
    await group.getByRole('button', { name: 'Add a condition' }).click();
    await group.getByRole('button', { name: 'Add rule', exact: true }).click();
    await group.getByLabel('How rules combine, level 1', { exact: true }).selectOption({ label: combine });
    await rule(group, 1, 'Smoke pass rate (%)', '100');
    await rule(group, 2, 'Regression pass rate (%)', '100');
    await save(form);
    await expect(form).toBeHidden();
  }
  // P has one passed slot, F one that did not pass, and U no slot at all.
  await tab(lead, 'Gate policies', 'Simulator');
  const form = lead.getByRole('form', { name: 'Simulate policy' });
  const simulated = lead.locator('section').filter({ has: lead.getByRole('heading', { name: 'Simulated result' }) });
  const counts = { P: ['1', '1'], F: ['1', '0'], U: ['0', '0'] };
  const word = { P: 'Passed', F: 'Failed', U: 'Unknown' };
  type Truth = keyof typeof counts;
  for (const [title, table] of [['Both', ['PPP', 'PFF', 'PUU', 'FUF', 'UFF', 'FFF', 'UUU']], ['Either', ['PPP', 'PFP', 'PUP', 'FFF', 'FUU', 'UPP', 'UUU']]] as const) {
    await choose(form, 'Policy to try', new RegExp('· ' + title + ' \\('));
    for (const line of table) {
      const [smoke, regression, expected] = [...line] as Truth[];
      await fill({ 'Smoke slots': counts[smoke][0], 'Smoke passed': counts[smoke][1], 'Regression slots': counts[regression][0], 'Regression passed': counts[regression][1] })(form);
      await form.getByRole('button', { name: 'Run simulation' }).click();
      await expect(simulated.getByRole('listitem').filter({ hasText: 'Blocking condition' }).locator('.badge')).toHaveText(word[expected]);
      await expect(simulated.locator('.readiness .badge')).toHaveText(expected === 'P' ? 'Eligible' : 'Blocked');
    }
  }
});

test('AUT-QG-12-003-V02 / AUT-QG-12-008-V01 / AUT-QG-12-011-V01 · one critical defect blocks its own project, and a simulation changes nothing @p0', async ({ as }) => {
  test.setTimeout(120_000);
  const [lead, tester, other] = [await as('gate-eval', 'QL'), await as('gate-eval', 'QA'), await as('gate-rules', 'QA')];
  await reportDefect(other, { title: 'Critical elsewhere', severity: 'Critical', priority: 'P0' });
  /** Three evaluations by hand, each settled within the target. */
  const timed = async (outcome: string) => {
    for (let n = 0; n < 3; n++) {
      const start = Date.now();
      await step(lead, 'Evaluate').click();
      await expect(lead.getByText('Evaluated: ' + outcome)).toHaveCount(1);
      await expect(step(lead, 'Evaluate')).toBeEnabled();
      expect(Date.now() - start).toBeLessThan(3000);
      await lead.reload();
      await expect(step(lead, 'Evaluate')).toBeEnabled();
    }
  };
  await release(lead);
  await timed('Eligible');
  await expect(observedAt(lead, 'PG-04')).toHaveText('0');
  await expect(result(lead, 'PG-04')).toHaveText('Passed');
  // While an evaluation runs, the button waits and no result is claimed.
  await lead.route('**/commands', async route => { await new Promise(done => setTimeout(done, 700)); await route.continue(); });
  await step(lead, 'Evaluate').click();
  await expect(step(lead, 'Evaluate')).toBeDisabled();
  await expect(lead.getByText(/^Evaluated: /)).toHaveCount(0);
  await expect(lead.getByText('Evaluated: Eligible')).toBeVisible();
  await lead.unroute('**/commands');

  await reportDefect(tester, { title: 'Unrelated but critical', severity: 'Critical', priority: 'P3' });
  await lead.reload();
  await expect(observedAt(lead, 'PG-04')).toHaveText('1');
  await expect(result(lead, 'PG-04')).toHaveText('Failed');
  await timed('Blocked');

  await tab(lead, 'Gate policies', 'Simulator');
  const form = lead.getByRole('form', { name: 'Simulate policy' });
  await expect(form).toContainText('The result is never stored and cannot support a sign-off.');
  await fill({ 'Test slots': '20', Passed: '20', Failed: '0', 'Requirements verified': '10', 'Open high-priority defects': '0' })(form);
  await form.getByRole('button', { name: 'Run simulation' }).click();
  await expect(lead.locator('.readiness .badge')).toHaveText('Eligible');
  await expect(lead.getByText('Simulation only. No evidence was changed and this result cannot be used for QA sign-off or release authorization.')).toBeVisible();
  await release(lead);
  await expect(readiness(lead)).toHaveText('Blocked');
  await expect(observedAt(lead, 'PG-04')).toHaveText('1');
  await expect(step(lead, 'Request QA review')).toBeDisabled();
  await lead.getByRole('tab', { name: 'Decisions', exact: true }).click();
  await expect(lead.getByRole('tabpanel')).toContainText('No decisions recorded yet.');
});

test('AUT-QG-12-004-V01 / AUT-QG-12-004-V03 · a stored evaluation never changes, and repeating it changes nothing else @p0', async ({ as }) => {
  test.setTimeout(120_000);
  const [lead, auditor, tester] = [await as('gate-snap', 'QL'), await as('gate-snap', 'AU'), await as('gate-snap', 'QA')];
  const evaluations = (page: Page) => page.getByRole('region', { name: 'Evaluation history' }).getByRole('row').filter({ hasText: 'Baseline' });
  const read = async (page: Page, row: Locator) => {
    await row.getByRole('button').click();
    const dialog = page.getByRole('dialog', { name: /./ });
    await expect(dialog.getByRole('region', { name: 'Stored gate results' }).getByRole('row').filter({ hasText: 'PG-04' })).toBeVisible();
    await expect(dialog.locator('input, textarea, select')).toHaveCount(0);
    const text = await dialog.innerText();
    await close(dialog);
    return text;
  };
  await decide(lead, 'Evaluate');
  await decide(lead, 'Evaluate');
  await release(lead);
  await expect(phase(lead)).toHaveText('Authorized');
  await expect(lead.locator('p.readiness')).toContainText('The recorded evaluation matches the current evidence.');
  await lead.getByRole('tab', { name: 'Evaluations', exact: true }).click();
  const manual = evaluations(lead).filter({ hasText: 'Evaluated' });
  await expect(manual).toHaveCount(3);
  await expect(manual.first()).toContainText(/Eligible.*QL fixture.*Readiness revision 1, policy v\d/s);
  const [first, second] = [await read(lead, manual.nth(0)), await read(lead, manual.nth(1))];
  const facts = (text: string) => text.slice(text.indexOf('Baseline'));
  expect(facts(first)).toBe(facts(second));
  expect(first).toMatch(/Evidence fingerprint\s+[0-9a-f]{16,}/);
  const rows = await decisions(lead);
  for (const name of ['QA sign-off', 'Release authorization']) await expect(rows.filter({ hasText: name })).toContainText('Active');

  await reportDefect(tester, { title: 'Found later', severity: 'Critical' });
  await decide(lead, 'Evaluate');
  await navigate(auditor, 'Quality gates');
  await expect(readiness(auditor)).toHaveText('Blocked');
  const kept = evaluations(auditor).filter({ hasText: 'Evaluated' });
  await expect(kept).toHaveCount(4);
  await expect(kept.first()).toContainText('Blocked');
  expect(facts(await read(auditor, kept.nth(1)))).toBe(facts(first));
  expect(facts(await read(auditor, kept.nth(0)))).not.toBe(facts(first));
  await expect(auditor.getByRole('main').getByRole('button', { name: 'Evaluate', exact: true })).toHaveCount(0);
});
