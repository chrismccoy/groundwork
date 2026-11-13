import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { olderHref, startApp } from '../helpers/http.js';
import { PATHS } from '../../config/urls.js';

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

async function seedWorld() {
  const alice = await app.signedIn({ displayName: 'Alice Alpha' });
  const bob = await app.signedIn({ displayName: 'Bob Beta' });
  const admin = await app.signedIn({ role: 'admin', displayName: 'Ada Admin' });
  const { activityService: a } = app.context;
  const ua = 'Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0';
  a.record({ kind: 'passwordChanged', actor: alice.user, details: 'alice-own' });
  a.record({
    kind: 'inviteUsed',
    actor: 'visitor',
    subject: alice.user,
    details: 'alice-joined',
    ip: '198.51.100.24',
    userAgent: ua,
  });
  a.record({ kind: 'userRoleChanged', actor: admin.user, subject: alice.user, details: 'user → admin' });
  a.record({ kind: 'passwordChanged', actor: bob.user, details: 'Bob Secret' });
  a.record({ kind: 'inviteUsed', actor: 'visitor', subject: bob.user, ip: '203.0.113.99', userAgent: ua });
  a.record({ kind: 'userDisabled', actor: admin.user, subject: bob.user });
  a.record({ kind: 'signInFailed', actor: 'visitor', details: 'nobody@example.com', ip: '192.0.2.66' });
  a.record({ kind: 'settingChanged', actor: admin.user, details: 'Items per page: 25 → 40' });
  a.record({ kind: 'serverStarted', actor: 'system' });
  return { alice, bob, admin };
}

test('admin Activity lists every event newest first with When, Who, Area, What, Details, From and pill tones by event', async () => {
  const { admin } = await seedWorld();
  const { res, html } = await admin.get(PATHS.admin.activity);
  assert.equal(res.status, 200);
  for (const head of ['When', 'Who', 'Area', 'What', 'Details', 'From'])
    assert.match(html, new RegExp(`<th[^>]*>${head}</th>`));
  assert.match(html, /Alice Alpha/);
  assert.match(html, /Bob Beta/);
  assert.match(html, /Ada Admin/);
  assert.match(html, /198\.51\.100\.24 · Firefox/);
  assert.match(html, /203\.0\.113\.99/);
  assert.match(html, /192\.0\.2\.66/);
  assert.match(html, /Newest first · kept 90 days/);
  assert.ok(html.indexOf('Server started') < html.indexOf('Invite used'), 'newest first');
  const pillOf = (what) =>
    (html.match(/<tr>[\s\S]*?<\/tr>/g) ?? [])
      .find((row) => row.includes(`>${what}</td>`))
      ?.match(/<span class="pill[^"]*">[^<]*<\/span>/)?.[0];
  assert.equal(pillOf('Invite used'), '<span class="pill pill-green">Accounts</span>');
  assert.equal(pillOf('Server started'), '<span class="pill pill-green">System</span>');
  assert.equal(pillOf('User role changed'), '<span class="pill pill-amber">Accounts</span>');
  assert.equal(pillOf('Setting changed'), '<span class="pill pill-amber">Settings</span>');
  assert.equal(pillOf('Sign-in failed'), '<span class="pill pill-red">Security</span>');
  assert.equal(pillOf('User disabled'), '<span class="pill pill-red">Accounts</span>');
  assert.match(html, /aria-current="page"[^>]*>[\s\S]{0,200}Activity/);
});

test('admin Activity filters by person (actor or subject) and area; unknown values show everything', async () => {
  const { admin, alice } = await seedWorld();
  const byPerson = (await admin.get(`${PATHS.admin.activity}?person_id=${alice.user.id}`)).html;
  assert.match(byPerson, /alice-own/);
  assert.doesNotMatch(byPerson, /203\.0\.113\.99/);
  assert.match(byPerson, /198\.51\.100\.24/, 'her sign-up has her as subject');
  const byArea = (await admin.get(`${PATHS.admin.activity}?area=security`)).html;
  assert.match(byArea, /Sign-in failed/);
  assert.doesNotMatch(byArea, /Invite used/);
  for (const query of ['person_id=abc', 'area=nope', 'before_id=zzz', 'person_id=99999999']) {
    const { res, html } = await admin.get(`${PATHS.admin.activity}?${query}`);
    assert.equal(res.status, 200, query);
    if (!query.includes('99999999')) assert.match(html, /alice-own/, query);
  }
});

test('admin Activity offers a deleted user as a working Person filter, marked as deleted', async () => {
  const { admin } = await seedWorld();
  const dee = await app.signedIn({ displayName: 'Dee Gone' });
  app.context.activityService.record({ kind: 'passwordChanged', actor: dee.user, details: 'dee-own' });
  app.context.users.remove(dee.user.id);
  const { html } = await admin.get(PATHS.admin.activity);
  assert.match(html, new RegExp(`<option value="${dee.user.id}"[^>]*>\\s*Dee Gone \\(deleted\\)`));
  const byPerson = (await admin.get(`${PATHS.admin.activity}?person_id=${dee.user.id}`)).html;
  assert.match(byPerson, /dee-own/, 'the row itself, not just the option');
  assert.doesNotMatch(byPerson, /198\.51\.100\.24/, 'the deleted user is a working filter');
});

test('admin Activity pages with "Older activity" using before_id and keeps the filters in the link', async () => {
  const admin = await app.signedIn({ role: 'admin' });
  const size = app.context.effectiveConfigService.pageSize().value;
  for (let n = 0; n < size + 3; n++) {
    app.context.activityService.record({ kind: 'signInFailed', actor: 'visitor', details: `probe-${n}` });
  }
  const first = (await admin.get(`${PATHS.admin.activity}?area=security`)).html;
  const href = olderHref(first);
  assert.ok(href, 'older link');
  assert.match(href, /area=security/);
  assert.match(href, /before_id=\d+/);
  const second = (await admin.get(href)).html;
  assert.match(second, /probe-0/);
  assert.doesNotMatch(second, /probe-\d+[^]*Older activity/);
  assert.equal(olderHref(second), null);
});

test('a non-admin gets 404 on Admin → Activity', async () => {
  const user = await app.signedIn();
  assert.equal((await user.get(PATHS.admin.activity)).res.status, 404);
});

test("My activity shows only the user's own events and events about them, as You / Visitor / An admin, with no From column and no Security or System rows", async () => {
  const { alice } = await seedWorld();
  const { res, html } = await alice.get(PATHS.activity);
  assert.equal(res.status, 200);
  for (const head of ['When', 'Who', 'Area', 'What', 'Details'])
    assert.match(html, new RegExp(`<th[^>]*>${head}</th>`));
  assert.doesNotMatch(html, /<th[^>]*>From<\/th>/);
  assert.match(html, /alice-own/);
  assert.match(html, />You</);
  assert.match(html, />Visitor</);
  assert.match(html, />An admin</);
  assert.match(html, /Newest first · kept 90 days/);
  for (const secret of [
    'Bob Secret',
    'Bob Beta',
    'Ada Admin',
    '198.51.100.24',
    '203.0.113.99',
    '192.0.2.66',
    'Firefox',
    'Sign-in failed',
    'Server started',
    'Setting changed',
    'nobody@example.com',
  ]) {
    assert.ok(!html.includes(secret), `must not show ${secret}`);
  }
  assert.doesNotMatch(html, /<option[^>]*>(Security|System)</);
  assert.doesNotMatch(html, /name="person_id"/);
});

test('?person_id= is ignored on My activity, and ?area=security or system shows nothing', async () => {
  const { alice, bob } = await seedWorld();
  const person = (await alice.get(`${PATHS.activity}?person_id=${bob.user.id}`)).html;
  assert.ok(!person.includes('Bob Secret') && !person.includes('Bob Beta'));
  assert.match(person, /alice-own/, 'person_id is ignored, own events still show');
  const security = (await alice.get(`${PATHS.activity}?area=security`)).html;
  assert.ok(!security.includes('Sign-in failed') && !security.includes('192.0.2.66'));
  const system = (await alice.get(`${PATHS.activity}?area=system`)).html;
  assert.ok(!system.includes('Server started'));
});

test('My activity shows an empty state when there is nothing', async () => {
  const fresh = await app.signedIn();
  const { html } = await fresh.get(`${PATHS.activity}?area=settings`);
  assert.match(html, /No activity/);
});
