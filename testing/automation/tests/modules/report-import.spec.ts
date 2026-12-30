import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { login, navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

test('AUT-QG-15-001-V01 · JUnit and QualityGate reports remain pending mapping @smoke @p0', async ({ page }) => {
  await login(page, 'AE');
  const runs = new Repository(page, 'Automation runs');
  const reports = [
    {
      format: 'JUnit', file: 'results.xml', mimeType: 'text/xml',
      content: '<testsuite name="Checkout"><testcase classname="checkout" name="receipt" time="0.2"/><testcase classname="checkout" name="total"><failure message="Total differs"/></testcase></testsuite>',
      names: ['checkout.receipt', 'checkout.total'],
    },
    {
      format: 'QualityGate JSON', file: 'results.json', mimeType: 'application/json',
      content: JSON.stringify({ results: [
        { name: 'json.receipt', outcome: 'Passed', observation: 'Expected receipt displayed' },
        { name: 'json.total', outcome: 'Failed', observation: 'Total differs' },
      ] }),
      names: ['json.receipt', 'json.total'],
    },
  ];
  for (const report of reports) {
    const id = randomUUID();
    const title = `${report.format} ${id}`;
    await navigate(page, 'Automation runs');
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    await runs.dialog.getByLabel('Title', { exact: true }).fill(title);
    await runs.dialog.getByLabel('Provider', { exact: true }).fill('workbook');
    await runs.dialog.getByLabel('External run ID', { exact: true }).fill(id);
    await runs.dialog.getByLabel('Suite', { exact: true }).fill('checkout');
    await runs.dialog.getByLabel('Candidate build', { exact: true }).selectOption({ label: 'BLD-01 · 2026.12 · RC1 (Available)' });
    await runs.dialog.getByLabel('Environment', { exact: true }).selectOption({ label: 'ENV-01 · QA staging (Active)' });
    await runs.dialog.getByLabel('Report file', { exact: true }).setInputFiles({ name: report.file, mimeType: report.mimeType, buffer: Buffer.from(report.content) });
    await expect(runs.dialog.getByLabel('Test results (JSON or JUnit XML)', { exact: true })).toHaveValue(report.content);
    await runs.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(runs.dialog).toBeHidden();
    await runs.open(title);
    await expect(runs.dialog.getByText('Imported', { exact: true })).toBeVisible();
    const results = runs.dialog.getByRole('region', { name: 'Test results', exact: true });
    await expect(results.getByRole('row')).toHaveCount(3);
    for (const [i, name] of report.names.entries()) {
      const row = results.getByRole('row').filter({ hasText: name });
      await expect(row).toContainText(i === 0 ? 'Passed' : 'Failed');
      await expect(row).toContainText('Unmapped');
      await expect(row.getByRole('button', { name: new RegExp('^Accept') })).toHaveCount(0);
    }
    for (const value of [id, 'checkout', 'workbook', 'QA staging', 'RC1']) await expect(runs.dialog.getByText(value, { exact: false }).first()).toBeVisible();
    await runs.close();
    await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(1);
  }
});

test('AUT-QG-15-001-V02 · malformed and unsupported reports create no run @p0', async ({ page }) => {
  await login(page, 'AE');
  await navigate(page, 'Automation runs');
  const title = 'Invalid fixture report ' + randomUUID();
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  for (const [label, value] of Object.entries({ Title: title, 'External run ID': randomUUID(), Provider: 'workbook', Suite: 'checkout' })) {
    await dialog.getByLabel(label, { exact: true }).fill(value);
  }
  const results = dialog.getByLabel('Test results (JSON or JUnit XML)', { exact: true });
  for (const [bad, message] of [
    ['<testsuite><testcase', /Invalid or unsupported JUnit report/],
    ['{"results":[}', /neither JUnit XML nor valid JSON/],
    ['{"metadata":"not a test run"}', /does not match the documented format/],
  ] as const) {
    await results.fill(bad);
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(message);
  }
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('textbox', { name: 'Search records' }).fill(title);
  await expect(page.getByText('No matching records.', { exact: true })).toBeVisible();
});
