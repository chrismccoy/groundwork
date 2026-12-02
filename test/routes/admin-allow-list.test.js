import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers/http.js';
import { assertConfig, loadConfig } from '../../config/index.js';
import { PATHS } from '../../config/urls.js';

const LISTED = '203.0.113.4';
const UNLISTED = '198.51.100.9';

async function started(t, env) {
  const app = await startApp(env);
  t.after(() => app.close());
  return app;
}

function from(ip, extra = {}) {
  return { headers: { 'x-forwarded-for': ip, ...extra } };
}

test('config: an empty list means no restriction', () => {
  const c = loadConfig({});
  assert.deepEqual(c.adminAllowList.ips, []);
  assert.doesNotThrow(() => assertConfig(c));
});

test('config: addresses and ranges are read, ranges cleared to their network', () => {
  const c = loadConfig({ TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: ` ${LISTED} ,, 192.168.1.77/24, 2001:DB8::/32` });
  assert.deepEqual(c.adminAllowList.ips, [LISTED, '192.168.1.0/24', '2001:db8::/32']);
  assert.doesNotThrow(() => assertConfig(c));
});

test('config: a bad entry stops startup and names the variable', () => {
  const c = loadConfig({ TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: `${LISTED}, nope` });
  assert.throws(() => assertConfig(c), /ADMIN_ALLOWED_IPS: "nope"/);
});

test('config: a list without TRUST_PROXY stops startup', () => {
  for (const trust of [undefined, '', '0', 'false']) {
    const env = trust === undefined ? { ADMIN_ALLOWED_IPS: LISTED } : { ADMIN_ALLOWED_IPS: LISTED, TRUST_PROXY: trust };
    assert.throws(() => assertConfig(loadConfig(env)), /ADMIN_ALLOWED_IPS needs TRUST_PROXY/, String(trust));
  }
});

test('an unlisted address is refused the whole admin area with 403, no-store and noindex', async (t) => {
  const app = await started(t, { TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: `${LISTED}, 10.0.0.0/8` });
  const admin = await app.signedIn({ role: 'admin' });
  for (const path of [PATHS.admin.overview, PATHS.admin.users, PATHS.admin.invites, PATHS.admin.settings, '/ADMIN']) {
    const res = await app.request(path, { cookie: admin.cookie, ...from(UNLISTED) });
    assert.equal(res.status, 403, path);
    assert.equal(res.headers.get('cache-control'), 'no-store', path);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', path);
    const html = await res.text();
    assert.match(html, /Forbidden/, path);
    assert.match(html, /name="robots" content="noindex, nofollow"/, path);
  }
  const post = await app.request(PATHS.admin.invites, {
    cookie: admin.cookie,
    csrf: admin.csrf,
    form: { role: 'user' },
    ...from(UNLISTED),
  });
  assert.equal(post.status, 403);
});

test('a refused JSON request gets a JSON error', async (t) => {
  const app = await started(t, { TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: LISTED });
  const res = await app.request(PATHS.admin.users, from(UNLISTED, { accept: 'application/json' }));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'Forbidden' });
});

test('a listed address or range reaches the admin area', async (t) => {
  const app = await started(t, { TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: `${LISTED}, 10.0.0.0/8` });
  const admin = await app.signedIn({ role: 'admin' });
  for (const ip of [LISTED, '10.20.30.40']) {
    const res = await app.request(PATHS.admin.users, { cookie: admin.cookie, ...from(ip) });
    assert.equal(res.status, 200, ip);
  }
});

test('sign in and member pages stay open to an unlisted address', async (t) => {
  const app = await started(t, { TRUST_PROXY: '1', ADMIN_ALLOWED_IPS: LISTED });
  const member = await app.signedIn();
  assert.equal((await app.request(PATHS.login, from(UNLISTED))).status, 200);
  for (const path of [PATHS.dashboard, PATHS.account, PATHS.activity]) {
    assert.equal((await app.request(path, { cookie: member.cookie, ...from(UNLISTED) })).status, 200, path);
  }
});

test('with no list, admins reach the admin area and every admin response is no-store', async (t) => {
  const app = await started(t, {});
  const admin = await app.signedIn({ role: 'admin' });
  for (const path of [PATHS.admin.overview, PATHS.admin.users, PATHS.admin.invites, PATHS.admin.activity]) {
    const res = await app.request(path, { cookie: admin.cookie });
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('cache-control'), 'no-store', path);
  }
  const anonymous = await app.request(PATHS.admin.overview);
  assert.equal(anonymous.status, 303);
  assert.equal(anonymous.headers.get('cache-control'), 'no-store');
});

test('every response carries X-Robots-Tag noindex, nofollow', async (t) => {
  const app = await started(t, {});
  const member = await app.signedIn();
  for (const path of [PATHS.login, '/js/dismiss.js', '/no-such-page']) {
    const res = await app.request(path);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', path);
  }
  const res = await app.request(PATHS.dashboard, { cookie: member.cookie });
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
});
