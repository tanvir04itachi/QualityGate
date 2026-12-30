import { expect, test as base, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { EntryPage } from '../pages/entry';
import { actor, fixture } from './actors';
import { navigate } from './workspace';

type People = {
  /** A new window, signed in as one person of a fixture. */
  as: (scenario: string, role: string) => Promise<Page>;
  /** A new window without a session. */
  visitor: () => Promise<Page>;
};

/** Tests with several people. Every window closes with the test, and browser confirmations are accepted. */
export const test = base.extend<People>({
  visitor: async ({ browser, baseURL }, use) => {
    const pages: Page[] = [];
    await use(async () => {
      const page = await (await browser.newContext({ baseURL })).newPage();
      page.on('dialog', dialog => void dialog.accept());
      pages.push(page);
      return page;
    });
    await Promise.all(pages.map(page => page.context().close()));
  },
  as: async ({ visitor }, use, info) => {
    await use(async (scenario, role) => {
      const page = await visitor();
      await actor(page, scenario.includes('/') ? scenario : fixture(info, scenario), role);
      return page;
    });
  },
});
export { expect };

export async function details(name: string) {
  const manifest = process.env.QG_BROWSER_FIXTURES;
  base.skip(!manifest, 'Requires the isolated workbook fixtures.');
  const data = JSON.parse(await readFile(manifest!, 'utf8')) as Record<string, { users: Record<string, string>; tokens?: Record<string, string> }>;
  if (!data[name]) throw new Error('Missing fixture ' + name);
  return data[name];
}

export const secret = () => process.env.QG_QA_PASSWORD!;
export const alert = (page: Page) => page.getByRole('main').getByRole('alert');

/** Opens one tab of the administration, account or platform screens. */
export async function tab(page: Page, view: string, name: string) {
  await navigate(page, view);
  await page.getByRole('tab', { name, exact: true }).click();
}

/** Waits until a new organization has reached the page, then opens it. */
export async function openOrganization(page: Page, name: string) {
  const option = page.getByRole('combobox', { name: 'Organization', exact: true }).getByRole('option', { name, exact: true });
  const title = page.locator('.orgName');
  await expect.poll(async () => (await option.count()) > 0 || (await title.innerText()) === name).toBe(true);
  if (await option.count()) await page.getByRole('combobox', { name: 'Organization', exact: true }).selectOption({ label: name });
  await expect(title).toHaveText(name);
}

/** Invites somebody and returns the one-time link or token. */
export async function invite(page: Page, name: string, email: string) {
  await tab(page, 'Members & projects', 'Members');
  await page.getByRole('button', { name: 'Invite member', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite member' });
  await dialog.getByLabel('Display name', { exact: true }).fill(name);
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByRole('button', { name: 'Create invitation', exact: true }).click();
  const value = await dialog.getByLabel(/^Invitation (link|token)$/).inputValue();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  return value;
}

/** Fills the form behind an invitation or reset link. */
export async function choosePassword(page: Page, link: string, password: string, submit: string, repeat = password) {
  await page.goto('about:blank');
  await page.goto(link);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Repeat password', { exact: true }).fill(repeat);
  await page.getByRole('button', { name: submit, exact: true }).click();
}

export async function grant(page: Page, member: string, role: string, project?: string) {
  await tab(page, 'Members & projects', 'Project roles');
  if (project) await page.getByRole('combobox', { name: 'Project', exact: true }).last().selectOption({ label: project });
  const form = page.getByRole('form', { name: 'Grant project role' });
  await form.getByLabel('Member', { exact: true }).selectOption({ label: member });
  await form.getByLabel('Role or template', { exact: true }).selectOption({ label: role });
  await form.getByRole('button', { name: 'Grant project role', exact: true }).click();
}

export async function manage(page: Page, member: string) {
  await tab(page, 'Members & projects', 'Members');
  await page.getByRole('button', { name: 'Manage ' + member, exact: true }).click();
  return page.getByRole('dialog', { name: member });
}

export async function signIn(page: Page, email: string, password = secret()) {
  await new EntryPage(page).signIn(email, password);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}
export async function refused(page: Page, email: string, password = secret()) {
  await new EntryPage(page).signIn(email, password);
  await expect(alert(page)).toHaveText('Invalid email or password.');
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
}
