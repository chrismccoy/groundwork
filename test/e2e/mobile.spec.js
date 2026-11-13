import { USERS, expect, signIn, signInAdmin, test } from './support/fixtures.js';
import { expectInsideWidth, expectNoSidewaysScroll } from './support/layout.js';
import { PATHS } from '../../config/urls.js';

test('on a phone, the signed-in pages fit the screen without sideways scrolling', async ({ page }) => {
  await signIn(page, USERS.mobile);
  for (const path of [PATHS.dashboard, PATHS.activity, PATHS.account]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
  await page.goto(PATHS.dashboard);
  await expectInsideWidth(page, page.locator('[data-widget="app-start"]'), 'the placeholder card');
});

test('on a phone, the admin pages fit the screen and the nav strip reaches every page', async ({ page }) => {
  await signInAdmin(page);
  for (const path of [
    PATHS.admin.overview,
    PATHS.admin.activity,
    PATHS.admin.users,
    PATHS.admin.invites,
    PATHS.admin.settings,
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
  const strip = page.getByRole('navigation', { name: 'Main' }).last();
  await strip.getByRole('link', { name: /^Invites\b/ }).click();
  await expect(page).toHaveURL(PATHS.admin.invites);
});
