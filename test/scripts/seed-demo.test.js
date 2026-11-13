import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from '../../db/database.js';
import { migrate } from '../../db/migrations.js';
import { DEMO_DOMAIN } from '../../scripts/seed-demo/data.js';
import { tempDir } from '../helpers/temp.js';
import { rowCount } from '../helpers/db.js';

const SCRIPT = fileURLToPath(new URL('../../scripts/seed-demo.js', import.meta.url));

function seedOptions(dir) {
  return {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot ?? '',
      GROUNDWORK_SKIP_ENV_FILE: '1',
      DATABASE_PATH: path.join(dir, 'demo.sqlite'),
      ADMIN_EMAIL: 'seed-owner@example.com',
      ADMIN_PASSWORD: 'seed owner long password',
    },
    encoding: 'utf8',
  };
}

const runSeed = (dir) => execFileSync(process.execPath, [SCRIPT], seedOptions(dir));

function assertDemoActivity(db) {
  const rows = db.prepare('SELECT * FROM activity ORDER BY id').all();
  assert.ok(rows.length >= 20, `a full history: ${rows.length} rows`);
  assert.deepEqual(new Set(rows.map((row) => row.area)), new Set(['accounts', 'settings', 'security', 'system']));
  const times = rows.map((row) => Date.parse(row.at));
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
    'newest id is newest time',
  );
  assert.ok(times.at(-1) <= Date.now(), 'nothing in the future');
  assert.equal(rows.filter((row) => row.kind === 'demoSeeded').length, 1);
  assert.ok(Date.now() - times[0] < 90 * 24 * 60 * 60 * 1000, 'all inside the default 90-day retention');
  assert.ok(Date.now() - times[0] > 30 * 24 * 60 * 60 * 1000, 'back-dated over weeks, not stamped today');
  const maya = db.prepare('SELECT id FROM users WHERE email = ?').get(`maya@${DEMO_DOMAIN}`).id;
  const mine = rows.filter((row) => row.actor_id === maya || row.subject_user_id === maya);
  assert.ok(
    mine.some((row) => row.kind === 'inviteUsed'),
    'she joined through an invite',
  );
  assert.ok(
    rows.some((row) => row.kind === 'resetLinkIssued' && row.actor_type === 'user'),
    'an admin issued a reset link',
  );
  const last = rows.at(-1);
  assert.deepEqual([last.kind, last.area, last.actor_type], ['demoSeeded', 'system', 'system']);
  assert.match(last.details, /^3 users, 4 invites, \d+ activity events$/, 'the newest row says what was written');
  assert.ok(Date.now() - Date.parse(last.at) < 60 * 1000, 'stamped at the run');
}

test('the demo seed writes users, invites and activity once, after a backup, and refuses a second run', (t) => {
  const dir = tempDir(t, 'seed-');
  assert.match(runSeed(dir), /Demo data written/);
  const backups = () => fs.readdirSync(dir).filter((name) => name.startsWith('backup-before-demo-'));
  assert.equal(backups().length, 1);

  const db = openDatabase(path.join(dir, 'demo.sqlite'));
  try {
    assert.equal(rowCount(db, 'users', 'email LIKE ?', `%@${DEMO_DOMAIN}`), 3, 'demo users');
    assert.equal(rowCount(db, 'users', "role = 'admin'"), 1, 'the owner admin');
    assert.equal(rowCount(db, 'invites'), 4, 'one invite per demo user, and one pending');
    assert.equal(rowCount(db, 'invites', 'used_at IS NOT NULL'), 3, 'used invites');
    assert.equal(rowCount(db, 'invites', 'used_at IS NULL AND revoked_at IS NULL'), 1, 'a pending invite');
    assertDemoActivity(db);
  } finally {
    db.close();
  }
  assert.deepEqual(
    fs.readdirSync(dir).filter((name) => !name.startsWith('backup-before-demo-') && !name.startsWith('demo.sqlite')),
    [],
    'nothing but the database and its backup',
  );

  assert.match(runSeed(dir), /already present; nothing written/);
  assert.equal(backups().length, 1, 'no backup for a refused run');
});

test('a demo seed that fails part-way leaves no demo data behind, and a rerun then succeeds', (t) => {
  const dir = tempDir(t, 'seed-');
  const file = path.join(dir, 'demo.sqlite');
  const prepared = openDatabase(file);
  migrate(prepared);
  prepared.exec(
    "CREATE TRIGGER no_pending BEFORE INSERT ON invites WHEN NEW.label LIKE 'For Sam%' BEGIN SELECT RAISE(ABORT, 'invites refused'); END",
  );
  prepared.close();
  assert.throws(() => runSeed(dir), /invites refused/);

  const db = openDatabase(file);
  try {
    assert.equal(rowCount(db, 'users', 'email LIKE ?', `%@${DEMO_DOMAIN}`), 0);
    assert.equal(rowCount(db, 'invites'), 0, 'the invites made before the failure are gone');
    assert.equal(rowCount(db, 'activity'), 0, 'the failed run leaves no activity');
    db.exec('DROP TRIGGER no_pending');
  } finally {
    db.close();
  }

  assert.match(runSeed(dir), /Demo data written/);
});

test('the demo seed refuses NODE_ENV=production with a clear message and writes nothing', (t) => {
  const dir = tempDir(t, 'seed-');
  const options = seedOptions(dir);
  const run = spawnSync(process.execPath, [SCRIPT], {
    ...options,
    env: {
      ...options.env,
      NODE_ENV: 'production',
      SESSION_SECRET: 'production-like-secret-0123456789abcdef',
      PUBLIC_URL: 'https://app.example.com',
    },
  });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /Refusing to write demo data with NODE_ENV=production/);
  assert.match(run.stderr, /Nothing was written\./);
  assert.doesNotMatch(run.stderr, /\bat /, 'no stack trace');
  assert.deepEqual(fs.readdirSync(dir), [], 'no database or backup');
});

test('importing the seed script runs nothing and exports main', (t) => {
  const dir = tempDir(t, 'seed-');
  const probe = `const m = await import(${JSON.stringify(pathToFileURL(SCRIPT).href)}); console.log(typeof m.main);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', probe], seedOptions(dir));
  assert.equal(out.trim(), 'function');
  assert.equal(fs.existsSync(path.join(dir, 'demo.sqlite')), false, 'no database was opened');
});
