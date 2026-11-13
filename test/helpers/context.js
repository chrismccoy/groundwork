import { randomUUID } from 'node:crypto';
import { loadConfig } from '../../config/index.js';
import { createAppContext, createRepositories } from '../../app/context.js';
import { hashPassword } from '../../lib/password.js';
import { freshDb } from './db.js';
import { TEST_PASSWORD, silentLogger } from './constants.js';


export function testConfig(env = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    SESSION_SECRET: 'test-session-secret',
    ...env,
  });
}

export function buildContext({ env = {}, logger = silentLogger, db = freshDb(), now, secret } = {}) {
  const config = testConfig(env);
  const repositories = createRepositories(db, { now });
  const app = createAppContext({ config, db, logger, now, secret, repositories });
  const context = { ...repositories, ...app };
  Object.defineProperty(context, 'app', { value: app, enumerable: false });
  return { db, config, context };
}

export async function insertUser(context, { email, password = TEST_PASSWORD, role = 'user', displayName } = {}) {
  const address = email ?? `user-${randomUUID().slice(0, 8)}@example.com`;
  const id = context.users.insert({
    email: address,
    displayName: displayName ?? address.split('@')[0],
    passwordHash: await hashPassword(password),
    role,
  });
  return context.users.byId(id);
}
