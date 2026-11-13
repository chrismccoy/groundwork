import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  housekeepingDeps,
  purgeOlderThan,
  runBootTasks,
  runHousekeeping,
  startHousekeepingTimer,
} from '../../app/boot-tasks.js';
import { hashToken } from '../../lib/tokens.js';
import { buildContext, insertUser } from '../helpers/context.js';
import { MS_PER_DAY, isoAfter } from '../../lib/time.js';
import { earlier, fakeClock, later, mockIntervals } from '../helpers/clock.js';
import { ENV_ADMIN, openSession } from '../helpers/accounts.js';
import { recordingLogger } from '../helpers/logger.js';
import { rowCount } from '../helpers/db.js';

test('boot tasks sweep expired sessions and keep live ones', async () => {
  const clock = fakeClock();
  const { db, context } = buildContext({ now: clock.now });
  const user = await insertUser(context);
  const expired = openSession(context.sessions, { userId: user.id, expiresAt: earlier(clock.now()) });
  const live = openSession(context.sessions, { userId: user.id, expiresAt: later(clock.now()) });
  await runBootTasks(context, { now: clock.now });
  const tokens = db
    .prepare('SELECT token_hash FROM sessions ORDER BY token_hash')
    .all()
    .map((r) => r.token_hash);
  assert.deepEqual(tokens, [hashToken(live.token)]);
  assert.ok(!tokens.includes(hashToken(expired.token)));
});

test('runBootTasks syncs the env admin when configured', async () => {
  const { context } = buildContext({
    env: { ADMIN_EMAIL: ENV_ADMIN.email, ADMIN_PASSWORD: ENV_ADMIN.password },
  });
  await runBootTasks(context);
  assert.equal(context.users.byEmail(ENV_ADMIN.email).role, 'admin');
});

const HOUSEKEEPING_AT = '2026-06-01T12:00:00.000Z';

function setup(t, clock) {
  return buildContext({ now: clock?.now });
}

const daysBefore = (clock, days) => clock.set(isoAfter(new Date(HOUSEKEEPING_AT), -days * MS_PER_DAY));

const housekeep = (context, extra = {}) => runHousekeeping({ ...housekeepingDeps(context), ...extra });

test('housekeepingDeps takes the housekeeping inputs from the context', () => {
  const { context } = buildContext({ env: { ACTIVITY_RETENTION_DAYS: '12' } });
  const now = () => new Date(0);
  assert.deepEqual(housekeepingDeps(context, now), {
    activityRetentionDays: 12,
    activityService: context.activityService,
    sessions: context.sessions,
    resetTokens: context.resetTokens,
    logger: context.logger,
    now,
  });
});

test('housekeeping removes activity older than ACTIVITY_RETENTION_DAYS and keeps newer', async (t) => {
  const clock = fakeClock(HOUSEKEEPING_AT);
  const { context } = setup(t, clock);
  daysBefore(clock, 91);
  context.activityService.record({ kind: 'serverStarted' });
  daysBefore(clock, 89);
  context.activityService.record({ kind: 'serverStarted' });
  clock.set(HOUSEKEEPING_AT);
  const result = await housekeep(context, { now: clock.now });
  assert.equal(result.counts.activity, 1);
  assert.equal(rowCount(context.db, 'activity', "kind = 'serverStarted'"), 1);
});

test('a routine purge of old activity is logged, not recorded as activity', async (t) => {
  const clock = fakeClock(HOUSEKEEPING_AT);
  const { context } = setup(t, clock);
  daysBefore(clock, 91);
  context.activityService.record({ kind: 'serverStarted' });
  clock.set(HOUSEKEEPING_AT);
  const { logger, info } = recordingLogger();
  const { counts } = await housekeep(context, { now: clock.now, logger });
  assert.equal(counts.activity, 1);
  assert.equal(rowCount(context.db, 'activity'), 0);
  assert.ok(info.some(([message, fields]) => message === 'purged old activity' && fields.count === 1));
});

test('housekeeping removes expired sessions, and reset links that expired more than ACTIVITY_RETENTION_DAYS ago', async (t) => {
  const clock = fakeClock(HOUSEKEEPING_AT);
  const { context } = setup(t, clock);
  const user = await insertUser(context);
  openSession(context.sessions, { userId: user.id, expiresAt: earlier(clock.now()) });
  const live = openSession(context.sessions, { userId: user.id, expiresAt: later(clock.now()) });
  const expiredDaysAgo = (days) => isoAfter(clock.now(), -days * MS_PER_DAY);
  context.resetTokens.insert({ userId: user.id, token: 'old-link', createdBy: null, expiresAt: expiredDaysAgo(91) });
  context.resetTokens.insert({ userId: user.id, token: 'recent-link', createdBy: null, expiresAt: expiredDaysAgo(1) });
  const result = await housekeep(context, { now: clock.now });
  assert.equal(result.counts.sessions, 1);
  assert.equal(result.counts.resetTokens, 1);
  assert.ok(context.sessions.liveByToken(live.token));
  assert.equal(rowCount(context.db, 'sessions'), 1);
  assert.equal(context.resetTokens.byToken('old-link'), null);
  assert.ok(context.resetTokens.byToken('recent-link'));
});

test('ACTIVITY_RETENTION_DAYS is read from the environment', () => {
  const { context } = buildContext({ env: { ACTIVITY_RETENTION_DAYS: '14' } });
  assert.equal(housekeepingDeps(context).activityRetentionDays, 14);
});

test('housekeeping never rejects: a failing purge is returned in errors and counted as 0', async () => {
  const { context } = buildContext();
  const boom = new Error('db broke');
  const result = await housekeep(context, {
    activityService: {
      purgeBefore: () => {
        throw boom;
      },
    },
  });
  assert.deepEqual(result, {
    counts: { activity: 0, sessions: 0, resetTokens: 0 },
    errors: [{ message: 'activity purge failed', error: boom }],
  });
});

test('a throwing purge at boot is logged and boot completes', async (t) => {
  const { logger, error: logs } = recordingLogger();
  const { context } = buildContext({ logger });
  t.mock.method(context.activityService, 'purgeBefore', () => {
    throw new Error('db broke');
  });
  await runBootTasks(context);
  assert.deepEqual(logs, [['activity purge failed', { error: 'db broke' }]]);
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

function timerWith(t, purge) {
  mockIntervals(t);
  const calls = [];
  const errors = [];
  const context = {
    config: { activity: { retentionDays: 90 } },
    activityService: {
      purgeBefore: () => {
        calls.push(calls.length + 1);
        return purge();
      },
    },
    logger: {
      error: (message, fields) => errors.push([message, fields]),
    },
  };
  const timer = startHousekeepingTimer(context, { intervalMs: 1000 });
  t.after(() => timer.stop());
  return { timer, calls, errors };
}

test('the housekeeping timer runs on every tick, not before the interval', async (t) => {
  const { calls } = timerWith(t, () => 0);
  mock.timers.tick(999);
  await settle();
  assert.equal(calls.length, 0);
  mock.timers.tick(1);
  await settle();
  assert.equal(calls.length, 1);
  mock.timers.tick(1000);
  await settle();
  assert.equal(calls.length, 2);
});

test('the housekeeping timer skips a tick while the previous run is still going', async (t) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const { calls } = timerWith(t, () => gate);
  mock.timers.tick(1000);
  await settle();
  mock.timers.tick(1000);
  mock.timers.tick(1000);
  await settle();
  assert.equal(calls.length, 1, 'overlapping ticks are skipped');
  release(0);
  await settle();
  mock.timers.tick(1000);
  await settle();
  assert.equal(calls.length, 2, 'the next tick after the run ends goes through');
});

test("the housekeeping timer is unref'd so it cannot keep the process alive", (t) => {
  mockIntervals(t);
  const mockedSetInterval = globalThis.setInterval;
  let unref;
  t.mock.method(globalThis, 'setInterval', (...args) => {
    const handle = mockedSetInterval(...args);
    unref = t.mock.method(handle, 'unref');
    return handle;
  });
  const context = { config: { activity: { retentionDays: 90 } }, activityService: {} };
  const timer = startHousekeepingTimer(context, { intervalMs: 1000 });
  timer.stop();
  assert.equal(unref.mock.callCount(), 1);
});

test('stopping the housekeeping timer ends further runs', async (t) => {
  const { timer, calls } = timerWith(t, () => 0);
  mock.timers.tick(1000);
  await settle();
  timer.stop();
  mock.timers.tick(5000);
  await settle();
  assert.equal(calls.length, 1);
});

test('the housekeeping timer reports a failing task through the logger and keeps running', async (t) => {
  const { calls, errors } = timerWith(t, () => {
    throw new Error('db broke');
  });
  mock.timers.tick(1000);
  await settle();
  assert.deepEqual(errors, [['activity purge failed', { error: 'db broke' }]]);
  mock.timers.tick(1000);
  await settle();
  assert.equal(calls.length, 2, 'a failed run does not block the next one');
});

test('purgeOlderThan passes the cutoff time, logs a non-zero count, and rejects when the purge throws', async () => {
  const clock = fakeClock('2026-06-10T12:00:00.000Z');
  const { logger, info } = recordingLogger();
  const cutoffs = [];
  const before = (cutoffIso) => {
    cutoffs.push(cutoffIso);
    return 3;
  };
  const purged = purgeOlderThan({ before, retentionDays: 2, done: 'purged things', logger, now: clock.now });
  assert.ok(purged instanceof Promise, 'a synchronous purge still gives a promise');
  assert.equal(await purged, 3);
  assert.deepEqual(cutoffs, ['2026-06-08T12:00:00.000Z']);
  assert.deepEqual(info, [['purged things', { count: 3 }]]);
  const locked = () => {
    throw new Error('locked');
  };
  await assert.rejects(purgeOlderThan({ before: locked, retentionDays: 1, done: 'x', now: clock.now }), /locked/);
});
