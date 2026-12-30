import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fixture } from '../../fixtures/actors';
import { phase } from '../../fixtures/steps';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

/** Moves with Tab alone and requires a visible focus mark on every control it stops at. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  for (let i = 0; i < 200; i++) {
    if (await target.evaluate(el => el === document.activeElement)) {
      const marked = await target.evaluate(el => [el, el.closest('label')].some(x => x && getComputedStyle(x).outlineStyle !== 'none' && parseFloat(getComputedStyle(x).outlineWidth) > 0));
      expect(marked, 'focus is visible on ' + target).toBe(true);
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab never reached ' + target);
}
async function press(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}
async function type(page: Page, target: Locator, text: string) {
  await tabTo(page, target);
  await page.keyboard.type(text);
  await expect(target).toHaveValue(text);
}
async function enter(page: Page, name: string, role: string) {
  test.skip(!process.env.QG_BROWSER_FIXTURES || !process.env.QG_QA_PASSWORD, 'Requires the isolated workbook fixtures.');
  const data = JSON.parse(await readFile(process.env.QG_BROWSER_FIXTURES!, 'utf8')) as Record<string, { users: Record<string, string> }>;
  await page.goto('/');
  await type(page, page.getByLabel('Email address'), data[name].users[role]);
  await type(page, page.getByLabel('Password', { exact: true }), process.env.QG_QA_PASSWORD!);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}
async function go(page: Page, view: string) {
  await press(page, page.locator('aside').getByRole('button', { name: view, exact: true }));
  await expect(page.getByRole('heading', { name: view, exact: true })).toBeVisible();
}
async function decide(page: Page, action: string, notes?: string) {
  await press(page, page.getByRole('main').getByRole('button', { name: action, exact: true }));
  if (action === 'Evaluate') return void (await expect(page.getByText(/^Evaluated: /).first()).toBeVisible());
  const dialog = page.getByRole('dialog', { name: action });
  await expect(dialog).toBeVisible();
  // Opening a dialog moves the focus into it.
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  if (notes) await type(page, dialog.getByLabel('Notes', { exact: true }), notes);
  await press(page, dialog.getByRole('button', { name: action, exact: true }));
  await expect(dialog).toBeHidden();
}

test('AT-36 / NFR-09 · a retest, sign-off, authorization and deployment need no pointer @p0 @release', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000);
  const open = async () => (await browser.newContext({ baseURL })).newPage();
  const name = fixture(info, 'keyboard');

  const QA = await open();
  await enter(QA, name, 'QA');
  await go(QA, 'Execution runner');
  await press(QA, QA.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /Slot/ }));
  await press(QA, QA.getByRole('button', { name: 'Retest', exact: true }));
  await press(QA, QA.getByRole('form', { name: 'Retest' }).getByRole('button', { name: 'Retest', exact: true }));
  const attempt = QA.getByRole('form', { name: 'Record attempt' });
  await type(QA, attempt.getByLabel('Actual result'), 'Checked by keyboard.');
  const outcomes = attempt.getByRole('radio');
  await tabTo(QA, outcomes.first());
  const passed = attempt.getByRole('radio', { name: 'Passed', exact: true });
  await QA.keyboard.press('Space');
  for (let i = 0; i < 6 && !(await passed.isChecked()); i++) await QA.keyboard.press('ArrowDown');
  await expect(passed).toBeChecked();
  await press(QA, attempt.getByRole('button', { name: 'Save attempt' }));
  await expect(QA.locator('ol.attempts > li').first()).toContainText('Checked by keyboard.');

  const QL = await open();
  await enter(QL, name, 'QL');
  await go(QL, 'Releases');
  await decide(QL, 'Evaluate');
  // Escape leaves a dialog without a decision and returns to the control that opened it.
  const review = QL.getByRole('button', { name: 'Request QA review', exact: true });
  await press(QL, review);
  await expect(QL.getByRole('dialog')).toBeVisible();
  await QL.keyboard.press('Escape');
  await expect(QL.getByRole('dialog')).toBeHidden();
  await expect(review).toBeFocused();
  await expect(phase(QL)).toHaveText('Testing');
  await decide(QL, 'Request QA review');
  await decide(QL, 'QA sign-off', 'Evidence checked.');
  await expect(phase(QL)).toHaveText('Release Review');

  const RM = await open();
  await enter(RM, name, 'RM');
  await go(RM, 'Releases');
  await decide(RM, 'Authorize release', 'Approved.');
  await decide(RM, 'Record deployment', 'Fictional deployment.');
  await expect(phase(RM)).toHaveText('Released');
  for (const page of [QA, QL, RM]) await page.context().close();
});
