import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OVERRIDE_SWITCHES } from '../../domain/settings.js';
import { formFromBody, formFromSettings } from '../../routes/pages/admin/settings.js';

test('formFromSettings shows a stored number as text, and the .env value when nothing is stored', () => {
  const switches = Object.fromEntries(OVERRIDE_SWITCHES.map(({ name }) => [name, true]));
  const form = formFromSettings({ switches, itemsPerPage: null });
  assert.equal(form.switches, switches);
  assert.equal(form.itemsPerPage, '');
  assert.equal(formFromSettings({ switches, itemsPerPage: null }, { itemsPerPage: 30 }).itemsPerPage, '30');
  assert.equal(formFromSettings({ switches, itemsPerPage: 12 }, { itemsPerPage: 30 }).itemsPerPage, '12');
});

test('formFromBody: a present checkbox is on, text fields are trimmed, missing or non-text fields are blank', () => {
  const [onSwitch, ...offSwitches] = OVERRIDE_SWITCHES;
  const form = formFromBody({ [onSwitch.name]: 'on', items_per_page: ' 24 ' });
  assert.equal(form.switches[onSwitch.name], true);
  for (const { name } of offSwitches) assert.equal(form.switches[name], false, name);
  assert.equal(form.itemsPerPage, '24');
  assert.equal(formFromBody({ items_per_page: ['x'] }).itemsPerPage, '');
  assert.equal(formFromBody({}).itemsPerPage, '');
});
