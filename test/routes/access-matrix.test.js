import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { navCount, startApp } from '../helpers/http.js';
import { PATHS, PATH_TO } from '../../config/urls.js';
import { assertSignInRedirect } from '../helpers/assertions.js';

let app;
const as = {};

before(async () => {
  app = await startApp();
  as.user = await app.signedIn({ displayName: 'Plain' });
  as.admin = await app.signedIn({ role: 'admin', displayName: 'Admin' });
});
after(() => app.close());

const USER_PAGES = [PATHS.dashboard, PATHS.activity, PATHS.account];

const ADMIN_PAGES = () => [
  PATHS.admin.overview,
  PATHS.admin.activity,
  PATHS.admin.users,
  PATH_TO.adminUser(as.user.user.id),
  PATH_TO.adminUser(as.user.user.id, 'delete'),
  PATHS.admin.invites,
  PATHS.admin.settings,
];

test('signed-in pages send a signed-out visitor to sign in, and come back after', async () => {
  for (const path of [...USER_PAGES, ...ADMIN_PAGES()]) await assertSignInRedirect(app, path);
});

test('every signed-in page opens for a user and an admin', async () => {
  for (const path of USER_PAGES) {
    for (const who of ['user', 'admin']) {
      const { res } = await app.get(as[who], path);
      assert.equal(res.status, 200, `${who} ${path}`);
    }
  }
});

test('admin pages open for admins and are 404 for a user, GET and POST alike', async () => {
  for (const path of ADMIN_PAGES()) {
    assert.equal((await app.get(as.admin, path)).res.status, 200, `admin ${path}`);
    assert.equal((await app.get(as.user, path)).res.status, 404, `user ${path}`);
  }
  for (const path of [PATHS.admin.invites, PATHS.admin.settings, PATH_TO.adminUser(as.user.user.id, 'disable')]) {
    assert.equal((await app.post(as.user, path)).res.status, 404, `user POST ${path}`);
  }
  assert.equal(app.context.users.byId(as.user.user.id).disabled, 0, 'the refused POST changed nothing');
});

test('nav badges: users see their own activity count; the admin counts are for admins only; zero shows no badge', async () => {
  const { html: userPage } = await app.get(as.user, PATHS.dashboard);
  assert.notEqual(navCount(userPage, 'activity'), null);
  for (const key of ['allActivity', 'users', 'invites']) assert.equal(navCount(userPage, key), null, key);
  const { html: adminPage } = await app.get(as.admin, PATHS.dashboard);
  assert.equal(navCount(adminPage, 'users'), String(app.context.users.all().length));
  assert.equal(navCount(adminPage, 'invites'), null, 'no pending invite, no badge');
  app.context.invitesService.create({ role: 'user', createdBy: as.admin.user.id });
  assert.equal(navCount((await app.get(as.admin, PATHS.dashboard)).html, 'invites'), '1');
  assert.notEqual(navCount(adminPage, 'allActivity'), null);
});
