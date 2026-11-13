import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allAttrValues, elementByAttr, elementsByTag, statValue, textOf, withApp } from '../helpers/http.js';
import { PATHS } from '../../config/urls.js';

test('overview tiles count users, admins, disabled users and pending invites', async () => {
  await withApp(async (app) => {
    const admin = await app.signedIn({ role: 'admin' });
    await app.createUser();
    const off = await app.createUser();
    app.context.users.setDisabled(off.id, true);
    app.context.invitesService.create({ role: 'user', createdBy: admin.user.id });
    const { res, html } = await app.get(admin, PATHS.admin.overview);
    assert.equal(res.status, 200);
    assert.deepEqual(allAttrValues(html, 'data-stat'), ['users', 'admins', 'disabled', 'invites']);
    assert.equal(statValue(html, 'users'), '3');
    assert.equal(statValue(html, 'admins'), '1');
    assert.equal(statValue(html, 'disabled'), '1');
    assert.equal(statValue(html, 'invites'), '1');
    assert.match(elementByAttr(html, 'data-stat', 'invites'), new RegExp(`href="${PATHS.admin.invites}"`));
  });
});

test("the overview's Recent activity card shows the five newest events of everyone, with From and a link to Activity", async () => {
  await withApp(async (app) => {
    const admin = await app.signedIn({ role: 'admin' });
    const user = await app.signedIn({ displayName: 'Uma User' });
    const { activityService } = app.context;
    for (let i = 1; i <= 4; i++) {
      activityService.record({ kind: 'passwordChanged', actor: user.user, details: `Uma ${i}` });
    }
    activityService.record({ kind: 'signInFailed', actor: 'visitor', details: 'x@example.com', ip: '192.0.2.77' });
    const { html } = await app.get(admin, PATHS.admin.overview);
    const card = elementByAttr(html, 'data-widget', 'activity');
    assert.ok(card, 'the Recent activity card is drawn');
    assert.match(card, new RegExp(`href="${PATHS.admin.activity}"`));
    assert.match(card, /<th[^>]*>From<\/th>/);
    const rows = elementsByTag(card, 'tr').slice(1).map(textOf);
    assert.equal(rows.length, 5);
    assert.match(rows[0], /Sign-in failed.*192\.0\.2\.77/, "newest first, another user's and security events included");
    assert.match(rows[1], /Uma User.*Password changed.*Uma 4/);
  });
});
