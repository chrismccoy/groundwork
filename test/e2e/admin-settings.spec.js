import { OVERRIDES, createInvite, expect, signInAdmin, test, unique } from './support/fixtures.js';
import { PATHS } from '../../config/urls.js';

const toggle = (page, title) => page.getByRole('checkbox', { name: title });
const switchLabel = (page, title) => page.locator('label').filter({ has: toggle(page, title) });

test('an override switch and its value are saved and shown as in effect', async ({ withOverrides }) => {
  const page = await withOverrides([]);
  const status = page.locator('[data-widget="status"]');
  await expect(status.locator('[data-tunable="itemsPerPage"]')).toHaveText('25 (.env)');

  await switchLabel(page, OVERRIDES.itemsPerPage).click();
  await expect(toggle(page, OVERRIDES.itemsPerPage)).toBeChecked();
  await page.getByLabel('Items per page', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Save settings' }).click();

  await expect(page).toHaveURL((url) => url.pathname === PATHS.admin.settings && url.search === '?notice=saved');
  await expect(page.getByRole('status')).toHaveText('Settings saved.');
  await page.reload();
  await expect(toggle(page, OVERRIDES.itemsPerPage)).toBeChecked();
  await expect(status.locator('[data-tunable="itemsPerPage"]')).toHaveText('10 (Settings)');

  await switchLabel(page, OVERRIDES.itemsPerPage).click();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(toggle(page, OVERRIDES.itemsPerPage)).not.toBeChecked();
  await expect(status.locator('[data-tunable="itemsPerPage"]')).toHaveText('25 (.env)');
  await expect(page.getByLabel('Items per page', { exact: true })).toHaveValue('10');
});

test('Settings: the pinned save bar counts changes, Discard resets them, and leaving asks first', async ({
  withOverrides,
}) => {
  const page = await withOverrides([]);
  const bar = page.locator('[data-save-bar]');
  await expect(bar).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeHidden();

  const perPage = page.getByLabel('Items per page', { exact: true });
  const saved = await perPage.inputValue();
  await switchLabel(page, OVERRIDES.itemsPerPage).click();
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('1 unsaved change');
  await perPage.fill('12');
  await expect(bar).toContainText('2 unsaved changes');
  await perPage.fill(saved);
  await expect(bar).toContainText('1 unsaved change');

  await bar.getByRole('button', { name: 'Discard' }).click();
  await expect(bar).toBeHidden();
  await expect(toggle(page, OVERRIDES.itemsPerPage)).not.toBeChecked();

  await switchLabel(page, OVERRIDES.itemsPerPage).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Overview' }).first().click();
  const dialog = page.locator('[data-leave-dialog]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('You have 1 unsaved change.');
  await dialog.getByRole('button', { name: 'Stay on this page' }).click();
  await expect(page).toHaveURL((url) => url.pathname === PATHS.admin.settings);
  await expect(toggle(page, OVERRIDES.itemsPerPage)).toBeChecked();

  await perPage.fill('12');
  await bar.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status')).toHaveText('Settings saved.');
  await expect(bar).toBeHidden();
  await expect(page.locator('[data-widget="status"] [data-tunable="itemsPerPage"]')).toHaveText('12 (Settings)');
});

test('closing new accounts stops an invite link, and reopening restores it', async ({
  page,
  openPage,
  withOverrides,
}) => {
  await signInAdmin(page);
  const url = await createInvite(page, { label: unique('closed') });
  await withOverrides([OVERRIDES.newAccounts], { toggles: { 'New accounts': false } });

  const guest = await openPage();
  await guest.goto(url);
  await expect(guest.getByText('New accounts are closed.')).toBeVisible();
  await expect(guest.getByText('Ask the admin to open new accounts.')).toBeVisible();
  await expect(guest.getByLabel('Password')).toHaveCount(0);

  await page.goto(PATHS.admin.invites);
  await expect(page.locator('[data-new-accounts-closed]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create invite' })).toBeDisabled();

  await withOverrides([OVERRIDES.newAccounts], { toggles: { 'New accounts': true } });
  await guest.reload();
  await guest.getByLabel('Your name').fill('Late Guest');
  await guest.getByLabel('Email').fill(`${unique('late')}@e2e.test`);
  await guest.getByLabel('Password').fill('late guest password');
  await guest.getByRole('button', { name: 'Create account' }).click();
  await expect(guest).toHaveURL(/\/dashboard$/);
});

test('switching to 12-hour time changes the activity page', async ({ page, withOverrides }) => {
  await withOverrides([OVERRIDES.timeFormat], { choices: { 'Time format': '12-hour' } });
  await signInAdmin(page);
  await page.goto(PATHS.admin.activity);
  const first = page.locator('table.data-table tbody tr').first();
  await expect(first).toContainText(/\d{1,2}:\d{2} (AM|PM) UTC/);
  await page.goto(PATHS.admin.settings);
  await expect(page.locator('[data-time-format]')).toHaveText('12-hour (Settings)');
});

test('the invite lifetime shows on the Invites page', async ({ page, withOverrides }) => {
  await withOverrides([OVERRIDES.inviteDays], { fields: { 'Invite lifetime (days)': 14 } });
  await signInAdmin(page);
  await page.goto(PATHS.admin.invites);
  await expect(page.getByText('valid for 14 days')).toBeVisible();
});
