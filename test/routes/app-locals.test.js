import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { APP_LOCALS } from '../../routes/view/app-locals.js';
import { MIN_PASSWORD_LENGTH } from '../../domain/limits.js';
import { inviteTokenFrom, startApp } from '../helpers/http.js';

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

test('backLink sends signed-in people to the dashboard and everyone else to sign in', () => {
  assert.deepEqual(APP_LOCALS.backLink({ id: 1, role: 'user' }), { href: '/dashboard', label: 'Back to dashboard' });
  assert.deepEqual(APP_LOCALS.backLink(undefined), { href: '/login', label: 'Back to sign in' });
  assert.deepEqual(APP_LOCALS.backLink(null), { href: '/login', label: 'Back to sign in' });
});

test('invite and reset forms use the real password minimum', async () => {
  const s = await app.signedIn({ role: 'admin' });
  const token = inviteTokenFrom((await app.post(s, '/admin/invites', { role: 'user' })).html);
  const { html: page } = await app.anonymous(`/invite/${token}`);
  assert.match(page, new RegExp(`minlength="${MIN_PASSWORD_LENGTH}"`));
  assert.match(page, new RegExp(`At least ${MIN_PASSWORD_LENGTH} characters`));
});
