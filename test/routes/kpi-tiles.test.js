import { test } from 'node:test';
import assert from 'node:assert/strict';
import { USERS_LINE_ROLES, toKpiTiles } from '../../routes/view/kpi-tiles.js';
import { ROLES } from '../../domain/roles.js';

test('toKpiTiles: users, admins, disabled and pending invites, with stable data-stat keys and the users line', () => {
  const tiles = toKpiTiles({ userStats: { total: 5, byRole: { admin: 1, user: 4 }, disabled: 2 }, pendingInvites: 3 });
  assert.deepEqual(
    tiles.map((t) => [t.stat, t.label, t.value]),
    [
      ['users', 'Users', 5],
      ['admins', 'Admins', 1],
      ['disabled', 'Disabled', 2],
      ['invites', 'Pending invites', 3],
    ],
  );
  assert.equal(tiles[0].help, '1 admin, 4 user, 2 disabled');
});

test('toKpiTiles: a role with no users counts 0', () => {
  const [users, admins] = toKpiTiles({ userStats: { total: 0, byRole: {}, disabled: 0 }, pendingInvites: 0 });
  assert.equal(users.help, '0 admin, 0 user, 0 disabled');
  assert.equal(admins.value, 0);
});

test('toKpiTiles: every tile uses a tone kpi-card knows', () => {
  const tiles = toKpiTiles({ userStats: { total: 1, byRole: { admin: 1 }, disabled: 0 }, pendingInvites: 0 });
  for (const tile of tiles) assert.ok(['brand', 'green', 'amber'].includes(tile.tone), tile.stat);
});

test('USERS_LINE_ROLES names every role exactly once', () => {
  assert.deepEqual([...USERS_LINE_ROLES].sort(), [...ROLES].sort());
});
