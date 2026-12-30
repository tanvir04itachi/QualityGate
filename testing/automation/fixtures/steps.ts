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
  await press(page, form.getByRole('button', { name: action, exact: true }), form);
  await expect(record.dialog).toBeHidden();
}

export const phase = (page: Page) => page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]');

const outdated = /Record changed\. Refresh and try again\./;
/**
 * Presses a command and waits for its answer. When somebody else changed the record a moment earlier, the server refuses
 * and the page loads the newest version. Then this presses again, as a person would, at most twice.
 */
async function press(page: Page, button: Locator, form?: Locator) {
  for (let tries = 0; ; tries++) {
    if (form && !(await form.evaluate((f: HTMLFormElement) => f.checkValidity()))) return void (await button.click()); // The browser holds it back.
    const reply = page.waitForResponse(r => r.request().method() === 'POST' && /\/commands$/.test(r.url()), { timeout: 15_000 });
    await button.click();
    const answer = await reply;
    if (answer.status() !== 409 || tries === 2 || !outdated.test(await answer.text())) return;
    const refresh = form?.getByRole('button', { name: 'Refresh record', exact: true });
    const newest = page.waitForResponse(r => r.request().method() === 'GET' && r.ok() && /\/records\//.test(r.url()), { timeout: 15_000 });
    if (refresh) await refresh.click();
    else await page.reload();
    await newest;
    await expect(button).toBeEnabled();
  }
}

/** Takes one release step from the Releases screen. */
export async function decide(page: Page, action: string, fill?: (dialog: Locator) => Promise<unknown>) {
  await navigate(page, 'Releases');
  const button = page.getByRole('button', { name: action, exact: true });
  if (action === 'Evaluate') {
    await press(page, button);
    return void (await expect(page.getByText(/^Evaluated: /).first()).toBeVisible());
  }
  await button.click();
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

/** The row of one gate on the Releases or Quality gates screen, and its result. */
export const gate = (page: Page, key: string) => page.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ has: page.getByText(key, { exact: true }) });
export const result = (page: Page, key: string) => gate(page, key).getByRole('cell').last();

/** Refreshes the release screen and leaves it open. */
export async function release(page: Page) {
  await navigate(page, 'Releases');
  await expect(page.getByRole('list', { name: 'Release phase' })).toBeVisible();
}
export async function decisions(page: Page) {
  await release(page);
  await page.getByRole('tab', { name: 'Decisions', exact: true }).click();
  return page.getByRole('region', { name: 'Decision history' }).getByRole('row');
}

export type SlotOptions = { title: string; dataset?: string; category?: string; optional?: boolean; tester?: RegExp; case?: RegExp };
/** Fills the form for one slot of a draft cycle and saves it. The dialog stays open when the server refuses. */
export async function addSlot(page: Page, cycle: string, options: SlotOptions) {
  await navigate(page, 'Execution runner');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title', { exact: true }).fill(options.title);
  await choose(dialog, 'Test case', options.case ?? /· Case \(/);
  await choose(dialog, 'Test cycle', new RegExp('· ' + cycle + ' \\('));
  await choose(dialog, 'Assigned to', options.tester ?? /^QA fixture/);
  if (options.dataset) await dialog.getByLabel('Dataset', { exact: true }).fill(options.dataset);
  if (options.category) await dialog.getByLabel('Category', { exact: true }).selectOption(options.category);
  if (options.optional) await dialog.getByRole('checkbox', { name: 'Mandatory slot' }).uncheck();
  await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  return dialog;
}
/** A cycle on one build, with its slots, started unless told otherwise. */
export async function addCycle(page: Page, title: string, slots: SlotOptions[], { build = /RC1/, start = true }: { build?: RegExp; start?: boolean } = {}) {
  const cycles = new Repository(page, 'Test cycles');
  await cycles.create({ Title: title, 'Test plan': /Plan/, 'Candidate build': build, Environment: /QA/ });
  for (const slot of slots) await expect(await addSlot(page, title, slot)).toBeHidden();
  if (start) await command(page, 'Test cycles', title, 'Start');
}

/** Opens one slot in the runner, whoever it belongs to. */
export async function openSlot(page: Page, title: string) {
  await navigate(page, 'Execution runner');
  const mine = page.getByRole('checkbox', { name: 'Assigned to me' });
  if (await mine.isChecked()) await mine.uncheck();
  await page.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: new RegExp(title + '\\b') }).click();
  await expect(page.locator('.slotHead').getByRole('heading', { name: title, exact: true })).toBeVisible();
}
export const attempts = (page: Page) => page.locator('ol.attempts > li');
export async function attempt(page: Page, title: string, outcome: string, observation: string) {
  await openSlot(page, title);
  const form = page.getByRole('form', { name: 'Record attempt' });
  await form.getByLabel('Actual result').fill(observation);
  await form.getByRole('radio', { name: outcome, exact: true }).check();
  await form.getByRole('button', { name: 'Save attempt' }).click();
  await expect(attempts(page).first()).toContainText(observation);
}
/** Runs a command offered under the open slot, such as Retest or Correct result. */
export async function onSlot(page: Page, action: string, fill?: (form: Locator) => Promise<unknown>) {
  await page.getByRole('button', { name: action, exact: true }).click();
  const form = page.getByRole('form', { name: action, exact: true });
  if (fill) await fill(form);
  await press(page, form.getByRole('button', { name: action, exact: true }), form);
}

export type DefectOptions = { title: string; severity?: string; priority?: string; build?: RegExp };
export async function reportDefect(page: Page, { title, severity = 'Major', priority = 'P1', build = /RC1/ }: DefectOptions) {
  await new Repository(page, 'Defect tracker').create({ Title: title, Notes: title + ' reproduced', Severity: severity, Priority: priority, 'Candidate build': build });
}
/** Opens a defect; a developer's list starts with their own only. */
export async function openDefect(page: Page, title: string) {
  await navigate(page, 'Defect tracker');
  await page.getByRole('tab', { name: 'List', exact: true }).click();
  const mine = page.getByRole('checkbox', { name: 'Assigned to me' });
  if (await mine.isChecked()) await mine.uncheck();
  await page.getByRole('textbox', { name: 'Search records' }).fill(title);
  await page.getByRole('button', { name: title, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/^Revision \d+$/)).toBeVisible();
  return dialog;
}
/** Runs one command on a defect. A refusal leaves the dialog open with its reason. */
export async function onDefect(page: Page, title: string, action: string, fill?: (form: Locator) => Promise<unknown>) {
  const dialog = await openDefect(page, title);
  await dialog.getByRole('button', { name: action, exact: true }).click();
  const form = dialog.getByRole('form', { name: action, exact: true });
  if (fill) await fill(form);
  await press(page, form.getByRole('button', { name: action, exact: true }), form);
  await expect.poll(async () => !(await dialog.isVisible()) || (await form.getByRole('alert').isVisible())).toBe(true);
  return dialog;
}
/** The current status of a defect, read from its record. */
export async function defectState(page: Page, title: string, state: string) {
  const dialog = await openDefect(page, title);
  await expect(dialog.locator('.badge').first()).toHaveText(state);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
}
/** A candidate deployed to the fixture environment. */
export async function addBuild(page: Page, title: string) {
  await new Repository(page, 'Builds').create({ Title: title });
  await command(page, 'Builds', title, 'Record deployment', form => choose(form, 'Environment', /QA/));
}

/** Selects records in a checklist of a form, by the title a person reads. */
export const tick = (...names: RegExp[]) => async (form: Locator) => { for (const name of names) await form.getByRole('checkbox', { name }).check(); };
export const fill = (values: Record<string, string>) => async (form: Locator) => {
  for (const [label, value] of Object.entries(values)) {
    const field = form.getByLabel(label, { exact: true });
    if (await field.evaluate(el => el.tagName) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  }
};
/** Opens the form for a new record without saving it. */
export async function draft(page: Page, view: string, complete?: (form: Locator) => Promise<unknown>) {
  await navigate(page, view);
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (complete) await complete(dialog);
  return dialog;
}
export const save = (dialog: Locator) => dialog.getByRole('button', { name: 'Create record', exact: true }).click();
export const close = (dialog: Locator) => dialog.getByRole('button', { name: 'Close dialog' }).click();
/** Opens a record and returns its dialog once the content has arrived. */
export async function openRecord(page: Page, view: string, title: string) {
  const record = new Repository(page, view);
  await record.open(title);
  await expect(record.dialog.getByText(/^Revision \d+$/)).toBeVisible();
  return record.dialog;
}
/** Opens a record, checks its status, and closes it again. */
export async function status(page: Page, view: string, title: string, state: string) {
  const dialog = await openRecord(page, view, title);
  await expect(dialog.locator('.badge').first()).toHaveText(state);
  await close(dialog);
}
/** One stored version of the open record, expanded. */
export async function version(dialog: Locator, label: RegExp) {
  const row = dialog.locator('details').filter({ has: dialog.page().locator('summary', { hasText: label }) });
  await row.locator('summary').first().click();
  return row;
}
/** The author submits a design record and a second person approves it. */
export async function approve(author: Page, reviewer: Page, view: string, title: string) {
  await command(author, view, title, 'Submit');
  await command(reviewer, view, title, 'Approve', notes('Reviewed'));
}

/** Selects one release on the release screen. */
export async function openRelease(page: Page, title: string) {
  await navigate(page, 'Releases');
  const back = page.getByRole('button', { name: 'Back to release', exact: true });
  if (await back.isVisible()) await back.click();
  await choose(page, 'Release', new RegExp('· ' + title + ' \\('));
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}
/** Freezes or changes the baseline of the open release. */
export async function freeze(page: Page, build: RegExp, slots: RegExp[], requirements: RegExp[] = []) {
  await page.getByRole('button', { name: /^(Freeze|Change) baseline$/ }).click();
  const form = page.getByRole('form', { name: 'Freeze baseline' });
  await choose(form, 'Candidate build', build);
  await choose(form, 'Environment', /· QA$/);
  await choose(form, 'Gate policy', /Policy/);
  for (const name of [...requirements, ...slots]) await form.getByRole('checkbox', { name }).check();
  await form.getByRole('button', { name: 'Freeze baseline', exact: true }).click();
  return form;
}
/** The steps offered on the release, gate and approval screens. */
export const next = (page: Page) => page.getByRole('region', { name: 'Next step' });
export const step = (page: Page, action: string) => next(page).getByRole('button', { name: action, exact: true });
export const readiness = (page: Page) => page.locator('p.readiness .badge');
/** Takes one offered step and confirms it. The dialog stays open when the server refuses. */
export async function take(page: Page, action: string, fill?: (dialog: Locator) => Promise<unknown>) {
  await step(page, action).click();
  const dialog = page.getByRole('dialog', { name: action });
  if (fill) await fill(dialog);
  await dialog.locator('form button.primary').click();
  return dialog;
}
