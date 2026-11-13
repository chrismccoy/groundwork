import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN, USER, ROLES, ROLE_LABELS, isAdmin, isRole } from '../../domain/roles.js';
import { OVERRIDE_SWITCHES, SETTING_KEYS } from '../../domain/settings.js';
import { TUNABLES, envTunable, isTunableValue, storedTunable, tunableMessage } from '../../domain/limits.js';

test('roles: the two roles, isRole and isAdmin', () => {
  assert.deepEqual(ROLES, [USER, ADMIN]);
  assert.ok(isRole('user') && isRole('admin'));
  for (const bad of ['root', '', null, undefined, 'Admin']) assert.equal(isRole(bad), false, String(bad));
  assert.equal(isAdmin({ role: 'admin' }), true);
  assert.equal(isAdmin({ role: 'user' }), false);
  assert.equal(isAdmin(null), false);
});

test('every role has a label', () => {
  assert.deepEqual(
    ROLES.map((role) => ROLE_LABELS[role]),
    ['User', 'Admin'],
  );
});

test('the override switches: one per tunable number, worded from its label and .env name, then new accounts and the time format', () => {
  assert.deepEqual(OVERRIDE_SWITCHES, [
    {
      name: SETTING_KEYS.overrideItemsPerPage,
      title: 'Use custom items per page',
      help: 'Use the number saved below instead of ITEMS_PER_PAGE from .env.',
    },
    {
      name: 'override_invite_days',
      title: 'Use custom invite lifetime (days)',
      help: 'Use the number saved below instead of INVITE_DAYS from .env.',
    },
    {
      name: SETTING_KEYS.overrideNewAccounts,
      title: 'Use custom new accounts setting',
      help: 'Use the "New accounts" switch below instead of ALLOW_NEW_ACCOUNTS from .env.',
    },
    {
      name: SETTING_KEYS.overrideTimeFormat,
      title: 'Use custom time format',
      help: 'Use the "Time format" chosen below instead of TIME_FORMAT from .env.',
    },
  ]);
});

test('the stored reader keeps only a value in range for each tunable', () => {
  assert.equal(storedTunable({ items_per_page: 40 }, 'itemsPerPage'), 40);
  assert.equal(storedTunable({ items_per_page: 4 }, 'itemsPerPage'), null);
  assert.equal(storedTunable({}, 'itemsPerPage'), null);
  assert.equal(storedTunable({ invite_days: 90 }, 'inviteDays'), 90);
  assert.equal(storedTunable({ invite_days: 91 }, 'inviteDays'), null);
});

test('TUNABLES lists items per page and invite lifetime with their stored keys', () => {
  assert.deepEqual(Object.keys(TUNABLES), ['itemsPerPage', 'inviteDays']);
  assert.deepEqual(
    { ...TUNABLES.inviteDays },
    {
      env: 'INVITE_DAYS',
      defaultValue: 7,
      min: 1,
      max: 90,
      label: 'Invite lifetime (days)',
      card: 'Invites',
      help: 'How long a new invite link works; invites already made keep their own expiry.',
      settingKey: 'invite_days',
      overrideKey: 'override_invite_days',
    },
  );
  assert.deepEqual(
    { settingKey: TUNABLES.itemsPerPage.settingKey, overrideKey: TUNABLES.itemsPerPage.overrideKey },
    { settingKey: 'items_per_page', overrideKey: 'override_items_per_page' },
  );
  assert.equal(SETTING_KEYS.itemsPerPage, 'items_per_page');
  assert.ok(Object.isFrozen(TUNABLES.itemsPerPage));
});

test('one validator, message and stored reader serve every tunable', () => {
  assert.equal(tunableMessage('itemsPerPage'), 'Enter a number from 5 to 100.');
  assert.equal(tunableMessage('inviteDays'), 'Enter a number from 1 to 90.');
  assert.equal(isTunableValue('itemsPerPage', 100), true);
  assert.equal(isTunableValue('itemsPerPage', 101), false);
  assert.equal(isTunableValue('itemsPerPage', 5.5), false);
  assert.equal(isTunableValue('toString', 1), false, 'inherited names are not tunables');
  assert.equal(storedTunable({ items_per_page: 40 }, 'itemsPerPage'), 40);
  assert.equal(storedTunable({ items_per_page: 9999 }, 'itemsPerPage'), null);
});

test('envTunable reads a tunable from the configuration by its name', () => {
  assert.equal(envTunable({ itemsPerPage: 30 }, 'itemsPerPage'), 30);
  assert.equal(envTunable({}, 'itemsPerPage'), undefined);
});
