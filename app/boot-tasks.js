import { MS_PER_DAY, MS_PER_HOUR, isoAfter, systemNow } from '../lib/time.js';
import { NOOP_LOGGER, errorFields } from '../lib/logger.js';
import { syncEnvAdmin } from './env-admin-sync.js';

export const HOUSEKEEPING_INTERVAL_MS = MS_PER_HOUR;

export async function purgeOlderThan({ before, retentionDays, done, logger = NOOP_LOGGER, now = systemNow }) {
  const count = await before(isoAfter(now(), -retentionDays * MS_PER_DAY));
  if (count) logger.info(done, { count });
  return count;
}

export function housekeepingDeps(context, now = systemNow) {
  const { config, activityService, sessions, resetTokens, logger } = context;
  return {
    activityRetentionDays: config.activity.retentionDays,
    activityService,
    sessions,
    resetTokens,
    logger,
    now,
  };
}

export async function runHousekeeping({
  activityRetentionDays,
  activityService,
  sessions,
  resetTokens,
  logger = NOOP_LOGGER,
  now = systemNow,
}) {
  const errors = [];
  const counts = { activity: 0, sessions: 0, resetTokens: 0 };
  try {
    counts.activity = await purgeOlderThan({
      before: activityService.purgeBefore,
      retentionDays: activityRetentionDays,
      done: 'purged old activity',
      logger,
      now,
    });
  } catch (error) {
    errors.push({ message: 'activity purge failed', error });
  }
  if (sessions) {
    try {
      counts.sessions = sessions.sweep();
      if (counts.sessions) logger.info('removed expired sessions', { count: counts.sessions });
    } catch (error) {
      errors.push({ message: 'session sweep failed', error });
    }
  }
  if (resetTokens) {
    try {
      counts.resetTokens = await purgeOlderThan({
        before: resetTokens.purgeExpiredBefore,
        retentionDays: activityRetentionDays,
        done: 'purged expired reset links',
        logger,
        now,
      });
    } catch (error) {
      errors.push({ message: 'reset link purge failed', error });
    }
  }
  return { counts, errors };
}

function logHousekeepingErrors(errors, logger = NOOP_LOGGER) {
  for (const { message, error } of errors) logger.error(message, errorFields(error));
}

export function startHousekeepingTimer(context, { intervalMs = HOUSEKEEPING_INTERVAL_MS, now } = {}) {
  const deps = housekeepingDeps(context, now);
  let running = null;
  const handle = setInterval(async () => {
    if (running) return;
    running = runHousekeeping(deps).then(({ errors }) => logHousekeepingErrors(errors, context.logger));
    try {
      await running;
    } finally {
      running = null;
    }
  }, intervalMs);
  handle.unref();
  return {
    handle,
    stop: () => clearInterval(handle),
    idle: async () => {
      await running;
    },
  };
}

export async function runBootTasks(context, { now = systemNow } = {}) {
  const { config, users, resetTokens, authService, runInTransaction, logger } = context;
  const { errors } = await runHousekeeping(housekeepingDeps(context, now));
  logHousekeepingErrors(errors, logger);
  await syncEnvAdmin({ config, users, resetTokens, authService, runInTransaction, logger });
}
