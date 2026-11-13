import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTING_DEFS, loadConfig, assertConfig, readEnvFile } from '../../config/index.js';
import { MAX_DISPLAY_NAME, TUNABLES } from '../../domain/limits.js';
import { PROJECT_ROOT } from '../../config/root.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENV_ADMIN } from '../helpers/accounts.js';
import { tempDir } from '../helpers/temp.js';

const PROD_ADMIN = { ADMIN_EMAIL: ENV_ADMIN.email, ADMIN_PASSWORD: ENV_ADMIN.password, PUBLIC_URL: 'https://a.test' };

test('an empty environment gives the documented defaults (port, host, session, database, rate limits)', () => {
  const c = loadConfig({});
  assert.equal(c.port, 3000);
  assert.equal(c.host, '127.0.0.1');
  assert.equal(c.session.days, 30);
  assert.equal(c.databasePath, path.join(PROJECT_ROOT, 'data', 'groundwork.sqlite'));
  assert.deepEqual(c.rateLimit, { publicFormMax: 10, windowMs: 900000 });
  assert.equal(c.isProduction, false);
  assert.equal(c.session.cookieSecure, false);
});

test('production requires secret', () => {
  assert.throws(() => assertConfig(loadConfig({ NODE_ENV: 'production' })), /SESSION_SECRET/);
});

test('production without SETTINGS_ENC_KEY does not throw', () => {
  assert.doesNotThrow(() => assertConfig(loadConfig({ ...PROD_ADMIN, NODE_ENV: 'production', SESSION_SECRET: 's' })));
});

test('production with secret and valid key passes', () => {
  const env = { ...PROD_ADMIN, NODE_ENV: 'production', SESSION_SECRET: 's', SETTINGS_ENC_KEY: 'a'.repeat(64) };
  assert.doesNotThrow(() => assertConfig(loadConfig(env)));
  assert.equal(loadConfig(env).session.cookieSecure, true);
});

test('a SETTINGS_ENC_KEY that is neither 64 hex nor 32-byte base64 is refused', () => {
  assert.throws(() => assertConfig(loadConfig({ SETTINGS_ENC_KEY: 'short' })), /SETTINGS_ENC_KEY/);
});

test('enc key accepts 64 hex or 32-byte base64', () => {
  const hex = 'ab'.repeat(32);
  const b64 = Buffer.alloc(32, 7).toString('base64');
  assert.doesNotThrow(() => assertConfig(loadConfig({ SETTINGS_ENC_KEY: hex })));
  assert.doesNotThrow(() => assertConfig(loadConfig({ SETTINGS_ENC_KEY: b64 })));
  const b64short = Buffer.alloc(16, 7).toString('base64');
  assert.throws(() => assertConfig(loadConfig({ SETTINGS_ENC_KEY: b64short })), /SETTINGS_ENC_KEY/);
});

test('trustProxy makes cookies secure', () => {
  const c = loadConfig({ TRUST_PROXY: '1' });
  assert.equal(c.trustProxy, 1);
  assert.equal(c.session.cookieSecure, true);
});

test('PORT and PUBLIC_URL from the environment override the defaults; a trailing slash is dropped', () => {
  const c = loadConfig({ PORT: '8080', PUBLIC_URL: 'https://a.test/' });
  assert.equal(c.port, 8080);
  assert.equal(c.publicUrl, 'https://a.test');
});

test('PUBLIC_URL is trimmed before the trailing slash is dropped; blank means unset', () => {
  assert.equal(loadConfig({ PUBLIC_URL: ' https://a.test/ ' }).publicUrl, 'https://a.test');
  assert.equal(loadConfig({ PUBLIC_URL: '   ' }).publicUrl, null);
});

test('a number that is set but invalid falls back to its default and is listed in config.warnings', () => {
  assert.deepEqual(loadConfig({}).warnings, []);
  assert.deepEqual(loadConfig({ PORT: '', SESSION_DAYS: ' 30 ' }).warnings, []);
  const c = loadConfig({ PORT: 'abc', SESSION_DAYS: '0', ITEMS_PER_PAGE: '500' });
  assert.equal(c.port, SETTING_DEFS.port.defaultValue);
  assert.equal(c.itemsPerPage, TUNABLES.itemsPerPage.defaultValue);
  assert.equal(c.warnings.length, 3);
  for (const name of ['PORT', 'SESSION_DAYS', 'ITEMS_PER_PAGE']) {
    assert.ok(
      c.warnings.some((w) => w.startsWith(`${name}=`)),
      `${name} is missing from ${c.warnings}`,
    );
  }
});

test('HOST is trimmed like every other setting; blank means the default', () => {
  assert.equal(loadConfig({ HOST: ' 0.0.0.0 ' }).host, '0.0.0.0');
  assert.equal(loadConfig({ HOST: '  ' }).host, loadConfig({}).host);
});

test('TRUST_PROXY 0, false or empty means off: no Secure cookie forced', () => {
  for (const value of ['0', 'false', '', undefined]) {
    const c = loadConfig(value === undefined ? {} : { TRUST_PROXY: value });
    assert.equal(c.trustProxy, false, `TRUST_PROXY=${value}`);
    assert.equal(c.session.cookieSecure, false, `TRUST_PROXY=${value}`);
  }
});

const ADMIN_PW = ENV_ADMIN.password;
const PROD = { NODE_ENV: 'production', SESSION_SECRET: 's', PUBLIC_URL: 'https://a.test' };
const problemMessage = (env) => {
  try {
    assertConfig(loadConfig(env));
    return '';
  } catch (error) {
    return error.message;
  }
};

test('admin env: email lower-cased and trimmed, name defaults to Admin', () => {
  const c = loadConfig({ ADMIN_EMAIL: '  Owner@Example.COM ', ADMIN_PASSWORD: ADMIN_PW });
  assert.deepEqual(c.admin, { email: 'owner@example.com', password: ADMIN_PW, name: 'Admin' });
  assert.equal(
    loadConfig({ ADMIN_EMAIL: 'a@b.co', ADMIN_PASSWORD: ADMIN_PW, ADMIN_NAME: ' Chris ' }).admin.name,
    'Chris',
  );
  assert.equal(loadConfig({ ADMIN_NAME: '' }).admin.name, 'Admin');
});

test('admin env: unset or empty email and password are null', () => {
  assert.deepEqual(loadConfig({}).admin, { email: null, password: null, name: 'Admin' });
  assert.deepEqual(loadConfig({ ADMIN_EMAIL: '', ADMIN_PASSWORD: '' }).admin, {
    email: null,
    password: null,
    name: 'Admin',
  });
  assert.equal(loadConfig({ ADMIN_EMAIL: '   ' }).admin.email, null);
});

test('admin env is optional outside production', () => {
  assert.equal(problemMessage({}), '');
  assert.equal(problemMessage({ ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: ADMIN_PW }), '');
});

test('admin env: only one of ADMIN_EMAIL and ADMIN_PASSWORD set is an error naming both', () => {
  for (const env of [{ ADMIN_EMAIL: 'owner@example.com' }, { ADMIN_PASSWORD: ADMIN_PW }]) {
    const message = problemMessage(env);
    assert.match(message, /ADMIN_EMAIL/);
    assert.match(message, /ADMIN_PASSWORD/);
    assert.doesNotMatch(message, new RegExp(ADMIN_PW));
  }
});

test('admin env: an invalid ADMIN_EMAIL is an error', () => {
  for (const email of ['not-an-email', 'a@b', 'a b@c.de']) {
    assert.match(problemMessage({ ADMIN_EMAIL: email, ADMIN_PASSWORD: ADMIN_PW }), /ADMIN_EMAIL/, email);
  }
});

test('admin env: ADMIN_PASSWORD shorter than 10 characters is an error without the value', () => {
  const message = problemMessage({ ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'short9chr' });
  assert.match(message, /ADMIN_PASSWORD/);
  assert.match(message, /10 characters/);
  assert.doesNotMatch(message, /short9chr/);
  assert.equal(problemMessage({ ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: '0123456789' }), '');
});

test('production requires ADMIN_EMAIL and ADMIN_PASSWORD', () => {
  assert.match(problemMessage(PROD), /ADMIN_EMAIL and ADMIN_PASSWORD must be set in production\./);
  assert.equal(problemMessage({ ...PROD, ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: ADMIN_PW }), '');
});

test('production requires PUBLIC_URL; outside production it stays optional', () => {
  const admin = { ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: ADMIN_PW };
  const withoutUrl = { NODE_ENV: 'production', SESSION_SECRET: 's', ...admin };
  assert.match(problemMessage(withoutUrl), /PUBLIC_URL must be set in production/);
  assert.match(problemMessage({ ...withoutUrl, PUBLIC_URL: '' }), /PUBLIC_URL/);
  assert.equal(problemMessage({ ...PROD, ...admin }), '');
  assert.equal(problemMessage(admin), '');
});

test('admin env: ADMIN_NAME is held to the display-name limit, like every other name', () => {
  const admin = { ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: ADMIN_PW };
  assert.equal(problemMessage({ ...admin, ADMIN_NAME: 'x'.repeat(MAX_DISPLAY_NAME) }), '');
  assert.match(
    problemMessage({ ...admin, ADMIN_NAME: 'x'.repeat(MAX_DISPLAY_NAME + 1) }),
    new RegExp(`ADMIN_NAME must be at most ${MAX_DISPLAY_NAME} characters\\.`),
  );
});

test('PUBLIC_URL, when set, must be an absolute http or https address', () => {
  for (const bad of ['app.example.com', 'ftp://app.example.com', '/app']) {
    assert.match(problemMessage({ PUBLIC_URL: bad }), /PUBLIC_URL must be an absolute http or https address/, bad);
  }
  for (const good of ['https://app.example.com', 'http://127.0.0.1:3000/app']) {
    assert.equal(problemMessage({ PUBLIC_URL: good }), '', good);
  }
});

test('admin env: a whitespace-only ADMIN_PASSWORD is an error', () => {
  const message = problemMessage({ ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: ' '.repeat(12) });
  assert.match(message, /ADMIN_PASSWORD/);
});

test('PORT must be 1 to 65535; anything else falls back', () => {
  assert.equal(loadConfig({ PORT: '65535' }).port, 65535);
  assert.equal(loadConfig({ PORT: '1' }).port, 1);
  for (const junk of ['65536', '70000', '99999999999999999999']) {
    assert.equal(loadConfig({ PORT: junk }).port, 3000, junk);
  }
});

test('numeric settings accept only plain integers: "3000abc" or "1.5" fall back instead of being cut', () => {
  for (const junk of ['3000abc', '1.5', '-1', '0', '1e3']) {
    assert.equal(loadConfig({ PORT: junk }).port, 3000, junk);
  }
  assert.equal(loadConfig({ PORT: ' 8080 ' }).port, 8080);
});

test('RATE_LIMIT_WINDOW_MS has an upper bound; larger values fall back', () => {
  assert.equal(loadConfig({ RATE_LIMIT_WINDOW_MS: '86400000' }).rateLimit.windowMs, 86_400_000);
  for (const junk of ['86400001', '99999999999999999999']) {
    assert.equal(loadConfig({ RATE_LIMIT_WINDOW_MS: junk }).rateLimit.windowMs, 900_000, junk);
  }
});

test('SESSION_DAYS accepts 1 to 3650 and falls back to 30 otherwise', () => {
  assert.equal(loadConfig({ SESSION_DAYS: '3650' }).session.days, 3650);
  for (const junk of ['3651', '99999999999999999999', '0', '7days']) {
    assert.equal(loadConfig({ SESSION_DAYS: junk }).session.days, 30, junk);
  }
});

test('SETTINGS_ENC_KEY is parsed once into a 32-byte Buffer (or null) on config.secretsKey', () => {
  const hex = 'ab'.repeat(32);
  const config = loadConfig({ SETTINGS_ENC_KEY: hex });
  assert.ok(Buffer.isBuffer(config.secretsKey));
  assert.equal(config.secretsKey.toString('hex'), hex);
  assert.doesNotThrow(() => assertConfig(config));
  assert.equal(loadConfig({}).secretsKey, null);
  assert.doesNotThrow(() => assertConfig(loadConfig({ SETTINGS_ENC_KEY: '   ' })), 'a blank key counts as unset');
  const bad = loadConfig({ SETTINGS_ENC_KEY: 'short' });
  assert.equal(bad.secretsKey, null);
  assert.throws(() => assertConfig(bad), /SETTINGS_ENC_KEY must be 32 bytes/);
  assert.equal(bad.secretsKeySet, true, 'a set but malformed key is recorded as set');
  assert.equal(config.secretsKeySet, true);
  assert.equal(loadConfig({}).secretsKeySet, false);
  assert.equal(loadConfig({ SETTINGS_ENC_KEY: '   ' }).secretsKeySet, false);
  for (const loaded of [config, bad]) {
    assert.deepEqual(
      Object.keys(loaded).filter((key) => /invalid/i.test(key)),
      [],
      'no validation flag in the runtime config',
    );
  }
  assert.ok(Object.isFrozen(config), 'config is still frozen with a Buffer inside');
});

test('a malformed SETTINGS_ENC_KEY is still refused after the config is copied (spread or structuredClone)', () => {
  const bad = loadConfig({ SETTINGS_ENC_KEY: 'short' });
  for (const copy of [{ ...bad }, structuredClone(bad)]) {
    assert.throws(() => assertConfig(copy), /SETTINGS_ENC_KEY must be 32 bytes/);
  }
  const good = loadConfig({ SETTINGS_ENC_KEY: 'ab'.repeat(32) });
  assert.doesNotThrow(() => assertConfig({ ...good }));
});

test('DATABASE_PATH is resolved from the project folder, not the working directory', () => {
  assert.equal(
    loadConfig({ DATABASE_PATH: './data/x.sqlite' }).databasePath,
    path.join(PROJECT_ROOT, 'data', 'x.sqlite'),
  );
  assert.equal(loadConfig({ DATABASE_PATH: '/srv/db.sqlite' }).databasePath, '/srv/db.sqlite');
  assert.equal(loadConfig({ DATABASE_PATH: ':memory:' }).databasePath, ':memory:');
  assert.equal(PROJECT_ROOT, path.resolve(fileURLToPath(new URL('../../', import.meta.url))));
});

test('a file: URI DATABASE_PATH is refused: the SQLite driver would take it as a file name', () => {
  for (const uri of ['file:x.db?mode=memory', 'file:/srv/db.sqlite?mode=ro', 'file::memory:?cache=shared']) {
    assert.equal(loadConfig({ DATABASE_PATH: uri }).databasePath, uri, 'kept as written');
    assert.match(
      problemMessage({ DATABASE_PATH: uri }),
      /DATABASE_PATH must be a file path or :memory:; SQLite file: URIs are not supported\./,
      uri,
    );
  }
});

test('TRUST_PROXY words ignore case and spaces; yes/on and no/off are accepted', () => {
  for (const value of ['TRUE', ' true ', 'Yes', 'on']) {
    assert.equal(loadConfig({ TRUST_PROXY: value }).trustProxy, true, `TRUST_PROXY=${value}`);
  }
  for (const value of ['FALSE', ' False ', 'no', 'OFF', ' 0 ', '   ']) {
    const c = loadConfig({ TRUST_PROXY: value });
    assert.equal(c.trustProxy, false, `TRUST_PROXY=${value}`);
    assert.equal(c.session.cookieSecure, false, `TRUST_PROXY=${value}`);
  }
  assert.equal(loadConfig({ TRUST_PROXY: ' 2 ' }).trustProxy, 2);
  assert.equal(loadConfig({ TRUST_PROXY: ' loopback, 10.0.0.0/8 ' }).trustProxy, 'loopback, 10.0.0.0/8');
});

test('every number comes from SETTING_DEFS or TUNABLES: an empty environment gives each default', () => {
  const c = loadConfig({});
  assert.deepEqual(
    {
      port: c.port,
      sessionDays: c.session.days,
      publicFormMax: c.rateLimit.publicFormMax,
      windowMs: c.rateLimit.windowMs,
      activityRetentionDays: c.activity.retentionDays,
      logRetentionDays: c.log.retentionDays,
    },
    Object.fromEntries(Object.entries(SETTING_DEFS).map(([name, def]) => [name, def.defaultValue])),
  );
  assert.deepEqual(
    { itemsPerPage: c.itemsPerPage, inviteDays: c.inviteDays },
    Object.fromEntries(Object.entries(TUNABLES).map(([name, def]) => [name, def.defaultValue])),
  );
});

test('RATE_LIMIT_PUBLIC_FORM_MAX sets the public-form limit; the old RATE_LIMIT_LOGIN_MAX name is ignored', () => {
  assert.equal(loadConfig({ RATE_LIMIT_PUBLIC_FORM_MAX: '7' }).rateLimit.publicFormMax, 7);
  assert.equal(loadConfig({ RATE_LIMIT_LOGIN_MAX: '4' }).rateLimit.publicFormMax, 10);
  assert.equal(loadConfig({}).rateLimit.publicFormMax, 10);
});

test('readEnvFile parses a .env file without touching process.env, and a missing file is empty', (t) => {
  const dir = tempDir(t, 'groundwork-env-');
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, '# comment\nGROUNDWORK_TEST_ONLY_VAR=from-file\nPORT="4100"\n');
  assert.deepEqual(readEnvFile(file), { GROUNDWORK_TEST_ONLY_VAR: 'from-file', PORT: '4100' });
  assert.equal(process.env.GROUNDWORK_TEST_ONLY_VAR, undefined);
  assert.deepEqual(readEnvFile(path.join(dir, 'missing.env')), {});
});

const KNOWN_ENV_FILE = 'PORT=4111\nGROUNDWORK_TEST_ONLY_VAR=from-file\n';

test('loadConfig() reads .env and leaves process.env unchanged; real variables win; the skip flag ignores the file; a given map reads it only with envFile', () => {
  const script = [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    "const envFile = path.join(process.cwd(), '.env');",
    'const read = fs.readFileSync;',
    'fs.readFileSync = (file, ...rest) =>',
    `  path.resolve(String(file)) === envFile ? ${JSON.stringify(KNOWN_ENV_FILE)} : read(file, ...rest);`,
    "const { loadConfig } = await import('./config/index.js');",
    'const before = JSON.stringify(process.env);',
    'const config = loadConfig();',
    'const skipped = loadConfig({ ...process.env });',
    'const explicit = loadConfig({}, { envFile: true });',
    'console.log(JSON.stringify({ unchanged: JSON.stringify(process.env) === before, port: config.port, skippedPort: skipped.port, explicitPort: explicit.port }));',
  ].join('\n');
  const run = (extra) => {
    const env = { ...process.env, ...extra };
    for (const name of ['PORT', 'GROUNDWORK_SKIP_ENV_FILE']) if (!(name in extra)) delete env[name];
    return JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: PROJECT_ROOT,
        env,
        encoding: 'utf8',
      }),
    );
  };
  const fromFile = run({});
  assert.equal(fromFile.port, 4111, 'the .env file is read when the variable is not set');
  assert.equal(fromFile.unchanged, true, 'process.env is not modified by the .env file');
  assert.equal(fromFile.skippedPort, 3000, 'a map passed in is used alone');
  assert.equal(fromFile.explicitPort, 4111, 'envFile: true reads the file under a map passed in');
  const withFile = run({ PORT: '4321' });
  assert.equal(withFile.unchanged, true, 'process.env is not modified by the .env file');
  assert.equal(withFile.port, 4321, 'a real environment variable wins over the file');
  const skipped = run({ PORT: '4322', GROUNDWORK_SKIP_ENV_FILE: '1' });
  assert.deepEqual(skipped, { unchanged: true, port: 4322, skippedPort: 4322, explicitPort: 4111 });
});

test('ITEMS_PER_PAGE defaults to 25 and accepts only a whole number from 5 to 100', () => {
  assert.equal(loadConfig({}).itemsPerPage, 25);
  assert.equal(loadConfig({ ITEMS_PER_PAGE: '5' }).itemsPerPage, 5);
  assert.equal(loadConfig({ ITEMS_PER_PAGE: ' 100 ' }).itemsPerPage, 100);
  assert.equal(loadConfig({ ITEMS_PER_PAGE: '40' }).itemsPerPage, 40);
  for (const junk of ['', '4', '0', '101', '25.5', '30rows', 'abc', '-10']) {
    assert.equal(loadConfig({ ITEMS_PER_PAGE: junk }).itemsPerPage, 25, junk);
  }
});

test('log settings default to ./data/logs, 30 days and info, and resolve from the project folder', () => {
  const c = loadConfig({});
  assert.deepEqual(c.log, { dir: path.join(PROJECT_ROOT, 'data', 'logs'), retentionDays: 30, level: 'info' });
  const d = loadConfig({ LOG_DIR: './l', LOG_RETENTION_DAYS: '7', LOG_LEVEL: ' Debug ' });
  assert.deepEqual(d.log, { dir: path.join(PROJECT_ROOT, 'l'), retentionDays: 7, level: 'debug' });
  assert.equal(loadConfig({ LOG_DIR: '/srv/logs' }).log.dir, '/srv/logs');
  assert.equal(loadConfig({ LOG_RETENTION_DAYS: '0' }).log.retentionDays, 30);
  assert.equal(loadConfig({ LOG_RETENTION_DAYS: '3651' }).log.retentionDays, 30);
});

test('assertConfig refuses a LOG_LEVEL other than error, warn, info or debug', () => {
  for (const level of ['error', 'warn', 'info', 'debug'])
    assert.doesNotThrow(() => assertConfig(loadConfig({ LOG_LEVEL: level })));
  assert.throws(
    () => assertConfig(loadConfig({ LOG_LEVEL: 'verbose' })),
    /LOG_LEVEL must be error, warn, info or debug\./,
  );
});

test('COOKIE_SECURE takes the same on and off words as the other true/false settings', () => {
  for (const value of ['true', 'TRUE', ' yes ', 'on', '1']) {
    assert.equal(loadConfig({ COOKIE_SECURE: value }).session.cookieSecure, true, `COOKIE_SECURE=${value}`);
  }
  for (const value of [undefined, '', 'false', 'no', 'off', '0', 'maybe']) {
    assert.equal(loadConfig({ COOKIE_SECURE: value }).session.cookieSecure, false, `COOKIE_SECURE=${value}`);
  }
});

test('TIME_FORMAT: 24h by default; 24h or 12h ignoring case and spaces; anything else is refused', () => {
  assert.equal(loadConfig({}).timeFormat, '24h');
  assert.equal(loadConfig({ TIME_FORMAT: '' }).timeFormat, '24h');
  assert.equal(loadConfig({ TIME_FORMAT: ' 12H ' }).timeFormat, '12h');
  assert.equal(loadConfig({ TIME_FORMAT: 'am' }).timeFormat, null);
  assert.throws(
    () => assertConfig(loadConfig({ TIME_FORMAT: 'am' })),
    /TIME_FORMAT: Choose a time format: 24h or 12h\./,
  );
});

test('INVITE_DAYS defaults to 7 and accepts only a whole number from 1 to 90; anything else falls back without stopping', () => {
  assert.equal(loadConfig({}).inviteDays, 7);
  assert.equal(loadConfig({ INVITE_DAYS: '14' }).inviteDays, 14);
  assert.equal(loadConfig({ INVITE_DAYS: ' 90 ' }).inviteDays, 90);
  for (const junk of ['0', '91', 'x', '7.5', '-3']) {
    assert.equal(loadConfig({ INVITE_DAYS: junk }).inviteDays, 7, junk);
    assert.doesNotThrow(() => assertConfig(loadConfig({ INVITE_DAYS: junk })), junk);
  }
});

test('ALLOW_NEW_ACCOUNTS: on by default; true or false words ignoring case and spaces; anything else is refused', () => {
  assert.equal(loadConfig({}).allowNewAccounts, true);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: '' }).allowNewAccounts, true);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: 'true' }).allowNewAccounts, true);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: 'false' }).allowNewAccounts, false);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: ' Off ' }).allowNewAccounts, false);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: '0' }).allowNewAccounts, false);
  assert.equal(loadConfig({ ALLOW_NEW_ACCOUNTS: 'maybe' }).allowNewAccounts, null);
  assert.throws(
    () => assertConfig(loadConfig({ ALLOW_NEW_ACCOUNTS: 'maybe' })),
    /ALLOW_NEW_ACCOUNTS must be true or false\./,
  );
});
