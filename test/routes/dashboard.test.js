import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { elementByAttr, elementsByTag, startApp, textOf } from '../helpers/http.js';
import { assertSignInRedirect } from '../helpers/assertions.js';
import { PATHS } from '../../config/urls.js';

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

test('dashboard routes require sign-in', async () => {
  await assertSignInRedirect(app, PATHS.dashboard);
});

test('dashboard shows the app placeholder and recent activity, and no statistic tiles', async () => {
  const s = await app.signedIn();
  const { res, html } = await app.get(s, PATHS.dashboard);
  assert.equal(res.status, 200);
  const placeholder = elementByAttr(html, 'data-widget', 'app-start');
  assert.ok(placeholder, 'the placeholder card is drawn');
  assert.match(textOf(placeholder), /Your app starts here/);
  assert.match(textOf(placeholder), /views\/pages\/dashboard\.ejs/);
  assert.ok(elementByAttr(html, 'data-widget', 'activity'), 'the Recent activity card is drawn');
  assert.doesNotMatch(html, /data-stat=/);
  assert.doesNotMatch(html, /href="\/admin/, 'a user sees no admin links');
});

test('admins see the same dashboard and the admin navigation', async () => {
  const admin = await app.signedIn({ role: 'admin' });
  const { res, html } = await app.get(admin, PATHS.dashboard);
  assert.equal(res.status, 200);
  assert.ok(elementByAttr(html, 'data-widget', 'app-start'));
  for (const path of [PATHS.admin.overview, PATHS.admin.users, PATHS.admin.invites, PATHS.admin.settings]) {
    assert.match(html, new RegExp(`href="${path}"`), path);
  }
});

test("the dashboard shows the user's five latest My activity entries, newest first, with a link to all", async () => {
  const s = await app.signedIn();
  const other = await app.signedIn();
  const { activityService } = app.context;
  for (let i = 1; i <= 6; i++) {
    activityService.record({ kind: 'passwordChanged', actor: s.user, details: `Trip ${i}` });
  }
  activityService.record({ kind: 'passwordChanged', actor: other.user, details: 'Not mine' });
  activityService.record({ kind: 'signInFailed', actor: 'visitor', details: 'x@example.com', ip: '192.0.2.9' });
  const { html } = await app.get(s, '/dashboard');
  const card = elementByAttr(html, 'data-widget', 'activity');
  assert.ok(card, 'the Recent activity card is drawn');
  assert.match(textOf(card), /Recent activity/);
  assert.match(card, /href="\/dashboard\/activity"/);
  const rows = elementsByTag(card, 'tr').slice(1).map(textOf);
  assert.equal(rows.length, 5);
  assert.match(rows[0], /Password changed.*Trip 6/);
  assert.match(rows[4], /Trip 2/);
  assert.ok(!card.includes('Not mine') && !card.includes('Sign-in failed') && !card.includes('192.0.2.9'));
  assert.ok(!/<th[^>]*>From<\/th>/.test(card), 'no From column');
});

test('a user with no activity sees the empty state in the Recent activity card', async () => {
  const mark = app.context.activity.lastId();
  const s = await app.signedIn();
  app.context.activity.deleteAfter(mark);
  const card = elementByAttr((await app.get(s, '/dashboard')).html, 'data-widget', 'activity');
  assert.match(textOf(card), /No activity yet\./);
});
