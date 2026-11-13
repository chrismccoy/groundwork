import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTING_KEYS } from '../../domain/settings.js';
import { TUNABLES } from '../../domain/limits.js';
import { freshDb } from '../helpers/db.js';
import { createSettingsRepository } from '../../db/settings.repository.js';
import { createEffectiveConfigService } from '../../services/effective-config.service.js';
import { testConfig } from '../helpers/context.js';

function setup(env = {}) {
  const settings = createSettingsRepository(freshDb());
  const effectiveConfig = createEffectiveConfigService({ settings, config: testConfig(env) });
  return { settings, effectiveConfig };
}

test('items per page: ITEMS_PER_PAGE unless the switch is on with a valid saved number', () => {
  const { settings, effectiveConfig } = setup({ ITEMS_PER_PAGE: '30' });
  assert.deepEqual(effectiveConfig.pageSize(), { value: 30, source: 'env' });
  settings.set(SETTING_KEYS.itemsPerPage, 60);
  assert.deepEqual(effectiveConfig.pageSize(), { value: 30, source: 'env' }, 'saved but switch off');
  settings.set(SETTING_KEYS.overrideItemsPerPage, true);
  assert.deepEqual(effectiveConfig.pageSize(), { value: 60, source: 'settings' });
  settings.set(SETTING_KEYS.itemsPerPage, 500);
  assert.deepEqual(effectiveConfig.pageSize(), { value: 30, source: 'env' }, 'an out-of-range stored value is ignored');
  assert.deepEqual(effectiveConfig.status().itemsPerPage, { value: 30, source: 'env' });
});

test('status reads the settings once', () => {
  let allCalls = 0;
  const effectiveConfig = createEffectiveConfigService({
    settings: {
      all: () => {
        allCalls += 1;
        return {};
      },
    },
    config: testConfig({ ITEMS_PER_PAGE: '25' }),
  });
  assert.deepEqual(effectiveConfig.status().itemsPerPage, { value: 25, source: 'env' });
  assert.equal(allCalls, 1);
});

test('time format: TIME_FORMAT unless its switch is on; then the saved format', () => {
  const { settings, effectiveConfig } = setup({ TIME_FORMAT: '12h' });
  assert.deepEqual(effectiveConfig.timeFormat(), { value: '12h', source: 'env' });
  settings.set(SETTING_KEYS.timeFormat, '24h');
  assert.deepEqual(effectiveConfig.timeFormat(), { value: '12h', source: 'env' }, 'saved but switch off');
  settings.set(SETTING_KEYS.overrideTimeFormat, true);
  assert.deepEqual(effectiveConfig.timeFormat(), { value: '24h', source: 'settings' });
  settings.set(SETTING_KEYS.timeFormat, 'gone');
  assert.deepEqual(effectiveConfig.timeFormat(), { value: '24h', source: 'settings' }, 'an unknown saved key');
  assert.deepEqual(effectiveConfig.status().timeFormat, { value: '24h', source: 'settings' });
  assert.deepEqual(setup().effectiveConfig.timeFormat(), { value: '24h', source: 'env' }, '24h by default');
});

test('invite lifetime: INVITE_DAYS unless the switch is on with a valid saved number', () => {
  const { settings, effectiveConfig } = setup({ INVITE_DAYS: '10' });
  assert.deepEqual(effectiveConfig.inviteDays(), { value: 10, source: 'env' });
  settings.set(TUNABLES.inviteDays.settingKey, 30);
  assert.deepEqual(effectiveConfig.inviteDays(), { value: 10, source: 'env' }, 'saved but switch off');
  settings.set(TUNABLES.inviteDays.overrideKey, true);
  assert.deepEqual(effectiveConfig.inviteDays(), { value: 30, source: 'settings' });
  settings.set(TUNABLES.inviteDays.settingKey, 91);
  assert.deepEqual(
    effectiveConfig.inviteDays(),
    { value: 10, source: 'env' },
    'an out-of-range stored value is ignored',
  );
  assert.deepEqual(effectiveConfig.status().inviteDays, { value: 10, source: 'env' });
});

test('new accounts: ALLOW_NEW_ACCOUNTS unless its switch is on; then the saved switch, on unless saved off', () => {
  const { settings, effectiveConfig } = setup({ ALLOW_NEW_ACCOUNTS: 'false' });
  assert.deepEqual(effectiveConfig.newAccountsOpen(), { value: false, source: 'env' });
  settings.set(SETTING_KEYS.newAccounts, true);
  assert.deepEqual(effectiveConfig.newAccountsOpen(), { value: false, source: 'env' }, 'saved but switch off');
  settings.set(SETTING_KEYS.overrideNewAccounts, true);
  assert.deepEqual(effectiveConfig.newAccountsOpen(), { value: true, source: 'settings' });
  settings.set(SETTING_KEYS.newAccounts, false);
  assert.deepEqual(effectiveConfig.newAccountsOpen(), { value: false, source: 'settings' });
  assert.deepEqual(effectiveConfig.status().newAccounts, { value: false, source: 'settings' });
  assert.deepEqual(setup().effectiveConfig.newAccountsOpen(), { value: true, source: 'env' }, 'open by default');
  const unsaved = setup({ ALLOW_NEW_ACCOUNTS: 'false' });
  unsaved.settings.set(SETTING_KEYS.overrideNewAccounts, true);
  assert.deepEqual(
    unsaved.effectiveConfig.newAccountsOpen(),
    { value: true, source: 'settings' },
    'on unless saved off',
  );
});
