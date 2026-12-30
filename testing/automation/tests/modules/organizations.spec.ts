import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { alert, details, expect, grant, manage, secret, signIn, tab, test, openOrganization } from '../../fixtures/people';
import { fixture } from '../../fixtures/actors';
import { command, notes } from '../../fixtures/steps';
import { navigate } from '../../fixtures/workspace';
import { EntryPage } from '../../pages/entry';
import { Repository } from '../../pages/records';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const short = () => randomUUID().slice(0, 8);
const members = (page: Page) => page.getByRole('region', { name: 'Members' }).getByRole('row');
const roles = (page: Page) => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Current roles' }) }).getByRole('listitem');

/** The platform list has no search, so the page that holds the organization is looked up. */
async function organization(page: Page, name: string) {
  await tab(page, 'Platform operations', 'Organizations');
  const row = page.getByRole('region', { name: 'Organizations' }).getByRole('row').filter({ has: page.getByRole('button', { name: new RegExp(`^(Suspend|Restore) ${name}$`) }) });
  await expect(page.getByRole('region', { name: 'Organizations' }).getByRole('row').nth(1)).toBeVisible();
  for (let turn = 0; turn < 10 && !(await row.count()); turn++) {
    const first = await page.getByRole('region', { name: 'Organizations' }).getByRole('row').nth(1).innerText();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByRole('region', { name: 'Organizations' }).getByRole('row').nth(1)).not.toHaveText(first);
  }
  await expect(row).toHaveCount(1);
  return row;
}

async function createProject(page: Page, name: string, key: string, manager?: string) {
  await tab(page, 'Members & projects', 'Projects');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create project' });
  await dialog.getByLabel('Project name', { exact: true }).fill(name);
  await dialog.getByLabel('Project key', { exact: true }).fill(key);
  if (manager) await dialog.getByLabel('Project Manager', { exact: true }).selectOption({ label: manager });
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  return dialog;
}

test('AUT-QG-02-001-V01 / AUT-QG-02-001-V02 · an owner creates one organization per short name @p1', async ({ visitor }) => {
  const page = await visitor();
  await signIn(page, 'pa@qualitygate.test');
  await tab(page, 'Platform operations', 'Organizations');
  const slug = 'north-' + short();
  await page.getByRole('button', { name: 'Create organization', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create organization' });
  const submit = dialog.getByRole('button', { name: 'Create organization', exact: true });
  await submit.click();
  await expect(dialog.getByLabel('Organization name', { exact: true })).toBeFocused();
  await dialog.getByLabel('Organization name', { exact: true }).fill('North ' + slug);
  await submit.click();
  await expect(dialog.getByLabel('Short name', { exact: true })).toBeFocused();
  await dialog.getByLabel('Short name', { exact: true }).fill(slug);
  await submit.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  const row = await organization(page, 'North ' + slug);
  await expect(row).toContainText(slug);
  await expect(row).toContainText('Active');
  await expect(row.getByRole('cell').nth(2)).toHaveText('1');

  await page.getByRole('button', { name: 'Create organization', exact: true }).click();
  await dialog.getByLabel('Organization name', { exact: true }).fill('Copy ' + slug);
  await dialog.getByLabel('Short name', { exact: true }).fill(slug);
  await submit.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('region', { name: 'Organizations' })).not.toContainText('Copy ' + slug);

  // Its creator is the active administrator, and the creation is on record.
  await openOrganization(page, 'North ' + slug);
  await tab(page, 'Members & projects', 'Members');
  await expect(members(page)).toHaveCount(2);
  await expect(members(page).last()).toContainText('Administrator');
  await page.getByRole('tab', { name: 'Audit', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Organization audit' }).getByRole('row').filter({ hasText: 'Organization created' })).toContainText(slug);
});

test('AUT-QG-02-002-V01 · a suspended organization accepts no work until it is restored @p0', async ({ as, visitor }, info) => {
  const { users } = await details(fixture(info, 'team-tenant'));
  const name = `${info.project.name} team-tenant`;
  const manager = await as('team-tenant', 'PM');
  await navigate(manager, 'Requirements');
  await manager.getByRole('button', { name: 'Create record', exact: true }).click();
  const title = 'Written while suspended ' + short();
  await manager.getByRole('dialog').getByLabel('Title', { exact: true }).fill(title);
  await manager.getByRole('dialog').getByLabel('Acceptance', { exact: true }).fill('Never stored');
  const owner = await visitor();
  await signIn(owner, 'pa@qualitygate.test');
  const change = async (verb: string) => {
    await owner.getByRole('button', { name: `${verb} ${name}`, exact: true }).click();
    const dialog = owner.getByRole('dialog', { name: `${verb} ${name}` });
    await dialog.getByLabel('Reason', { exact: true }).fill('Fixture check');
    await dialog.getByRole('button', { name: verb, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  await organization(owner, name);
  await change('Suspend');
  await manager.getByRole('dialog').getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(manager.getByRole('dialog').getByRole('alert')).toBeVisible();
  await manager.reload();
  await expect(manager.locator('body')).not.toContainText(name + ' project');
  await expect(manager.getByRole('button', { name: 'Requirements', exact: true })).toHaveCount(0);
  await change('Restore');
  const back = await visitor();
  await signIn(back, users.PM);
  await navigate(back, 'Requirements');
  await expect(back.getByText('Requirements: nothing here yet.')).toBeVisible();
  await expect(back.locator('body')).not.toContainText(title);
});

test('AUT-QG-02-004-V01 / AUT-QG-02-004-V03 / AUT-QG-02-005-V02 / AUT-QG-03-002-V01 · a grant opens one project and ends at once when it is removed @p0', async ({ as }, info) => {
  const { users } = await details(fixture(info, 'team-grants'));
  const first = `${info.project.name} team-grants project`;
  const other = 'Second store ' + short();
  const admin = await as('team-grants', 'OA');
  await expect(await createProject(admin, other, 'STORE2')).toBeHidden();
  await tab(admin, 'Members & projects', 'Project roles');
  const form = admin.getByRole('form', { name: 'Grant project role' });
  const people = form.getByLabel('Member', { exact: true });
  await expect(people.getByRole('option', { name: 'QA2 fixture' })).toHaveCount(1);
  await expect(people).not.toContainText('Foreign fixture');
  await expect(admin.getByRole('main')).not.toContainText(users.B);

  const tester = await as('team-grants', 'QA2');
  await expect(tester.getByRole('combobox', { name: 'Project', exact: true })).toHaveCount(0);
  await grant(admin, 'QA2 fixture', 'QA Engineer', other);
  await expect(roles(admin)).toHaveCount(1);
  await tester.reload();
  const switcher = tester.getByRole('combobox', { name: 'Project', exact: true });
  await switcher.selectOption({ label: other });
  await navigate(tester, 'Test cases');
  const bookmark = tester.url();
  await expect(tester.locator('header strong')).toHaveText(other);

  await admin.getByRole('button', { name: 'Remove QA Engineer from QA2 fixture', exact: true }).click();
  await expect(roles(admin)).toHaveCount(0);
  // The screen is still open, but the next request is refused.
  await tester.getByRole('textbox', { name: 'Search records' }).fill('any');
  await expect(tester.getByRole('main').getByRole('alert').first()).toBeVisible();
  await tester.goto(bookmark);
  await expect(tester.locator('header strong')).toHaveText(first);
  await expect(tester.locator('body')).not.toContainText(other);
  await tab(admin, 'Members & projects', 'Audit');
  const audit = admin.getByRole('region', { name: 'Organization audit' });
  await expect(audit.getByRole('row').filter({ hasText: 'Project role revoked' })).toHaveCount(1);
  await expect(audit.getByRole('row').filter({ hasText: 'Project roles granted' })).toHaveCount(1);
});

test('AUT-QG-02-004-V02 / AUT-QG-03-001-V03 · project roles neither grant access nor create projects @p0', async ({ as }, info) => {
  const admin = await as('team-grants', 'OA2');
  const open = async () => {
    await tab(admin, 'Members & projects', 'Project roles');
    await admin.getByRole('combobox', { name: 'Project', exact: true }).last().selectOption({ label: `${info.project.name} team-grants project` });
  };
  await open();
  await expect(roles(admin).first()).toBeVisible();
  const before = await roles(admin).allInnerTexts();
  const organizationView = new URL(admin.url());
  for (const role of ['PM', 'QA', 'DEV']) {
    const page = await as('team-grants', role);
    await expect(page.locator('aside').getByRole('button', { name: 'Members & projects', exact: true })).toHaveCount(0);
    await page.goto('/?' + new URLSearchParams({ ...Object.fromEntries(organizationView.searchParams), view: 'organization' }));
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Members & projects', exact: true })).toHaveCount(0);
    for (const name of ['Grant project role', 'Create project', 'Invite member']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveCount(0);
  }
  await admin.reload();
  await open();
  await expect(roles(admin)).toHaveText(before.map(text => new RegExp(text.split('\n')[0])));
  // The Project Manager still manages the assigned project.
  const manager = await as('team-grants', 'PM');
  await tab(manager, 'Project modules', 'Project settings');
  await expect(manager.getByRole('button', { name: 'Save settings', exact: true })).toBeEnabled();
});

test('AUT-QG-02-005-V03 · a removed member keeps their name on earlier evidence @p0', async ({ as }, info) => {
  const { users } = await details(fixture(info, 'history'));
  const tester = await as('history', 'QA');
  await navigate(tester, 'Execution runner');
  const admin = await as('history', 'OA');
  const dialog = await manage(admin, 'QA fixture');
  await dialog.getByRole('button', { name: 'Suspend membership', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Restore membership' })).toBeVisible();
  await tester.locator('aside').getByRole('button', { name: 'Test cases', exact: true }).click();
  await new EntryPage(tester).expectSignedOut();
  await new EntryPage(tester).signIn(users.QA, secret());
  await expect(tester.getByRole('button', { name: 'Create record', exact: true })).toHaveCount(0);
  const lead = await as('history', 'QL');
  await navigate(lead, 'Execution runner');
  const attempt = lead.locator('ol.attempts > li');
  await expect(attempt).toHaveCount(1);
  await expect(attempt).toContainText('QA fixture');
  await expect(attempt).toContainText('ok');
  await navigate(lead, 'Audit history');
  await expect(lead.getByRole('region', { name: 'Audit history' }).getByRole('row').filter({ hasText: 'QA fixture' }).filter({ hasText: 'Record' }).first()).toBeVisible();
});

test('AUT-QG-02-006-V01 / AUT-QG-02-006-V02 · another organization finds no record, file, export or member @p0', async ({ as }, info) => {
  const marker = 'Private ' + short();
  const tester = await as('team-invite', 'QA');
  const cases = new Repository(tester, 'Test cases');
  await cases.create({ Title: marker, Steps: 'Open the private page', 'Expected result': 'It opens' });
  await cases.open(marker);
  await cases.dialog.getByLabel('Attach a file', { exact: true }).setInputFiles({ name: 'private-note.txt', mimeType: 'text/plain', buffer: Buffer.from('Private evidence ' + marker) });
  const file = cases.dialog.getByRole('link', { name: 'private-note.txt', exact: true });
  await expect(file).toBeVisible();
  const links = [await file.getAttribute('href')];
  const record = tester.url();
  await cases.close();
  await tester.getByRole('tab', { name: 'Import and export' }).click();
  links.push(await tester.getByRole('link', { name: 'Export cases (CSV)' }).getAttribute('href'));

  const foreign = await as('team-invite', 'B');
  await navigate(foreign, 'Test cases');
  await foreign.getByRole('textbox', { name: 'Search records' }).fill(marker);
  await expect(foreign.getByText('No matching records.')).toBeVisible();
  await foreign.goto(record);
  await expect(foreign.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(foreign.locator('body')).not.toContainText(marker);
  for (const link of links) {
    const answer = await foreign.request.get(link!);
    expect(answer.status()).toBe(404);
    expect(await answer.text()).not.toContain(marker);
    expect((await tester.request.get(link!)).status()).toBe(200);
  }

  // Administrators of two organizations each see their own members only.
  const one = await as('team-invite', 'OA');
  await tab(one, 'Members & projects', 'Members');
  await expect(members(one).filter({ hasText: 'QA fixture' })).toHaveCount(1);
  const two = await as('team-modules', 'OA');
  await two.goto(one.url());
  await expect(two.getByRole('heading', { name: 'Members & projects', exact: true })).toBeVisible();
  await expect(two.locator('.orgName')).toHaveText(`${info.project.name} team-modules`);
  const { users } = await details(fixture(info, 'team-invite'));
  await expect(members(two).filter({ hasText: 'QA fixture' })).toHaveCount(1);
  await expect(two.locator('body')).not.toContainText(users.QA);
  await expect(two.locator('body')).not.toContainText('Late invitee');
});

test('AUT-QG-02-007-V01 / AUT-QG-02-007-V02 · two administrators removing each other leave one @p0', async ({ as }, info) => {
  const { users } = await details(fixture(info, 'team-admins'));
  const first = await as('team-admins', 'OA');
  const second = await as('team-admins', 'OA2');
  const ofSecond = await manage(first, 'OA2 fixture');
  const ofFirst = await manage(second, 'OA fixture');
  const remove = 'Remove as administrator';
  await Promise.all([ofSecond, ofFirst].map(dialog => dialog.getByRole('button', { name: remove, exact: true }).click()));
  // One removal wins; the other person has lost the authority to answer it.
  await expect.poll(async () => {
    await Promise.all([first.reload(), second.reload()]);
    let left = 0;
    for (const page of [first, second]) {
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      left += await page.locator('aside').getByRole('button', { name: 'Members & projects', exact: true }).count();
    }
    return left;
  }).toBe(1);
  const survivor = (await first.locator('aside').getByRole('button', { name: 'Members & projects', exact: true }).count()) ? first : second;
  const own = survivor === first ? 'OA fixture' : 'OA2 fixture';
  const dialog = await manage(survivor, own);
  await dialog.getByRole('button', { name: remove, exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('An active organization administrator is required.');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await survivor.reload();
  await tab(survivor, 'Members & projects', 'Members');
  await expect(members(survivor).filter({ hasText: 'Administrator' })).toHaveCount(1);
  await expect(members(survivor).filter({ hasText: users[survivor === first ? 'OA' : 'OA2'] })).toContainText('Administrator');
});

test('AUT-QG-02-008-V01 / AUT-QG-02-008-V02 · a role template never adds authority or self-approval @p0', async ({ as }) => {
  const admin = await as('team-templates', 'OA');
  await tab(admin, 'Members & projects', 'Project roles');
  const form = admin.getByRole('form', { name: 'Save role template' });
  // Only project roles can be part of a template.
  await expect(form.getByRole('checkbox')).toHaveCount(8);
  await expect(form.getByRole('checkbox', { name: /platform|organization/i })).toHaveCount(0);
  const save = async (name: string, chosen: string[]) => {
    await form.getByLabel('Template name', { exact: true }).fill(name);
    for (const role of chosen) await form.getByRole('checkbox', { name: role, exact: true }).check();
    await form.getByRole('button', { name: 'Save template', exact: true }).click();
    await expect(admin.getByRole('button', { name: 'Delete template ' + name })).toBeVisible();
  };
  await form.getByLabel('Template name', { exact: true }).fill('Empty');
  await form.getByRole('button', { name: 'Save template', exact: true }).click();
  await expect(form.getByRole('alert')).toHaveText('Choose at least one role.');
  await save('Project read', ['Stakeholder']);
  await save('Mixed lead', ['Project Manager', 'QA Lead']);
  await admin.getByRole('button', { name: 'Remove Automation Engineer from AE fixture', exact: true }).click();
  await grant(admin, 'AE fixture', 'Project read (Stakeholder)');
  await expect(roles(admin).filter({ hasText: 'AE fixture' })).toHaveText([/Stakeholder/]);
  const reader = await as('team-templates', 'AE');
  await expect(reader.getByRole('heading', { name: 'Quality summary', exact: true })).toBeVisible();
  for (const view of ['Requirements', 'Members & projects', 'Platform operations']) await expect(reader.locator('aside').getByRole('button', { name: view, exact: true })).toHaveCount(0);

  await grant(admin, 'DEV fixture', 'Mixed lead (Project Manager, QA Lead)');
  await expect(roles(admin).filter({ hasText: 'DEV fixture' })).toHaveCount(3);
  const mixed = await as('team-templates', 'DEV');
  await expect(mixed.locator('aside').getByRole('button', { name: 'Members & projects', exact: true })).toHaveCount(0);
  const requirements = new Repository(mixed, 'Requirements');
  await requirements.create({ Title: 'Written by two roles', Acceptance: 'Somebody else approves' });
  await command(mixed, 'Requirements', 'Written by two roles', 'Submit');
  await requirements.open('Written by two roles');
  await expect(requirements.dialog.getByText('In Review', { exact: true }).first()).toBeVisible();
  await expect(requirements.dialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  const lead = await as('team-templates', 'QL');
  await command(lead, 'Requirements', 'Written by two roles', 'Approve', notes('Reviewed by somebody else'));

  await tab(admin, 'Members & projects', 'Audit');
  const audit = admin.getByRole('region', { name: 'Organization audit' }).getByRole('row');
  await expect(audit.filter({ hasText: 'Permission template saved' })).toHaveCount(2);
  await expect(audit.filter({ hasText: 'Permission template saved' }).filter({ hasText: 'Mixed lead' })).toContainText('OA fixture');
});

test('AUT-QG-03-001-V01 / AUT-QG-03-001-V02 / AUT-QG-03-001-V04 · a project key is unique inside one organization @p1', async ({ as }) => {
  const admin = await as('team-projects', 'OA');
  const second = await as('team-projects', 'OA2');
  await tab(admin, 'Members & projects', 'Projects');
  await admin.getByRole('button', { name: 'Create project', exact: true }).click();
  const dialog = admin.getByRole('dialog', { name: 'Create project' });
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(dialog.getByLabel('Project name', { exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(await createProject(admin, 'QA Store', 'QGNEW', 'PM fixture')).toBeHidden();
  const rows = admin.getByRole('region', { name: 'Projects' }).getByRole('row');
  await expect(rows.filter({ hasText: 'QA Store' })).toContainText('Draft');
  const manager = await as('team-projects', 'PM');
  await manager.getByRole('combobox', { name: 'Project', exact: true }).selectOption({ label: 'QA Store' });
  await expect(manager.locator('.pageHead small').first()).toContainText('QGNEW');
  await expect(manager.locator('.pageHead small').first()).toContainText('Project Manager');

  const repeated = await createProject(admin, 'Copy of the store', 'QGNEW');
  await expect(repeated.getByRole('alert')).toBeVisible();
  await repeated.getByRole('button', { name: 'Close dialog' }).click();
  await expect(rows.filter({ hasText: 'QGNEW' })).toHaveCount(1);
  // Another organization may use the same key.
  const elsewhere = await as('team-modules', 'OA2');
  await expect(await createProject(elsewhere, 'Their store', 'QGNEW')).toBeHidden();
  await expect(rows).toHaveCount(3);

  // Two administrators ask for one key together.
  const race = async (page: Page, name: string) => {
    await tab(page, 'Members & projects', 'Projects');
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Create project' });
    await form.getByLabel('Project name', { exact: true }).fill(name);
    await form.getByLabel('Project key', { exact: true }).fill('QGRACE');
    return form;
  };
  const forms = [await race(admin, 'Race one'), await race(second, 'Race two')];
  await Promise.all(forms.map(form => form.getByRole('button', { name: 'Create project', exact: true }).click()));
  await expect.poll(async () => (await Promise.all(forms.map(form => form.isVisible()))).filter(Boolean).length).toBe(1);
  await expect(forms[(await forms[0].isVisible()) ? 0 : 1].getByRole('alert')).toBeVisible();
  await admin.reload();
  await tab(admin, 'Members & projects', 'Projects');
  await expect(rows.filter({ hasText: 'QGRACE' })).toHaveCount(1);
});

test('AUT-QG-03-003-V01 / AUT-QG-03-006-V02 · modules are unique, depend inside the project and leave use when archived @p1', async ({ as }) => {
  const page = await as('team-modules', 'PM');
  const modules = new Repository(page, 'Project modules');
  await modules.create({ Title: 'Checkout' });
  await modules.create({ Title: 'Shipping' });
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  await modules.dialog.getByLabel('Title', { exact: true }).fill('Checkout');
  await modules.dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(modules.dialog.getByRole('alert')).toBeVisible();
  await modules.dialog.getByRole('button', { name: 'Close dialog' }).click();

  await modules.open('Shipping');
  await modules.dialog.getByRole('button', { name: 'Change dependencies', exact: true }).click();
  const form = modules.dialog.getByRole('form', { name: 'Change dependencies' });
  // Its own name is not offered, and neither is a module of another project.
  await expect(form.getByRole('checkbox')).toHaveCount(1);
  await form.getByRole('checkbox', { name: /Checkout/ }).check();
  await form.getByRole('button', { name: 'Change dependencies', exact: true }).click();
  await expect(modules.dialog).toBeHidden();
  await modules.open('Shipping');
  await expect(modules.dialog.locator('dl')).toContainText('Checkout');
  await modules.close();
  await modules.open('Shipping');
  await modules.act('Archive', 'No longer sold');
  await modules.open('Shipping');
  await expect(modules.dialog.getByText('Archived', { exact: true }).first()).toBeVisible();
  await expect(modules.dialog.locator('details').filter({ hasText: /v1 · / })).toHaveCount(1);
  await modules.close();
  await navigate(page, 'Requirements');
  await page.getByRole('button', { name: 'Create record', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Module', { exact: true })).toBeEnabled();
  await expect(page.getByRole('dialog').getByLabel('Module', { exact: true })).not.toContainText('Shipping');
});

test('AUT-QG-03-004-V01 / AUT-QG-03-003-V02 / AUT-QG-03-004-V02 · a project follows its phases and stays readable once archived @p1', async ({ as }) => {
  test.setTimeout(120_000);
  const admin = await as('team-projects', 'OA');
  const name = 'Phase store ' + short();
  await expect(await createProject(admin, name, 'PH' + short().slice(0, 6).toUpperCase(), 'PM fixture')).toBeHidden();
  const page = await as('team-projects', 'PM');
  const switcher = page.getByRole('combobox', { name: 'Project', exact: true });
  await switcher.selectOption({ label: name });
  const form = page.getByRole('form', { name: 'Change project status' });
  const next = form.getByLabel('Next status', { exact: true });
  const options = async () => (await next.getByRole('option').allInnerTexts()).slice(1);
  const move = async (state: string) => {
    await tab(page, 'Project modules', 'Project settings');
    await next.selectOption(state);
    await form.getByLabel('Reason', { exact: true }).fill('Fixture phase');
    await form.getByRole('button', { name: 'Change status', exact: true }).click();
    await expect(form.getByRole('heading')).toContainText(state);
  };
  await tab(page, 'Project modules', 'Project settings');
  expect(await options()).toEqual(['Active', 'Archived']);
  await move('Active');
  expect(await options()).toEqual(['On Hold', 'Completed']);
  await new Repository(page, 'Requirements').create({ Title: 'Kept requirement', Acceptance: 'Readable later' });
  await move('On Hold');
  const refusedWork = async () => {
    await navigate(page, 'Requirements');
    const create = page.getByRole('button', { name: 'Create record', exact: true });
    await create.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title', { exact: true }).fill('Refused');
    await dialog.getByLabel('Acceptance', { exact: true }).fill('Refused');
    await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(page.getByRole('region', { name: 'Requirements', exact: true }).getByRole('row')).toHaveCount(2);
  };
  await refusedWork();
  await move('Active');

  // Unfinished release work stops the archive, not the completion.
  await new Repository(page, 'Releases').create({ Title: 'Open release', Version: '1.0' });
  await move('Completed');
  await tab(page, 'Project modules', 'Project settings');
  await next.selectOption('Archived');
  await form.getByLabel('Reason', { exact: true }).fill('Too early');
  await form.getByRole('button', { name: 'Change status', exact: true }).click();
  await expect(form.getByRole('alert')).toHaveText('Resolve active cycles and releases before archiving.');
  await move('Active');
  await navigate(page, 'Releases');
  await page.reload();
  await page.getByRole('button', { name: 'Cancel release', exact: true }).click();
  const cancel = page.getByRole('dialog', { name: 'Cancel release' });
  await cancel.getByLabel('Notes', { exact: true }).fill('Store closes');
  await cancel.getByRole('button', { name: 'Cancel release', exact: true }).click();
  await expect(cancel).toBeHidden();
  await move('Completed');
  await tab(page, 'Project modules', 'Project settings');
  await next.selectOption('Archived');
  await form.getByLabel('Reason', { exact: true }).fill('Store closed');
  await form.getByRole('button', { name: 'Change status', exact: true }).click();
  await page.reload();
  await expect(switcher.locator('optgroup[label^="Archived"] option')).toHaveText([name]);
  await page.goto('/');
  await expect(page.locator('header strong')).not.toHaveText(name);
  await switcher.selectOption({ label: name });
  await refusedWork();
  await new Repository(page, 'Requirements').open('Kept requirement');
  await expect(page.getByRole('dialog')).toContainText('Readable later');
});
