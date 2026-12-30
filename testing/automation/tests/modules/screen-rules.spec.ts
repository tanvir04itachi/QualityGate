import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { actor, fixture } from '../../fixtures/actors';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** §6.2, read from the SRS rather than from the application's own action list. Reassign is the owner's addition (KL-11). */
const moves = ['Triage', 'Assign', 'Reassign', 'Reject', 'Mark as duplicate', 'Defer', 'Start', 'Fix', 'Request retest', 'Verify', 'Close', 'Reopen'];
const lead: Record<string, string[]> = { New: ['Triage'], Triaged: ['Assign', 'Reject', 'Mark as duplicate', 'Defer'], Assigned: ['Reassign'], 'In Progress': ['Reassign'], Fixed: ['Reassign'], Reopened: ['Assign'], Rejected: ['Triage'], Deferred: ['Triage'], Duplicate: ['Triage'] };
const tester: Record<string, string[]> = { 'Ready for Retest': ['Verify', 'Reopen'], Verified: ['Close', 'Reopen'], Closed: ['Reopen'] };
const permitted: Record<string, Record<string, string[]>> = {
  PM: lead,
  QL: { ...lead, ...tester },
  QA: tester,
  DEV: { Assigned: ['Start'], 'In Progress': ['Fix'], Fixed: ['Request retest'] },
};
const states = ['New', 'Triaged', 'Assigned', 'In Progress', 'Fixed', 'Ready for Retest', 'Verified', 'Closed', 'Reopened', 'Deferred', 'Rejected', 'Duplicate'];
for (const role of Object.keys(permitted)) {
  test(`AUT-QG-08-003-V02 / FR-08-03 · ${role} is offered only the defect transitions that role may take @p0`, async ({ page }, info) => {
    test.setTimeout(150_000);
    await actor(page, fixture(info, 'transitions'), role);
    const defects = new Repository(page, 'Defect tracker');
    await navigate(page, 'Defect tracker');
    const mine = page.getByLabel('Assigned to me');
    if (await mine.isVisible()) await mine.uncheck();
    for (const state of states) {
      await page.getByRole('textbox', { name: 'Search records' }).fill('Defect in ' + state);
      await button(page, 'Defect in ' + state).click();
      await expect(defects.dialog.getByRole('heading', { name: 'Defect in ' + state })).toBeVisible();
      await expect(defects.dialog.getByRole('region', { name: 'Discussion' })).toBeVisible();
      const shown = (await defects.dialog.getByRole('button').allInnerTexts()).map(t => t.trim()).filter(t => moves.includes(t));
      expect([state, shown.sort()]).toEqual([state, [...(permitted[role][state] ?? [])].sort()]);
      await expect(defects.dialog.getByText('Revision 1', { exact: true })).toBeVisible();
      await defects.close();
    }
  });
}

const metric = (page: Page, label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) });
async function pick(page: Page, label: string, text: RegExp | '') {
  const select = page.getByRole('combobox', { name: label, exact: true });
  if (!text) return void (await select.selectOption(''));
  const option = select.getByRole('option', { name: text });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
}

test('AUT-QG-16-002-V01 / FR-16-02 · dashboard filters change every figure, and an empty scope reads N/A @p0', async ({ page }, info) => {
  await actor(page, fixture(info, 'filters'), 'QL');
  await navigate(page, 'Quality summary');
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  const passed = page.getByRole('listitem').filter({ hasText: /^Passed/ });
  const expectScope = async (completion: string, rate: string, total: number) => {
    await expect(metric(page, 'Execution completion')).toContainText(completion);
    await expect(metric(page, 'Pass rate')).toContainText(rate);
    if (total) await expect(passed).toContainText('of ' + total);
    else await expect(page.getByText('No test slots in this scope yet.')).toBeVisible();
  };
  const nothing = async () => {
    await expectScope('N/A', 'N/A', 0);
    await expect(metric(page, 'Pass rate').locator('strong')).toHaveText('N/A');
  };
  await expectScope('1 of 2', '1 of 2', 2);
  await pick(page, 'Filter by build', /RC2/);
  await expectScope('0 of 1', '0 of 1', 1);
  await pick(page, 'Filter by build', /RC1/);
  await expectScope('1 of 1', '1 of 1', 1);
  await pick(page, 'Filter by build', '');
  await pick(page, 'Filter by cycle', /Extra cycle/);
  await expectScope('0 of 1', '0 of 1', 1);
  await pick(page, 'Filter by cycle', '');
  await pick(page, 'Filter by environment', /Unused/);
  await nothing();
  await button(page, 'Clear filters').click();
  await expectScope('1 of 2', '1 of 2', 2);
  await pick(page, 'Filter by release', /Release/);
  await expectScope('1 of 1', '1 of 1', 1);
  await expect(metric(page, 'Release readiness').locator('strong')).toHaveText('Eligible');
  await button(page, 'Clear filters').click();
  await page.getByLabel('From', { exact: true }).fill('2099-01-01');
  await nothing();
});

test('AT-41 / NFR-22 · a blocked release shows the same scope, figures and failed reasons on screen and in its CSV @p1', async ({ page }) => {
  await actor(page, 'gates/mixed', 'QL');
  await navigate(page, 'Quality summary');
  const table = page.getByRole('region', { name: 'Gate evidence' });
  const waiting = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export summary' }).click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await waiting).createReadStream()) chunks.push(chunk as Buffer);
  const [head, ...rows] = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1].replaceAll('""', '"')));
  const at = (name: string) => { const i = head.indexOf(name); expect(i, name).toBeGreaterThanOrEqual(0); return i; };
  const gates = rows.filter(r => /^(PG|QG)-\d\d$/.test(r[at('Gate')]));
  expect(gates.length).toBeGreaterThan(7);
  await expect(table.getByRole('row')).toHaveCount(gates.length + 1);
  for (const r of gates) {
    const row = table.getByRole('row').filter({ has: page.getByText(r[at('Gate')], { exact: true }) });
    await expect(row.getByRole('cell').last()).toHaveText({ PASS: 'Passed', FAIL: 'Failed' }[r[at('Result')]] ?? 'Unknown');
    await expect(row.getByRole('cell').nth(3)).toHaveText(/^PG/.test(r[at('Gate')]) ? 'Protected' : r[at('Type')]);
    const share = await row.getByRole('cell').nth(1).locator('small').allInnerTexts();
    if (share.length) expect(share[0]).toBe(`${r[at('Numerator')]} of ${r[at('Denominator')]}`);
  }
  expect(gates.filter(r => r[at('Result')] === 'FAIL').length).toBeGreaterThan(0);
  await expect(metric(page, 'Readiness').locator('strong')).toHaveText('Blocked');
});

test('FR-17-02 · the inbox works from the keyboard and passes the accessibility scan @p1', async ({ page, browserName }, info) => {
  await actor(page, fixture(info, 'filters'), 'QA');
  await navigate(page, 'Notifications');
  const unread = page.getByRole('button', { name: /^Inbox, \d+ unread$/ });
  await expect(unread).not.toHaveAccessibleName('Inbox, 0 unread'); // The count arrives after the page.
  const before = Number((await unread.getAttribute('aria-label'))!.match(/\d+/)![0]);
  expect(before).toBeGreaterThan(1);
  const list = page.getByRole('main').getByRole('list').filter({ has: page.getByRole('button', { name: /^Mark read: / }) });
  await expect(list.getByRole('listitem')).toHaveCount(before);
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(report.violations).toEqual([]);
  const marks = list.getByRole('button', { name: /^Mark read: / });
  const names = await marks.evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
  expect(new Set(names).size).toBe(names.length);
  // Reached by Tab alone. WebKit on macOS needs Option for buttons; this build does not.
  await page.getByRole('checkbox', { name: 'Unread only' }).focus();
  for (let i = 0; i < 6 && !(await marks.first().evaluate(b => b === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(marks.first(), browserName).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(unread).toHaveAccessibleName(`Inbox, ${before - 1} unread`);
  await expect(marks).toHaveCount(before - 1);
});

const attack = '<img src=x onerror="window.__ran=1"><script>window.__ran=2</script> <b>bold</b> javascript:alert(1)';
for (const [view, title] of [['Requirements', 'Req'], ['Test cases', 'Case'], ['Defect tracker', 'Receipt shows markup'], ['Releases', '']]) {
  test(`AUT-QG-17-004-V01 / AUT-QG-17-004-V02 / FR-17-03 · a comment on ${view} shows its author and time, and markup stays text @p1`, async ({ page, browser, baseURL }, info) => {
    await actor(page, fixture(info, 'filters'), 'PM');
    const open = async (p: Page) => {
      if (title) return new Repository(p, view).open(title);
      await navigate(p, view);
      await p.getByRole('tab', { name: 'Files and discussion' }).click();
    };
    await open(page);
    const talk = page.getByRole('region', { name: 'Discussion' });
    await talk.getByLabel('Comment', { exact: true }).fill(attack);
    await button(page, 'Post comment').click();
    await expect(talk.getByText(attack, { exact: true })).toBeVisible();
    const other = await browser.newPage({ baseURL });
    try {
      await actor(other, fixture(info, 'filters'), 'QL');
      await open(other);
      const row = other.getByRole('region', { name: 'Discussion' }).getByRole('listitem');
      await expect(row).toContainText(attack);
      await expect(row).toContainText('PM fixture');
      await expect(row).toContainText(/\d{1,2}:\d{2}/);
      await expect(row.locator('img, script, b, a')).toHaveCount(0);
      expect(await other.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
      await expect(row.getByRole('button', { name: /^Correct comment/ })).toHaveCount(0);
      // The address of the record tells another organization nothing.
      const stranger = await browser.newPage({ baseURL });
      try {
        await actor(stranger, fixture(info, 'transitions'), 'QL');
        await stranger.goto(page.url());
        await expect(stranger.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(stranger.locator('body')).not.toContainText('__ran');
        await expect(stranger.locator('body')).not.toContainText(title === 'Receipt shows markup' ? title : 'PM fixture' + attack);
      } finally {
        await stranger.context().close();
      }
    } finally {
      await other.context().close();
    }
  });
}
