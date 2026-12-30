import { expect, test, type Page } from '@playwright/test';
import { actor } from '../../fixtures/actors';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

const detailCases = [
  ['AUT-QG-04-009-V01', 'PM', 'Requirements', 'Req', 'acceptance v1'],
  ['AUT-QG-05-008-V01', 'PM', 'Test plans', 'Plan', 'objective'],
  ['AUT-QG-06-014-V01', 'QA', 'Test cases', 'Case', 'expected result'],
  ['AUT-QG-08-012-V01', 'DEV', 'Defect tracker', 'defect', 'private reproduction notes'],
  ['AUT-QG-10-007-V01', 'DEV', 'Builds', 'RC1', 'RC1'],
  ['AUT-QG-15-008-V01', 'AE', 'Automation runs', 'run', 'imported result'],
] as const;

for (const [id, role, view, title, evidence] of detailCases) {
  test(`${id} · ${view} scopes the list, record and bookmark @p0 @scope`, async ({ page, browser, baseURL }) => {
    await actor(page, 'tenant/Atlas', role);
    await new Repository(page, view).open('Atlas ' + title);
    const details = page.getByRole('dialog');
    await expect(details).toContainText('Atlas ' + evidence);
    await expect(details).not.toContainText('Boreal');
    const atlasRecord = page.url();
    expect(new URL(atlasRecord).searchParams.get('item')).toBeTruthy();

    const other = await browser.newPage({ baseURL });
    try {
      await actor(other, 'tenant/Boreal', role);
      await navigate(other, view);
      const list = other.getByRole('region', { name: view, exact: true });
      await expect(list).toContainText('Boreal ' + title);
      await expect(list).not.toContainText('Atlas ' + title);
      await new Repository(other, view).open('Boreal ' + title);
      const borealRecord = other.url();
      await expect(other.getByRole('dialog')).toContainText('Boreal ' + evidence);
      await other.goto(atlasRecord);
      await expect(other.getByRole('main')).toContainText('Boreal project');
      await expect(other.getByRole('main')).not.toContainText('Atlas ' + evidence);
      // After requesting an unavailable bookmark, the receiver can reopen the record they own.
      await other.goto(borealRecord);
      await expect(other.getByRole('dialog')).toContainText('Boreal ' + evidence);
    } finally {
      await other.context().close();
    }
    await expect(details).toContainText('Atlas ' + evidence);
  });
}

const viewCases: {
  id: string; role: string; view: string; proof: (page: Page, tenant: string) => ReturnType<Page['locator']>; marker: string;
}[] = [
  { id: 'AUT-QG-03-007-V01', role: 'PM', view: 'Overview', proof: (p, t) => p.getByText(t + ' Release', { exact: true }), marker: 'Release' },
  { id: 'AUT-QG-09-003-V02', role: 'QA', view: 'Traceability matrix', proof: (p, t) => p.getByRole('row').filter({ hasText: t + ' Req' }), marker: 'Req' },
  { id: 'AUT-QG-11-011-V01', role: 'RM', view: 'Releases', proof: (p, t) => p.getByRole('heading', { name: t + ' Release', exact: true }), marker: 'Release' },
  { id: 'AUT-QG-12-009-V01', role: 'QL', view: 'Quality gates', proof: (p, t) => p.locator('dl.context dd').filter({ hasText: t + ' RC1' }), marker: 'RC1' },
  { id: 'AUT-QG-13-012-V01', role: 'QL', view: 'Approvals', proof: (p, t) => p.getByRole('region', { name: 'Waiting for a decision' }).getByRole('row').filter({ hasText: t + ' Release' }), marker: 'Release' },
  { id: 'AUT-QG-07-015-V01', role: 'QA', view: 'Execution runner', proof: (p, t) => p.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: new RegExp(t + ' Slot') }), marker: 'Slot' },
  { id: 'AUT-QG-14-006-V01', role: 'QA', view: 'Regression impact', proof: (p, t) => p.getByRole('region', { name: 'Suggested regression cases' }).getByRole('row').filter({ hasText: t + ' Case' }), marker: 'Case' },
  { id: 'AUT-QG-18-003-V02', role: 'AU', view: 'Audit history', proof: (p, t) => p.getByRole('region', { name: 'Audit history' }).getByRole('row').filter({ hasText: t + ' AE' }).filter({ hasText: 'RUN-' }), marker: 'AE' },
  { id: 'AUT-QG-16-009-V01', role: 'QL', view: 'Quality summary', proof: (p, t) => p.getByRole('combobox', { name: 'Release candidate' }).locator('option:checked').filter({ hasText: t + ' Release' }), marker: 'Release' },
];

for (const { id, role, view, proof, marker } of viewCases) {
  test(`${id} · ${view} keeps current evidence inside the signed-in tenant @p0 @scope`, async ({ page, browser, baseURL }) => {
    await actor(page, 'tenant/Atlas', role);
    await navigate(page, view);
    await expect(proof(page, 'Atlas')).toHaveCount(1);
    const bookmark = page.url();
    const other = await browser.newPage({ baseURL });
    try {
      await actor(other, 'tenant/Boreal', role);
      await navigate(other, view);
      await expect(proof(other, 'Boreal')).toHaveCount(1);
      await other.goto(bookmark);
      await expect(proof(other, 'Boreal')).toHaveCount(1);
      await expect(other.getByRole('main')).not.toContainText('Atlas ' + marker);
      await expect(proof(page, 'Atlas')).toHaveCount(1);
    } finally {
      await other.context().close();
    }
  });
}

test('AUT-QG-17-007-V01 · Notifications open records of the signed-in tenant only @p0 @scope', async ({ page, browser, baseURL }) => {
  const visit = async (target: Page, tenant: string) => {
    await actor(target, 'tenant/' + tenant, 'QA');
    await navigate(target, 'Notifications');
    const requirement = target.getByRole('main').getByRole('listitem').getByRole('button', { name: /^REQ-/ });
    await expect(requirement).toHaveCount(1);
    await requirement.click();
    await expect(target.getByRole('dialog')).toContainText(tenant + ' acceptance');
  };
  await visit(page, 'Atlas');
  const bookmark = page.url();
  const other = await browser.newPage({ baseURL });
  try {
    await visit(other, 'Boreal');
    await other.goto(bookmark);
    await expect(other.getByRole('main')).toContainText('Boreal project');
    await expect(other.locator('body')).not.toContainText('Atlas');
  } finally {
    await other.context().close();
  }
});
