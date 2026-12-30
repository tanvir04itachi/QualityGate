import { expect, test, type Page } from '@playwright/test';
import { actor, fixture } from '../../fixtures/actors';
import { Repository } from '../../pages/records';
import { navigate } from '../../fixtures/workspace';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const phase = (page: Page) => page.getByRole('list', { name: 'Release phase' }).locator('[aria-current="step"]');
const gate = (page: Page, key: string) => page.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ has: page.getByText(key, { exact: true }) });

async function confirm(page: Page, name: string, notes?: string) {
  await button(page, name).click();
  const dialog = page.getByRole('dialog', { name });
  if (notes) await dialog.getByLabel('Notes', { exact: true }).fill(notes);
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('AUT-QG-12-002-V01 · each protected failure blocks independently @smoke @p0 @release', async ({ browser, baseURL }) => {
  for (const failed of ['all-pass', 'PG-01', 'PG-02', 'PG-03', 'PG-04']) {
    const page = await browser.newPage({ baseURL });
    try {
      await actor(page, 'gates/' + failed, 'QL');
      await expect(page.getByRole('heading', { name: 'Quality gates', exact: true })).toBeVisible();
      await expect(page.locator('.readiness')).toContainText(failed === 'all-pass' ? 'Eligible' : 'Blocked');
      for (const key of ['PG-01', 'PG-02', 'PG-03', 'PG-04']) {
        await expect(gate(page, key).getByRole('cell', { name: key === failed ? 'Failed' : 'Passed', exact: true })).toBeVisible();
      }
      if (failed !== 'all-pass') {
        await expect(page.getByRole('heading', { name: 'What blocks this release' })).toBeVisible();
        await expect(button(page, 'Request QA review')).toBeDisabled();
      } else {
        await expect(page.getByRole('heading', { name: 'What blocks this release' })).toHaveCount(0);
      }
    } finally {
      await page.context().close();
    }
  }
});

test('AUT-QG-12-002-V03 · empty evidence displays Unknown and blocks review @p0 @release', async ({ page }) => {
  await actor(page, 'gates/empty', 'QL');
  for (const key of ['QG-01', 'QG-02']) {
    await expect(gate(page, key)).toContainText('No evidence');
    await expect(gate(page, key)).toContainText('Unknown');
  }
  await expect(page.locator('.readiness')).toContainText('Blocked');
  await expect(button(page, 'Request QA review')).toBeDisabled();
  await expect(button(page, 'QA sign-off')).toHaveCount(0);
});

test('AUT-QG-12-003-V03 · high-priority gate passes at one and two, fails at three @p0 @release', async ({ browser, baseURL }) => {
  for (const [count, outcome] of [[1, 'Passed'], [2, 'Passed'], [3, 'Failed']] as const) {
    const page = await browser.newPage({ baseURL });
    try {
      await actor(page, 'gates/high-' + count, 'QL');
      const high = gate(page, 'QG-03');
      await expect(high.getByRole('cell').nth(1)).toHaveText(String(count));
      await expect(high.getByRole('cell').nth(2)).toHaveText('At most 2');
      await expect(high.getByRole('cell').last()).toHaveText(outcome);
      await expect(gate(page, 'PG-04').getByRole('cell').last()).toHaveText('Passed');
      await expect(page.locator('.readiness')).toContainText(count > 2 ? 'Blocked' : 'Eligible');
    } finally {
      await page.context().close();
    }
  }
});

test('AUT-QG-13-001-V02 · entering QA Review creates no approval @smoke @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'eligible'), 'QL');
  await navigate(page, 'Approvals');
  await button(page, 'Evaluate').click();
  await expect(button(page, 'Request QA review')).toBeEnabled();
  await confirm(page, 'Request QA review');
  const queue = page.getByRole('region', { name: 'Waiting for a decision' });
  await expect(queue.getByRole('cell', { name: 'QA Review', exact: true })).toBeVisible();
  await expect(button(page, 'QA sign-off')).toBeEnabled();
  await expect(button(page, 'Authorize release')).toHaveCount(0);
  await expect(page.getByText('No decisions recorded yet.', { exact: true })).toBeVisible();
});

test('AUT-QG-13-002-V02 · a distinct Release Manager must authorize @smoke @p0 @release', async ({ page, browser, baseURL }, info) => {
  await actor(page, fixture(info, 'separation'), 'QL');
  await navigate(page, 'Approvals');
  await confirm(page, 'QA sign-off', 'Checked the exact release evidence.');
  await expect(button(page, 'Authorize release')).toBeDisabled();
  await expect(page.getByText('You gave the QA sign-off, so someone else must do this.')).toBeVisible();
  const rm = await browser.newPage({ baseURL });
  try {
    await actor(rm, fixture(info, 'separation'), 'RM');
    await navigate(rm, 'Approvals');
    await confirm(rm, 'Authorize release');
    await navigate(rm, 'Releases');
    await expect(phase(rm)).toHaveText('Authorized');
    await expect(button(rm, 'Record deployment')).toBeEnabled();
    await expect(rm.getByText('Deployment recorded', { exact: true })).toHaveCount(0);
    await rm.getByRole('tab', { name: 'Decisions' }).click();
    const history = rm.getByRole('region', { name: 'Decision history' });
    await expect(history.getByRole('row').filter({ hasText: 'QA sign-off' })).toContainText('QL fixture');
    await expect(history.getByRole('row').filter({ hasText: 'Release authorization' })).toContainText('RM fixture');
  } finally {
    await rm.context().close();
  }
});

test('AUT-QG-13-001-V04 · QA rejection requires a reason @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'reject'), 'QL');
  await navigate(page, 'Approvals');
  await button(page, 'Return to testing').click();
  const dialog = page.getByRole('dialog', { name: 'Return to testing' });
  const notes = dialog.getByLabel('Notes', { exact: true });
  await dialog.getByRole('button', { name: 'Return to testing' }).click();
  await expect(notes).toBeFocused();
  await expect(dialog).toBeVisible();
  await notes.fill('The checkout evidence needs clarification.');
  await dialog.getByRole('button', { name: 'Return to testing' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Waiting for a decision' }).getByRole('cell', { name: 'Testing', exact: true })).toBeVisible();
  const history = page.getByRole('region', { name: 'Decision history' });
  await expect(history).toContainText('The checkout evidence needs clarification.');
  await expect(button(page, 'QA sign-off')).toHaveCount(0);
});

test('AUT-QG-13-003-V02 · authorized remains separate from deployment @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'deployment'), 'RM');
  await navigate(page, 'Approvals');
  await confirm(page, 'Authorize release');
  await navigate(page, 'Releases');
  await expect(phase(page)).toHaveText('Authorized');
  await page.reload();
  await expect(phase(page)).toHaveText('Authorized');
  await expect(page.getByText('Deployment recorded', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Gate evidence' }).getByRole('row').filter({ hasText: 'PG-04' })).toContainText('Passed');
  await confirm(page, 'Record deployment', 'Confirmed the fictional deployment.');
  await expect(phase(page)).toHaveText('Released');
  await expect(page.locator('.readiness')).toContainText('Final result, recorded at deployment.');
});

test('AUT-QG-11-002-V02 · unavailable candidate cannot be frozen @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'invalid'), 'RM');
  await navigate(page, 'Releases');
  const select = page.getByRole('combobox', { name: 'Release', exact: true });
  const option = select.getByRole('option', { name: /Invalid baseline/ });
  await select.selectOption(await option.getAttribute('value') ?? '');
  await expect(phase(page)).toHaveText('In Development');
  await button(page, 'Freeze baseline').click();
  const form = page.getByRole('form', { name: 'Freeze baseline' });
  await expect(form.getByRole('option', { name: /RC1/, includeHidden: true })).toHaveCount(1);
  await expect(form.getByRole('option', { name: /Undeployed RC2/, includeHidden: true })).toHaveCount(0);
  await expect(form.getByRole('combobox', { name: 'Environment' })).toHaveValue('');
  await form.getByRole('button', { name: 'Freeze baseline' }).click();
  await expect(form).toBeVisible();
  await expect(phase(page)).toHaveText('In Development');
});

async function chooseRelease(page: Page, name: string) {
  const picker = page.getByRole('combobox', { name: 'Release', exact: true });
  const option = picker.getByRole('option', { name: new RegExp(name) });
  await picker.selectOption((await option.getAttribute('value')) ?? '');
}

test('AUT-QG-11-002-V01 · freeze exact approved scope and candidate @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'freeze'), 'RM');
  await navigate(page, 'Releases');
  await chooseRelease(page, 'Baseline draft');
  await button(page, 'Freeze baseline').click();
  const form = page.getByRole('form', { name: 'Freeze baseline' });
  await form.getByRole('combobox', { name: 'Candidate build' }).selectOption({ label: 'BLD-0002 · RC1' });
  await form.getByRole('combobox', { name: 'Environment' }).selectOption({ label: 'ENV-0001 · QA' });
  await form.getByRole('combobox', { name: 'Gate policy' }).selectOption({ label: 'POL-0003 · Policy' });
  await form.getByRole('checkbox', { name: /REQ-.*Req/ }).check();
  await form.getByRole('checkbox', { name: /SLOT-.*Slot/ }).check();
  await form.getByRole('button', { name: 'Freeze baseline' }).click();
  await expect(form).toBeHidden();
  await expect(phase(page)).toHaveText('Ready for QA');
  await expect(page.getByText('Live result. No current evaluation is recorded.')).toBeVisible();
  await page.getByRole('tab', { name: 'Baseline and scope' }).click();
  const scope = page.getByRole('region', { name: 'Baseline scope' });
  await expect(scope.getByRole('row')).toHaveCount(2);
  await expect(scope).toContainText(/REQ-\d+ · v3/);
  await expect(scope).toContainText(/SLOT-\d+/);
});

test('AUT-QG-11-003-V02 · disallowed phase jumps remain unavailable @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'draft'), 'RM');
  await navigate(page, 'Releases');
  for (const [title, state] of [['Future draft', 'Draft'], ['Release .Testing', 'Testing'], ['Cancelled draft', 'Cancelled']]) {
    await chooseRelease(page, title);
    if (state === 'Cancelled') await expect(page.getByText('This release was cancelled. Its records stay readable.')).toBeVisible();
    else await expect(phase(page)).toHaveText(state);
    await expect(button(page, 'Authorize release')).toHaveCount(0);
    await expect(button(page, 'Record deployment')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Decisions' }).click();
    await expect(page.getByRole('region', { name: 'Decision history' }).getByRole('row').filter({ hasText: /Release authorization|Deployment recorded/ })).toHaveCount(0);
  }
});

test('AUT-QG-17-002-V01 · single and all read across inbox pages @smoke @p0', async ({ page }, info) => {
  await actor(page, fixture(info, 'notices'), 'QA');
  await navigate(page, 'Notifications');
  const unread = page.getByRole('button', { name: /Inbox, \d+ unread/ });
  await expect(unread).toHaveAccessibleName('Inbox, 52 unread');
  await button(page, 'Mark read: Workbook notice 52').click();
  await expect(unread).toHaveAccessibleName('Inbox, 51 unread');
  await expect(button(page, 'Mark read: Workbook notice 52')).toHaveCount(0);
  await button(page, 'Next page').click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await button(page, 'Mark all read').click();
  await expect(unread).toHaveAccessibleName('Inbox, 0 unread');
  await page.reload();
  await expect(unread).toHaveAccessibleName('Inbox, 0 unread');
  await page.getByRole('checkbox', { name: 'Unread only' }).check();
  await expect(page.getByText('Nothing unread.', { exact: true })).toBeVisible();
});

test('AUT-QG-13-004-V04 · removing the QA approver invalidates authorization @p0 @release', async ({ page, browser, baseURL }, info) => {
  await actor(page, fixture(info, 'revoked'), 'RM');
  await navigate(page, 'Releases');
  await expect(phase(page)).toHaveText('Authorized');
  const admin = await browser.newPage({ baseURL });
  try {
    await actor(admin, fixture(info, 'revoked'), 'PM');
    await navigate(admin, 'Members & projects');
    await admin.getByRole('tab', { name: 'Project roles' }).click();
    admin.once('dialog', dialog => dialog.accept());
    await button(admin, 'Remove QA Lead from QL fixture').click();
    await expect(button(admin, 'Remove QA Lead from QL fixture')).toHaveCount(0);
    await page.reload();
    await expect(phase(page)).toHaveText('Testing');
    await expect(button(page, 'Record deployment')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Decisions' }).click();
    const history = page.getByRole('region', { name: 'Decision history' });
    for (const type of ['QA sign-off', 'Release authorization']) {
      await expect(history.getByRole('row').filter({ hasText: type })).toContainText('Invalidated');
    }
    await expect(history).toContainText('QL fixture');
  } finally {
    await admin.context().close();
  }
});

test('AUT-QG-07-003-V01 · each terminal outcome retains its attempt evidence @smoke @p0', async ({ page }, info) => {
  await actor(page, fixture(info, 'results'), 'QA');
  for (const outcome of ['Passed', 'Failed', 'Blocked', 'Skipped']) {
    const row = page.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: new RegExp('Scenario for ' + outcome) });
    await expect(row).toContainText('Not Run');
    await row.click();
    const form = page.getByRole('form', { name: 'Record attempt' });
    await form.getByRole('radio', { name: outcome, exact: true }).check();
    await form.getByLabel('Actual result').fill('Workbook observation for ' + outcome);
    await form.getByRole('button', { name: 'Save attempt' }).click();
    await expect(row.locator('.badge')).toHaveText(outcome);
    const history = page.locator('ol.attempts > li');
    await expect(history).toHaveCount(1);
    await expect(history.first()).toContainText('Workbook observation for ' + outcome);
    await expect(history.first()).toContainText('QA fixture');
    await expect(history.first()).toContainText(/\d{1,2}:\d{2}/);
    await expect(page.locator('.slotHead dd').filter({ hasText: 'BLD-0002 · RC1' })).toBeVisible();
    await expect(page.locator('.slotHead dd').filter({ hasText: 'ENV-0001 · QA' })).toBeVisible();
  }
});

test('AUT-QG-09-001-V01 · trace matrix retains exact evidence and distinguishes uncovered scope @smoke @p0', async ({ page }, info) => {
  await actor(page, fixture(info, 'trace'), 'QA');
  await navigate(page, 'Traceability matrix');
  const matrix = page.getByRole('region', { name: 'Traceability matrix', exact: true });
  const row = matrix.getByRole('row').filter({ hasText: 'REQ-0004' });
  for (const fragment of ['REQ-0004 · v3', 'TC-0005 v3', 'SLOT-0008', 'BUG-', 'Passed']) await expect(row).toContainText(fragment);
  await expect(matrix.getByRole('row').filter({ hasText: 'Uncovered requirement' })).toContainText('Uncovered');
  const scope = page.getByRole('combobox', { name: 'Scope', exact: true });
  const baseline = scope.getByRole('option', { name: /Release baseline/ });
  await scope.selectOption((await baseline.getAttribute('value')) ?? '');
  await expect(matrix.getByRole('row')).toHaveCount(2);
  await expect(row).toContainText('REQ-0004 · v3');
  await expect(row).toContainText('TC-0005 v3');
});

test('AUT-QG-14-001-V01 · an approved requirement revision suggests only its linked case @smoke @p0', async ({ page, browser, baseURL }, info) => {
  await actor(page, fixture(info, 'regression'), 'PM');
  const requirements = new Repository(page, 'Requirements');
  await requirements.open('Req');
  await requirements.dialog.getByRole('button', { name: 'Revise', exact: true }).click();
  await requirements.dialog.getByLabel('Acceptance', { exact: true }).fill('The updated requirement needs a second check.');
  await requirements.dialog.getByRole('button', { name: 'Revise', exact: true }).click();
  await expect(requirements.dialog).toBeHidden();
  await requirements.open('Req');
  await requirements.act('Submit');
  const ql = await browser.newPage({ baseURL });
  try {
    await actor(ql, fixture(info, 'regression'), 'QL');
    const review = new Repository(ql, 'Requirements');
    await review.open('Req');
    await review.act('Approve', 'Approved changed acceptance');
    await navigate(ql, 'Regression impact');
    const table = ql.getByRole('region', { name: 'Suggested regression cases' });
    const linked = table.getByRole('row').filter({ hasText: 'TC-0005' });
    await expect(linked).toContainText(/REQ-0004 revised to r\d+; case linked at r3/);
    await expect(table.getByText('Unrelated case', { exact: true })).toHaveCount(0);
  } finally {
    await ql.context().close();
  }
});

test('AUT-QG-16-001-V01 · release denominators agree across reports and evaluation @smoke @p0', async ({ page }) => {
  await actor(page, 'gates/mixed', 'QL');
  await expect(gate(page, 'QG-01')).toContainText('99 of 100', { timeout: 15_000 }); // The first load reads 100 slots.
  await expect(gate(page, 'QG-02')).toContainText('94 of 98');
  await navigate(page, 'Quality summary');
  const metric = (label: string) => page.locator('.metrics > div').filter({ has: page.getByText(label, { exact: true }) });
  for (const [name, denominator] of [['Execution completion', '99 of 100'], ['Pass rate', '94 of 98']]) {
    await expect(metric(name)).toContainText(denominator);
  }
  await page.getByRole('tab', { name: 'Dashboard' }).click();
  const picker = page.getByRole('combobox', { name: 'Filter by release' });
  const release = picker.getByRole('option', { name: /^REL-/ });
  await picker.selectOption((await release.getAttribute('value')) ?? '');
  await expect(metric('Execution completion')).toContainText('99 of 100');
  await expect(metric('Pass rate')).toContainText('94 of 98');
  await expect(metric('Unresolved defects').locator('strong')).toHaveText('0');
  await navigate(page, 'Defect tracker');
  await page.getByRole('tab', { name: 'List', exact: true }).click();
  await expect(page.getByText('Defect tracker: nothing here yet.')).toBeVisible();
  await navigate(page, 'Execution runner');
  const mine = page.getByRole('checkbox', { name: 'Assigned to me' });
  if (await mine.isChecked()) await mine.uncheck();
  await expect(page.getByRole('main')).toContainText('100 slots');
  await navigate(page, 'Traceability matrix');
  const scope = page.getByRole('combobox', { name: 'Scope', exact: true });
  const baseline = scope.getByRole('option', { name: /REL-.*baseline/ });
  await scope.selectOption((await baseline.getAttribute('value')) ?? '');
  await expect(metric('Design coverage')).toContainText('1 of 1');
});

test('AUT-QG-18-001-V01 · auditor sees scoped release decisions and approval events @smoke @p0', async ({ page }, info) => {
  await actor(page, fixture(info, 'audit'), 'AU');
  await expect(page.getByRole('heading', { name: 'Audit history', exact: true })).toBeVisible();
  const filter = page.getByRole('textbox', { name: 'Search by record key' });
  const history = page.getByRole('region', { name: 'Audit history' });
  const action = (text: string) => history.getByRole('row').filter({ has: page.getByRole('cell', { name: text, exact: true }) });
  await filter.fill('REL-0009');
  for (const [event, name] of [['QA sign-off', 'QL fixture'], ['Authorize release', 'RM fixture'], ['Record deployment', 'RM fixture']]) {
    const row = action(event);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(name);
    await expect(row).toContainText('REL-0009');
    await expect(row).toContainText(/\d{1,2}:\d{2}/);
  }
  await expect(action('Record deployment')).toContainText('Fictional deployment verified');
  await filter.fill('REQ-0004');
  await expect(action('Approve')).toHaveCount(1);
  await expect(action('Approve')).toContainText('QL fixture');
  await expect(action('Approve')).toContainText('Reviewed');
});

test('AUT-QG-13-001-V03 · sign-off records the actor, candidate and evidence before authorization @p0 @release', async ({ page }, info) => {
  await actor(page, fixture(info, 'signoff'), 'QL');
  await navigate(page, 'Approvals');
  await button(page, 'QA sign-off').click();
  const form = page.getByRole('dialog', { name: 'QA sign-off' });
  await expect(form).toContainText('BLD-0002 · RC1');
  await expect(form).toContainText('ENV-0001 · QA');
  await form.getByLabel('Notes', { exact: true }).fill('I reviewed the candidate, policy and release evidence.');
  await form.getByRole('button', { name: 'QA sign-off', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('region', { name: 'Waiting for a decision' }).getByRole('cell', { name: 'Release Review', exact: true })).toBeVisible();
  const history = page.getByRole('region', { name: 'Decision history' });
  const signed = history.getByRole('row').filter({ hasText: 'QA sign-off' });
  for (const text of ['QL fixture', 'Baseline 1', 'Readiness revision 1', 'policy v2', 'I reviewed the candidate, policy and release evidence.']) {
    await expect(signed).toContainText(text);
  }
  await expect(signed).toContainText(/\d{1,2}:\d{2}/);
  await expect(history.getByRole('row').filter({ hasText: 'Release authorization' })).toHaveCount(0);
});

test('AUT-QG-13-004-V05 · restored deployment availability never restores an old approval @p0 @release', async ({ page, browser, baseURL }, info) => {
  const name = fixture(info, 'availability');
  await actor(page, name, 'RM');
  await navigate(page, 'Releases');
  await expect(phase(page)).toHaveText('Authorized');
  const dev = await browser.newPage({ baseURL });
  try {
    await actor(dev, name, 'DEV');
    const builds = new Repository(dev, 'Builds');
    await builds.open('RC1');
    await builds.dialog.getByRole('button', { name: 'Mark unavailable', exact: true }).click();
    await builds.dialog.getByLabel('Environment', { exact: true }).selectOption({ label: 'ENV-0001 · QA (Active)' });
    await builds.dialog.getByLabel('Notes', { exact: true }).fill('Environment lost availability.');
    await builds.dialog.getByRole('button', { name: 'Mark unavailable', exact: true }).click();
    await expect(builds.dialog).toBeHidden();
    await page.reload();
    await expect(phase(page)).toHaveText('Testing');
    await expect(gate(page, 'PG-01').getByRole('cell').last()).toHaveText('Failed');
    await expect(button(page, 'Record deployment')).toHaveCount(0);
    await builds.open('RC1');
    await builds.dialog.getByRole('button', { name: 'Record deployment', exact: true }).click();
    await builds.dialog.getByLabel('Environment', { exact: true }).selectOption({ label: 'ENV-0001 · QA (Active)' });
    await builds.dialog.getByRole('button', { name: 'Record deployment', exact: true }).click();
    await expect(builds.dialog).toBeHidden();
    await page.reload();
    await expect(gate(page, 'PG-01').getByRole('cell').last()).toHaveText('Passed');
    await expect(phase(page)).toHaveText('Testing');
    await expect(button(page, 'Record deployment')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Decisions' }).click();
    await expect(page.getByRole('region', { name: 'Decision history' }).getByRole('row').filter({ hasText: 'Release authorization' })).toContainText('Invalidated');
    // New authorization needs a new evaluation, review and sign-off.
    await expect(button(page, 'Authorize release')).toHaveCount(0);
    const lead = await browser.newPage({ baseURL });
    try {
      await actor(lead, name, 'QL');
      await navigate(lead, 'Releases');
      await expect(button(lead, 'Request QA review')).toBeDisabled();
      await button(lead, 'Evaluate').click();
      await expect(lead.locator('.readiness')).toContainText('Eligible');
      await expect(button(lead, 'Request QA review')).toBeEnabled();
    } finally {
      await lead.context().close();
    }
  } finally {
    await dev.context().close();
  }
});

for (const evidence of ['result', 'defect'] as const) {
  test(`AUT-QG-13-004-V02 · changing a ${evidence} invalidates a current authorization @p0 @release`, async ({ page, browser, baseURL }, info) => {
    const name = fixture(info, 'signed-' + evidence);
    await actor(page, name, 'RM');
    await navigate(page, 'Releases');
    await expect(phase(page)).toHaveText('Authorized');
    const qa = await browser.newPage({ baseURL });
    try {
      await actor(qa, name, 'QA');
      if (evidence === 'result') {
        await qa.getByRole('region', { name: 'Test slots' }).getByRole('button', { name: /SLOT-0008/ }).click();
        await button(qa, 'Retest').click();
        await qa.getByRole('form', { name: 'Retest' }).getByRole('button', { name: 'Retest', exact: true }).click();
        const form = qa.getByRole('form', { name: 'Record attempt' });
        await form.getByRole('radio', { name: 'Failed', exact: true }).check();
        await form.getByLabel('Actual result').fill('The retest did not match the expected result.');
        await form.getByRole('button', { name: 'Save attempt' }).click();
        await expect(qa.locator('ol.attempts > li')).toHaveCount(2);
        await expect(qa.locator('ol.attempts > li').last()).toContainText('Passed');
      } else {
        const defects = new Repository(qa, 'Defect tracker');
        await defects.create({
          Title: 'Critical release blocker', Severity: 'Critical', Priority: 'P0',
          'Candidate build': 'BLD-0002 · RC1 (Available)', Notes: 'New Critical defect before deployment.',
        });
        await expect(qa.getByRole('row').filter({ hasText: 'Critical release blocker' })).toContainText('Critical');
      }
      await page.reload();
      await expect(phase(page)).toHaveText('Testing');
      await expect(button(page, 'Record deployment')).toHaveCount(0);
      await page.getByRole('tab', { name: 'Decisions' }).click();
      const history = page.getByRole('region', { name: 'Decision history' });
      await expect(history.getByRole('row').filter({ hasText: 'Release authorization' })).toContainText('Invalidated');
      await expect(history).toContainText(/Evidence changed/);
    } finally {
      await qa.context().close();
    }
  });
}
