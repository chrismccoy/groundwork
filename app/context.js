import { randomBytes } from 'node:crypto';
import { createTransactionRunner } from '../db/database.js';
import { createInvitesRepository } from '../db/invites.repository.js';
import { createResetTokensRepository } from '../db/reset-tokens.repository.js';
import { createSessionsRepository } from '../db/sessions.repository.js';
import { createSettingsRepository } from '../db/settings.repository.js';
import { createActivityRepository } from '../db/activity.repository.js';
import { createActivityService } from '../services/activity.service.js';
import { createUsersRepository } from '../db/users.repository.js';
import { createRateLimitRepository } from '../db/rate-limit.repository.js';
import { createRateLimiter } from '../lib/rate-limit.js';
import { createLogger } from '../lib/logger.js';
import { createAuthService } from '../services/auth.service.js';
import { createEffectiveConfigService } from '../services/effective-config.service.js';
import { createInvitesService } from '../services/invites.service.js';
import { createSettingsService } from '../services/settings.service.js';
import { createResetService } from '../services/reset.service.js';
import { createUsersService } from '../services/users.service.js';
import { systemNow } from '../lib/time.js';
import { TUNABLES } from '../domain/limits.js';

export function resolveSecret(config, logger) {
  if (config.session.secret) return config.session.secret;
  logger.warn(
    'SESSION_SECRET is not set: using a random secret for this process, so open sign-in forms stop working after a restart.',
  );
  return randomBytes(32).toString('hex');
}

export const SIGN_IN_IP_FACTOR = 5;

export function createLimiters(repository, rateLimit, now) {
  const limiter = (max) => createRateLimiter({ repository, windowMs: rateLimit.windowMs, max, now });
  return {
    publicFormLimiter: limiter(rateLimit.publicFormMax),
    signInIpLimiter: limiter(rateLimit.publicFormMax * SIGN_IN_IP_FACTOR),
  };
}


export function createRepositories(db, { now = systemNow, logger } = {}) {
  return {
    users: createUsersRepository(db, { now }),
    sessions: createSessionsRepository(db, { now }),
    settings: createSettingsRepository(db, { now, logger }),
    invites: createInvitesRepository(db, { now }),
    resetTokens: createResetTokensRepository(db, { now }),
    rateLimits: createRateLimitRepository(db),
    activity: createActivityRepository(db, { now }),
  };
}


export function createAppContext({
  config,
  db,
  now = systemNow,
  logger = createLogger({ now }),
  secret: givenSecret,
  repositories = createRepositories(db, { now, logger }),
}) {
  const secret = givenSecret ?? resolveSecret(config, logger);
  const runInTransaction = createTransactionRunner(db, { logger });
  const envAdminEmail = config.admin?.email ?? null;
  const { users, sessions, settings, invites, resetTokens, rateLimits, activity } = repositories;
  const activityService = createActivityService({
    activity,
    users,
    logger,
    afterCommit: runInTransaction.afterCommit,
  });

  const authService = createAuthService({
    users,
    sessions,
    runInTransaction,
    sessionDays: config.session.days,
    envAdminEmail,
    now,
    activityService,
  });
  const effectiveConfigService = createEffectiveConfigService({ settings, config });
  const invitesService = createInvitesService({
    runInTransaction,
    invites,
    users,
    authService,
    encKey: config.secretsKey,
    now,
    activityService,
    inviteDays: () => effectiveConfigService.inviteDays().value,
    newAccountsOpen: () => effectiveConfigService.newAccountsOpen().value,
  });
  const resetService = createResetService({
    runInTransaction,
    resetTokens,
    authService,
    users,
    envAdminEmail,
    now,
    activityService,
  });
  const settingsService = createSettingsService({
    runInTransaction,
    settings,
    activityService,
    envValues: {
      ...Object.fromEntries(Object.keys(TUNABLES).map((name) => [name, config[name]])),
      allowNewAccounts: config.allowNewAccounts,
      timeFormat: config.timeFormat,
    },
  });
  const usersService = createUsersService({
    runInTransaction,
    users,
    sessions,
    invites,
    envAdminEmail,
    activityService,
  });

  const { publicFormLimiter, signInIpLimiter } = createLimiters(rateLimits, config.rateLimit, now);

  return {
    config,
    logger,
    db,
    runInTransaction,
    secret,
    now,
    users,
    sessions,
    resetTokens,
    activityService,
    authService,
    invitesService,
    resetService,
    effectiveConfigService,
    settingsService,
    usersService,
    publicFormLimiter,
    signInIpLimiter,
  };
}
