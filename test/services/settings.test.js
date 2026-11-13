import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from '../helpers/db.js';
import { createTransactionRunner } from '../../db/database.js';
import { createSettingsRepository } from '../../db/settings.repository.js';
import { createSettingsService } from '../../services/settings.service.js';
import { OVERRIDE_SWITCHES } from '../../domain/settings.js';
import { ValidationError } from '../../lib/errors.js';
import { insertBareUser } from '../helpers/accounts.js';
import { isPublicError } from '../helpers/assertions.js';

function setup() {
  const db = freshDb();
  const settings = createSettingsRepository(db);
  return { service: createSettingsService({ runInTransaction: createTransactionRunner(db), settings }), settings };
}

const OFF = Object.fromEntries(OVERRIDE_SWITCHES.map((s) => [s.name, false]));

test('a fresh database has every switch off and no saved number', () => {
  const { service } = setup();
  assert.deepEqual(service.current(), {
    switches: OFF,
    itemsPerPage: null,
    inviteDays: null,
    newAccounts: null,
    timeFormat: null,
  });
});

test('a save with no switches treats every switch as off instead of throwing', () => {
  const { service } = setup();
  service.save({ itemsPerPage: '40' }, null);
  assert.deepEqual(service.current().switches, OFF);
  assert.equal(service.current().itemsPerPage, 40);
});

test('items per page: saved as a whole number from 5 to 100; blank keeps nothing; out of range is refused', () => {
  const { service, settings } = setup();
  assert.equal(service.current().itemsPerPage, null);
  service.save({ switches: OFF, itemsPerPage: ' 40 ' }, null);
  assert.equal(service.current().itemsPerPage, 40);
  service.save({ switches: OFF, itemsPerPage: '' }, null);
  assert.equal(service.current().itemsPerPage, 40, 'a blank field keeps the stored number');
  for (const bad of ['4', '101', '2.5', 'ten', '-5']) {
    assert.throws(
      () => service.save({ switches: OFF, itemsPerPage: bad }, null),
      isPublicError(ValidationError, 'Enter a number from 5 to 100.'),
      bad,
    );
  }
  assert.equal(settings.get('items_per_page'), 40, 'refused saves write nothing');
});

test('turning the items-per-page switch on needs a number, typed now or saved before', () => {
  const { service, settings } = setup();
  const on = { ...OFF, override_items_per_page: true };
  assert.throws(() => service.save({ switches: on, itemsPerPage: '' }, null), /Enter a number from 5 to 100\./);
  assert.equal(settings.get('override_items_per_page'), null, 'nothing written');
  service.save({ switches: on, itemsPerPage: '15' }, null);
  service.save({ switches: on, itemsPerPage: '' }, null);
  assert.equal(service.current().itemsPerPage, 15);
  assert.equal(settings.get('override_items_per_page'), true);
});

function setupRecording(envValues = { itemsPerPage: 20 }) {
  const db = freshDb();
  const events = [];
  const service = createSettingsService({
    runInTransaction: createTransactionRunner(db),
    settings: createSettingsRepository(db),
    activityService: {
      record: (e) => events.push(e),
    },
    envValues,
  });
  return { service, events, admin: insertBareUser(db, { email: 'a@example.com', role: 'admin' }) };
}

test('activity: settingChanged is recorded once per changed value, with before and after', () => {
  const { service, events, admin } = setupRecording();
  service.save({ switches: { ...OFF, override_items_per_page: true }, itemsPerPage: '40' }, admin);
  assert.deepEqual(
    events.map((e) => [e.kind, e.actor, e.details]),
    [
      ['settingChanged', admin, 'Use custom items per page: off → on'],
      ['settingChanged', admin, 'Items per page: 20 (.env) → 40'],
    ],
  );
  events.length = 0;
  service.save({ switches: { ...OFF, override_items_per_page: true }, itemsPerPage: '25' }, admin);
  assert.deepEqual(
    events.map((e) => e.details),
    ['Items per page: 40 → 25'],
  );
});

test('activity: saving unchanged settings records nothing; a null actor is passed on (record() stores it as system)', () => {
  const { service, events, admin } = setupRecording();
  service.save({ switches: OFF, itemsPerPage: '40' }, admin);
  events.length = 0;
  service.save({ switches: OFF, itemsPerPage: '40' }, admin);
  service.save({ switches: OFF, itemsPerPage: '' }, admin);
  assert.deepEqual(events, []);
  service.save({ switches: OFF, itemsPerPage: '50' }, null);
  assert.deepEqual(
    events.map((e) => [e.actor, e.details]),
    [[null, 'Items per page: 40 → 50']],
  );
});

test('activity: an unset value is named by its .env value, or as .env when that is unknown', () => {
  const { service, events, admin } = setupRecording();
  service.save({ switches: OFF, itemsPerPage: '40' }, admin);
  assert.deepEqual(
    events.map((e) => e.details),
    ['Items per page: 20 (.env) → 40'],
  );
  const bare = setupRecording({});
  bare.service.save({ switches: OFF, itemsPerPage: '30' }, bare.admin);
  assert.deepEqual(
    bare.events.map((e) => e.details),
    ['Items per page: .env → 30'],
  );
});

test('time format: saved with the form, refused when unknown, and each change recorded by its labels', () => {
  const { service, events, admin } = setupRecording();
  assert.equal(service.current().timeFormat, null, 'nothing saved: the form shows the .env value');
  assert.throws(
    () => service.save({ switches: OFF, timeFormat: 'am' }, admin),
    isPublicError(ValidationError, 'Choose a time format: 24h or 12h.'),
  );
  assert.deepEqual(events, [], 'a refused save records nothing');
  service.save({ switches: OFF, timeFormat: '12h' }, admin);
  assert.equal(service.current().timeFormat, '12h');
  assert.deepEqual(
    events.map((e) => e.details),
    ['Time format: .env → 12-hour'],
  );
  events.length = 0;
  service.save({ switches: OFF }, admin);
  assert.equal(service.current().timeFormat, '12h', 'a form without the field keeps the stored value');
  assert.deepEqual(events, []);
});

test('new accounts: nothing when never saved, saved with the form, and each change recorded', () => {
  const { service, events, admin } = setupRecording({ allowNewAccounts: true });
  assert.equal(service.current().newAccounts, null);
  service.save({ switches: OFF, newAccounts: false }, admin);
  assert.equal(service.current().newAccounts, false);
  assert.deepEqual(
    events.map((e) => e.details),
    ['New accounts: on (.env) → off'],
  );
  events.length = 0;
  service.save({ switches: OFF }, admin);
  assert.equal(service.current().newAccounts, false, 'a form without the field keeps the stored value');
  assert.deepEqual(events, []);
});
