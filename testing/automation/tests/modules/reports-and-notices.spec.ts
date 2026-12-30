import type { Page } from '@playwright/test';
import { expect, tab, test } from '../../fixtures/people';
import { choose, close, command, decide, notes, onDefect, onSlot, openRecord, openSlot, phase, release, reportDefect, status, take, version } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const parse = (text: string) => text.replace(/^\uFEFF/, '').trim().split('\r\n').map(line => line.slice(1, -1).split('","'));
/** The file behind a download link, fetched with the session of the page. */
async function download(page: Page, name: string) {
  const href = (await page.getByRole('link', { name, exact: true }).getAttribute('href'))!;
  return { href, file: await (await page.request.get(href)).body() };
}

test('AUT-QG-16-003-V01 / AUT-QG-16-003-V02 / AUT-QG-16-011-V01 · an export holds the rows of its own project, as plain text @p0', async ({ as }) => {
  const [tester, foreign] = [await as('rep-read', 'QA'), await as('ntf-talk', 'QA')];
  for (const [set, view, prefix, title] of [['Defects', 'Defect tracker', 'BUG-', 1], ['Requirements', 'Requirements', 'REQ-', 1], ['Test cases', 'Test cases', 'TC-', 1], ['Test executions', 'Execution runner', 'SLOT-', 0]] as const) {
    let listed: string[];
    if (view === 'Execution runner') {
      await navigate(tester, view);
      const mine = tester.getByRole('checkbox', { name: 'Assigned to me' });
      if (await mine.isChecked()) await mine.uncheck();
      const slots = tester.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /SLOT-/ });
      await expect(slots.first()).toBeVisible();
      listed = (await slots.allInnerTexts()).map(text => /SLOT-\d+/.exec(text)![0]);
    } else {
      await navigate(tester, view);
      if (view === 'Defect tracker') await tester.getByRole('tab', { name: 'List', exact: true }).click();
      const rows = tester.getByRole('main').getByRole('row').filter({ hasText: new RegExp(prefix) });
      await expect(rows.first()).toBeVisible();
      listed = (await rows.allInnerTexts()).map(text => new RegExp(prefix + '\\d+').exec(text)![0]);
    }
    await tab(tester, 'Quality summary', 'Exports');
    await tester.getByLabel('Data', { exact: true }).selectOption({ label: set });
    const { href, file } = await download(tester, 'Download CSV');
    const [header, ...rows] = parse(file.toString('utf8'));
    expect(header[0]).toBe('Key');
    expect(rows.map(row => row[0]).sort()).toEqual([...listed].sort());
    if (title && set === 'Defects') for (const text of ['=1+1', '+SUM(A1)', '-2', '@name']) expect(rows.map(row => row[1])).toContain("'" + text);
    for (const row of rows) for (const cell of row) expect(cell).not.toMatch(/^[=+\-@]/);
    expect((await foreign.request.get(href)).status()).toBe(404);
  }
  // Switching between warm reports settles within three seconds, every time.
  for (let n = 0; n < 3; n++) {
    for (const [name, settled] of [['Dashboard', 'Unresolved critical defects'], ['Trends', 'How these are calculated'], ['Workload', 'Open test slots']]) {
      const start = Date.now();
      await tester.getByRole('tab', { name, exact: true }).click();
      await expect(tester.getByRole('tabpanel').getByText(settled, { exact: true }).first()).toBeVisible();
      expect(Date.now() - start).toBeLessThan(3000);
    }
  }
});

test('AUT-QG-16-005-V01 · the reopen rate states its counts, and no finished defect means no rate @p2', async ({ as }) => {
  const rate = (page: Page) => page.locator('.metrics > div').filter({ hasText: 'Defect reopen rate' });
  const [lead, empty] = [await as('rep-read', 'QL'), await as('ntf-talk', 'QL')];
  await tab(lead, 'Quality summary', 'Trends');
  await expect(rate(lead)).toContainText('40%');
  await expect(rate(lead)).toContainText('2 of 5');
  await expect(lead.getByRole('region', { name: 'Cycle trend' }).getByRole('row').nth(1)).toContainText('1 of 1');
  await expect(lead.getByRole('tabpanel')).toContainText(/Reopen rate.*(verified|closed)/is);
  await tab(empty, 'Quality summary', 'Trends');
  await expect(rate(empty)).toContainText('N/A');
});

test('AUT-QG-16-006-V01 / AUT-QG-16-006-V02 / AUT-QG-16-006-V03 / AUT-QG-16-008-V01 / E2E-14 · a public report needs two people, shows totals only, ignores the demo and can be withdrawn @p0 @release', async ({ as, visitor }) => {
  test.setTimeout(120_000);
  const [lead, admin, tester, guest] = [await as('rep-public', 'QL'), await as('rep-public', 'OA'), await as('rep-public', 'QA'), await as('rep-public', 'ST')];
  for (const page of [tester, guest]) {
    await navigate(page, 'Quality summary');
    await expect(page.getByRole('tab', { name: 'Release summary', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Public reports', exact: true })).toHaveCount(0);
  }
  await tab(lead, 'Quality summary', 'Public reports');
  const form = lead.getByRole('form', { name: 'Publish public report' });
  await choose(form, 'Released version', /· Release$/);
  const publish = form.getByRole('button', { name: 'Publish report' });
  await publish.click();
  await expect(form.getByRole('checkbox')).toBeFocused(); // Nobody publishes figures they did not review.
  await form.getByRole('checkbox').check();
  await publish.click();
  await expect(form.getByRole('alert')).toHaveText('Organization approval for public reports is required.');
  await tab(admin, 'Members & projects', 'Organization');
  await admin.getByRole('button', { name: 'Allow public reports' }).click();
  await expect(admin.getByText('Public reports allowed')).toBeVisible();
  await publish.click();
  const link = await form.getByLabel('Public link', { exact: true }).inputValue();

  const read = async () => {
    const page = await visitor();
    await page.goto(link);
    await expect(page.locator('main.public h1')).toBeVisible();
    return page;
  };
  const report = await read();
  const main = report.locator('main.public');
  await expect(main).toContainText(/Release · version 1\.0\s*Released/);
  await expect(main).toContainText(/Results as recorded at deployment on .*20\d\d.*Published .*20\d\d/);
  await expect(main).toContainText('No individual records are included.');
  const shown = await main.innerText();
  expect(shown).toMatch(/Tests passed\s*1\s*of 1 planned/i);
  // No key, person or address of the project appears, on the page or in its data.
  const data = await (await report.request.get('/api/v1/public/projects/' + link.split('/').pop() + '/summary')).text();
  for (const text of [shown, data]) expect(text).not.toMatch(/(REQ|TC|SLOT|BUG|BLD|ENV|POL|CYC)-\d|fixture@|@qualitygate|QL fixture|QA fixture|Fictional deployment|[0-9a-f]{8}-[0-9a-f]{4}-/);

  const demo = await visitor();
  await demo.goto('/');
  await demo.getByRole('button', { name: 'Explore fictional demo' }).click();
  await demo.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(demo.getByText('Fictional demo', { exact: true })).toBeVisible();
  await new Repository(demo, 'Defect tracker').create({ Title: 'Only in the demo', Notes: 'Fictional', Severity: 'Critical', Priority: 'P0', 'Candidate build': /RC1/ });
  expect(await (await read()).locator('main.public').innerText()).toBe(shown);

  // Withdrawn for everybody, while the evidence behind it stays.
  await lead.getByRole('button', { name: 'Withdraw report' }).click();
  await expect(lead.getByText('Withdrawn', { exact: true })).toBeVisible();
  await expect((await read()).getByRole('heading', { name: 'Report unavailable' })).toBeVisible();
  await release(lead);
  await expect(phase(lead)).toHaveText('Released');
  await expect(lead.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ hasText: 'PG-03' })).toContainText('Passed');
});

const notices = (page: Page, text?: string | RegExp) => page.getByRole('main').locator('ul.rows > li').filter(text ? { hasText: text } : {});
async function inbox(page: Page) {
  await navigate(page, 'Overview');
  await navigate(page, 'Notifications');
  await expect(page.getByRole('button', { name: 'Notification settings' })).toBeVisible();
  await expect(notices(page).first().or(page.getByText('Your inbox is empty.'))).toBeVisible();
}

test('AUT-QG-17-001-V01 / AUT-QG-17-001-V02 · each event reaches the people who must act, once @p1', async ({ as }) => {
  test.setTimeout(180_000);
  const at = (role: string) => as('ntf-events', role);
  const [PM, QL, QA, DEV, RM, QL2, DEV2, ST] = [await at('PM'), await at('QL'), await at('QA'), await at('DEV'), await at('RM'), await at('QL2'), await at('DEV2'), await at('ST')];
  const told = async (event: RegExp, yes: Page[], no: Page[]) => {
    for (const page of yes) { await inbox(page); await expect(notices(page, event)).toHaveCount(1); await expect(notices(page, event)).toContainText('unread'); }
    for (const page of no) { await inbox(page); await expect(notices(page, event)).toHaveCount(0); }
  };
  await new Repository(PM, 'Requirements').create({ Title: 'Refund', Acceptance: 'Recorded' });
  const dialog = await openRecord(PM, 'Requirements', 'Refund');
  const key = /REQ-\d+/.exec(await dialog.innerText())![0];
  await close(dialog);
  await command(PM, 'Requirements', 'Refund', 'Submit');
  await told(new RegExp('Review.*' + key, 's'), [QL, QL2], [QA, DEV]);
  await command(QL, 'Requirements', 'Refund', 'Approve', notes('Clear'));
  await told(new RegExp('Requirement change.*' + key, 's'), [QA], [DEV, RM]);
  await notices(QA, key).getByRole('button', { name: new RegExp(key) }).first().click();
  await expect(QA.getByRole('dialog')).toContainText('Refund');
  await close(QA.getByRole('dialog'));

  await reportDefect(QA, { title: 'Total differs', severity: 'Minor', priority: 'P3' });
  await onDefect(PM, 'Total differs', 'Triage');
  await onDefect(PM, 'Total differs', 'Assign', form => choose(form, 'Assigned to', /^DEV fixture/));
  await told(/Assignment.*BUG-\d+ · Assign ·/s, [DEV], [DEV2, QA]);
  const QA2 = await at('QA2');
  await openSlot(QL, 'Slot');
  await onSlot(QL, 'Reassign', async form => { await choose(form, 'Assigned to', /^QA2 fixture/); await notes('On leave')(form); });
  await told(/Assignment.*SLOT-\d+ · Reassign ·/s, [QA2], [QA, DEV]);
  await onDefect(DEV, 'Total differs', 'Start');
  await onDefect(DEV, 'Total differs', 'Fix', async form => { await choose(form, 'Candidate build', /RC1/); await notes('Rounded once')(form); });
  await onDefect(DEV, 'Total differs', 'Request retest');
  await told(/Retest.*BUG-\d+/s, [QA, QL], [DEV, DEV2, RM]);
  await inbox(DEV);
  await expect(notices(DEV)).toHaveCount(1); // Their own steps tell them nothing.

  await decide(QL, 'Evaluate');
  await expect(await take(QL, 'Request QA review')).toBeHidden();
  await told(/REL-\d+ · Request QA review/, [QL2], [QL, QA, DEV]);
  await release(QL);
  await expect(await take(QL, 'QA sign-off')).toBeHidden();
  await told(/REL-\d+ · QA sign-off/, [RM], [QA, DEV]);
  await reportDefect(QA, { title: 'Charged twice', severity: 'Critical', priority: 'P0' });
  await told(/REL-\d+ · Readiness invalidated · Evidence changed · BUG-\d+/, [QL, QL2, RM], [QA, DEV, PM]);
  await decide(QL, 'Evaluate');
  await told(/REL-\d+ · Evaluate · Testing/, [RM, QL2], [QA, DEV]);
  await inbox(ST);
  await expect(ST.getByText('Your inbox is empty.')).toBeVisible();
});

test('AUT-QG-17-003-V01 / AUT-QG-17-004-V03 / AUT-QG-17-005-V01 · a mention reaches one member who wants it, and a comment is corrected in the open @p1', async ({ as }) => {
  test.setTimeout(120_000);
  const at = (role: string) => as('ntf-talk', role);
  const [QA, DEV, DEV2, QL, QL2, foreign] = [await at('QA'), await at('DEV'), await at('DEV2'), await at('QL'), await at('QL2'), await as('ntf-events', 'QA')];
  for (const page of [DEV2, QL2]) {
    await tab(page, 'My account', 'Notifications');
    const settings = page.getByRole('form', { name: 'Notification settings' });
    for (const name of ['Mentions', 'Records waiting for review']) await settings.getByRole('checkbox', { name, exact: true }).uncheck();
    await expect(settings.getByRole('checkbox', { name: /approval|gate/i })).toHaveCount(0);
    await settings.getByRole('button', { name: 'Save notification settings' }).click();
    await expect(page.getByText('Notification settings saved')).toBeVisible();
  }
  const talk = async (page: Page) => (await openRecord(page, 'Test cases', 'Case')).getByRole('region', { name: 'Discussion' });
  let thread = await talk(QA);
  await thread.getByText('Mention people', { exact: true }).click();
  const people = thread.getByRole('group', { name: 'People to notify' });
  await expect(people.getByRole('checkbox')).toHaveCount(10); // Every other member, and nobody from outside.
  for (const name of [/^DEV fixture/, /^DEV2 fixture/]) await people.getByRole('checkbox', { name }).check();
  await thread.getByLabel('Comment', { exact: true }).fill('Please check the rounding.');
  await thread.getByRole('button', { name: 'Post comment' }).click();
  await expect(thread.getByRole('listitem').filter({ hasText: 'Please check the rounding.' })).toContainText(/QA fixture.*Mentioned: .*DEV fixture/s);
  await close(QA.getByRole('dialog'));
  await inbox(DEV);
  const mention = notices(DEV, 'mentioned');
  await expect(mention).toHaveCount(1);
  for (const page of [DEV2, QL]) { await inbox(page); await expect(notices(page, 'mentioned')).toHaveCount(0); }

  // Muting covers ordinary news only. An approval that waits for this person still arrives.
  await new Repository(QA, 'Test cases').create({ Title: 'Second case', Steps: 'Open', 'Expected result': 'Opened' });
  await command(QA, 'Test cases', 'Second case', 'Submit');
  await decide(QL, 'Evaluate');
  await expect(await take(QL, 'Request QA review')).toBeHidden();
  await inbox(QL2);
  await expect(notices(QL2, /TC-\d+/)).toHaveCount(0);
  await expect(notices(QL2, /REL-\d+ · Request QA review/)).toHaveCount(1);

  // The address of an inbox, and of what it points to, shows a stranger nothing.
  await foreign.goto(DEV.url());
  await expect(foreign.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(foreign.getByText('mentioned')).toHaveCount(0);
  await expect(foreign.getByText('Please check the rounding.')).toHaveCount(0);
  await inbox(DEV);
  await expect(mention).toContainText('unread');

  thread = await talk(QA);
  await thread.getByRole('button', { name: /^Correct comment/ }).click();
  await thread.getByLabel('Corrected comment', { exact: true }).fill('Please check the tax rounding.');
  await thread.getByRole('button', { name: 'Save correction' }).click();
  await expect(thread.getByRole('listitem').filter({ hasText: 'tax rounding' })).toContainText('corrected');
  await close(QA.getByRole('dialog'));
  const other = await talk(DEV);
  await expect(other.getByRole('listitem').filter({ hasText: 'tax rounding' })).toContainText('corrected');
  await expect(other.getByRole('button', { name: /^Correct comment/ })).toHaveCount(0);
  await close(DEV.getByRole('dialog'));
  await navigate(QA, 'Comments');
  await QA.getByRole('button', { name: /^Comment on TC-/ }).click();
  const comment = QA.getByRole('dialog');
  await expect(comment.getByText(/^Revision \d+$/)).toBeVisible();
  await expect(await version(comment, /^v1 ·/)).toContainText('Please check the rounding.');
  await close(comment);
  await command(QL, 'Test cases', 'Case', 'Archive', async form => { if (await form.getByLabel('Notes', { exact: true }).count()) await notes('Replaced')(form); });
  await status(QA, 'Test cases', 'Case', 'Archived');
  await expect(await talk(QA)).toContainText('Please check the tax rounding.');
});

test('AUT-QG-18-001-V02 / AUT-QG-18-001-V03 / AUT-QG-18-002-V01 / AUT-QG-18-003-V01 / AUT-QG-18-004-V01 / AUT-QG-18-005-V01 / AUT-QG-18-005-V02 · the audit history records what happened, to readers who may see it, and nothing secret @p0', async ({ as }) => {
  test.setTimeout(180_000);
  const at = (role: string) => as('aud-read', role);
  const [auditor, tester, lead, engineer, admin, foreign] = [await at('AU'), await at('QA'), await at('QL'), await at('AE'), await at('OA'), await as('ntf-talk', 'AU')];
  const events = (page: Page) => page.getByRole('region', { name: 'Audit history' }).getByRole('row').filter({ has: page.getByRole('cell') });
  const filter = async (values: { target?: string; action?: string; person?: RegExp }) => {
    await navigate(auditor, 'Overview');
    await navigate(auditor, 'Audit history');
    if (values.target) await auditor.getByLabel('Search by record key', { exact: true }).fill(values.target);
    if (values.action) await auditor.getByLabel('Filter by action', { exact: true }).fill(values.action);
    if (values.person) await choose(auditor, 'Filter by person', values.person);
  };
  // A refused change leaves no event; a successful one leaves exactly one.
  const record = await openRecord(tester, 'Test cases', 'Case');
  const key = /TC-\d+/.exec(await record.innerText())![0];
  await record.getByRole('button', { name: 'Link requirement', exact: true }).click();
  const link = record.getByRole('form', { name: 'Link requirement' });
  await choose(link, 'Requirement', /· Req \(/);
  await link.locator('button.primary').click();
  await expect(link.getByRole('alert')).toHaveText('This case version is already linked to that requirement revision.');
  await close(record);
  await filter({ target: key, action: 'link' });
  await expect(events(auditor)).toHaveCount(1);
  await new Repository(lead, 'Gate policies').create({ Title: 'Stricter' });
  await command(lead, 'Gate policies', 'Stricter', 'Publish');
  const policy = await openRecord(lead, 'Gate policies', 'Stricter');
  const policyKey = /POL-\d+/.exec(await policy.innerText())![0];
  for (const action of ['Publish', 'Revise']) await expect(policy.getByRole('button', { name: action, exact: true })).toHaveCount(0);
  await close(policy);
  await filter({ target: policyKey, action: 'publish' });
  await expect(events(auditor)).toHaveCount(1);
  await expect(events(auditor)).toContainText(new RegExp('20\\d\\d.*QL fixture.*Publish.*' + policyKey, 's'));
  await filter({ target: policyKey });
  await expect(events(auditor)).toHaveCount(2);

  // Filters narrow together, and pages neither repeat nor skip a row.
  await filter({ target: 'MOD-', person: /^PM fixture/ });
  await expect(events(auditor)).toHaveCount(40);
  await filter({ target: 'MOD-', person: /^QL fixture/ });
  await expect(auditor.getByText('No matching events.')).toBeVisible();
  await auditor.getByRole('button', { name: /clear/i }).click();
  await expect(events(auditor)).toHaveCount(50);
  const first = await events(auditor).allInnerTexts();
  await auditor.getByRole('button', { name: /next/i }).click();
  await expect(events(auditor).first()).not.toHaveText(first[0]);
  const total = Number(/([\d,]+) events/.exec(await auditor.getByRole('region', { name: 'Audit history' }).innerText())![1]);
  await expect(events(auditor)).toHaveCount(total - 50);
  const later = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await auditor.getByLabel('From', { exact: true }).fill(later);
  await expect(auditor.getByText('No matching events.')).toBeVisible();
  await auditor.getByLabel('From', { exact: true }).fill(new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10));
  await expect(events(auditor)).toHaveCount(50);

  // Read only, and only for this project's readers.
  await expect(auditor.getByRole('region', { name: 'Audit history' }).getByRole('button', { name: /edit|delete|remove|correct/i })).toHaveCount(0);
  await expect(tester.locator('aside').getByRole('button', { name: 'Audit history', exact: true })).toHaveCount(0);
  for (const page of [tester, foreign]) {
    await page.goto(auditor.url());
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(policyKey)).toHaveCount(0);
    await expect(page.getByText('Recorded module 1', { exact: false })).toHaveCount(0);
  }

  // Secrets that were just issued appear nowhere.
  await tab(engineer, 'Automation runs', 'Access tokens');
  const form = engineer.getByRole('form', { name: 'Create access token' });
  await form.getByLabel('Token name', { exact: true }).fill('Audited token');
  await form.getByRole('button', { name: 'Create token' }).click();
  const token = await form.getByLabel('New access token', { exact: true }).inputValue();
  await filter({});
  await expect(events(auditor).filter({ hasText: 'Audited token' }).or(events(auditor).filter({ hasText: 'AE fixture' })).first()).toBeVisible();
  for (const details of await events(auditor).filter({ hasText: 'AE fixture' }).locator('summary').all()) await details.click();
  const { file } = await download(auditor, 'Export dates shown (CSV)');
  for (const text of [await auditor.content(), file.toString('utf8')]) {
    expect(text).not.toContain(token);
    expect(text).not.toMatch(/scrypt|\$argon2|\$2[aby]\$|passwordHash|tokenHash/);
  }

  // The file states its range. An unchanged copy is recognized and a changed one is not.
  await tab(auditor, 'Quality summary', 'Exports');
  await auditor.getByLabel('Data', { exact: true }).selectOption({ label: 'Audit history' });
  const today = new Date().toISOString().slice(0, 10);
  await auditor.getByLabel('From', { exact: true }).fill('2020-01-01');
  await auditor.getByLabel('To', { exact: true }).fill(today);
  const original = (await download(auditor, 'Download CSV')).file;
  const header = parse(original.toString('utf8'))[0];
  expect(header.slice(-3)).toEqual(['Range from', 'Range to', 'Generated']);
  expect(original.toString('utf8')).toContain(`"2020-01-01","${today}"`);
  const check = (buffer: Buffer) => auditor.getByLabel('Exported file', { exact: true }).setInputFiles({ name: 'audit.csv', mimeType: 'text/csv', buffer });
  await check(original);
  await expect(auditor.getByRole('tabpanel').getByRole('status')).toContainText('This file is unchanged since AU fixture exported it on');
  await check(Buffer.concat([original, Buffer.from(' ')]));
  await expect(auditor.getByRole('tabpanel').getByRole('status')).toContainText('No export from this project has this checksum.');

  // Somebody who has left stays named on what they did.
  await tab(admin, 'Members & projects', 'Members');
  await admin.getByRole('button', { name: 'Manage QA fixture', exact: true }).click();
  await admin.getByRole('dialog').getByRole('button', { name: /^Suspend/ }).click();
  await expect(admin.getByText('Membership suspended')).toBeVisible();
  await filter({ target: key, action: 'link' });
  await expect(events(auditor)).toHaveCount(1);
  await expect(events(auditor)).toContainText('QA fixture');
});
