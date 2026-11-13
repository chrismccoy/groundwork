import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attrsOf, elementByAttr, startApp, textOf } from '../helpers/http.js';
import { PATHS, PATH_TO } from '../../config/urls.js';
import { activityLog } from '../helpers/activity.js';
import { TEST_PASSWORD } from '../helpers/constants.js';

async function startClosed(t) {
  const app = await startApp({ ALLOW_NEW_ACCOUNTS: 'false' });
  t.after(() => app.close());
  const admin = await app.signedIn({ role: 'admin' });
  return { app, admin };
}

const signUp = { display_name: 'New', email: 'new@example.com', password: 'a long enough password' };

test('with ALLOW_NEW_ACCOUNTS=false alone, the invite page is closed and a sign-up is refused with 403', async (t) => {
  const { app, admin } = await startClosed(t);
  assert.equal(app.context.invitesService.closed(), true, '.env alone closes new accounts');
  const token = 'closed-token';
  app.context.invites.insert({
    token,
    role: 'user',
    label: null,
    createdBy: admin.user.id,
    expiresAt: '2999-01-01T00:00:00.000Z',
    tokenEnc: null,
  });
  const page = await app.request(PATH_TO.invite(token));
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /New accounts are closed\./);
  assert.match(html, /Ask the admin to open new accounts\./);
  assert.equal(attrsOf(html, 'name', 'password'), null, 'no sign-up form');

  const before = app.context.users.all().length;
  const { res, html: refused } = await app.postAnonymous(PATH_TO.invite(token), signUp, { pagePath: PATHS.login });
  assert.equal(res.status, 403);
  assert.match(refused, /New accounts are closed\./);
  assert.equal(app.context.users.all().length, before, 'no user is created');
  assert.equal(activityLog(app.context, { kinds: ['newAccountRefused'] }).length, 1);

  const user = await app.createUser({ email: 'old@example.com' });
  const signedIn = await app.postAnonymous(PATHS.login, { email: user.email, password: TEST_PASSWORD });
  assert.equal(signedIn.res.status, 303, 'signing in still works');
});

test('while closed, Admin → Invites explains why, disables creating, and still lists pending invites', async (t) => {
  const app = await startApp({ SETTINGS_ENC_KEY: 'ab'.repeat(32) });
  t.after(() => app.close());
  const admin = await app.signedIn({ role: 'admin' });
  app.context.invitesService.create({ role: 'user', label: 'Kept pending', createdBy: admin.user.id });
  const open = await app.get(admin, PATHS.admin.invites);
  assert.equal(elementByAttr(open.html, 'data-new-accounts-closed'), null, 'no notice while open');

  await app.post(admin, PATHS.admin.settings, { override_new_accounts: 'on' });
  const { html } = await app.get(admin, PATHS.admin.invites);
  const notice = elementByAttr(html, 'data-new-accounts-closed');
  assert.ok(notice, 'the closed notice is shown');
  assert.match(textOf(notice), /New accounts are closed/);
  assert.match(notice, new RegExp(`href="${PATHS.admin.settings}"`));
  assert.match(html, /<fieldset disabled/);
  assert.match(html, /Kept pending/);
  assert.match(html, /Revoke/);
  assert.match(html, /data-copy-link=/, 'a pending link can still be copied');

  const refused = await app.post(admin, PATHS.admin.invites, { role: 'user', label: 'x' });
  assert.equal(refused.res.status, 400);
  assert.match(
    refused.html,
    /New accounts are closed, so invites cannot be created\. Open them in Settings or with ALLOW_NEW_ACCOUNTS in \.env\./,
  );
  assert.match(textOf(notice), /ALLOW_NEW_ACCOUNTS/, 'the notice names the .env way too');
});

test('Settings: the New accounts switch saves with its override, shows in effect, and is logged', async (t) => {
  const app = await startApp();
  t.after(() => app.close());
  const admin = await app.signedIn({ role: 'admin' });
  const first = await app.get(admin, PATHS.admin.settings);
  assert.ok('checked' in attrsOf(first.html, 'name', 'new_accounts'), 'on when never saved');
  assert.equal(textOf(elementByAttr(first.html, 'data-new-accounts')), 'On (.env)');

  const r = await app.post(admin, PATHS.admin.settings, { override_new_accounts: 'on' });
  assert.equal(r.res.status, 303);
  const after = await app.get(admin, PATHS.admin.settings);
  assert.ok(!('checked' in attrsOf(after.html, 'name', 'new_accounts')));
  assert.equal(textOf(elementByAttr(after.html, 'data-new-accounts')), 'Off (Settings)');
  assert.deepEqual(
    activityLog(app.context, { kinds: ['settingChanged'] }).map((row) => row.details),
    ['Use custom new accounts setting: off → on', 'New accounts: on (.env) → off'],
  );
  assert.equal(app.context.invitesService.closed(), true);
});

test('with .env closing accounts and 12-hour time, the settings form starts from those values, so switching an override on changes nothing', async (t) => {
  const app = await startApp({ ALLOW_NEW_ACCOUNTS: 'false', TIME_FORMAT: '12h' });
  t.after(() => app.close());
  const admin = await app.signedIn({ role: 'admin' });
  const { html } = await app.get(admin, PATHS.admin.settings);
  assert.ok(!('checked' in attrsOf(html, 'name', 'new_accounts')), 'the toggle shows the .env value: off');
  assert.ok('checked' in attrsOf(html, 'value', '12h'), 'the choice shows the .env value: 12-hour');

  const saved = await app.post(admin, PATHS.admin.settings, {
    override_new_accounts: 'on',
    override_time_format: 'on',
    time_format: '12h',
  });
  assert.equal(saved.res.status, 303);
  assert.equal(app.context.invitesService.closed(), true, 'accounts stay closed');
  assert.deepEqual(app.context.effectiveConfigService.timeFormat(), { value: '12h', source: 'settings' });
});

test('a switch or choice sent back at its .env value with its override off is not stored, like a number', async (t) => {
  const app = await startApp({ ALLOW_NEW_ACCOUNTS: 'false', TIME_FORMAT: '12h' });
  t.after(() => app.close());
  const admin = await app.signedIn({ role: 'admin' });
  await app.post(admin, PATHS.admin.settings, { time_format: '12h' });
  assert.equal(app.context.settings.get('new_accounts'), null);
  assert.equal(app.context.settings.get('time_format'), null);
  assert.deepEqual(activityLog(app.context, { kinds: ['settingChanged'] }), []);
});
