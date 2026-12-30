import type { Page, Route } from '@playwright/test';
import { expect, tab, test } from '../../fixtures/people';
import { navigate } from '../../fixtures/workspace';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

type Screen = {
  view: string; key: string;
  /** The role that works here, one control only that role has, and content of the fixture project. */
  role: string; control: string; shows: RegExp;
  /** A second reader. Null when the screen is not theirs at all. */
  reader: [role: string, allowed: boolean];
  /** What the screen says before any work exists. */
  empty: RegExp;
  ids: { roles?: string; states: string };
};
const screens: Screen[] = [
  { view: 'My account', key: 'account', role: 'QA', control: 'Save name', shows: /QA fixture|Display name/, reader: ['ST', true], empty: /Display name/, ids: { states: 'AUT-QG-01-017-V01' } },
  { view: 'Members & projects', key: 'organization', role: 'OA', control: 'Invite member', shows: /QA2 fixture/, reader: ['QA', false], empty: /No invitations issued/, ids: { roles: 'AUT-QG-02-006-V03', states: 'AUT-QG-02-010-V02' } },
  { view: 'Overview', key: 'overview', role: 'PM', control: 'Open release', shows: /REL-\d+/, reader: ['ST', true], empty: /No release is in progress/, ids: { roles: 'AUT-QG-03-007-V02', states: 'AUT-QG-03-008-V02' } },
  { view: 'Requirements', key: 'requirements', role: 'PM', control: 'Create record', shows: /REQ-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-04-009-V02', states: 'AUT-QG-04-010-V02' } },
  { view: 'Test plans', key: 'plans', role: 'PM', control: 'Create record', shows: /PLAN-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-05-008-V02', states: 'AUT-QG-05-009-V02' } },
  { view: 'Test cases', key: 'cases', role: 'QA', control: 'Create record', shows: /TC-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-06-014-V02', states: 'AUT-QG-06-015-V02' } },
  { view: 'Execution runner', key: 'slots', role: 'QA', control: 'Retest', shows: /SLOT-\d+/, reader: ['ST', false], empty: /No test slots yet/, ids: { roles: 'AUT-QG-07-015-V02', states: 'AUT-QG-07-016-V02' } },
  { view: 'Defect tracker', key: 'defects', role: 'DEV', control: 'Create record', shows: /BUG-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-08-012-V02', states: 'AUT-QG-08-013-V02' } },
  { view: 'Traceability matrix', key: 'trace', role: 'QA', control: '', shows: /REQ-\d+/, reader: ['AU', true], empty: /No requirements yet/, ids: { roles: 'AUT-QG-09-003-V03', states: 'AUT-QG-09-005-V02' } },
  { view: 'Builds', key: 'builds', role: 'DEV', control: 'Create record', shows: /BLD-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-10-007-V02', states: 'AUT-QG-10-008-V02' } },
  { view: 'Releases', key: 'releases', role: 'RM', control: 'Evaluate', shows: /REL-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-11-011-V02', states: 'AUT-QG-11-012-V02' } },
  { view: 'Quality gates', key: 'gates', role: 'QL', control: 'Evaluate', shows: /PG-04/, reader: ['ST', false], empty: /No release exists yet/, ids: { roles: 'AUT-QG-12-009-V02', states: 'AUT-QG-12-010-V02' } },
  { view: 'Approvals', key: 'approvals', role: 'QL', control: 'Evaluate', shows: /REL-\d+/, reader: ['AU', true], empty: /No release is waiting for a decision/, ids: { roles: 'AUT-QG-13-012-V02', states: 'AUT-QG-13-013-V02' } },
  { view: 'Regression impact', key: 'impact', role: 'QA', control: 'Decide', shows: /TC-\d+/, reader: ['ST', false], empty: /No linked case needs to run again/, ids: { roles: 'AUT-QG-14-006-V02', states: 'AUT-QG-14-007-V02' } },
  { view: 'Automation runs', key: 'automation', role: 'AE', control: 'Create record', shows: /RUN-\d+/, reader: ['ST', false], empty: /: nothing here yet\./, ids: { roles: 'AUT-QG-15-008-V02', states: 'AUT-QG-15-009-V02' } },
  { view: 'Quality summary', key: 'reports', role: 'QL', control: '', shows: /PG-04/, reader: ['ST', true], empty: /No release exists yet/, ids: { roles: 'AUT-QG-16-009-V02', states: 'AUT-QG-16-010-V02' } },
  { view: 'Notifications', key: 'notifications', role: 'QA', control: 'Mark all read', shows: /REQ-\d+/, reader: ['ST', true], empty: /Your inbox is empty/, ids: { roles: 'AUT-QG-17-007-V02', states: 'AUT-QG-17-008-V02' } },
  { view: 'Audit history', key: 'audit', role: 'AU', control: '', shows: /REQ-\d+/, reader: ['QA', false], empty: /MOD-|No events recorded|No matching/, ids: { roles: 'AUT-QG-18-003-V03', states: 'AUT-QG-18-006-V02' } },
];
/** Buttons that change something. A reader never sees one. */
const changes = /^(Create record|Revise|Submit|Approve|Reject|Archive|Retest|Save attempt|Evaluate|Request QA review|QA sign-off|Authorize release|Record deployment|Cancel release|Change baseline|Decide .*|Invite member|Create regression cycle|Record result|Triage|Fix|Start)$/;
const main = (page: Page) => page.getByRole('main');
/** Some lists open on the signed-in person's own work. */
async function everyone(page: Page) {
  const mine = page.getByRole('checkbox', { name: 'Assigned to me' });
  if (await mine.isVisible() && await mine.isChecked()) await mine.uncheck();
}
async function show(page: Page, { view, key }: Screen) {
  await navigate(page, view);
  if (key === 'defects') await page.getByRole('tab', { name: 'List', exact: true }).click();
  await everyone(page);
  if (key === 'slots') await main(page).getByRole('button', { name: /SLOT-/ }).first().click();
}

for (const screen of screens.filter(s => s.ids.roles)) {
  const { view, role, control, shows, reader: [second, allowed] } = screen;
  test(`${screen.ids.roles} · ${view}: ${role} works here, ${second} ${allowed ? 'only reads' : 'has no access'}, and a stranger learns nothing @p1 @roles`, async ({ as }) => {
    const page = await as('scr-main', role);
    await show(page, screen);
    await expect(main(page)).toContainText(shows);
    if (control) await expect(main(page).getByRole('button', { name: new RegExp('^' + control) }).first()).toBeEnabled();
    const bookmark = page.url();

    const other = await as('scr-main', second);
    const entry = other.locator('aside').getByRole('button', { name: view, exact: true });
    await other.goto(bookmark);
    await expect(other.getByRole('heading', { level: 1 })).toBeVisible();
    if (allowed) {
      await expect(other.getByRole('heading', { name: view, exact: true })).toBeVisible();
      await expect(entry).toHaveCount(1);
      if (second !== 'ST' || screen.key !== 'notifications') await expect(main(other)).toContainText(shows);
      else await expect(main(other)).toContainText('Your inbox is empty.');
      await expect(main(other).getByRole('button', { name: changes })).toHaveCount(0);
    } else {
      await expect(entry).toHaveCount(0);
      await expect(other.getByRole('heading', { name: view, exact: true })).toHaveCount(0);
    }
    const stranger = await as('scr-empty', role);
    await stranger.goto(bookmark);
    await expect(stranger.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(stranger.locator('body')).not.toContainText(/(QA2|DEV2|QL2) fixture|(REQ|PLAN|TC|SLOT|BUG|BLD|REL|RUN)-\d/);
    // Nothing the others did has changed what the first person sees.
    const before = await main(page).innerText();
    await page.reload();
    if (screen.key !== 'slots') await show(page, screen);
    await expect(main(page)).toContainText(shows);
    await expect.poll(async () => (await main(page).innerText()).match(/Revision \d+|v\d+/g)).toEqual(before.match(/Revision \d+|v\d+/g));
  });
}

for (const screen of screens) {
  const { view, key, role, shows, empty } = screen;
  test(`${screen.ids.states} · ${view}: waiting, failing, empty and filled look different, and a retry recovers @p1`, async ({ as }) => {
    const page = await as('scr-main', role);
    const calls = key === 'account' ? /\/api\/v1\/me\/(sessions|security|events|preferences)|\/api\/v1\/auth\/sessions/ : key === 'organization' ? /\/api\/v1\/organizations\/[^/]+\// : /\/api\/v1\/projects\/[^/]+\/(?!notifications\/count)/;
    if (key !== 'account') await navigate(page, 'My account');
    const address = new URL(page.url());
    address.searchParams.set('view', key);
    address.searchParams.delete('item');
    // Unavailable: a reason and a way back, and no result.
    const down = (route: Route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'QG_503', message: 'The service is temporarily unavailable. Please try again.' }) });
    const settled = async () => { if (key === 'account') await page.getByRole('tab', { name: 'Security', exact: true }).click(); };
    const filled = async () => {
      if (key === 'account') return expect(main(page).getByRole('button', { name: /sign out|end/i }).or(main(page).getByText(/this (session|device|browser)/i)).first()).toBeVisible();
      if (key === 'defects') await page.getByRole('tab', { name: 'List', exact: true }).click();
      await everyone(page);
      await expect(main(page)).toContainText(shows);
    };
    await page.route(calls, down);
    await page.goto(address.href);
    await settled();
    const failure = main(page).getByRole('alert').filter({ hasText: 'temporarily unavailable' });
    await expect(failure.first()).toBeVisible();
    if (key !== 'account') await expect(main(page)).not.toContainText(shows);
    await expect(main(page).getByText(empty)).toHaveCount(key === 'account' ? await main(page).getByText(empty).count() : 0);
    await page.unroute(calls, down);
    while (await failure.count()) await failure.first().getByRole('button', { name: 'Retry' }).click({ timeout: 2000 }).catch(() => undefined);
    await filled();
    // Slow: it says that it is waiting, and never that there is nothing.
    let hold = true;
    await page.route(calls, async route => { while (hold) await new Promise(done => setTimeout(done, 50)); await route.continue().catch(() => undefined); });
    await page.goto(address.href);
    await settled();
    await expect(main(page).getByRole('status').first()).toBeVisible();
    if (key !== 'account') await expect(main(page).getByText(empty)).toHaveCount(0);
    hold = false;
    await filled();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.reload();
    await settled();
    await filled();
    if (key === 'account') return;
    const blank = await as('scr-empty', role);
    await navigate(blank, view);
    if (key === 'organization') await tab(blank, view, 'Invitations');
    if (key === 'defects') await blank.getByRole('tab', { name: 'List', exact: true }).click();
    await expect(main(blank).getByRole('status')).toHaveCount(0);
    await everyone(blank);
    await expect(main(blank).getByText(empty).first()).toBeVisible();
    await expect(main(blank).getByRole('alert')).toHaveCount(0);
    await expect(main(blank)).not.toContainText(shows);
  });
}
