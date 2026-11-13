import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import ejs from 'ejs';
import { PROJECT_ROOT } from '../../config/root.js';
import { APP_LOCALS } from '../../routes/view/app-locals.js';
import { attrsOf, tagsWith } from '../helpers/html.js';
import { BRAND } from '../../config/brand.js';

const render = (name, locals) =>
  ejs.renderFile(path.join(PROJECT_ROOT, 'views', 'partials', `${name}.ejs`), { ...APP_LOCALS, ...locals });

const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

test('role-select: the select is #role with the given role selected, whatever the page holds', async () => {
  const html = await render('admin/role-select', { selected: 'user', roleSelect: { selected: 'admin' } });
  assert.deepEqual(ids(html), ['role']);
  assert.ok('selected' in attrsOf(html, 'value', 'admin'));
  assert.equal('selected' in attrsOf(html, 'value', 'user'), false);
});

test('pill: each tone gets its class, neutral the plain grey pill', async () => {
  assert.equal(
    (await render('pill', { pill: { text: 'Live', tone: 'green' } })).trim(),
    '<span class="pill pill-green">Live</span>',
  );
  assert.equal(
    (await render('pill', { pill: { text: 'used', tone: 'amber' } })).trim(),
    '<span class="pill pill-amber">used</span>',
  );
  assert.equal(
    (await render('pill', { pill: { text: 'Disabled', tone: 'red' } })).trim(),
    '<span class="pill pill-red">Disabled</span>',
  );
  assert.equal(
    (await render('pill', { pill: { text: 'Latest', tone: 'neutral' } })).trim(),
    '<span class="pill">Latest</span>',
  );
  assert.match(await render('pill', { pill: { text: '<b>', tone: 'green' } }), /&lt;b&gt;/, 'the text is escaped');
});

test('kpi-card: the statistic picks the icon and the tone the tile colour classes', async () => {
  const html = await render('kpi-card', {
    stat: 'disabled',
    label: 'Disabled',
    value: 1,
    help: 'x',
    tone: 'amber',
  });
  assert.match(html, /data-stat="disabled"/);
  assert.match(html, /<i class="fa-solid fa-user-slash" aria-hidden="true"><\/i>/);
  assert.match(html, /class="[^"]*\bbg-amber-500\/10 text-amber-600"/);
  const invites = await render('kpi-card', { stat: 'invites', label: 'Pending', value: 2, help: 'x', tone: 'green' });
  assert.match(invites, /fa-solid fa-user-plus/);
  assert.match(invites, /bg-emerald-500\/10 text-emerald-600/);
  assert.doesNotMatch(invites, /<a /, 'no link unless one is named');
  const linked = await render('kpi-card', {
    stat: 'invites',
    label: 'P',
    value: 2,
    help: 'x',
    tone: 'green',
    link: 'invites',
  });
  assert.match(linked, /<a href="\/admin\/invites"[^>]*>2<\/a>/);
});

test('kpi-card: an unknown stat or tone is an error, not an `undefined` class', async () => {
  const card = { stat: 'users', label: 'L', value: 1, help: 'h', tone: 'amber' };
  await assert.rejects(render('kpi-card', { ...card, stat: 'nope' }), /kpi-card: unknown stat "nope"/);
  await assert.rejects(render('kpi-card', { ...card, tone: 'red' }), /kpi-card: unknown tone "red"/);
});

test('post-button: one POST form with the CSRF field and its button; options add the icon and class', async () => {
  const plain = await render('post-button', {
    csrfToken: 'tok',
    post: { action: '/x/1/enable', label: 'Enable account', btn: 'btn-quiet btn-sm' },
  });
  assert.match(plain, /^<form action="\/x\/1\/enable" method="post">/);
  assert.match(plain, /<input type="hidden" name="_csrf" value="tok" \/>/);
  assert.match(plain, /<button type="submit" class="btn btn-quiet btn-sm">Enable account<\/button>/);
  assert.doesNotMatch(plain, /<i |class="inline"/);
  const full = await render('post-button', {
    csrfToken: 'tok',
    icon: 'fa-solid fa-fire',
    post: {
      action: '/y',
      label: 'Restore',
      btn: 'btn-quiet btn-sm',
      icon: 'fa-solid fa-rotate-left',
      formClass: 'ml-2 inline',
    },
  });
  assert.match(full, /^<form action="\/y" method="post" class="ml-2 inline">/);
  assert.match(full, /<i class="fa-solid fa-rotate-left" aria-hidden="true"><\/i>/);
  assert.doesNotMatch(full, /fa-fire/);
});

test('admin/link: renders the one-time link when given, nothing for null', async () => {
  const html = await render('admin/link', {
    link: { kind: 'invite', url: 'https://x.test/invite/t', expires: 'soon' },
  });
  assert.match(html, /Copy this invite link now\. It is shown only once and expires soon\./);
  assert.match(html, /value="https:\/\/x\.test\/invite\/t"/);
  assert.equal((await render('admin/link', { link: null })).trim(), '');
});

test('the admin user page sections render from their explicit locals alone', async () => {
  const target = { id: 4, display_name: 'Bob', email: 'bob@example.com', role: 'user', disabled: 0 };
  const profile = await render('admin/user-profile', {
    csrfToken: 'tok',
    target,
    accountStatus: { text: 'Active', tone: 'green' },
    joined: 'today',
    canResetLink: true,
    canEnable: false,
    canDisable: true,
    canDelete: true,
    canChangeRole: true,
    ownAccountNote: false,
  });
  assert.match(profile, /<span class="pill pill-green">Active<\/span>/);
  assert.match(profile, /action="\/admin\/users\/4\/disable"/);
});

test('notices: takes its messages from one notices object and refuses to inherit page locals', async () => {
  const html = await render('notices', {
    notices: { notice: 'Saved.', error: 'Broke.' },
  });
  assert.match(html, /role="status"[\s\S]*Saved\./);
  assert.match(html, /role="alert"[\s\S]*Broke\./);
  assert.doesNotMatch(await render('notices', { notices: {} }), /notice-/);
  const buttons = tagsWith(html, 'data-dismiss');
  assert.equal(buttons.length, 2, 'each notice has a dismiss button');
  for (const { name, attrs } of buttons) {
    assert.deepEqual([name, attrs.type, attrs['aria-label']], ['button', 'button', 'Dismiss']);
    assert.ok('hidden' in attrs, 'hidden until public/js/dismiss.js shows it');
  }
  await assert.rejects(render('notices', { notice: 'Inherited.' }), /notices: pass \{ notices:/);
});

test('data-table: a heading row and one row partial per item, or the empty state', async () => {
  const table = {
    columns: [{ label: 'Name' }, { label: 'Actions', srOnly: true, class: 'text-right' }],
    row: 'rows/user',
    empty: { icon: 'fa-solid fa-link', text: 'Nothing here.' },
  };
  const rows = [
    { id: 4, name: 'Bob', email: 'b@x.co', role: 'user', status: { text: 'Active', tone: 'green' }, joined: 'j' },
  ];
  const full = await render('data-table', { table: { ...table, rows } });
  assert.match(
    full,
    /<thead><tr><th>Name<\/th><th class="text-right"><span class="sr-only">Actions<\/span><\/th><\/tr><\/thead>/,
  );
  assert.equal(full.match(/<td>Bob<\/td>/g).length, 1);
  assert.doesNotMatch(full, /data-empty-state/);
  const empty = await render('data-table', { table: { ...table, rows: [] } });
  assert.doesNotMatch(empty, /<table/);
  assert.match(empty, /data-empty-state[\s\S]*Nothing here\./);
  assert.equal((await render('data-table', { table: { ...table, empty: undefined, rows: [] } })).trim(), '');
});

test('icon: the name and the extra classes make up the icon class', async () => {
  assert.match(
    await render('icon', { name: 'fa-solid fa-x', iconExtra: 'text-red-500' }),
    /class="fa-solid fa-x text-red-500"/,
  );
});

test("pager: renders only from its own olderUrl, not the page's", async () => {
  assert.equal((await render('pager', { olderUrl: '/page?before=9', pager: { olderUrl: null } })).trim(), '');
  const html = await render('pager', { pager: { olderUrl: '/g?before=5', label: 'Older results' } });
  assert.equal(attrsOf(html, 'href', '/g?before=5').tag, 'a');
  assert.match(html, /Older results/);
  assert.match(await render('pager', { pager: { olderUrl: '/g' } }), /Older results/);
});

test("toggle: reads only its own object, so the page's title never names the switch", async () => {
  const html = await render('toggle', {
    title: 'Settings',
    help: 'page help',
    toggle: { name: 'notify', title: 'Send reminders', checked: true },
  });
  const box = attrsOf(html, 'name', 'notify');
  assert.equal(box['aria-label'], 'Send reminders');
  assert.ok('checked' in box);
  assert.doesNotMatch(html, /page help|>Settings</, 'nothing comes from the page');
  assert.match(
    await render('toggle', { toggle: { name: 'x', title: 'X', checked: false, help: 'Own help' } }),
    /Own help/,
  );
});

test('empty-state and state-panel: links and notes come only from their own object', async () => {
  const pageLink = { href: '/page-link', label: 'Page link' };
  const empty = await render('empty-state', {
    link: pageLink,
    note: 'page note',
    empty: { icon: 'fa-solid fa-x', text: 'None' },
  });
  assert.doesNotMatch(empty, /page-link|page note/);
  assert.match(empty, /None/);
  const linked = await render('empty-state', {
    empty: { icon: 'fa-solid fa-x', text: 'None', link: { href: '/add', label: 'Add' } },
  });
  assert.equal(attrsOf(linked, 'href', '/add').tag, 'a');
  const state = await render('state-panel', {
    link: pageLink,
    help: 'page help',
    state: { tone: 'red', icon: 'fa-solid fa-x', heading: 'Gone' },
  });
  assert.doesNotMatch(state, /page-link|page help/);
  assert.match(state, /state-red/);
});

test('rows/invite and rows/user read the one status shape { key?, text, tone }', async () => {
  const invite = {
    id: 3,
    label: 'Ann',
    role: 'user',
    status: { key: 'pending', text: 'pending', tone: 'amber' },
    created: 'a',
    expires: 'b',
    url: null,
  };
  const pending = await render('rows/invite', { csrfToken: 't', item: invite });
  assert.match(pending, /<span class="pill pill-amber">pending<\/span>/);
  assert.match(pending, /Revoke/);
  const used = await render('rows/invite', {
    csrfToken: 't',
    item: { ...invite, status: { key: 'used', text: 'used', tone: 'neutral' } },
  });
  assert.doesNotMatch(used, /Revoke/);
  const user = {
    id: 4,
    name: 'Bob',
    email: 'b@x.co',
    role: 'user',
    status: { text: 'Disabled', tone: 'red' },
    joined: 'j',
  };
  assert.match(await render('rows/user', { item: user }), /<span class="pill pill-red">Disabled<\/span>/);
});

test('panel-head takes one object: a page local named heading or icon does not reach it', async () => {
  const html = await render('public/panel-head', {
    brand: BRAND,
    heading: 'Page heading',
    icon: 'fa-solid fa-bomb',
    head: { sub: 'Sign in to continue.' },
  });
  assert.match(html, new RegExp(`>${BRAND.name}</h1>`), 'the brand name, not the page heading');
  assert.doesNotMatch(html, /fa-bomb|Page heading/);
  assert.match(html, /Sign in to continue\./);
});
