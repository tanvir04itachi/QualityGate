import type { APIRequestContext, Page } from '@playwright/test';
import { details, expect, manage, tab, test } from '../../fixtures/people';
import { addBuild, addCycle, attempt, choose, close, command, decisions, fill, freeze, gate, notes, onSlot, openRecord, openRelease, openSlot, phase, release, reportDefect, save, step } from '../../fixtures/steps';
import { login, navigate } from '../../fixtures/workspace';
import { sheets } from '../../fixtures/xlsx';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const project = (page: Page) => new URL(page.url()).searchParams.get('project')!;
async function id(page: Page, view: string, title: string) {
  const dialog = await openRecord(page, view, title);
  const item = new URL(page.url()).searchParams.get('item')!;
  await close(dialog);
  return item;
}
async function token(page: Page, name: string) {
  await tab(page, 'Automation runs', 'Access tokens');
  const form = page.getByRole('form', { name: 'Create access token' });
  await form.getByLabel('Token name', { exact: true }).fill(name);
  await form.getByRole('button', { name: 'Create token' }).click();
  return form.getByLabel('New access token', { exact: true }).inputValue();
}
/** A build server has a token and no session. */
const send = async (server: APIRequestContext, kind: string, secret: string, key: string, data: object) =>
  (await server.post('/api/v1/integrations/' + kind, { headers: { authorization: 'Bearer ' + secret, 'idempotency-key': key }, data })).status();
/** A second release in development, open on the release screen. */
async function nextRelease(page: Page) {
  await release(page);
  await page.getByRole('button', { name: 'All releases', exact: true }).click();
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await fill({ Title: 'Next release', Version: '2.0' })(dialog);
  await save(dialog);
  await expect(dialog).toBeHidden();
  await openRelease(page, 'Next release');
  await step(page, 'Develop').or(step(page, 'Start development')).click();
  await dialog.locator('form button.primary').click();
  await expect(phase(page)).toHaveText('In Development');
}
const imports = async (page: Page) => {
  await navigate(page, 'My account');
  await tab(page, 'Automation runs', 'Import history');
  return page.getByRole('tabpanel').getByRole('listitem');
};

test('AUT-QG-03-006-V01 · a milestone needs a real date, and a refused one leaves nothing @p2', async ({ as }) => {
  const page = await as('aud-kinds', 'PM');
  await tab(page, 'Project modules', 'Milestones');
  const row = page.getByRole('row').filter({ hasText: 'Milestone' });
  for (const [title, date] of [['Milestone first', '2027-01-10'], ['Milestone second', '2027-01-12']]) {
    await page.getByRole('button', { name: 'Create record', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title', { exact: true }).fill(title);
    await save(dialog);
    await expect(dialog).toBeVisible(); // No date, no milestone.
    await dialog.getByLabel('Date', { exact: true }).fill(date);
    await save(dialog);
    await expect(dialog).toBeHidden();
  }
  await expect(row.filter({ hasText: /Milestone (first|second)/ })).toHaveCount(2);
});

test('AUT-QG-07-002-V03 / AUT-QG-11-002-V01 · one mapping counts once in a baseline, another category counts apart, and a new candidate starts without results @p0', async ({ as }) => {
  test.setTimeout(150_000);
  const [lead, manager, tester, developer] = [await as('run-twice', 'QL'), await as('run-twice', 'PM'), await as('run-twice', 'QA'), await as('run-twice', 'DEV')];
  await addCycle(lead, 'Second cycle', [{ title: 'Same mapping' }, { title: 'Smoke variant', category: 'Smoke' }]);
  await attempt(tester, 'Smoke variant', 'Passed', 'Quick check done.');
  await release(manager);
  const form = await freeze(manager, /RC1/, [/· Slot/, /· Same mapping/]);
  await expect(form.getByRole('alert')).toHaveText(/^These slots repeat a case already selected: SLOT-\d+\.$/);
  await form.getByRole('checkbox', { name: /· Same mapping/ }).uncheck();
  await form.getByRole('checkbox', { name: /· Smoke variant/ }).check();
  await form.getByRole('button', { name: 'Freeze baseline', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(gate(manager, 'QG-01')).toContainText('2 of 2');

  await addBuild(developer, 'RC2');
  await addCycle(lead, 'Next cycle', [{ title: 'Next slot' }], { build: /RC2/ });
  await nextRelease(manager);
  await expect(await freeze(manager, /RC2/, [/· Next slot/], [/· Req/])).toBeHidden();
  await expect(phase(manager)).toHaveText('Ready for QA');
  await expect(gate(manager, 'QG-01')).toContainText('0 of 1');
  await manager.getByRole('tab', { name: 'Baseline and scope' }).click();
  const scope = manager.getByRole('region', { name: 'Baseline scope' });
  await expect(scope.getByRole('row')).toHaveCount(2);
  await expect(scope).toContainText(/REQ-\d+ · v3/);
});

test('AUT-QG-11-007-V01 / AUT-QG-10-006-V01 / AUT-QG-16-004-V01 · build servers add one build and one deployment, and evidence packages keep each release apart @p0 @release', async ({ as, request }) => {
  test.setTimeout(180_000);
  const [manager, developer, engineer, lead, auditor, planner, tester] = [await as('rel-callback', 'RM'), await as('rel-callback', 'DEV'), await as('rel-callback', 'AE'), await as('rel-callback', 'QL'), await as('rel-callback', 'AU'), await as('rel-callback', 'PM'), await as('rel-callback', 'QA')];
  const [forBuilds, forDeployments] = [await token(developer, 'Build server'), await token(manager, 'Deploy server')];

  // A build arrives once. A repeat adds nothing, and other metadata or an unknown key is refused.
  const event = { title: 'Nightly 77', reference: 'ci-77', branch: 'main', commit: 'abcdef1' };
  expect(await send(request, 'builds', forBuilds, 'one', event)).toBeLessThan(300);
  expect(await send(request, 'builds', forBuilds, 'one', event)).toBeLessThan(300);
  expect(await send(request, 'builds', forBuilds, 'two', event)).toBeLessThan(300);
  expect(await send(request, 'builds', forBuilds, 'three', { ...event, commit: 'abcdef2' })).toBe(409);
  expect(await send(request, 'builds', 'qgt_' + '0'.repeat(64), 'four', { ...event, reference: 'ci-foreign' })).toBe(401);
  await navigate(engineer, 'Builds');
  await engineer.getByRole('textbox', { name: 'Search records' }).fill('Nightly 77');
  await expect(engineer.getByRole('main').getByRole('row').filter({ hasText: 'Nightly 77' })).toHaveCount(1);
  let lines = await imports(engineer);
  await expect(lines.filter({ hasText: 'already registered with different metadata' })).toHaveCount(1);
  await expect(lines.filter({ hasText: 'ci-foreign' })).toHaveCount(0);

  // Only the authorized candidate can be reported as deployed, and only once.
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized');
  const [releaseId, buildId, environmentId, other] = await Promise.all([['releases', 'Release'], ['builds', 'RC1'], ['environments', 'QA'], ['builds', 'Nightly 77']].map(async ([kind, title]) => {
    const list = await (await manager.request.get(`/api/v1/projects/${project(manager)}/records/${kind}?limit=100`)).json();
    return list.items.find((x: { title: string }) => x.title === title).id as string;
  }));
  const deployment = { releaseId, buildId, environmentId };
  expect(await send(request, 'deployments', forDeployments, 'wrong', { ...deployment, buildId: other })).toBe(409);
  await release(manager);
  await expect(phase(manager)).toHaveText('Authorized');
  expect(await send(request, 'deployments', forDeployments, 'right', deployment)).toBeLessThan(300);
  expect(await send(request, 'deployments', forDeployments, 'right', deployment)).toBeLessThan(300);
  expect(await send(request, 'deployments', forDeployments, 'again', deployment)).toBe(409);
  await release(manager);
  await expect(phase(manager)).toHaveText('Released');
  const recorded = await decisions(manager);
  await expect(recorded.filter({ hasText: 'Deployment recorded' })).toHaveCount(1);
  await expect(recorded.filter({ hasText: 'Release authorization' })).not.toContainText('Invalidated');
  lines = await imports(engineer);
  await expect(lines.filter({ hasText: 'does not match the authorized candidate' })).toHaveCount(1);

  // The next release is signed and then loses its sign-off to a new Critical defect.
  await nextRelease(planner);
  await expect(await freeze(planner, /RC1/, [/· Slot/], [/· Req/])).toBeHidden();
  const files = async (title: string) => {
    await openRelease(auditor, title);
    await auditor.getByRole('tab', { name: 'Files and discussion' }).click();
    const read = async (name: string) => (await auditor.request.get((await auditor.getByRole('link', { name, exact: true }).getAttribute('href'))!)).body();
    expect((await read('Evidence package (PDF)')).toString('latin1', 0, 5)).toBe('%PDF-');
    return sheets(await read('Evidence package (Excel)'));
  };
  const fact = (book: Record<string, string[][]>, name: string) => book.Release.find(row => row[0] === name)?.[1];
  const before = await files('Release');
  expect([fact(before, 'State'), fact(before, 'Version'), fact(before, 'Evaluation')]).toEqual(['Released', '1.0', 'Final (recorded at deployment)']);
  await openRelease(lead, 'Next release');
  for (const action of ['Start testing', 'Evaluate', 'Request QA review', 'QA sign-off']) {
    await step(lead, action).click();
    if (action === 'Evaluate') await expect(lead.getByText(/^Evaluated: /).first()).toBeVisible();
    else {
      const form = lead.getByRole('dialog', { name: action });
      if (action === 'QA sign-off') await notes('Checked.')(form);
      await form.locator('form button.primary').click();
      await expect(form).toBeHidden();
    }
  }
  await reportDefect(tester, { title: 'Late blocker', severity: 'Critical', priority: 'P0' });
  const next = await files('Next release');
  expect([fact(next, 'State'), fact(next, 'Version')]).toEqual(['Testing', '2.0']);
  expect(fact(next, 'Evaluation')).toMatch(/^(STALE|Not evaluated)/); // Never shown as current.
  expect(next.Decisions.slice(1).every(row => row[1] === 'Invalidated')).toBe(true);
  expect(next.Defects.flat()).toContain('Critical');
  // The released package is what it was, apart from the time of the download.
  const after = await files('Release');
  for (const book of [before, after]) book.Release = book.Release.filter(row => row[0] !== 'Generated');
  expect(after).toEqual(before);
  expect(before.Decisions.slice(1).map(row => row[1])).not.toContain('Invalidated');

  await release(manager);
  await manager.getByRole('button', { name: 'Compare releases' }).click();
  await choose(manager, 'First release', /· Release\b/);
  await choose(manager, 'Second release', /· Next release\b/);
  const table = manager.getByRole('region', { name: 'Release comparison' });
  await expect(table.getByRole('row').filter({ hasText: 'Status' })).toContainText(/Released.*Testing/s);
  await expect(table.getByRole('row').filter({ hasText: 'Readiness' })).toContainText(/Eligible.*Final result at deployment.*Blocked.*Live result/s);
  await expect(table.getByRole('row').filter({ hasText: 'PG-04' })).toContainText(/Passed.*Failed/s);
});

test('AUT-QG-01-014-V02 · automation, stakeholder, auditor, organization and platform people start on their own screen @p1 @roles', async ({ as, visitor }) => {
  const start = async (page: Page, view: string, hidden: string[]) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(view);
    for (const name of hidden) await expect(page.locator('aside').getByRole('button', { name, exact: true })).toHaveCount(0);
  };
  const work = ['Requirements', 'Test cases', 'Execution runner', 'Defect tracker', 'Releases', 'Overview'];
  await start(await as('scr-main', 'AE'), 'Automation runs', ['Members & projects', 'Platform operations', 'Audit history']);
  const guest = await as('scr-main', 'ST');
  await start(guest, 'Quality summary', ['Members & projects', 'Platform operations', 'Audit history', ...work.slice(0, 5)]);
  const auditor = await as('scr-main', 'AU');
  await start(auditor, 'Audit history', ['Members & projects', 'Platform operations']);
  for (const view of ['Requirements', 'Test cases', 'Builds']) {
    await navigate(auditor, view);
    await expect(auditor.getByRole('main').getByRole('row').nth(1)).toBeVisible();
    await expect(auditor.getByRole('button', { name: 'Create record', exact: true })).toHaveCount(0);
  }
  await start(await as('scr-main', 'OA'), 'Members & projects', ['Platform operations', ...work]);
  const platform = await visitor();
  await login(platform, 'PA');
  await start(platform, 'Platform operations', work);
});

test('AUT-QG-01-009-V02 / AUT-QG-01-009-V03 · a demo role reaches no administration, integration, payment or publication @p0', async ({ as, visitor }) => {
  test.setTimeout(120_000); // Five roles open every screen.
  const owner = await as('scr-empty', 'OA');
  const own = new URL(owner.url());
  const page = await visitor();
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore fictional demo' }).click();
  await page.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
  for (const role of ['QA', 'DEV', 'PM', 'QL', 'RM']) {
    const select = page.getByRole('combobox', { name: 'Demo role' });
    if (await select.inputValue() !== role) {
      await select.selectOption(role);
      await expect(select).toHaveValue(role);
    }
    for (const view of ['organization', 'platform']) {
      await page.goto('/?' + new URLSearchParams({ ...Object.fromEntries(own.searchParams), view }));
      await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Members & projects|Platform operations/ })).toHaveCount(0);
    }
    const views = (await page.locator('aside').getByRole('button').allInnerTexts()).map(text => text.trim());
    expect(views.length).toBeGreaterThan(5);
    for (const view of views) {
      await navigate(page, view);
      await expect(page.getByRole('main').getByRole('status')).toHaveCount(0);
      const text = (await page.locator('.content').innerText()).toLowerCase();
      expect([view, /credit card|payment method|billing|smtp|send e-?mail|webhook|fetch from url/.exec(text)?.[0]]).toEqual([view, undefined]);
    }
  }
  // Machine access and publication are refused even where the screen shows a form.
  await page.getByRole('combobox', { name: 'Demo role' }).selectOption('QL');
  await expect(page.getByRole('combobox', { name: 'Demo role' })).toHaveValue('QL');
  await navigate(page, 'Automation runs');
  await page.getByRole('tab', { name: 'Access tokens', exact: true }).click();
  const form = page.getByRole('form', { name: 'Create access token' });
  await form.getByLabel('Token name', { exact: true }).fill('Demo token');
  await form.getByRole('button', { name: 'Create token' }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.getByLabel('New access token', { exact: true })).toHaveCount(0);
  // Ordinary work still functions.
  await reportDefect(page, { title: 'Demo observation', severity: 'Minor', priority: 'P3' });
  await expect(page.getByRole('main')).toContainText('Demo observation');
});

test('AUT-QG-16-003-V03 · an export above the row limit is cut and says so in its name @p1', async ({ as }) => {
  const auditor = await as('rep-long', 'AU');
  await tab(auditor, 'Quality summary', 'Exports');
  await expect(auditor.getByRole('tabpanel')).toContainText('A list above the row limit is cut there');
  const file = async (set: string) => {
    await auditor.getByLabel('Data', { exact: true }).selectOption({ label: set });
    const waiting = auditor.waitForEvent('download');
    await auditor.getByRole('link', { name: 'Download CSV', exact: true }).click();
    const download = await waiting;
    const chunks: Buffer[] = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
    return { name: download.suggestedFilename(), rows: Buffer.concat(chunks).toString('utf8').trim().split('\r\n').length - 1 };
  };
  const cut = await file('Test cases');
  expect(cut.name).toMatch(/^cases-[\d-]{10}-first-120-rows\.csv$/);
  expect(cut.rows).toBe(120);
  const whole = await file('Requirements');
  expect(whole.name).toMatch(/^requirements-[\d-]{10}\.csv$/);
  expect(whole.rows).toBe(1);
});

test('AUT-QG-16-007-V01 / AUT-QG-16-007-V02 · while the service is down a public report shows a dated copy, never a live or withdrawn one @p1', async ({ as, visitor }) => {
  const [admin, lead] = [await as('rep-outage', 'OA'), await as('rep-outage', 'QL')];
  await tab(admin, 'Members & projects', 'Organization');
  await admin.getByRole('button', { name: 'Allow public reports' }).click();
  await expect(admin.getByText('Public reports allowed')).toBeVisible();
  await tab(lead, 'Quality summary', 'Public reports');
  const form = lead.getByRole('form', { name: 'Publish public report' });
  await choose(form, 'Released version', /· Release$/);
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Publish report' }).click();
  const link = await form.getByLabel('Public link', { exact: true }).inputValue();
  const down = (page: Page) => page.route('**/api/v1/public/**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"The service is temporarily unavailable. Please try again."}' }));
  const main = (page: Page) => page.locator('main.public');

  const returning = await visitor();
  await returning.goto(link);
  await expect(main(returning)).toContainText(/Release · version 1\.0/);
  await down(returning);
  await returning.reload();
  await expect(main(returning)).toContainText(/saved copy, published .*20\d\d.*not a live result/);
  await expect(main(returning)).toContainText(/Release · version 1\.0/);
  await returning.unrouteAll();
  await returning.getByRole('button', { name: 'Retry' }).click();
  await expect(main(returning)).not.toContainText('saved copy');
  await expect(main(returning)).toContainText(/Release · version 1\.0/);

  const first = await visitor();
  await down(first);
  await first.goto(link);
  await expect(first.getByRole('heading', { name: 'Service temporarily unavailable' })).toBeVisible();
  await expect(main(first)).not.toContainText(/withdrawn|Tests passed|Eligible/);
  await first.unrouteAll();
  await first.getByRole('button', { name: 'Retry' }).click();
  await expect(main(first)).toContainText('Tests passed');

  // Withdrawal also removes the copy a reader kept.
  await lead.getByRole('button', { name: 'Withdraw report' }).click();
  await expect(lead.getByText('Withdrawn', { exact: true })).toBeVisible();
  await returning.reload();
  await expect(returning.getByRole('heading', { name: 'Report unavailable' })).toBeVisible();
  await down(returning);
  await returning.reload();
  await expect(returning.getByRole('heading', { name: 'Service temporarily unavailable' })).toBeVisible();
  await expect(main(returning)).not.toContainText(/saved copy|version 1\.0/);
});

test('AUT-QG-02-009-V01 / AUT-QG-06-003-V01 / AUT-QG-04-002-V03 · records stay with their organization, their reviewers and their current members @p0 @scope', async ({ as }) => {
  test.setTimeout(150_000);
  const [author, second, developer, planner, guest, admin, tester, stranger] = [await as('rep-outage', 'QL'), await as('rep-outage', 'QL2'), await as('rep-outage', 'DEV'), await as('rep-outage', 'PM'), await as('rep-outage', 'ST'), await as('rep-outage', 'OA'), await as('rep-outage', 'QA2'), await as('ntf-talk', 'QA')];
  await new Repository(author, 'Test cases').create({ Title: 'TC-NEW private case', Steps: 'Open', 'Expected result': 'Opened' });
  await command(author, 'Test cases', 'TC-NEW private case', 'Submit');
  let dialog = await openRecord(author, 'Test cases', 'TC-NEW private case');
  await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  await close(dialog);
  await command(second, 'Test cases', 'TC-NEW private case', 'Approve', notes('Checked by a second lead.'));
  dialog = await openRecord(author, 'Test cases', 'TC-NEW private case');
  await expect(dialog.locator('.badge').first()).toHaveText('Approved');
  const approval = dialog.locator('details').filter({ has: author.locator('summary', { hasText: / · approve · /i }) });
  await approval.locator('summary').first().click();
  await expect(approval).toContainText('QL2 fixture');
  await expect(approval).toContainText('Checked by a second lead.');
  await close(dialog);

  await new Repository(planner, 'Requirements').create({ Title: 'Pending requirement', Acceptance: 'Waits for a lead' });
  const pending = await id(planner, 'Requirements', 'Pending requirement');
  for (const state of ['Draft', 'In Review']) {
    dialog = await openRecord(developer, 'Requirements', 'Pending requirement');
    await expect(dialog.locator('.badge').first()).toHaveText(state);
    for (const name of ['Approve', 'Reject', 'Submit', 'Revise']) await expect(dialog.getByRole('button', { name, exact: true })).toHaveCount(0);
    await close(dialog);
    const address = new URL(guest.url());
    address.searchParams.set('view', 'requirements');
    address.searchParams.set('item', pending);
    await guest.goto(address.href);
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Quality summary');
    await expect(guest.locator('body')).not.toContainText('Pending requirement');
    if (state === 'Draft') {
      dialog = await openRecord(planner, 'Requirements', 'Pending requirement');
      await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
      await close(dialog);
      await command(planner, 'Requirements', 'Pending requirement', 'Submit');
    }
  }
  dialog = await openRecord(planner, 'Requirements', 'Pending requirement');
  await expect(dialog.locator('summary').filter({ hasText: / · approve · /i })).toHaveCount(0);
  await close(dialog);

  // The other organization finds nothing by search, address or export.
  await openRecord(tester, 'Test cases', 'TC-NEW private case');
  const bookmark = tester.url();
  await navigate(stranger, 'Test cases');
  await stranger.getByRole('textbox', { name: 'Search records' }).fill('TC-NEW');
  await expect(stranger.getByText(/No matching records|nothing here yet/)).toBeVisible();
  const csv = await stranger.request.get(`/api/v1/projects/${project(stranger)}/exports/cases?format=csv`);
  expect(await csv.text()).not.toContain('private case');
  expect((await stranger.request.get(`/api/v1/projects/${project(tester)}/exports/cases?format=csv`)).status()).toBe(404);
  await stranger.goto(bookmark);
  await expect(stranger.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(stranger.locator('body')).not.toContainText('private case');

  // A suspended member loses the same address.
  const member = await manage(admin, 'QA2 fixture');
  await member.getByRole('button', { name: /^Suspend/ }).first().click();
  await expect(admin.getByRole('region', { name: 'Members' }).getByRole('row').filter({ hasText: 'QA2 fixture' })).toContainText('Suspended');
  await tester.goto(bookmark);
  await expect(tester.getByRole('button', { name: 'Sign out' }).or(tester.getByLabel('Email address')).first()).toBeVisible();
  await expect(tester.locator('body')).not.toContainText('private case');
});

test('AUT-QG-18-001-V01 · every kind of protected change leaves one event with its person, record and reason @p0', async ({ as }, info) => {
  test.setTimeout(120_000);
  await details(info.project.name + '/aud-kinds');
  const [auditor, tester, planner, developer] = [await as('aud-kinds', 'AU'), await as('aud-kinds', 'QA'), await as('aud-kinds', 'PM'), await as('aud-kinds', 'DEV')];
  await reportDefect(tester, { title: 'Audited defect' });
  await command(planner, 'Defect tracker', 'Audited defect', 'Triage');
  await openSlot(tester, 'Slot');
  await onSlot(tester, 'Retest');
  await attempt(tester, 'Slot', 'Passed', 'Observed again.');
  await addBuild(developer, 'RC2');
  await tab(tester, 'Quality summary', 'Exports');
  expect((await tester.request.get((await tester.getByRole('link', { name: 'Download CSV', exact: true }).getAttribute('href'))!)).ok()).toBe(true);
  const events = auditor.getByRole('region', { name: 'Audit history' }).getByRole('row');
  const search = async (target: string, action: string) => {
    await auditor.getByRole('textbox', { name: 'Search by record key' }).fill(target);
    await auditor.getByRole('textbox', { name: 'Filter by action' }).fill(action);
  };
  await navigate(auditor, 'Audit history');
  for (const [target, action, count, who] of [['BUG-', 'triage', 1, 'PM fixture'], ['BUG-', 'create', 1, 'QA fixture'], ['SLOT-', 'retest', 1, 'QA fixture'], ['SLOT-', 'record', 2, 'QA fixture'], ['TC-', 'approve', 1, 'QL fixture'], ['POL-', 'publish', 1, 'QL fixture'], ['REL-', 'baseline', 1, 'PM fixture'], ['executions', 'export', 1, 'QA fixture']] as const) {
    await search(target, action);
    const rows = events.filter({ hasText: who }).filter({ hasText: target });
    await expect(rows, target + action).toHaveCount(count);
    await expect(rows.first()).toContainText(/\d{1,2}:\d{2}/);
  }
  await expect(auditor.locator('body')).not.toContainText(/qgt_[0-9a-f]{8}|password/i);
});
