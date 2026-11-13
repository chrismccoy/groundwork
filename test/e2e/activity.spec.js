import {
  ADMIN,
  OVERRIDES,
  USERS,
  expect,
  fillLogin,
  inviteUser,
  signIn,
  signInAdmin,
  signOut,
  test,
} from './support/fixtures.js';
import { PATHS } from '../../config/urls.js';

test('signing in shows on My activity and on the admin Activity, with the address only for admins', async ({
  page,
  openPage,
}) => {
  await signIn(page, USERS.activity);
  await page.goto(PATHS.activity);
  await expect(page.getByRole('heading', { name: 'My activity', level: 1 })).toBeVisible();
  const mine = page.locator('table.data-table tbody tr');
  await expect(mine.filter({ hasText: 'Signed in' }).first()).toContainText('You');
  await expect(page.getByRole('columnheader', { name: 'From' })).toHaveCount(0);
  await expect(page.getByText(/Newest first · kept \d+ days/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'My activity' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Activity( [\d,]+)?$/ })).toHaveCount(0);

  const admin = await openPage();
  await signInAdmin(admin);
  await admin.getByRole('link', { name: /^Activity( [\d,]+)?$/ }).click();
  await expect(admin.getByRole('heading', { name: 'Activity', level: 1 })).toBeVisible();
  const rows = admin.locator('table.data-table tbody tr');
  const signedIn = rows.filter({ hasText: 'Signed in' }).filter({ hasText: USERS.activity.name }).first();
  await expect(signedIn).toBeVisible();
  await expect(signedIn).toContainText(/\d+\.\d+\.\d+\.\d+|::1/);
  await expect(admin.getByRole('columnheader', { name: 'From' })).toBeVisible();
});

test('the dashboard and Overview show Recent activity; the sidebar counts activity and users', async ({
  page,
  openPage,
}) => {
  await signIn(page, USERS.activity);
  await page.goto(PATHS.dashboard);
  const card = page.locator('[data-widget="activity"]');
  await expect(card.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
  await expect(card.getByRole('row').filter({ hasText: 'Signed in' }).first()).toBeVisible();
  await card.getByRole('link', { name: 'All activity' }).click();
  await expect(page).toHaveURL(PATHS.activity);
  await expect(page.locator('[data-sidebar] [data-nav-count="activity"]')).toHaveText(/^\d+$/);

  const admin = await openPage();
  await signIn(admin, ADMIN);
  await admin.goto(PATHS.admin.overview);
  const adminCard = admin.locator('[data-widget="activity"]');
  await expect(adminCard.getByRole('columnheader', { name: 'From' })).toBeVisible();
  await expect(adminCard.getByRole('row')).not.toHaveCount(0);
  for (const key of ['users', 'allActivity']) {
    await expect(admin.locator(`[data-sidebar] [data-nav-count="${key}"]`), key).toHaveText(/^\d+$/);
  }
});

test('Activity filters by area, and the admin page also by person', async ({ page, openPage }) => {
  await signInAdmin(page);
  const { page: member, account } = await inviteUser(page, openPage, { name: 'Filter Fay' });

  await member.goto(PATHS.activity);
  const rows = member.locator('table.data-table tbody tr');
  await member.getByLabel('Area').selectOption({ label: 'Accounts' });
  await member.getByRole('button', { name: 'Filter' }).click();
  await expect(member).toHaveURL(/area=accounts/);
  await expect(rows.filter({ hasText: 'Invite used' })).toHaveCount(1);
  await member.getByLabel('Area').selectOption({ label: 'Settings' });
  await member.getByRole('button', { name: 'Filter' }).click();
  await expect(member.getByText('No activity')).toBeVisible();

  await page.goto(PATHS.admin.activity);
  await page.getByLabel('Person').selectOption({ label: account.name });
  await page.getByRole('button', { name: 'Filter' }).click();
  const adminRows = page.locator('table.data-table tbody tr');
  await expect(adminRows.filter({ hasText: 'Invite used' }).first()).toBeVisible();
  await expect(adminRows.filter({ hasText: 'Invite created' })).toHaveCount(0, {
    message: "another person's events are hidden",
  });
});

test('a long list pages back with "Older activity" on My activity', async ({ page, openPage, withOverrides }) => {
  await withOverrides([OVERRIDES.itemsPerPage], { fields: { 'Items per page': 5 } });
  await signInAdmin(page);
  const { page: member, account } = await inviteUser(page, openPage, { name: 'Paging Pat' });
  for (let i = 0; i < 3; i++) {
    await signOut(member);
    await fillLogin(member, account);
    await expect(member).toHaveURL(/\/dashboard$/);
  }

  await member.goto(PATHS.activity);
  const rows = member.locator('table.data-table tbody tr');
  await expect(rows).toHaveCount(5);
  await member.getByRole('link', { name: 'Older activity' }).click();
  await expect(member).toHaveURL(/before_id=\d+/);
  await expect(rows).toHaveCount(2);
  await expect(member.getByRole('link', { name: 'Older activity' })).toHaveCount(0);
});
