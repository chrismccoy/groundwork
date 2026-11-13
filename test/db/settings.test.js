import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from '../helpers/db.js';
import { fakeClock } from '../helpers/clock.js';
import { SETTING_KEYS } from '../../domain/settings.js';
import { createSettingsRepository } from '../../db/settings.repository.js';
import { recordingLogger } from '../helpers/logger.js';

test('settings round-trips booleans and strings', () => {
  const settings = createSettingsRepository(freshDb());
  const on = SETTING_KEYS.overrideItemsPerPage;
  const override = 'override_other';
  const text = SETTING_KEYS.itemsPerPage;
  settings.set(on, true);
  settings.set(text, 'hello');
  settings.set(override, false);
  assert.equal(settings.get(on), true);
  assert.equal(settings.get(override), false);
  assert.equal(settings.get(text), 'hello');
  assert.equal(settings.get('missing'), null, 'a missing setting is null, like every other finder');
  settings.set(text, 'hi');
  assert.deepEqual(settings.all(), {
    [on]: true,
    [text]: 'hi',
    [override]: false,
  });
});

test('settings stamp times from the injected clock', () => {
  const db = freshDb();
  const at = '2026-03-04T05:06:07.000Z';
  const settings = createSettingsRepository(db, fakeClock(at));
  settings.set('override_items_per_page', true);
  assert.equal(
    db.prepare("SELECT updated_at FROM settings WHERE key = 'override_items_per_page'").get().updated_at,
    at,
  );
});

test('a stored value that is not valid JSON reads as unset and is logged, without breaking the other settings', () => {
  const db = freshDb();
  const { logger, warn } = recordingLogger();
  const settings = createSettingsRepository(db, { logger });
  settings.set(SETTING_KEYS.overrideItemsPerPage, true);
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('broken', '{not json', '2026-01-01')").run();
  assert.deepEqual(settings.all(), { [SETTING_KEYS.overrideItemsPerPage]: true });
  assert.equal(settings.get('broken'), null);
  assert.equal(warn.length, 1, 'a broken row is logged once');
  assert.equal(warn[0][1].key, 'broken');
});
