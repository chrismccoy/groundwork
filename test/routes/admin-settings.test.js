import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attrsOf, elementByAttr, startApp, tagsWith, textOf } from '../helpers/http.js';
import { OVERRIDE_SWITCHES } from '../../domain/settings.js';
import { SETTING_KEYS } from '../../domain/settings.js';
import { PATHS } from '../../config/urls.js';
import { TUNABLES } from '../../domain/limits.js';

const SETTINGS = PATHS.admin.settings;

async function startWithAdmin(t, env = {}) {
  const app = await startApp(env);
  t.after(() => app.close());
  return { app, admin: await app.signedIn({ role: 'admin' }) };
}

const itemsPerPageInEffect = (html) => textOf(elementByAttr(html, 'data-tunable', 'itemsPerPage'));

test('non-admin gets 404', async (t) => {
  const { app } = await startWithAdmin(t);
  const s = await app.signedIn();
  assert.equal((await app.get(s, SETTINGS)).res.status, 404);
  assert.equal((await app.post(s, SETTINGS)).res.status, 404);
});

test('page renders no-store with the switches and the items-per-page status', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const { res, html } = await app.get(admin, SETTINGS);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(html, /autocomplete="off"/);
  for (const n of OVERRIDE_SWITCHES.map((sw) => sw.name)) {
    assert.ok(html.includes(`name="${n}"`), n);
  }
  assert.equal(itemsPerPageInEffect(html), '25 (.env)');
});

test('the save bar: pinned and hidden until a change, it saves the settings form; no-JS keeps its own button', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const { html } = await app.get(admin, SETTINGS);
  assert.equal(attrsOf(html, 'id', 'settings-form').tag, 'form');
  const bar = attrsOf(html, 'data-save-bar');
  assert.equal(bar['data-save-bar'], 'settings-form');
  assert.ok('hidden' in bar, 'hidden until a change');
  const saveButtons = tagsWith(html, 'form', 'settings-form');
  assert.equal(saveButtons.length, 1);
  assert.equal(saveButtons[0].attrs.type, 'submit');
  assert.match(textOf(elementByAttr(html, 'data-save-bar')), /Discard\s+Save settings/);
  assert.ok(elementByAttr(html, 'data-leave-dialog'), 'the leave dialog');
  assert.equal(attrsOf(html, 'src', '/js/save-bar.js')?.tag, 'script');
  assert.match(html, /<noscript><button type="submit" class="btn btn-primary">Save settings<\/button><\/noscript>/);
});

test('saving a switch and a page size succeeds with a 303 notice', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const r = await app.post(admin, SETTINGS, { override_items_per_page: 'on', items_per_page: '40' });
  assert.equal(r.res.status, 303);
  assert.match(r.res.headers.get('location'), /^\/admin\/settings\?notice=saved$/);
  assert.equal(app.context.settings.get(SETTING_KEYS.overrideItemsPerPage), true);
  assert.equal(app.context.settings.get(SETTING_KEYS.itemsPerPage), 40);
  const page = await app.get(admin, `${SETTINGS}?notice=saved`);
  assert.match(page.html, /Settings saved/);
  assert.equal(itemsPerPageInEffect(page.html), '40 (Settings)');
});

test('fields with nothing saved show the .env value; sent back unchanged with the switch off, it is not stored', async (t) => {
  const { app, admin } = await startWithAdmin(t, { ITEMS_PER_PAGE: '20' });
  const { html } = await app.get(admin, SETTINGS);
  assert.equal(attrsOf(html, 'id', 'items_per_page').value, '20');

  const shown = await app.post(admin, SETTINGS, { items_per_page: '20' });
  assert.equal(shown.res.status, 303);
  assert.equal(app.context.settings.get(SETTING_KEYS.itemsPerPage), null);

  await app.post(admin, SETTINGS, { items_per_page: '15' });
  assert.equal(app.context.settings.get(SETTING_KEYS.itemsPerPage), 15);
  assert.deepEqual(app.context.effectiveConfigService.pageSize(), { value: 20, source: 'env' }, 'saved but switch off');
  const after = await app.get(admin, SETTINGS);
  assert.equal(attrsOf(after.html, 'id', 'items_per_page').value, '15', 'a saved value shows over .env');
});

test('an out-of-range page size is 400 and nothing is saved', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const r = await app.post(admin, SETTINGS, { override_items_per_page: 'on', items_per_page: '3' });
  assert.equal(r.res.status, 400);
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  assert.match(r.html, /Enter a number from 5 to 100\./);
  assert.equal(app.context.settings.get(SETTING_KEYS.overrideItemsPerPage), null);
});

test('items per page: the field, the switch and the .env size; a bad number answers 400 and keeps what was typed', async (t) => {
  const { app, admin } = await startWithAdmin(t, { ITEMS_PER_PAGE: '30' });
  let r = await app.get(admin, SETTINGS);
  assert.equal(attrsOf(r.html, 'name', 'items_per_page')?.tag, 'input');
  assert.equal(attrsOf(r.html, 'name', 'override_items_per_page')?.tag, 'input');
  assert.equal(itemsPerPageInEffect(r.html), '30 (.env)');

  r = await app.post(admin, SETTINGS, { override_items_per_page: 'on', items_per_page: '500' });
  assert.equal(r.res.status, 400);
  assert.match(r.html, /Enter a number from 5 to 100\./);
  assert.equal(attrsOf(r.html, 'name', 'items_per_page').value, '500', 'the form keeps what was typed');
  assert.equal(app.context.settingsService.current().itemsPerPage, null);

  await app.post(admin, SETTINGS, { override_items_per_page: 'on', items_per_page: '40' });
  r = await app.get(admin, SETTINGS);
  assert.equal(itemsPerPageInEffect(r.html), '40 (Settings)');
});

test('time format: a button choice saved with its switch, shown in effect and used on the activity page', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const first = await app.get(admin, SETTINGS);
  assert.deepEqual(
    tagsWith(first.html, 'name', 'time_format').map((tag) => tag.attrs.value),
    ['24h', '12h'],
  );
  assert.equal(textOf(elementByAttr(first.html, 'data-time-format')), '24-hour (.env)');
  const r = await app.post(admin, SETTINGS, { override_time_format: 'on', time_format: '12h' });
  assert.equal(r.res.status, 303);
  const after = await app.get(admin, SETTINGS);
  assert.equal(textOf(elementByAttr(after.html, 'data-time-format')), '12-hour (Settings)');
  assert.ok('checked' in attrsOf(after.html, 'value', '12h'), 'the saved choice is checked');
  const activity = await app.get(admin, PATHS.activity);
  assert.match(activity.html, /\d{1,2}:\d{2} (AM|PM) UTC/);
  const bad = await app.post(admin, SETTINGS, { override_time_format: 'on', time_format: 'am' });
  assert.equal(bad.res.status, 400);
  assert.match(bad.html, /Choose a time format: 24h or 12h\./);
});

test('invite lifetime: a number field saved with its switch, shown in effect and on the Invites page', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const first = await app.get(admin, SETTINGS);
  assert.equal(attrsOf(first.html, 'id', 'invite_days').value, '7', 'the .env value when none is saved');
  assert.equal(textOf(elementByAttr(first.html, 'data-tunable', 'inviteDays')), '7 (.env)');
  assert.match((await app.get(admin, PATHS.admin.invites)).html, /valid for 7 days/);
  const r = await app.post(admin, SETTINGS, { override_invite_days: 'on', invite_days: '14' });
  assert.equal(r.res.status, 303);
  const after = await app.get(admin, SETTINGS);
  assert.equal(textOf(elementByAttr(after.html, 'data-tunable', 'inviteDays')), '14 (Settings)');
  assert.match((await app.get(admin, PATHS.admin.invites)).html, /valid for 14 days/);
  const bad = await app.post(admin, SETTINGS, { override_invite_days: 'on', invite_days: '91' });
  assert.equal(bad.res.status, 400);
  assert.match(bad.html, /Enter a number from 1 to 90\./);
});

test('every TUNABLES entry has a config value, an .env value for logging, a status row and a settings field', async (t) => {
  const { app, admin } = await startWithAdmin(t);
  const { html } = await app.get(admin, SETTINGS);
  const status = app.context.effectiveConfigService.status();
  const envValues = app.context.settingsService.envValues();
  for (const [name, def] of Object.entries(TUNABLES)) {
    assert.equal(app.context.config[name], def.defaultValue, `config.${name}`);
    assert.equal(envValues[name], def.defaultValue, `envValues.${name}`);
    assert.deepEqual(status[name], { value: def.defaultValue, source: 'env' }, `status.${name}`);
    assert.equal(attrsOf(html, 'id', def.settingKey)?.tag, 'input', `${name} field`);
    assert.equal(textOf(elementByAttr(html, 'data-tunable', name)), `${def.defaultValue} (.env)`, `${name} in effect`);
  }
});
