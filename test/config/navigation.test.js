import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAV_GROUPS, isNavActive, navFor } from '../../config/navigation.js';

test('the main group lists Dashboard, My activity and Account in order', () => {
  const main = NAV_GROUPS.find((group) => !group.admin);
  assert.deepEqual(
    main.links.map((link) => link.label),
    ['Dashboard', 'My activity', 'Account'],
  );
});

test('the admin group lists Overview, Activity, Users, Invites and Settings', () => {
  const admin = NAV_GROUPS.find((group) => group.admin);
  assert.deepEqual(
    admin.links.map((link) => link.label),
    ['Overview', 'Activity', 'Users', 'Invites', 'Settings'],
  );
  assert.deepEqual(
    admin.links.filter((l) => l.badgeKey).map((l) => l.badgeKey),
    ['allActivity', 'users', 'invites'],
  );
  assert.deepEqual(
    [NAV_GROUPS[0].links.find((l) => l.label === 'My activity'), admin.links.find((l) => l.label === 'Activity')].map(
      (l) => [l.href, l.icon],
    ),
    [
      ['/dashboard/activity', 'fa-solid fa-clock-rotate-left'],
      ['/admin/activity', 'fa-solid fa-clock-rotate-left'],
    ],
  );
});

test('navFor shows the admin group to admins only, and nothing when signed out', () => {
  assert.deepEqual(
    navFor({ role: 'user' }).map((g) => g.key),
    ['main'],
  );
  assert.deepEqual(
    navFor({ role: 'admin' }).map((g) => g.key),
    ['main', 'admin'],
  );
  assert.deepEqual(navFor(null), []);
});

test('a link is active on its own path, and on activeOn prefixes unless activeExcept matches', () => {
  const links = NAV_GROUPS.find((g) => g.key === 'main').links;
  const active = (path) => links.filter((link) => isNavActive(link, path)).map((link) => link.key);
  assert.deepEqual(active('/dashboard'), ['dashboard']);
  assert.deepEqual(active('/dashboard/activity'), ['activity']);
  const link = { href: '/things', activeOn: ['/things/'], activeExcept: ['/things/new'] };
  assert.equal(isNavActive(link, '/things'), true);
  assert.equal(isNavActive(link, '/things/12'), true);
  assert.equal(isNavActive(link, '/things/new'), false);
  assert.equal(isNavActive(link, '/things/new/step'), false);
  assert.equal(isNavActive(link, '/other'), false);
});
