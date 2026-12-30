import { expect, test } from '@playwright/test';
import { login, navigate } from '../../fixtures/workspace';

test('FR-05-07 / FR-16-06 / BR-03 · trends state their period in the project time zone, and workload names people @p1', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, timezoneId: 'America/New_York' });
  try {
    const page = await context.newPage();
    await login(page, 'QL');
    const answer = page.waitForResponse(r => r.url().endsWith('/trends'));
    await navigate(page, 'Quality summary');
    await page.getByRole('tab', { name: 'Trends', exact: true }).click();
    const { period } = await (await answer).json();
    const shown = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Dhaka' }).format(new Date(period.from));
    await expect(page.getByText(/^All recorded work, /)).toContainText(shown);
    await expect(page.getByText('How these are calculated', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Cycle trend' }).getByRole('row').nth(1)).toContainText(/\d+ of \d+/);
    await page.getByRole('tab', { name: 'Workload', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Workload' }).getByRole('row').filter({ hasText: 'Maya Rahman' })).toBeVisible();
  } finally {
    await context.close();
  }
});
