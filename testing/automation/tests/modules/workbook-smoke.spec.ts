import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { login, navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

const unique = (label: string) => `${label} ${randomUUID().slice(0, 8)}`;

test('AUT-QG-03-005-V01 · overview agrees with project scope and shows empty stakeholder context @smoke @p0', async ({ page }) => {
  test.skip(!process.env.QG_BROWSER_FIXTURES, 'Requires the isolated two-project fixture.');
  await login(page, 'PM');
  await navigate(page, 'Overview');
  const card = (label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) });
  await expect(card('Requirement design coverage')).toContainText('5 of 5');
  await expect(card('Pass rate')).toContainText('4 of 5');
  await expect(card('Unresolved critical defects').locator('strong')).toHaveText('1');
  await expect(page.locator('.slotTitle')).toContainText('December checkout release');
  await expect(page.getByRole('heading', { name: 'Recent activity', exact: true }).locator('..').getByRole('listitem').first()).toBeVisible();
  await navigate(page, 'Requirements');
  await expect(page.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row')
    .filter({ has: page.getByText(/^REQ-0[1-5]$/) }).filter({ has: page.getByRole('cell', { name: 'Approved', exact: true }) })).toHaveCount(5);
  await navigate(page, 'Defect tracker');
  await expect(page.getByRole('row').filter({ hasText: 'Critical' })).toHaveCount(1);
  const select = page.getByRole('combobox', { name: 'Project', exact: true });
  await select.selectOption({ label: 'Stakeholder fixture' });
  await navigate(page, 'Overview');
  await expect(card('Requirement design coverage')).toContainText('No evidence yet');
  await expect(card('Pass rate')).toContainText('No evidence yet');
  await expect(page.getByText('No release is in progress.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open release', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create record', exact: true })).toHaveCount(0);
  await expect(page.getByText('December checkout release', { exact: true })).toHaveCount(0);
  // Readers without the audit history see the project team instead of the activity, each project its own.
  const team = page.getByRole('heading', { name: 'Project team', exact: true }).locator('..').getByRole('listitem');
  await expect(team.first()).toBeVisible();
  await expect(team.filter({ hasText: 'Theo Chen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await login(page, 'QA');
  await navigate(page, 'Overview');
  await expect(team.filter({ hasText: 'Maya Rahman' })).toContainText('QA');
  await expect(team.filter({ hasText: 'Theo Chen' })).toContainText('DEV');
});

test('AUT-QG-11-001-V01 · draft release persists version and ownership before scope is frozen @smoke @p0', async ({ page }) => {
  await login(page, 'PM');
  await navigate(page, 'Releases');
  await page.getByRole('button', { name: 'All releases', exact: true }).click();
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const title = unique('Workbook release');
  const version = '4.' + randomUUID().slice(0, 8);
  await dialog.getByLabel('Title', { exact: true }).fill(title);
  await dialog.getByLabel('Version', { exact: true }).fill(version);
  await dialog.getByLabel('Target date', { exact: true }).fill('2026-12-30');
  await dialog.getByLabel('Owner', { exact: true }).selectOption({ label: 'Ari Khan · PM' });
  await dialog.getByRole('group', { name: /^Requirements · 0 of/ }).getByRole('checkbox', { name: /^REQ-01 / }).check();
  await expect(dialog.getByRole('group', { name: /^Requirements · 1 of/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toContainText('Draft');
  await expect(row).toContainText(/REL-\d+/);
  await row.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]')).toHaveText('Draft');
  await expect(page.locator('.slotTitle')).toContainText(version);
  await expect(page.getByText('2026-12-30', { exact: true })).toBeVisible();
  await expect(page.locator('dl.context').getByText('Ari Khan', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Baseline and scope' }).click();
  await expect(page.getByText('No baseline is frozen yet.', { exact: true })).toBeVisible();
  const planned = page.getByRole('region', { name: 'Planned scope' }).getByRole('listitem');
  await expect(planned).toHaveCount(1);
  await expect(planned).toContainText('REQ-01');
  await expect(planned).toContainText(/Approved revision \d+/);
  await page.reload();
  await page.getByRole('tab', { name: 'Baseline and scope' }).click();
  await expect(planned).toContainText('REQ-01');
});

test('AUT-QG-02-005-V01 · switching into a stakeholder project clears prior scope @smoke @p0', async ({ page }) => {
  test.skip(!process.env.QG_BROWSER_FIXTURES, 'Requires the isolated two-project fixture.');
  await login(page, 'QA');
  const repo = new Repository(page, 'Test cases');
  await repo.open('Checkout preserves the order');
  await repo.close();
  const select = page.getByRole('combobox', { name: 'Project', exact: true });
  await select.selectOption({ label: 'Stakeholder fixture' });
  await expect(page.getByRole('heading', { name: 'Quality summary', exact: true })).toBeVisible();
  await expect(page.getByText('No release exists yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test cases', exact: true })).toHaveCount(0);
  await expect(page.getByText('Checkout preserves the order', { exact: true })).toHaveCount(0);
  await select.selectOption({ label: 'Commerce Platform' });
  await expect(page.getByRole('heading', { name: 'Execution runner', exact: true })).toBeVisible();
  await navigate(page, 'Test cases');
  await expect(page.getByRole('textbox', { name: 'Search records' })).toHaveValue('');
  await expect(repo.dialog).toBeHidden();
  // An address that joins the open case with the other project opens neither.
  await repo.open('Checkout preserves the order');
  const mixed = new URL(page.url());
  await repo.close();
  await select.selectOption({ label: 'Stakeholder fixture' });
  await expect(page.getByRole('heading', { name: 'Quality summary', exact: true })).toBeVisible();
  mixed.searchParams.set('project', new URL(page.url()).searchParams.get('project')!);
  await page.goto(mixed.href);
  await expect(page.getByRole('heading', { name: 'Quality summary', exact: true })).toBeVisible();
  await expect(repo.dialog).toBeHidden();
  await expect(page.locator('body')).not.toContainText('Checkout preserves the order');
});

test('AUT-QG-01-012-V01 · fictional demo preserves the failing and historical releases @smoke @p0', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore fictional demo', exact: true }).click();
  await page.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
  await navigate(page, 'Requirements');
  await expect(page.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row')).toHaveCount(6);
  await navigate(page, 'Test cases');
  await expect(page.getByRole('region', { name: 'Test cases', exact: true }).getByRole('row')).toHaveCount(6);
  await navigate(page, 'Builds');
  await expect(page.getByRole('row').filter({ hasText: 'BLD-01' })).toContainText('Available');
  await expect(page.getByRole('row').filter({ hasText: 'BLD-02' })).toContainText('Registered');
  await navigate(page, 'Overview');
  await expect(page.locator('.readiness')).toContainText('Blocked');
  await navigate(page, 'Releases');
  const picker = page.getByRole('combobox', { name: 'Release', exact: true });
  await expect(picker.locator('option:checked')).toContainText('REL-01');
  await expect(page.getByRole('row').filter({ hasText: 'PG-04' })).toContainText('Failed');
  const historical = picker.getByRole('option', { name: /REL-H01.*Released/ });
  await picker.selectOption((await historical.getAttribute('value')) ?? '');
  await expect(page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]')).toHaveText('Released');
  await expect(page.getByRole('row').filter({ hasText: 'PG-04' })).toContainText('Passed');
});

test('AUT-QG-07-001-V01 · supported cycle types retain their draft context @smoke @p0', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, 'QL');
  const cycles = new Repository(page, 'Test cycles');
  for (const type of ['Smoke', 'Functional', 'Regression', 'UAT', 'Release Candidate', 'Hotfix', 'Custom']) {
    const title = unique(type + ' cycle');
    await cycles.create({
      Title: title,
      Type: type,
      'Test plan': 'PLAN-01 · Checkout acceptance (Active)',
      'Candidate build': 'BLD-01 · 2026.12 · RC1 (Available)',
      Environment: 'ENV-01 · QA staging (Active)',
    });
    await cycles.open(title);
    await expect(cycles.dialog.getByText('Draft', { exact: true })).toBeVisible();
    await expect(cycles.dialog.getByText('Revision 1')).toBeVisible();
    await expect(cycles.dialog.getByText(type, { exact: true })).toBeVisible();
    for (const context of ['Checkout acceptance', 'QA staging', '2026.12 · RC1']) {
      await expect(cycles.dialog.getByText(context, { exact: false }).first()).toBeVisible();
    }
    await expect(cycles.dialog.locator('dl > div').filter({ hasText: /^Plan revision/i })).toContainText(/\d+$/);
    await expect(cycles.dialog.getByText('Active', { exact: true })).toHaveCount(0);
    await cycles.close();
  }
});

test('AUT-QG-06-002-V01 · case keeps ordered steps and design data @smoke @p0', async ({ page }) => {
  await login(page, 'QA');
  const cases = new Repository(page, 'Test cases');
  const title = unique('Order receipt data');
  await navigate(page, 'Test cases');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  for (const [label, value] of Object.entries({
    Title: title, Scenario: 'Customer opens a receipt', Preconditions: 'A paid order exists',
    Steps: 'Open receipt => Receipt details shown\nFind the completed order => Order shown',
    'Expected result': 'Receipt agrees with the paid order', 'Test data': 'Fictional order 701', Tags: 'checkout, receipts',
  })) await cases.dialog.getByLabel(label, { exact: true }).fill(value);
  await cases.dialog.getByLabel('Steps', { exact: true }).fill('Find the completed order => Order shown\nOpen receipt => Receipt details shown');
  await cases.dialog.getByLabel('Type', { exact: true }).selectOption('Smoke');
  await cases.dialog.getByLabel('Priority', { exact: true }).selectOption('P0');
  await cases.dialog.getByRole('checkbox', { name: /Mandatory/i }).check();
  await cases.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await cases.open(title);
  await expect(cases.dialog.getByText(/^TC-/).first()).toBeVisible();
  await expect(cases.dialog.getByText('Draft', { exact: true })).toBeVisible();
  await expect(cases.dialog.locator('ol.steps > li')).toHaveText(['Find the completed orderExpected: Order shown', 'Open receiptExpected: Receipt details shown']);
  for (const text of ['Customer opens a receipt', 'A paid order exists', 'Receipt agrees with the paid order', 'Fictional order 701', 'checkout, receipts', 'Smoke', 'P0']) {
    await expect(cases.dialog.getByText(text, { exact: true }).first()).toBeVisible();
  }
  await expect(cases.dialog.getByRole('button', { name: 'Record result' })).toHaveCount(0);
});

test('AUT-QG-10-002-V01 · correcting build notes preserves registered identity @smoke @p0', async ({ page }) => {
  await login(page, 'DEV');
  const builds = new Repository(page, 'Builds');
  const title = unique('Build candidate');
  const commit = randomUUID().replaceAll('-', '').slice(0, 12);
  const reference = 'RC-QA-' + commit;
  await builds.create({ Title: title, Reference: reference, Branch: 'release/checkout', Commit: commit, Notes: 'Registered for QA' });
  await builds.open(title);
  await expect(builds.dialog.getByText('Registered', { exact: true })).toBeVisible();
  const key = await builds.dialog.locator('small').first().textContent();
  expect(key).toMatch(/^BLD-/);
  await builds.act('Correct notes', 'Updated release notes');
  await page.reload();
  await builds.open(title);
  await expect(builds.dialog.locator('small').first()).toHaveText(key!);
  for (const text of ['Registered', reference, 'release/checkout', commit, 'Updated release notes']) {
    await expect(builds.dialog.getByText(text, { exact: true }).first()).toBeVisible();
  }
  const registration = builds.dialog.locator('details').filter({ hasText: /v1 · Created/ });
  await registration.locator('summary').click();
  await expect(registration).toContainText('Theo Chen');
});

test('AUT-QG-05-001-V01 · complete test plan draft retains its scope and fields @smoke @p0', async ({ page }) => {
  test.skip(!process.env.QG_BROWSER_FIXTURES, 'Requires the isolated browser workspace.');
  await login(page, 'PM');
  const plans = new Repository(page, 'Test plans');
  const title = unique('Checkout verification plan');
  await navigate(page, 'Test plans');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  for (const [label, value] of Object.entries({
    Title: title, Objective: 'Verify checkout and receipt', 'In scope': 'Card checkout only',
    'Out of scope': 'Offline refunds', 'Planned test types': 'Smoke and regression',
    'Entry criteria': 'The RC is deployed', 'Exit criteria': 'Mandatory scenarios have passed',
    'Start date': '2026-12-28', 'End date': '2026-12-30',
  })) await plans.dialog.getByLabel(label, { exact: true }).fill(value);
  await plans.dialog.getByRole('checkbox', { name: /REQ-01.*Checkout preserves/ }).check();
  await plans.dialog.getByRole('checkbox', { name: /Checkout module fixture/ }).check();
  await plans.dialog.getByLabel('Environment', { exact: true }).selectOption({ label: 'ENV-01 · QA staging (Active)' });
  await plans.dialog.getByLabel('Owner', { exact: true }).selectOption({ label: 'Ari Khan · PM' });
  await plans.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(plans.dialog).toBeHidden();
  await plans.open(title);
  await expect(plans.dialog.locator('small').first()).toHaveText(/^PLAN-/);
  for (const text of ['Draft', 'Verify checkout and receipt', 'Card checkout only', 'Offline refunds', 'Smoke and regression', 'The RC is deployed', 'Mandatory scenarios have passed', 'QA staging', 'Ari Khan', 'Checkout module fixture']) {
    await expect(plans.dialog.getByText(text, { exact: false }).first()).toBeVisible();
  }
  await expect(plans.dialog.getByRole('listitem').filter({ hasText: 'Checkout preserves' })).toContainText(/^REQ-01 · /);
  await expect(plans.dialog).toContainText(/(?:2026-12-28|28 Dec 2026)/);
  await expect(plans.dialog).toContainText(/(?:2026-12-30|30 Dec 2026)/);
});

test('AUT-QG-08-001-V01 · standalone defect retains reproduction evidence @smoke @p0', async ({ page }) => {
  test.skip(!process.env.QG_BROWSER_FIXTURES, 'Requires the isolated browser workspace.');
  await login(page, 'QA');
  const defects = new Repository(page, 'Defect tracker');
  const title = unique('Receipt is not available after checkout');
  await defects.create({
    Title: title, Severity: 'Major', Priority: 'P1',
    Module: 'MOD-SMOKE · Checkout module fixture (Active)', Environment: 'ENV-01 · QA staging (Active)',
    'Candidate build': 'BLD-01 · 2026.12 · RC1 (Available)',
    Preconditions: 'The fictional shopper has an active cart',
    Steps: 'Pay for the order and open the receipt',
    'Expected result': 'Receipt shows the same transaction',
    'Actual result': 'The receipt panel is empty',
    Notes: 'Reproduced twice with fictional shopper data',
  });
  await defects.open(title);
  await expect(defects.dialog.locator('small').first()).toHaveText(/^BUG-/);
  for (const text of ['New', 'Major', 'P1', 'Checkout module fixture', 'QA staging', 'RC1', 'The fictional shopper has an active cart', 'Pay for the order and open the receipt', 'Receipt shows the same transaction', 'The receipt panel is empty', 'Reproduced twice with fictional shopper data']) {
    await expect(defects.dialog.getByText(text, { exact: false }).first()).toBeVisible();
  }
  const history = defects.dialog.locator('details').filter({ hasText: /v1.+(create|reported)/i }).first();
  await history.locator('summary').click();
  await expect(history).toContainText('Maya Rahman');
  await defects.dialog.getByLabel('Attach a file').setInputFiles({ name: 'receipt.txt', mimeType: 'text/plain', buffer: Buffer.from('The receipt panel stayed empty.') });
  await expect(defects.dialog.getByRole('link', { name: 'receipt.txt' })).toBeVisible();
  await defects.close();
  await defects.open(title);
  const file = defects.dialog.getByRole('link', { name: 'receipt.txt' });
  expect(await (await page.request.get((await file.getAttribute('href'))!)).text()).toBe('The receipt panel stayed empty.');
});
