import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../db/database.js';
import { migrate, MIGRATIONS } from '../../db/migrations.js';
import { nowIso, toIso } from '../../lib/time.js';
import { dbAtVersion, freshDb } from '../helpers/db.js';
import { insertBareUser } from '../helpers/accounts.js';

const tablesOf = (db) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);

test('a fresh database gets version 1 with exactly the kept tables', () => {
  const db = openDatabase(':memory:');
  assert.deepEqual(migrate(db), { from: 0, to: 1 });
  assert.deepEqual(
    MIGRATIONS.map((m) => m.version),
    [1],
  );
  assert.deepEqual(tablesOf(db), [
    'activity',
    'invites',
    'rate_limit_windows',
    'reset_tokens',
    'schema_migrations',
    'sessions',
    'settings',
    'users',
  ]);
  assert.ok(
    db
      .prepare('PRAGMA table_info(sessions)')
      .all()
      .some((c) => c.name === 'token_hash'),
  );
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
});

test('running migrate again changes nothing', () => {
  const db = openDatabase(':memory:');
  migrate(db);
  assert.deepEqual(migrate(db), { from: 1, to: 1 });
});

test('a database from a newer or different app is refused before anything runs', () => {
  const db = openDatabase(':memory:');
  db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT)');
  db.exec('INSERT INTO schema_migrations (version) VALUES (7)');
  assert.throws(
    () => migrate(db),
    /Database schema version 7 is newer than this app supports \(1\)\. Use a database made by this app\./,
  );
  assert.deepEqual(tablesOf(db), ['schema_migrations'], 'no table was created');
});

test('the activity table has its columns, its indexes and no foreign keys', () => {
  const db = freshDb();
  const cols = db.prepare('PRAGMA table_info(activity)').all();
  assert.deepEqual(
    cols.map((c) => c.name),
    [
      'id',
      'at',
      'area',
      'kind',
      'actor_type',
      'actor_id',
      'actor_name',
      'subject_user_id',
      'subject_name',
      'details',
      'ip',
      'user_agent',
    ],
  );
  assert.deepEqual(db.prepare('PRAGMA foreign_key_list(activity)').all(), []);
  const indexed = db
    .prepare('PRAGMA index_list(activity)')
    .all()
    .map((i) =>
      db
        .prepare(`PRAGMA index_info(${i.name})`)
        .all()
        .map((c) => c.name)
        .join(','),
    )
    .sort();
  assert.deepEqual(indexed, ['actor_id,id', 'area,id', 'at', 'subject_user_id,id']);
  assert.throws(
    () => db.prepare("INSERT INTO activity (at, area, kind, actor_type) VALUES ('x', 'a', 'k', 'robot')").run(),
    /CHECK constraint/,
  );
});

test('the SQL column default writes timestamps in the format lib/time.js writes (they are compared as text)', () => {
  const db = freshDb();
  db.prepare(
    "INSERT INTO users (email, display_name, password_hash, role) VALUES ('a@example.com', 'a', 'x', 'user')",
  ).run();
  const stored = db.prepare('SELECT created_at FROM users').get().created_at;
  const js = nowIso();
  const pattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  assert.match(stored, pattern);
  assert.match(js, pattern);
  assert.equal(toIso(new Date(stored)), stored, 'the SQL value round-trips through the JS format unchanged');
  assert.ok(Math.abs(Date.parse(js) - Date.parse(stored)) < 60_000, 'both are UTC');
});

test('the core schema keeps invites.token_enc', () => {
  const db = freshDb();
  const cols = db
    .prepare('PRAGMA table_info(invites)')
    .all()
    .map((c) => c.name);
  assert.ok(cols.includes('token_enc'));
});

test('dbAtVersion records versions in the schema_migrations table migrate creates', () => {
  const db = dbAtVersion(1);
  const ddl = (d) => d.prepare("SELECT sql FROM sqlite_master WHERE name = 'schema_migrations'").get().sql;
  assert.equal(ddl(db), ddl(freshDb()));
  assert.match(db.prepare('SELECT applied_at FROM schema_migrations WHERE version = 1').get().applied_at, /^\d{4}-/);
});

test('deleting a user cascades sessions and reset_tokens', () => {
  const db = freshDb();
  const uid = insertBareUser(db, { email: 'a@example.com' });
  db.prepare("INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES ('t', ?, 'c', 'x')").run(uid);
  db.prepare("INSERT INTO reset_tokens (user_id, token_hash, expires_at) VALUES (?, 'h', 'x')").run(uid);
  db.prepare('DELETE FROM users WHERE id = ?').run(uid);
  for (const t of ['sessions', 'reset_tokens']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  }
});
