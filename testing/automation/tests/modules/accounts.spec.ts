import type { Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';
import { alert, choosePassword, details, expect, invite, manage, refused, secret, signIn, tab, test } from '../../fixtures/people';
import { fixture } from '../../fixtures/actors';
import { navigate } from '../../fixtures/workspace';
import { EntryPage } from '../../pages/entry';

// Tracing several open windows slows WebKit past any useful limit. Failures still keep a screenshot.
test.use({ trace: 'off' });

const mail = (name: string) => `${name}-${randomUUID().slice(0, 8)}@example.test`;
/** RFC 6238, computed here so that the test does not trust the application's own code. */
function totp(key: string, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...key.replace(/[\s=]/g, '').toUpperCase()].map(c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map(b => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const digest = createHmac('sha1', bytes).update(step).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test('AUT-QG-01-001-V01 · a clean installation accepts exactly one owner @p0', async ({ visitor }, info) => {
  const clean = process.env.QG_CLEAN_URL;
  test.skip(!clean || info.project.name !== 'chromium', 'A clean installation exists once in each run.');
  const page = await visitor();
  const setup = async (email: string) => {
    await page.goto(clean!);
    await page.getByRole('button', { name: 'First-time setup', exact: true }).click();
    await page.getByLabel('Setup key', { exact: true }).fill(process.env.BOOTSTRAP_KEY!);
    await page.getByLabel('Display name', { exact: true }).fill('Owner QA');
    await page.getByLabel('Organization', { exact: true }).fill('North QA');
    await page.getByLabel('Email address').fill(email);
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    await page.getByLabel('Password', { exact: true }).fill(secret());
    await page.getByLabel('Repeat password', { exact: true }).fill(secret());
    await page.getByRole('button', { name: 'Create owner', exact: true }).click();
  };
  await setup('owner@example.test');
  await expect(page.getByRole('heading', { name: 'Members & projects', exact: true })).toBeVisible();
  await expect(page.locator('.orgName')).toHaveText('North QA');
  await expect(page.getByRole('region', { name: 'Members' }).getByRole('row')).toHaveCount(2);
  await navigate(page, 'My account');
  await expect(page.getByRole('main')).not.toContainText(secret());
  await page.getByRole('button', { name: 'Sign out' }).click();
  await setup('second@example.test');
  await expect(alert(page)).toHaveText('Owner already configured.');
  await page.goto(clean!);
  await signInAt(page, clean!, 'owner@example.test');
  await tab(page, 'Platform operations', 'Accounts');
  await expect(page.getByRole('region', { name: 'Accounts' }).getByRole('row')).toHaveCount(2);
});
async function signInAt(page: Page, address: string, email: string) {
  await page.goto(address);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(secret());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

test('AUT-QG-01-001-V02 / AUT-QG-02-003-V01 · an invitation needs a valid new address and creates one membership @p0', async ({ as, visitor }, info) => {
  const { users } = await details(fixture(info, 'team-invite'));
  const admin = await as('team-invite', 'OA');
  await tab(admin, 'Members & projects', 'Members');
  const members = admin.getByRole('region', { name: 'Members' }).getByRole('row');
  const before = await members.count();
  await admin.getByRole('button', { name: 'Invite member', exact: true }).click();
  const dialog = admin.getByRole('dialog', { name: 'Invite member' });
  const name = dialog.getByLabel('Display name', { exact: true });
  const email = dialog.getByLabel('Email', { exact: true });
  const submit = dialog.getByRole('button', { name: 'Create invitation', exact: true });
  await submit.click();
  await expect(name).toBeFocused();
  await name.fill('Invited QA');
  await submit.click();
  await expect(email).toBeFocused();
  await email.fill('qa@');
  await submit.click();
  await expect(email).toBeFocused();
  await expect(submit).toBeVisible();
  // The address of an existing member, with other letter case and spaces around it.
  await email.fill('  ' + users.QA.toUpperCase() + '  ');
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText('This account is already a member.');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await admin.reload();
  await tab(admin, 'Members & projects', 'Members');
  await expect(members).toHaveCount(before);

  const address = mail('invitee');
  const link = await invite(admin, 'Invited QA', address);
  await tab(admin, 'Members & projects', 'Invitations');
  const row = admin.getByRole('region', { name: 'Invitations' }).getByRole('row').filter({ hasText: address });
  await expect(row).toContainText('Pending');
  const guest = await visitor();
  await choosePassword(guest, link, secret(), 'Accept invitation');
  await expect(guest.getByRole('status')).toHaveText('Your account is ready. Sign in to continue.');
  expect(guest.url()).not.toContain('invite');
  await signIn(guest, address);
  await expect(guest.locator('.orgName')).toHaveText(`${info.project.name} team-invite`);
  await expect(guest.getByText('No project roles assigned.', { exact: false })).toBeVisible();
  await admin.reload();
  await tab(admin, 'Members & projects', 'Invitations');
  await expect(row).toContainText('Accepted');
  await expect(row.getByRole('button')).toHaveCount(0);
  await tab(admin, 'Members & projects', 'Members');
  await expect(members.filter({ hasText: address })).toHaveCount(1);
  await expect(members).toHaveCount(before + 1);
  const again = await visitor();
  await choosePassword(again, link, secret(), 'Accept invitation');
  await expect(alert(again)).toHaveText('Invitation unavailable.');
});

test('AUT-QG-02-003-V02 · an expired, revoked or misdirected invitation adds nobody @p0', async ({ as, visitor }, info) => {
  const { users, tokens } = await details(fixture(info, 'team-invite'));
  const guest = await visitor();
  await choosePassword(guest, '/#invite=' + tokens!.expired, secret(), 'Accept invitation');
  await expect(alert(guest)).toHaveText('Invitation unavailable.');
  const admin = await as('team-invite', 'OA2');
  await tab(admin, 'Members & projects', 'Invitations');
  const list = admin.getByRole('region', { name: 'Invitations' }).getByRole('row');
  await expect(list.filter({ hasText: 'Late invitee' })).toContainText('Expired');

  const address = mail('withdrawn');
  const link = await invite(admin, 'Withdrawn invitee', address);
  await tab(admin, 'Members & projects', 'Invitations');
  await list.filter({ hasText: address }).getByRole('button', { name: 'Revoke invitation for ' + address }).click();
  await expect(list.filter({ hasText: address })).toContainText('Revoked');
  await choosePassword(guest, link, secret(), 'Accept invitation');
  await expect(alert(guest)).toHaveText('Invitation unavailable.');

  // A person of another organization receives a token that nobody else can use.
  const token = await invite(admin, 'Foreign fixture', users.B);
  const wrong = await as('team-invite', 'DEV');
  await navigate(wrong, 'My account');
  const join = wrong.getByRole('form', { name: 'Join another organization' });
  await join.getByLabel('Invitation token', { exact: true }).fill(token);
  await join.getByRole('button', { name: 'Join organization', exact: true }).click();
  await expect(join.getByRole('alert')).toHaveText('This invitation was issued to a different account.');
  await tab(admin, 'Members & projects', 'Members');
  await expect(admin.getByRole('region', { name: 'Members' })).not.toContainText(users.B);
  await expect(admin.getByRole('region', { name: 'Members' }).getByRole('row').filter({ hasText: users.DEV })).toHaveCount(1);
});

test('AUT-QG-01-001-V03 · nobody registers without an invitation @p0', async ({ visitor }) => {
  const page = await visitor();
  await page.goto('/');
  await expect(page.getByRole('button', { name: /register|sign up|create account/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redeem invitation', exact: true }).click();
  await page.getByLabel('Password', { exact: true }).fill(secret());
  await page.getByLabel('Repeat password', { exact: true }).fill(secret());
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page.getByLabel('Invitation token', { exact: true })).toBeFocused();
  await page.getByLabel('Invitation token', { exact: true }).fill('a'.repeat(64));
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(alert(page)).toHaveText('Invitation unavailable.');
  await page.getByRole('button', { name: 'First-time setup', exact: true }).click();
  await page.getByLabel('Setup key', { exact: true }).fill('not the setup key');
  await page.getByLabel('Display name', { exact: true }).fill('Visitor');
  await page.getByLabel('Organization', { exact: true }).fill('Visitor workspace');
  await page.getByLabel('Email address').fill(mail('visitor'));
  await page.getByLabel('Password', { exact: true }).fill(secret());
  await page.getByLabel('Repeat password', { exact: true }).fill(secret());
  await page.getByRole('button', { name: 'Create owner', exact: true }).click();
  await expect(alert(page)).toHaveText('Invalid setup key.');
  // The demo is the only way in, and it is a workspace of its own.
  await page.getByRole('button', { name: 'Explore fictional demo', exact: true }).click();
  await page.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Members & projects', exact: true })).toHaveCount(0);
});

test('AUT-QG-01-003-V01 / AUT-QG-01-003-V02 · passwords of 12 to 128 characters are kept exactly @p0', async ({ as, visitor }) => {
  test.setTimeout(180_000);
  const admin = await as('team-password', 'OA');
  const guest = await visitor();
  const phrase = (length: number) => ('Aa1!' + randomUUID().repeat(4)).slice(0, length);
  for (const length of [11, 129]) {
    const address = mail('length');
    const link = await invite(admin, 'Length ' + length, address);
    await choosePassword(guest, link, phrase(length), 'Accept invitation');
    // Too short is stopped at the field. A longer entry never matches its repetition, so it is not shortened silently.
    if (length > 128) await expect(alert(guest)).toHaveText('The passwords do not match.');
    await expect(guest.getByRole('heading', { name: 'Accept an invitation' })).toBeVisible();
    await expect(guest.getByRole('status')).toHaveCount(0);
    await refused(guest, address, phrase(Math.min(length, 128)));
  }
  for (const password of [phrase(12), phrase(13), phrase(127), phrase(128), '  two  words  ']) {
    const address = mail('length');
    await choosePassword(guest, await invite(admin, 'Length ' + password.length, address), password, 'Accept invitation');
    await expect(guest.getByRole('status')).toHaveText('Your account is ready. Sign in to continue.');
    await refused(guest, address, password.slice(0, -1) + (password.endsWith('x') ? 'y' : 'x'));
    if (password !== password.trim()) await refused(guest, address, password.trim());
    await signIn(guest, address, password);
    await navigate(guest, 'My account');
    await expect(guest.getByRole('main')).not.toContainText(password.trim());
    await guest.getByRole('button', { name: 'Sign out' }).click();
    await new EntryPage(guest).expectSignedOut();
  }
});

test('AUT-QG-01-004-V02 · a revoked or expired session is refused while another one stays open @p0', async ({ as }) => {
  const first = await as('team-sessions', 'QA');
  const second = await as('team-sessions', 'QA');
  const other = await as('team-sessions', 'QA2');
  await tab(first, 'My account', 'Security');
  const sessions = first.locator('section').filter({ has: first.getByRole('heading', { name: 'Signed-in sessions' }) });
  await expect(sessions.getByRole('listitem')).toHaveCount(2);
  await sessions.getByRole('button', { name: 'End session', exact: true }).click();
  await expect(sessions.getByRole('listitem')).toHaveCount(1);
  await second.locator('aside').getByRole('button', { name: 'Test cases', exact: true }).click();
  await expect(second.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
  await expect(second.getByRole('button', { name: 'Create record', exact: true })).toHaveCount(0);
  await navigate(first, 'Test cases');
  // Both credentials are gone, as they are after the refresh period.
  await other.context().clearCookies({ name: /^qg_(access|refresh)$/ });
  await other.reload();
  await new EntryPage(other).expectSignedOut();
  await first.reload();
  await expect(first.getByRole('heading', { name: 'Test cases', exact: true })).toBeVisible();
});

test('AUT-QG-01-004-V03 · two tabs renew one expired credential together @p0', async ({ as }) => {
  const first = await as('team-sessions', 'QL');
  await navigate(first, 'Requirements');
  const second = await first.context().newPage();
  await second.goto(first.url());
  await expect(second.getByRole('heading', { name: 'Requirements', exact: true })).toBeVisible();
  await first.context().clearCookies({ name: 'qg_access' });
  await Promise.all([navigate(first, 'Test cases'), navigate(second, 'Test plans')]);
  await expect(first.getByRole('region', { name: 'Test cases', exact: true })).toBeVisible();
  await expect(second.getByRole('region', { name: 'Test plans', exact: true })).toBeVisible();
  for (const page of [first, second]) {
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  }
  await tab(first, 'My account', 'Security');
  await expect(first.getByText('This browser', { exact: false })).toHaveCount(1);
  await expect(first.getByText('Another session', { exact: false })).toHaveCount(0);
});

test('AUT-QG-01-005-V02 / AUT-QG-01-005-V03 · a reset link works once, before it expires @p0', async ({ as, visitor }, info) => {
  const { users, tokens } = await details(fixture(info, 'team-recovery'));
  const signedIn = await as('team-recovery', 'QA');
  const admin = await as('team-recovery', 'OA');
  const dialog = await manage(admin, 'QA fixture');
  await dialog.getByRole('button', { name: /reset/i }).click();
  const link = await dialog.getByLabel('Password reset link', { exact: true }).inputValue();
  const guest = await visitor();
  const fresh = 'Replacement ' + randomUUID();
  await choosePassword(guest, link, fresh, 'Reset password');
  await expect(guest.getByRole('status')).toHaveText('Your password was changed. Sign in with the new one.');
  expect(guest.url()).not.toMatch(/reset|[0-9a-f]{64}/);
  await signedIn.reload();
  await new EntryPage(signedIn).expectSignedOut();
  await refused(guest, users.QA);
  await signIn(guest, users.QA, fresh);
  await guest.getByRole('button', { name: 'Sign out' }).click();
  await new EntryPage(guest).expectSignedOut();
  for (const token of [link.split('=')[1], tokens!.expired, 'b'.repeat(64)]) {
    await choosePassword(guest, '/#reset=' + token, 'Another ' + randomUUID(), 'Reset password');
    await expect(alert(guest)).toHaveText('Recovery link unavailable.');
  }
  // A malformed token never leaves the form with a result.
  await guest.goto('about:blank');
  await guest.goto('/#reset=short');
  await expect(guest.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
  await signIn(guest, users.QA2);
});

test('AUT-QG-01-007-V01 / AUT-QG-01-007-V02 · only the owner of a profile changes it, with the current password @p0', async ({ as, visitor }, info) => {
  const { users } = await details(fixture(info, 'team-profile'));
  const page = await as('team-profile', 'QA');
  await tab(page, 'My account', 'Security');
  const form = page.getByRole('form', { name: 'Change password' });
  const fresh = 'Changed ' + randomUUID();
  const change = async (current: string) => {
    await form.getByLabel('Current password', { exact: true }).fill(current);
    await form.getByLabel('New password', { exact: true }).fill(fresh);
    await form.getByLabel('Repeat new password', { exact: true }).fill(fresh);
    await form.getByRole('button', { name: 'Change password and sign out' }).click();
  };
  await change('wrong current password');
  await expect(form.getByRole('alert')).toHaveText('Current password is incorrect.');
  await change(secret());
  await expect(page.getByRole('status')).toHaveText('Your password was changed. Sign in with the new one.');
  await refused(page, users.QA);
  await signIn(page, users.QA, fresh);
  // No screen offers another person's profile, and the address does not open one.
  await navigate(page, 'My account');
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('QA fixture');
  await expect(page.getByRole('main')).not.toContainText(users.QA2);
  await page.goto('/?view=organization');
  await expect(page.getByRole('heading', { name: 'Members & projects', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Manage / })).toHaveCount(0);
  const other = await visitor();
  await signIn(other, users.QA2);
  await navigate(other, 'My account');
  await expect(other.getByLabel('Display name', { exact: true })).toHaveValue('QA2 fixture');
});

test('AUT-QG-01-006-V01 · a new name and time zone belong to one person @p1', async ({ as }) => {
  const page = await as('team-profile', 'QA2');
  await navigate(page, 'My account');
  await page.getByLabel('Display name', { exact: true }).fill('QA Reviewer 2');
  await page.getByLabel('Time zone', { exact: true }).selectOption('Asia/Dhaka');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.locator('.identity')).toContainText('QA Reviewer 2');
  await page.reload();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('QA Reviewer 2');
  await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Asia/Dhaka');
  const admin = await as('team-profile', 'OA');
  await tab(admin, 'Members & projects', 'Members');
  const members = admin.getByRole('region', { name: 'Members' });
  await expect(members.getByRole('cell', { name: 'QA Reviewer 2', exact: true })).toHaveCount(1);
  await expect(members.getByRole('cell', { name: 'QL fixture', exact: true })).toHaveCount(1);
  await navigate(admin, 'My account');
  await expect(admin.getByLabel('Time zone', { exact: true })).toHaveValue('');
});

test('AUT-QG-01-006-V02 · one instant reads 00:00 in UTC and 06:00 in Dhaka @p1', async ({ as }) => {
  const page = await as('notices', 'QA');
  for (const [zone, time] of [['UTC', '1 Jan 2026, 00:00'], ['Asia/Dhaka', '1 Jan 2026, 06:00']]) {
    await navigate(page, 'My account');
    await page.getByLabel('Time zone', { exact: true }).selectOption(zone);
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    await expect(page.getByText('Profile saved').first()).toBeVisible();
    await navigate(page, 'Notifications');
    await page.getByRole('button', { name: 'Next page' }).click();
    const first = page.getByRole('listitem').filter({ hasText: /Workbook notice 1\b/ });
    await expect(first).toHaveCount(1);
    await expect(first).toContainText(time);
  }
});

test('AUT-QG-01-010-V01 / AUT-QG-01-010-V02 · a verified address and two-step sign-in with single-use codes @p1', async ({ as, visitor }, info) => {
  test.setTimeout(150_000);
  const { users } = await details(fixture(info, 'team-security'));
  const page = await as('team-security', 'QA');
  await navigate(page, 'My account');
  await page.getByRole('button', { name: 'Send verification code', exact: true }).click();
  await page.getByRole('button', { name: 'Verify email address', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Email address/ })).toContainText('Verified');
  await expect(page.getByRole('heading', { name: /^Email address/ })).not.toContainText('Not verified');
  await page.getByRole('tab', { name: 'Security', exact: true }).click();
  await page.getByRole('button', { name: 'Set up two-step sign-in' }).click();
  const key = await page.getByLabel('Setup key', { exact: true }).inputValue();
  const wrong = String((Number(totp(key)) + 1) % 1_000_000).padStart(6, '0');
  await page.getByLabel('Code from the app', { exact: true }).fill(wrong);
  await page.getByRole('button', { name: 'Turn on', exact: true }).click();
  await expect(alert(page)).toBeVisible();
  await page.getByLabel('Code from the app', { exact: true }).fill(totp(key));
  await page.getByRole('button', { name: 'Turn on', exact: true }).click();
  await expect(page.locator('ul.codes code').first()).toBeVisible();
  const codes = await page.locator('ul.codes code').allInnerTexts();
  expect(codes.length).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'I saved them' }).click();
  await page.getByRole('tab', { name: 'Security history' }).click();
  await expect(page.getByRole('tabpanel')).toContainText(/two-step|multi-factor|MFA/i);

  const guest = await visitor();
  const password = async () => {
    await new EntryPage(guest).signIn(users.QA, secret());
    await expect(guest.getByRole('heading', { name: 'Enter your sign-in code' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  };
  await password();
  // A code from ten minutes ago has expired.
  await guest.getByLabel('6-digit code', { exact: true }).fill(totp(key, Date.now() - 600_000));
  await guest.getByRole('button', { name: 'Verify code', exact: true }).click();
  await expect(alert(guest)).toBeVisible();
  const recover = async (code: string) => {
    await guest.getByRole('button', { name: 'Use a recovery code', exact: true }).click();
    await guest.getByLabel('Recovery code', { exact: true }).fill(code);
    await guest.getByRole('button', { name: 'Verify code', exact: true }).click();
  };
  await recover(codes[0]);
  await expect(guest.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await guest.getByRole('button', { name: 'Sign out' }).click();
  await password();
  await recover(codes[0]);
  await expect(alert(guest)).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await password();
  await recover(codes[1]);
  await expect(guest.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await tab(guest, 'My account', 'Security');
  await guest.getByRole('button', { name: 'Turn off', exact: true }).click();
  const off = guest.getByRole('form', { name: 'Turn off two-step sign-in' });
  await off.getByLabel('Current password', { exact: true }).fill(secret());
  await off.getByLabel('Code from the app, or a recovery code').fill(codes[2]);
  await off.getByRole('button', { name: 'Turn off two-step sign-in' }).click();
  await expect(guest.getByRole('button', { name: 'Set up two-step sign-in' })).toBeVisible();
  await guest.getByRole('tab', { name: 'Security history' }).click();
  await expect(guest.getByRole('tabpanel')).toContainText(/disabled|turned off/i);
  await guest.getByRole('button', { name: 'Sign out', exact: true }).click();
  await signIn(guest, users.QA);
});

test('AUT-QG-01-002-V03 / AUT-QG-01-008-V01 · a suspended account and membership lose access until restored @p0', async ({ as, visitor }, info) => {
  const { users } = await details(fixture(info, 'team-suspend'));
  const page = await as('team-suspend', 'QA');
  await navigate(page, 'Test cases');
  const bookmark = page.url();
  const owner = await visitor();
  await signIn(owner, 'pa@qualitygate.test');
  await tab(owner, 'Platform operations', 'Accounts');
  await owner.getByRole('searchbox', { name: 'Search accounts' }).fill(users.QA);
  const status = async (verb: string) => {
    await owner.getByRole('button', { name: `${verb} QA fixture`, exact: true }).click();
    const dialog = owner.getByRole('dialog', { name: `${verb} QA fixture` });
    await dialog.getByRole('button', { name: verb, exact: true }).click();
    await expect(dialog.getByLabel('Reason', { exact: true })).toBeFocused();
    await dialog.getByLabel('Reason', { exact: true }).fill('Fixture check');
    await dialog.getByRole('button', { name: verb, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  await status('Suspend');
  await page.goto(bookmark);
  await new EntryPage(page).expectSignedOut();
  await refused(page, users.QA);
  await status('Restore');
  await signIn(page, users.QA);
  await page.goto(bookmark);
  await expect(page.getByRole('heading', { name: 'Test cases', exact: true })).toBeVisible();

  const admin = await as('team-suspend', 'OA');
  const member = await manage(admin, 'QA2 fixture');
  const tester = await as('team-suspend', 'QA2');
  await member.getByRole('button', { name: /^Suspend/ }).click();
  await expect(member.getByText('This membership is suspended', { exact: false })).toBeVisible();
  await tester.reload();
  await new EntryPage(tester).expectSignedOut();
  await new EntryPage(tester).signIn(users.QA2, secret());
  await expect(tester.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await tester.goto(bookmark);
  await expect(tester.getByRole('main')).not.toContainText('team-suspend project');
  await member.getByRole('button', { name: /restore/i }).click();
  await expect(member.getByRole('heading', { name: 'Administration' })).toBeVisible();
  await tester.goto(bookmark);
  await expect(tester.getByRole('heading', { name: 'Test cases', exact: true })).toBeVisible();
});

test('AUT-QG-01-011-V01 / AUT-QG-01-013-V01 · repeated wrong passwords and a full demo are explained @p0', async ({ visitor }, info) => {
  const clean = process.env.QG_CLEAN_URL;
  test.skip(!clean || info.project.name !== 'chromium', 'The installation with low limits exists once in each run.');
  const page = await visitor();
  await page.goto(clean!);
  await page.getByLabel('Email address').fill('nobody@example.test');
  await page.getByLabel('Password', { exact: true }).fill('incorrect fixture password');
  for (let attempt = 0; attempt < 3; attempt++) {
    const answer = page.waitForResponse('**/auth/login');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await answer;
    await expect(alert(page)).toHaveText('Invalid email or password.');
  }
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(alert(page)).toContainText(/too many/i);
  await expect(alert(page)).not.toContainText('nobody@example.test');

  await page.getByRole('button', { name: 'Explore fictional demo', exact: true }).click();
  await page.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(page.getByText('Fictional demo', { exact: true })).toBeVisible();
  const second = await visitor();
  await second.goto(clean!);
  await second.getByRole('button', { name: 'Explore fictional demo', exact: true }).click();
  await second.getByRole('button', { name: 'QA Engineer', exact: true }).click();
  await expect(alert(second)).toHaveText('Demo capacity reached. Try again later.');
  await expect(second.getByRole('main')).not.toContainText(/upgrade|pay/i);
});
