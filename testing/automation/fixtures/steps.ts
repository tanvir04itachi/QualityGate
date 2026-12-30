import { expect, type Locator, type Page } from '@playwright/test';
import { navigate } from './workspace';
import { Repository } from '../pages/records';

/** Options carry generated keys, so they are chosen by the part a person recognizes. */
export async function choose(scope: Page | Locator, label: string, text: RegExp) {
  const select = scope.getByRole('combobox', { name: label, exact: true });
  const option = select.getByRole('option', { name: text });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
}

export const notes = (text: string) => (form: Locator) => form.getByLabel('Notes', { exact: true }).fill(text);

/** Runs one command from a record's dialog, filling its form first. */
export async function command(page: Page, view: string, title: string, action: string, fill?: (form: Locator) => Promise<unknown>) {
  const record = new Repository(page, view);
  await record.open(title);
  await record.dialog.getByRole('button', { name: action, exact: true }).click();
  const form = record.dialog.getByRole('form', { name: action, exact: true });
  if (fill) await fill(form);
  await form.getByRole('button', { name: action, exact: true }).click();
  await expect(record.dialog).toBeHidden();
}

export const phase = (page: Page) => page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]');

/** Takes one release step from the Releases screen. */
export async function decide(page: Page, action: string, fill?: (dialog: Locator) => Promise<unknown>) {
  await navigate(page, 'Releases');
  await page.getByRole('button', { name: action, exact: true }).click();
  if (action === 'Evaluate') return void (await expect(page.getByText(/^Evaluated: /).first()).toBeVisible());
  const dialog = page.getByRole('dialog', { name: action });
  if (fill) await fill(dialog);
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function record(page: Page, slot: RegExp, outcome: string, observation: string) {
  await page.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: slot }).click();
  const form = page.getByRole('form', { name: 'Record attempt' });
  await form.getByLabel('Actual result').fill(observation);
  await form.getByRole('radio', { name: outcome, exact: true }).check();
  await form.getByRole('button', { name: 'Save attempt' }).click();
  await expect(page.locator('ol.attempts > li').first()).toContainText(observation);
}
