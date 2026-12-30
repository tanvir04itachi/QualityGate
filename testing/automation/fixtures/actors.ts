import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { EntryPage } from '../pages/entry';

export async function actor(page: Page, fixture: string, role: string) {
  const manifest = process.env.QG_BROWSER_FIXTURES;
  const password = process.env.QG_QA_PASSWORD;
  test.skip(!manifest || !password, 'Requires the isolated workbook fixtures.');
  const data = JSON.parse(await readFile(manifest!, 'utf8')) as Record<string, { users: Record<string, string> }>;
  const email = data[fixture]?.users[role];
  if (!email) throw new Error(`Missing ${role} for fixture ${fixture}`);
  await new EntryPage(page).signIn(email, password!);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

export const fixture = (info: TestInfo, name: string) => info.project.name + '/' + name;
