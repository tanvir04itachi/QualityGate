import { expect, test, type Page } from '@playwright/test';
import { choose, command, decide, notes, phase, record } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';

test.use({ trace: 'off' });
const names: Record<string, string> = { QA: 'QA Engineer', DEV: 'Developer', QL: 'QA Lead', RM: 'Release Manager', PM: 'Project Manager' };
async function visit(page: Page, role: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore fictional demo' }).click();
  await page.getByRole('button', { name: names[role], exact: true }).click();
  await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
}
async function as(page: Page, role: string) {
  const select = page.getByRole('combobox', { name: 'Demo role' });
  if ((await select.inputValue()) === role) return;
  await select.selectOption(role);
  await expect(page.locator('.identity')).toContainText(names[role]);
  await expect(select).toHaveValue(role);
}

test('DEMO-01 / DEMO-03 · the demo opens with labelled sample work and no administration @p0', async ({ page }) => {
  await visit(page, 'PM');
  for (const [view, rows] of [['Requirements', 5], ['Test cases', 5], ['Builds', 2], ['Defect tracker', 1], ['Gate policies', 1]] as const) {
    await navigate(page, view);
    await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
    if (view !== 'Gate policies') await expect(page.getByRole('region', { name: view, exact: true }).getByRole('row')).toHaveCount(rows + 1);
    else await expect(page.getByRole('main')).toContainText('Standard release policy');
  }
  await navigate(page, 'Releases');
  await expect(page.getByRole('combobox', { name: 'Release', exact: true }).getByRole('option')).toHaveCount(2);
  for (const role of Object.keys(names)) {
    await as(page, role);
    for (const view of ['Members & projects', 'Platform operations']) await expect(page.locator('aside').getByRole('button', { name: view })).toHaveCount(0);
  }
});

test('NFR-03 / DEMO-02 · a late refusal for the previous role does not disturb the new session @p0', async ({ page }) => {
  await visit(page, 'QA');
  let release = () => {};
  const switched = new Promise<void>(resolve => { release = resolve; });
  let held = 0;
  await page.route('**/records/defects?**', async route => {
    if (held++) return route.fallback();
    await switched;
    await route.fulfill({ status: 401, json: { message: 'Session expired.' } });
  });
  const renewals: string[] = [];
  page.on('request', r => { if (r.url().endsWith('/auth/refresh')) renewals.push(r.url()); });
  await navigate(page, 'Defect tracker');
  await expect.poll(() => held).toBeGreaterThan(0);
  await as(page, 'RM');
  const late = page.waitForResponse(r => r.url().includes('/records/defects?') && r.status() === 401);
  const repeated = page.waitForResponse(r => r.url().includes('/records/defects?') && r.status() === 200);
  release();
  await late;
  await repeated;
  expect(renewals).toEqual([]);
  await as(page, 'PM');
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
});

test('NFR-03 / DEMO-02 · a refusal that arrives before the role change is answered does not sign the visitor out @p0', async ({ page }) => {
  await visit(page, 'QA');
  // The server has ended the old session, but the answer with the new one is still on its way.
  let refuse = () => {}, answer = () => {};
  const refused = new Promise<void>(resolve => { refuse = resolve; });
  const answered = new Promise<void>(resolve => { answer = resolve; });
  let held = 0;
  await page.route('**/records/defects?**', async route => {
    if (held++) return route.fallback();
    await refused;
    await route.fulfill({ status: 401, json: { message: 'Session expired.' } });
  });
  await page.route('**/auth/refresh', route => route.fulfill({ status: 401, json: { message: 'Unauthorized' } }));
  await page.route('**/demo/role', async route => { await answered; await route.continue(); });
  await navigate(page, 'Defect tracker');
  await expect.poll(() => held).toBeGreaterThan(0);
  await page.getByRole('combobox', { name: 'Demo role' }).selectOption('RM');
  const late = page.waitForResponse(r => r.url().includes('/records/defects?') && r.status() === 401);
  refuse();
  await late;
  await page.waitForTimeout(500);
  await expect(page.getByLabel('Email address')).toHaveCount(0);
  answer();
  await expect(page.locator('.identity')).toContainText('Release Manager');
  await expect(page.getByLabel('Email address')).toHaveCount(0);
});

test('AUT-QG-01-012-V02 / AUT-QG-01-012-V03 / AUT-QG-01-015-V01 / AUT-QG-01-009-V03 / E2E-13 / DEMO-02 / DEMO-05 / DEMO-06 / DEMO-09 · one visitor releases RC2 and resets while another demo stays unchanged @p0 @release', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const page = await (await browser.newContext({ baseURL })).newPage();
  const other = await (await browser.newContext({ baseURL })).newPage();
  try {
    await visit(page, 'QA');
    await visit(other, 'QL');
    expect(new URL(page.url()).searchParams.get('org')).toBeFalsy();

    // The seeded Critical failure blocks RC1. The developer fixes it on RC2.
    await as(page, 'QL');
    await navigate(page, 'Releases');
    await expect(page.locator('.readiness')).toContainText('Blocked');
    await as(page, 'DEV');
    await command(page, 'Builds', '2026.12 · RC2', 'Record deployment', form => choose(form, 'Environment', /QA staging/));
    await command(page, 'Defect tracker', 'Checkout loses order confirmation', 'Start');
    await command(page, 'Defect tracker', 'Checkout loses order confirmation', 'Fix', async form => {
      await choose(form, 'Candidate build', /RC2/);
      await notes('The confirmation is stored before payment returns.')(form);
    });
    await command(page, 'Defect tracker', 'Checkout loses order confirmation', 'Request retest');

    await as(page, 'QL');
    await navigate(page, 'Test cycles');
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title', { exact: true }).fill('RC2 checkout');
    await choose(dialog, 'Test plan', /Checkout acceptance/);
    await choose(dialog, 'Candidate build', /RC2/);
    await choose(dialog, 'Environment', /QA staging/);
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog).toBeHidden();
    await navigate(page, 'Execution runner');
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    await dialog.getByLabel('Title', { exact: true }).fill('RC2 confirmation');
    await choose(dialog, 'Test case', /TC-01/);
    await choose(dialog, 'Test cycle', /RC2 checkout/);
    await choose(dialog, 'Assigned to', /Maya Rahman/);
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog).toBeHidden();
    await command(page, 'Test cycles', 'RC2 checkout', 'Start');

    await as(page, 'PM');
    await navigate(page, 'Releases');
    await page.getByRole('button', { name: 'Change baseline', exact: true }).click();
    const baseline = page.getByRole('form', { name: 'Freeze baseline' });
    await choose(baseline, 'Candidate build', /RC2/);
    await choose(baseline, 'Environment', /QA staging/);
    await choose(baseline, 'Gate policy', /Standard release policy/);
    const ticked = baseline.getByRole('checkbox', { checked: true });
    for (let left = await ticked.count(); left; left = await ticked.count()) await ticked.first().uncheck();
    await baseline.getByRole('checkbox', { name: /REQ-01/ }).check();
    await baseline.getByRole('checkbox', { name: /RC2 confirmation/ }).check();
    await baseline.getByRole('button', { name: 'Freeze baseline' }).click();
    await expect(baseline).toBeHidden();
    await as(page, 'QL');
    await decide(page, 'Start testing');
    await as(page, 'QA');
    await navigate(page, 'Execution runner');
    await record(page, /RC2 confirmation/, 'Passed', 'Confirmation arrives on RC2.');
    await command(page, 'Defect tracker', 'Checkout loses order confirmation', 'Verify', async form => {
      await choose(form, 'Evidence slot', /RC2 confirmation/);
      await notes('Verified on RC2.')(form);
    });
    await as(page, 'QL');
    await decide(page, 'Evaluate');
    await expect(page.locator('.readiness')).toContainText('Eligible');
    await decide(page, 'Request QA review');
    await decide(page, 'QA sign-off', notes('RC2 evidence reviewed.'));
    await as(page, 'RM');
    await decide(page, 'Authorize release', notes('Approved.'));
    await decide(page, 'Record deployment', async form => {
      await expect(form).toContainText('This is a fictional demo. No real deployment takes place.');
      await notes('Demo deployment.')(form);
    });
    await expect(phase(page)).toHaveText('Released');

    const untouched = async (p: Page) => {
      await navigate(p, 'Releases');
      await expect(phase(p)).toHaveText('Testing');
      await expect(p.locator('.readiness')).toContainText('Blocked');
      await navigate(p, 'Defect tracker');
      await expect(p.getByRole('row').filter({ hasText: 'Checkout loses order confirmation' })).toContainText('Assigned');
    };
    await untouched(other);
    // Cancelling keeps the work. A reset ends every earlier session of this demo.
    page.once('dialog', d => d.dismiss());
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await navigate(page, 'Releases');
    await expect(phase(page)).toHaveText('Released');
    const earlier = await page.context().cookies();
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await expect(page.locator('.identity')).toContainText('Nina Park');
    await untouched(page);
    await expect(page.getByRole('combobox', { name: 'Demo role' })).toHaveValue('RM');
    await untouched(other);
    const old = await browser.newContext({ baseURL });
    await old.addCookies(earlier);
    const stale = await old.newPage();
    await stale.goto('/');
    await expect(stale.getByLabel('Email address')).toBeVisible();
    await old.close();
  } finally {
    await page.context().close();
    await other.context().close();
  }
});
