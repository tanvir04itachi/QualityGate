import { expect, test } from '@playwright/test';
import { actor, fixture } from '../../fixtures/actors';
import { login, navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

test('AUT-QG-01-016-V01 / E2E-15 / NFR-11 · saving again after a lost response stores one record @p1', async ({ page }, info) => {
  await actor(page, fixture(info, 'filters'), 'PM');
  const requirements = new Repository(page, 'Requirements');
  await navigate(page, 'Requirements');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  await requirements.dialog.getByLabel('Title', { exact: true }).fill('Saved once');
  await requirements.dialog.getByLabel('Acceptance', { exact: true }).fill('One record exists.');
  let lost = 0;
  await page.route('**/records/requirements', async route => {
    if (route.request().method() !== 'POST' || lost++) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  const save = requirements.dialog.getByRole('button', { name: 'Create record', exact: true });
  await save.click();
  await expect(requirements.dialog.getByRole('alert')).toBeVisible();
  await save.click();
  await expect(requirements.dialog).toBeHidden();
  expect(lost).toBe(2);
  await page.reload();
  await page.getByRole('textbox', { name: 'Search records' }).fill('Saved once');
  await expect(page.getByRole('button', { name: 'Saved once', exact: true })).toHaveCount(1);
});

test('AUT-QG-01-016-V01 / AUT-QG-16-007-V02 / AT-37 / DEMO-08 · an unavailable service explains itself, keeps the page and recovers on retry @p1', async ({ page }) => {
  await login(page, 'QL');
  const down = (route: import('@playwright/test').Route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'QG_503', message: 'The service is temporarily unavailable. Please try again.' }) });
  await page.route('**/api/v1/**', down);
  await page.locator('aside').getByRole('button', { name: 'Requirements', exact: true }).click();
  const alert = page.getByRole('main').getByRole('alert').filter({ hasText: 'temporarily unavailable' }).first();
  await expect(alert).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Requirements', exact: true })).toBeVisible();
  await page.unroute('**/api/v1/**', down);
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row').nth(1)).toBeVisible();

  // The same outage while the workspace opens, first as an error and then with no connection at all.
  await page.route('**/api/v1/**', down);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'temporarily unavailable' })).toBeVisible();
  await page.unroute('**/api/v1/**', down);
  await page.getByRole('button', { name: 'Retry connection' }).click();
  await expect(page.getByRole('heading', { name: 'Requirements', exact: true })).toBeVisible();
});

test('AT-37 · a slow first answer shows a waiting state, never an empty result @p1', async ({ page }) => {
  await login(page, 'QL');
  await page.route('**/records/requirements?**', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
  await page.locator('aside').getByRole('button', { name: 'Requirements', exact: true }).click();
  await expect(page.getByRole('main').getByRole('status').first()).toBeVisible();
  await expect(page.getByText(/^No .*(records|requirements)/i)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row').nth(1)).toBeVisible();
});

test('AUT-QG-01-016-V01 / E2E-15 · signing in again after the session ends returns to the same record @p1', async ({ page, context }, info) => {
  await actor(page, fixture(info, 'filters'), 'PM');
  await new Repository(page, 'Requirements').open('Req');
  const address = page.url();
  const email = JSON.parse(await (await import('node:fs/promises')).readFile(process.env.QG_BROWSER_FIXTURES!, 'utf8'))[fixture(info, 'filters')].users.PM;
  await context.clearCookies({ name: 'qg_access' });
  await context.clearCookies({ name: 'qg_refresh' });
  await page.reload();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByText('acceptance', { exact: false })).toHaveCount(0);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.QG_QA_PASSWORD!);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Req' })).toBeVisible();
  expect(page.url()).toBe(address);
});

test('E2E-15 / NFR-02 · an expired access credential renews without losing the page @p1', async ({ page, context }, info) => {
  await actor(page, fixture(info, 'filters'), 'PM');
  await navigate(page, 'Requirements');
  await context.clearCookies({ name: 'qg_access' });
  await navigate(page, 'Test plans');
  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toBeVisible();
  const cookies = await context.cookies();
  for (const name of ['qg_access', 'qg_refresh']) expect(cookies.find(c => c.name === name)).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
});

test('AUT-QG-01-013-V02 / AUT-QG-16-007-V02 / DEMO-08 / BR-24 · a reached demo limit is explained and sign-in still works @p1', async ({ page }) => {
  for (const [status, message] of [[429, 'Daily demo limit reached. Try again tomorrow.'], [409, 'Demo capacity reached. Try again later.']] as const) {
    await page.goto('/');
    await page.route('**/demo/sessions', route => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ message }) }));
    await page.getByRole('button', { name: 'Explore fictional demo' }).click();
    await page.getByRole('button', { name: 'QA Engineer' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message);
    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await expect(page.getByLabel('Email address')).toBeEnabled();
    await page.unroute('**/demo/sessions');
  }
});

test('NFR-03 · every page refuses framing, foreign form targets and content guessing @p1', async ({ page }) => {
  for (const path of ['/', '/reports/unknown']) {
    const headers = (await page.goto(path))!.headers();
    expect(headers).toMatchObject({ 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' });
    for (const rule of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(headers['content-security-policy']).toContain(rule);
    expect(headers['x-powered-by']).toBeUndefined();
  }
});
