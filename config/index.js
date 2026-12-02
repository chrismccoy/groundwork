import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { MAX_DISPLAY_NAME, MIN_PASSWORD_LENGTH, TUNABLES } from '../domain/limits.js';
import { DEFAULT_TIME_FORMAT, TIME_FORMAT_MESSAGE, isTimeFormat } from '../domain/time-formats.js';
import { deepFreeze } from '../lib/deep-freeze.js';
import { PROJECT_ROOT } from './root.js';
import { parseKey } from '../lib/secret-box.js';
import { EMAIL_PATTERN, normalizeEmail } from '../lib/email.js';
import { digitsInt } from '../lib/params.js';
import { MS_PER_DAY } from '../lib/time.js';
import { LOG_LEVELS } from '../lib/logger.js';
import { parseAllowedIps } from '../lib/ip-range.js';


const MAX_PORT = 65535;

const MAX_DAYS = 3650;

const MAX_RATE_LIMIT_WINDOW_MS = MS_PER_DAY;

const MEMORY_DATABASE = ':memory:';

const FILE_SCHEME = 'file:';

const DEFAULT_HOST = '127.0.0.1';

const DEFAULT_ADMIN_NAME = 'Admin';

const DEFAULT_DATABASE_PATH = './data/groundwork.sqlite';

const DEFAULT_LOG_DIR = './data/logs';

const INVALID_LOG_LEVEL = `LOG_LEVEL must be ${LOG_LEVELS.slice(0, -1).join(', ')} or ${LOG_LEVELS.at(-1)}.`;

export const SETTING_DEFS = deepFreeze({
  port: { env: 'PORT', defaultValue: 3000, min: 1, max: MAX_PORT },
  sessionDays: { env: 'SESSION_DAYS', defaultValue: 30, min: 1, max: MAX_DAYS },
  publicFormMax: { env: 'RATE_LIMIT_PUBLIC_FORM_MAX', defaultValue: 10, min: 1, max: Number.MAX_SAFE_INTEGER },
  windowMs: { env: 'RATE_LIMIT_WINDOW_MS', defaultValue: 900_000, min: 1, max: MAX_RATE_LIMIT_WINDOW_MS },
  activityRetentionDays: { env: 'ACTIVITY_RETENTION_DAYS', defaultValue: 90, min: 1, max: MAX_DAYS },
  logRetentionDays: { env: 'LOG_RETENTION_DAYS', defaultValue: 30, min: 1, max: MAX_DAYS },
});

function envInt(value, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = digitsInt(String(value ?? '').trim());
  return parsed !== null && parsed >= min && parsed <= max ? parsed : fallback;
}

const readSetting = (env, def) => envInt(env[def.env], def.defaultValue, def);

const readSettings = (env, defs) =>
  Object.fromEntries(Object.entries(defs).map(([name, def]) => [name, readSetting(env, def)]));

const numberWarnings = (env, defs) =>
  Object.values(defs).flatMap((def) => {
    const raw = String(env[def.env] ?? '').trim();
    const parsed = digitsInt(raw);
    if (raw === '' || (parsed !== null && parsed >= def.min && parsed <= def.max)) return [];
    return [`${def.env}=${raw} is not a whole number from ${def.min} to ${def.max}; using ${def.defaultValue}.`];
  });

const OFF_WORDS = new Set(['0', 'false', 'no', 'off']);
const ON_WORDS = new Set(['1', 'true', 'yes', 'on']);

const envWord = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

function booleanSetting(value, fallback) {
  const word = envWord(value);
  if (word === '') return fallback;
  if (ON_WORDS.has(word)) return true;
  return OFF_WORDS.has(word) ? false : null;
}

function keySetting(value, fallback, isKey) {
  const word = envWord(value);
  if (word === '') return fallback;
  return isKey(word) ? word : null;
}

const TRUST_OFF = new Set(['', ...OFF_WORDS]);

const TRUST_ON = new Set([...ON_WORDS].filter((word) => word !== '1'));

function trustSetting(value) {
  const text = String(value ?? '').trim();
  const word = envWord(text);
  if (TRUST_OFF.has(word)) return false;
  if (TRUST_ON.has(word)) return true;
  return digitsInt(text) ?? text;
}

function allowListSetting(value) {
  try {
    return { ips: parseAllowedIps(value), problem: null };
  } catch (error) {
    return { ips: [], problem: error.message };
  }
}

function resolveDatabasePath(value) {
  const raw = (value ?? '').trim();
  if (raw === MEMORY_DATABASE || raw.startsWith(FILE_SCHEME)) return raw;
  return path.resolve(PROJECT_ROOT, raw || DEFAULT_DATABASE_PATH);
}

function resolveDir(value, fallback) {
  const raw = (value ?? '').trim();
  return path.resolve(PROJECT_ROOT, raw || fallback);
}

export function readEnvFile(file = path.join(PROJECT_ROOT, '.env')) {
  try {
    return parseEnv(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

const MALFORMED_SECRETS_KEY = 'SETTINGS_ENC_KEY must be 32 bytes, given as 64 hex chars or base64.';

function environment(source, envFile) {
  const base = source ?? process.env;
  return envFile && base.GROUNDWORK_SKIP_ENV_FILE !== '1' ? { ...readEnvFile(), ...base } : base;
}

export function loadConfig(source, { envFile = source === undefined } = {}) {
  const env = environment(source, envFile);
  const numbers = readSettings(env, SETTING_DEFS);
  const tunables = readSettings(env, TUNABLES);
  const isProduction = env.NODE_ENV === 'production';
  const trustProxy = trustSetting(env.TRUST_PROXY);

  const config = {
    env: env.NODE_ENV ?? 'development',
    isProduction,
    port: numbers.port,
    host: (env.HOST ?? '').trim() || DEFAULT_HOST,
    trustProxy,
    adminAllowList: allowListSetting(env.ADMIN_ALLOWED_IPS),
    publicUrl: (env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '') || null,
    session: {
      secret: env.SESSION_SECRET ?? '',
      days: numbers.sessionDays,
      cookieSecure: isProduction || trustProxy !== false || ON_WORDS.has(envWord(env.COOKIE_SECURE)),
    },
    admin: {
      email: normalizeEmail(env.ADMIN_EMAIL) || null,
      password: env.ADMIN_PASSWORD || null,
      name: (env.ADMIN_NAME ?? '').trim() || DEFAULT_ADMIN_NAME,
    },
    secretsKey: parseKey(env.SETTINGS_ENC_KEY),
    secretsKeySet: String(env.SETTINGS_ENC_KEY ?? '').trim() !== '',
    databasePath: resolveDatabasePath(env.DATABASE_PATH),
    rateLimit: {
      publicFormMax: numbers.publicFormMax,
      windowMs: numbers.windowMs,
    },
    ...tunables,
    allowNewAccounts: booleanSetting(env.ALLOW_NEW_ACCOUNTS, true),
    timeFormat: keySetting(env.TIME_FORMAT, DEFAULT_TIME_FORMAT, isTimeFormat),
    activity: { retentionDays: numbers.activityRetentionDays },
    log: {
      dir: resolveDir(env.LOG_DIR, DEFAULT_LOG_DIR),
      retentionDays: numbers.logRetentionDays,
      level: envWord(env.LOG_LEVEL) || 'info',
    },
    warnings: [...numberWarnings(env, SETTING_DEFS), ...numberWarnings(env, TUNABLES)],
  };
  return deepFreeze(config);
}

function isHttpUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function assertConfig(config) {
  const problems = config.secretsKeySet && !config.secretsKey ? [MALFORMED_SECRETS_KEY] : [];
  if (!LOG_LEVELS.includes(config.log?.level)) problems.push(INVALID_LOG_LEVEL);
  if (config.allowNewAccounts === null) problems.push('ALLOW_NEW_ACCOUNTS must be true or false.');
  if (config.timeFormat === null) problems.push(`TIME_FORMAT: ${TIME_FORMAT_MESSAGE}`);
  if (config.databasePath.startsWith(FILE_SCHEME)) {
    problems.push('DATABASE_PATH must be a file path or :memory:; SQLite file: URIs are not supported.');
  }
  const allowList = config.adminAllowList ?? { ips: [], problem: null };
  if (allowList.problem) {
    problems.push(allowList.problem);
  } else if (allowList.ips.length && config.trustProxy === false) {
    problems.push(
      'ADMIN_ALLOWED_IPS needs TRUST_PROXY set as well, or every request looks like it came from the proxy. ' +
        'Use TRUST_PROXY=1 behind one reverse proxy.',
    );
  }
  if (config.publicUrl && !isHttpUrl(config.publicUrl)) {
    problems.push('PUBLIC_URL must be an absolute http or https address, such as https://app.example.com.');
  }

  const { email, password, name } = config.admin ?? {};
  if (name?.length > MAX_DISPLAY_NAME) problems.push(`ADMIN_NAME must be at most ${MAX_DISPLAY_NAME} characters.`);
  if (Boolean(email) !== Boolean(password)) {
    problems.push('ADMIN_EMAIL and ADMIN_PASSWORD must be set together.');
  } else if (email) {
    if (!EMAIL_PATTERN.test(email)) problems.push('ADMIN_EMAIL must be a valid email address.');
    if (!password.trim()) {
      problems.push('ADMIN_PASSWORD must not be only spaces.');
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      problems.push(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
  }

  if (config.isProduction) {
    if (!config.session.secret) {
      problems.push('SESSION_SECRET must be set to a unique random value in production.');
    }
    if (!email && !password) {
      problems.push('ADMIN_EMAIL and ADMIN_PASSWORD must be set in production.');
    }
    if (!config.publicUrl) {
      problems.push('PUBLIC_URL must be set in production (the base of invite and reset links).');
    }
  }

  if (problems.length) {
    throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  }
}
