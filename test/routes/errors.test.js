import { test } from 'node:test';
import express from 'express';
import assert from 'node:assert/strict';
import { errorHandler } from '../../routes/middleware/errors.js';
import { GENERIC_ERROR_MESSAGE, NotFoundError } from '../../lib/errors.js';
import { fakeRequest, fakeResponse } from '../helpers/fake-response.js';
import { silentLogger } from '../helpers/constants.js';
import { listen } from '../helpers/app-client.js';

function handleError(error) {
  const { res, out } = fakeResponse();
  const req = fakeRequest({ path: '/admin/users' });
  errorHandler(silentLogger)(error, req, res, () => {});
  return out;
}

test('an unexpected error on a page says "Something went wrong"', () => {
  const out = handleError(new ReferenceError('notice is not defined'));
  assert.equal(out.status, 500);
  assert.equal(out.view, 'pages/error');
  assert.equal(out.locals.message, GENERIC_ERROR_MESSAGE);
});

test('an error after the headers were sent cuts the connection instead of ending a partial body as if complete', () => {
  const { res, out } = fakeResponse();
  res.headersSent = true;
  let ended = false;
  res.end = () => {
    ended = true;
  };
  errorHandler(silentLogger)(new Error('stream broke'), fakeRequest(), res, () => {});
  assert.equal(out.destroyed, true);
  assert.equal(ended, false);
});

test('AppError copy is still shown as is', () => {
  const error = new NotFoundError('x');
  const out = handleError(error);
  assert.equal(out.status, error.publicStatus);
  assert.equal(out.locals.message, error.publicMessage);
});

async function failingRequests(routes, urls) {
  const logged = [];
  const app = express();
  for (const route of routes) {
    app.get(route, () => {
      throw new Error('boom');
    });
  }
  app.use(
    errorHandler({
      ...silentLogger,
      error: (message, fields) => logged.push({ message, fields }),
    }),
  );
  const server = await listen(app);
  try {
    for (const url of urls) await fetch(`${server.url}${url}`);
  } finally {
    await server.close();
  }
  return logged;
}

test('a 5xx on an invite or reset URL logs the route pattern, never the token', async () => {
  const secret = 'SeCrEt-tOkEn_123';
  const routes = ['/invite/:token', '/reset/:token'];
  const urls = routes.map((r) => r.replace(':token', secret));
  const logged = await failingRequests(routes, urls);
  assert.deepEqual(
    logged.map((l) => l.fields.path),
    routes,
  );
  assert.ok(!JSON.stringify(logged).includes(secret));
});

test('a 5xx without a matched route masks the token segment of a secret-bearing path', () => {
  const logged = [];
  const { res } = fakeResponse();
  const req = fakeRequest({ path: '/invite/SeCrEt' });
  const logger = {
    ...silentLogger,
    error: (_message, fields) => logged.push(fields),
  };
  errorHandler(logger)(new Error('x'), req, res, () => {});
  assert.equal(logged[0].path, '/invite/:token');
  assert.ok(!JSON.stringify(logged).includes('SeCrEt'));
  for (const path of ['/Invite/SeCrEt', '/RESET/SeCrEt']) {
    errorHandler(logger)(new Error('x'), fakeRequest({ path }), fakeResponse().res, () => {});
    assert.match(logged.at(-1).path, /^\/[a-z]+\/:token/i, path);
    assert.ok(!logged.at(-1).path.includes('SeCrEt'), `upper-case ${path} is masked`);
  }
});
