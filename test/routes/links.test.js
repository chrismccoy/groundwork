import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseUrl, createLinks, inviteUrl, resetUrl } from '../../routes/view/links.js';
import { PATHS } from '../../config/urls.js';

const req = {
  protocol: 'http',
  get: (name) => (name === 'host' ? 'app.test:3000' : undefined),
};

test('baseUrl prefers PUBLIC_URL and falls back to the request origin', () => {
  assert.equal(baseUrl('https://app.example', req), 'https://app.example');
  assert.equal(baseUrl(null, req), 'http://app.test:3000');
});

test('invite and reset URLs use the page prefixes from config/urls.js', () => {
  const publicUrl = 'https://app.example';
  assert.equal(inviteUrl(publicUrl, req, 'tok'), `https://app.example${PATHS.invite}/tok`);
  assert.equal(resetUrl(null, req, 'tok'), `http://app.test:3000${PATHS.reset}/tok`);
});

test('createLinks binds the builders to the configured public URL, or the request origin without one', () => {
  const configured = createLinks('https://app.example');
  assert.equal(configured.invite(req, 'tok'), inviteUrl('https://app.example', req, 'tok'));
  assert.equal(configured.reset(req, 'tok'), resetUrl('https://app.example', req, 'tok'));
  assert.equal(createLinks(undefined).invite(req, 'abc'), 'http://app.test:3000/invite/abc');
  assert.ok(Object.isFrozen(configured));
});
