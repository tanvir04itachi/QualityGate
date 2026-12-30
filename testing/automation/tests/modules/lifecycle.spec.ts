import { expect, test, type Page } from '@playwright/test';
import { actor, fixture } from '../../fixtures/actors';
import { choose, command, decide, notes, phase, record } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** §6.4, read from the SRS rather than from the application's own action list. */
const steps = ['Start development', 'Freeze baseline', 'Change baseline', 'Start testing', 'Request QA review', 'QA sign-off', 'Return to testing', 'Authorize release', 'Record deployment', 'Start post-release review', 'Complete', 'Record rollback', 'Cancel release'];
const manage = ['Change baseline', 'Cancel release'];
const offered: Record<string, Record<string, string[]>> = {
  Testing: { QL: ['Request QA review'], RM: manage, PM: manage },
  'QA Review': { QL: ['QA sign-off', 'Return to testing'], RM: manage, PM: manage },
  'Release Review': { RM: ['Authorize release', 'Return to testing', ...manage], PM: manage },
  Authorized: { RM: ['Record deployment', ...manage], PM: manage },
  Released: { RM: ['Start post-release review', 'Record rollback'], PM: ['Start post-release review'] },
  'Post-release Review': { RM: ['Complete', 'Record rollback'], PM: ['Complete'] },
  Completed: { RM: ['Record rollback'] },
  'Rolled Back': {},
};
const waiting: Record<string, string> = {
  Testing: 'QA Lead: evaluate and request QA review', 'QA Review': 'QA Lead: sign off or reject',
  'Release Review': 'Release Manager: authorize or reject', Authorized: 'Release Manager: record deployment',
};

test('AUT-QG-11-010-V01 / AUT-QG-13-003-V01 / FR-11-04 / FR-13-07 / E2E-12 · each phase offers only its own steps, explains a refusal, and a release survives a rollback @p0 @release', async ({ browser, baseURL }, info) => {
  test.setTimeout(300_000);
  const pages: Record<string, Page> = {};
  try {
    for (const role of ['QL', 'RM', 'PM', 'DEV', 'QA']) {
      pages[role] = await (await browser.newContext({ baseURL })).newPage();
      await actor(pages[role], fixture(info, 'lifecycle'), role);
    }
    const { QL, RM, QA } = pages;
    async function everyone(state: string) {
      for (const [role, page] of Object.entries(pages)) {
        await navigate(page, 'Releases');
        await expect(phase(page)).toHaveText(state);
        const next = page.getByRole('region', { name: 'Next step' });
        if (waiting[state]) await expect(next).toContainText(waiting[state]);
        if (waiting[state] && ['DEV', 'QA'].includes(role)) await expect(next).toContainText('Your role has no action at this stage.');
        const shown = (await page.getByRole('main').getByRole('button').allInnerTexts()).map(t => t.trim()).filter(t => steps.includes(t));
        expect([state, role, shown.sort()]).toEqual([state, role, [...(offered[state][role] ?? [])].sort()]);
      }
    }
    const reasons = (page: Page) => page.locator('#blocked-reasons');
    const history = async (page: Page) => {
      await page.getByRole('tab', { name: 'Decisions' }).click();
      return page.getByRole('region', { name: 'Decision history' });
    };

    await everyone('Testing');
    await expect(button(QL, 'Request QA review')).toBeDisabled();
    await expect(reasons(QL)).toHaveText('Evaluate this baseline first.');
    await decide(QL, 'Evaluate');
    await decide(QL, 'Request QA review');
    await everyone('QA Review');
    await decide(QL, 'QA sign-off', notes('Checked the evidence.'));
    await everyone('Release Review');

    // A rejection returns the release, keeps the earlier decision and says why it no longer counts.
    await decide(RM, 'Return to testing', async dialog => {
      await dialog.getByRole('button', { name: 'Return to testing', exact: true }).click();
      await expect(dialog.getByLabel('Notes', { exact: true })).toBeFocused(); // No reason, no rejection.
      await notes('The release window moved.')(dialog);
    });
    await everyone('Testing');
    await expect(button(QL, 'Request QA review')).toBeDisabled();
    await expect(reasons(QL)).toContainText('Evaluate');
    const rejected = await history(RM);
    await expect(rejected.getByRole('row', { name: /^Rejected/ })).toContainText('The release window moved.');
    const withdrawn = rejected.getByRole('row').filter({ hasText: 'QA sign-off' });
    await expect(withdrawn).toContainText('Invalidated');
    await expect(withdrawn).toContainText('QL fixture');

    await decide(QL, 'Evaluate');
    await decide(QL, 'Request QA review');
    await decide(QL, 'QA sign-off', notes('Checked again.'));
    await decide(RM, 'Authorize release', notes('Approved.'));
    await everyone('Authorized');
    await decide(RM, 'Record deployment', notes('Fictional deployment.'));
    await everyone('Released');

    // E2E-12: a later defect, the review and a rollback add to the record without rewriting it.
    await new Repository(QA, 'Defect tracker').create({ Title: 'Found in production', Severity: 'Critical', Priority: 'P0', 'Candidate build': /RC1/, Notes: 'Reported after release.' });
    await decide(RM, 'Link production defect', async dialog => choose(dialog, 'Defect', /Found in production/));
    await expect(phase(RM)).toHaveText('Released');
    await decide(RM, 'Start post-release review', notes('One production defect.'));
    await everyone('Post-release Review');
    await decide(RM, 'Complete', notes('Rollback recommended.'));
    await everyone('Completed');
    await decide(RM, 'Record rollback', notes('Rolled back to the earlier build.'));
    await everyone('Rolled Back');
    await expect(RM.locator('.readiness')).toContainText('Eligible');
    await expect(RM.locator('.readiness')).toContainText('Final result, recorded at deployment.');
    const kept = await history(RM);
    await expect(kept.getByRole('row').filter({ hasText: 'Deployment recorded' })).toContainText('RM fixture');
    await expect(kept.getByRole('row').filter({ hasText: 'Release authorization' })).toHaveCount(1);
    // The version history keeps the review, the rollback reason and the linked defect's step.
    await RM.getByRole('tab', { name: 'History', exact: true }).click();
    const entries = RM.getByRole('main').locator('summary').filter({ hasText: /^v\d+ · / });
    await expect(entries.first()).toContainText(/rollback/i);
    for (const action of [/deploy/i, /review/i, /complete/i]) await expect(entries.filter({ hasText: action }).first()).toBeVisible();
    await entries.first().click();
    await expect(RM.getByRole('main')).toContainText('Rolled back to the earlier build.');
  } finally {
    await Promise.all(Object.values(pages).map(page => page.context().close()));
  }
});

test('AUT-QG-14-005-V01 / AUT-QG-14-002-V01 / E2E-08 · an approved requirement change needs a reviewed case, a new baseline and a retest @p0 @release', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000);
  const pages: Record<string, Page> = {};
  try {
    for (const role of ['PM', 'QL', 'QA']) {
      pages[role] = await (await browser.newContext({ baseURL })).newPage();
      await actor(pages[role], fixture(info, 'refresh'), role);
    }
    const { PM, QL, QA } = pages;
    await decide(QL, 'Evaluate');
    await expect(QL.locator('.readiness')).toContainText('Eligible');
    await command(PM, 'Requirements', 'Req', 'Revise', form => form.getByLabel('Acceptance', { exact: true }).fill('v2 adds the discount line.'));
    await command(PM, 'Requirements', 'Req', 'Submit');
    await command(QL, 'Requirements', 'Req', 'Approve', notes('Version 2 is testable.'));

    const gate = (key: string) => QL.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ has: QL.getByText(key, { exact: true }) });
    await navigate(QL, 'Releases');
    await expect(QL.locator('.readiness')).toContainText('Blocked');
    await expect(gate('PG-02').getByRole('cell').last()).toHaveText('Failed');
    await navigate(QL, 'Regression impact');
    await expect(QL.getByRole('region', { name: 'Suggested regression cases' })).toContainText(/revised to r\d+; case linked at r\d+/);

    await command(QL, 'Test cases', 'Case', 'Confirm after review', notes('The steps still cover version 2.'));
    // The confirmed case is a new version, so it needs its own run. The version 1 result stays with version 1.
    const dialog = QL.getByRole('dialog');
    await navigate(QL, 'Test cycles');
    await button(QL, 'Create record').click();
    await dialog.getByLabel('Title', { exact: true }).fill('Regression cycle');
    await choose(dialog, 'Test plan', /Plan/);
    await choose(dialog, 'Candidate build', /RC1/);
    await choose(dialog, 'Environment', /QA/);
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog).toBeHidden();
    await navigate(QL, 'Execution runner');
    await button(QL, 'Create record').click();
    await dialog.getByLabel('Title', { exact: true }).fill('Version 2 check');
    await choose(dialog, 'Test case', /Case/);
    await choose(dialog, 'Test cycle', /Regression cycle/);
    await choose(dialog, 'Assigned to', /QA fixture/);
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog).toBeHidden();
    await command(QL, 'Test cycles', 'Regression cycle', 'Start');
    await navigate(QA, 'Execution runner');
    await record(QA, /Version 2 check/, 'Passed', 'Version 2 observed.');
    await QA.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /Slot/ }).click();
    await expect(QA.locator('ol.attempts > li')).toHaveCount(1);
    await expect(QA.locator('ol.attempts > li')).toContainText('Passed');

    await navigate(PM, 'Releases');
    await button(PM, 'Change baseline').click();
    const form = PM.getByRole('form', { name: 'Freeze baseline' });
    await choose(form, 'Candidate build', /RC1/);
    await choose(form, 'Environment', /QA/);
    await choose(form, 'Gate policy', /Policy/);
    const ticked = form.getByRole('checkbox', { checked: true });
    for (let left = await ticked.count(); left; left = await ticked.count()) await ticked.first().uncheck();
    await form.getByRole('checkbox', { name: /REQ-.*Req/ }).check();
    await form.getByRole('checkbox', { name: /Version 2 check/ }).check();
    await form.getByRole('button', { name: 'Freeze baseline' }).click();
    await expect(form).toBeHidden();
    await decide(QL, 'Start testing');
    await decide(QL, 'Evaluate');
    await expect(QL.locator('.readiness')).toContainText('Eligible');
    await QL.getByRole('tab', { name: 'Baseline and scope' }).click();
    await expect(QL.getByRole('region', { name: 'Baseline scope' })).toContainText(/REQ-\d+ · v[4-9]/);
    const baselines = QL.getByRole('heading', { name: 'Baselines', exact: true }).locator('..').getByRole('listitem');
    await expect(baselines).toHaveCount(2);
    await expect(baselines.last()).toContainText('Historical');
    await navigate(QL, 'Traceability matrix');
    await choose(QL, 'Scope', /· Release.*baseline/);
    const traced = QL.getByRole('main').getByRole('row').filter({ hasText: /REQ-/ });
    await expect(traced).toHaveCount(1);
    await expect(traced).toContainText(/SLOT-\d+ Passed.*Passed/);
  } finally {
    await Promise.all(Object.values(pages).map(page => page.context().close()));
  }
});

test('AUT-QG-02-009-V01 / AUT-QG-16-002-V01 / E2E-07 / FR-02-04 · switching organization, going back and losing access never mix two tenants @p0 @scope', async ({ page, browser, baseURL }, info) => {
  await actor(page, fixture(info, 'switcher'), 'QA');
  const main = page.getByRole('main');
  await choose(page, 'Organization', /First organization/);
  await new Repository(page, 'Requirements').open('Req');
  const first = page.url();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await choose(page, 'Organization', /Second organization/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await navigate(page, 'Requirements');
  await expect(page.getByRole('button', { name: 'Second Req', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Req', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search records' }).fill('Req');
  await expect(main.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row')).toHaveCount(2);

  // Report filters belong to one project as well.
  await navigate(page, 'Quality summary');
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await choose(page, 'Filter by release', /Second Release/);
  await page.getByLabel('From', { exact: true }).fill('2099-01-01');
  await expect(page.getByText('No test slots in this scope yet.')).toBeVisible();
  await choose(page, 'Organization', /First organization/);
  await navigate(page, 'Quality summary');
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('');
  const releases = page.getByRole('combobox', { name: 'Filter by release', exact: true });
  await expect(releases).toHaveValue('');
  await expect(releases.getByRole('option', { name: /Second/ })).toHaveCount(0);
  await expect(page.locator('.metrics > div').filter({ hasText: 'Execution completion' })).toContainText('1 of 1');
  await choose(page, 'Organization', /Second organization/);
  await navigate(page, 'Requirements');

  await page.goto(first);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Req', exact: true })).toBeVisible();
  await expect(main).not.toContainText('Second Req');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Second Req', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Req', exact: true })).toHaveCount(0);

  // The second organization's administrator ends the membership while its records are on screen.
  const admin = await browser.newPage({ baseURL });
  try {
    await actor(admin, fixture(info, 'switcher'), 'PM');
    await choose(admin, 'Organization', /Second organization/);
    await navigate(admin, 'Members & projects');
    admin.on('dialog', dialog => dialog.accept());
    await admin.getByRole('button', { name: 'Manage Shared tester', exact: true }).click();
    await admin.getByRole('button', { name: 'Suspend membership', exact: true }).click();
    await expect(admin.getByRole('button', { name: 'Restore membership' })).toBeVisible();
  } finally {
    await admin.context().close();
  }
  await page.reload();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await actor(page, fixture(info, 'switcher'), 'QA');
  await expect(page.locator('.orgName')).toHaveText('First organization');
  await expect(page.getByRole('combobox', { name: 'Organization' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Second');
});
