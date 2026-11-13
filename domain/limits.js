import { deepFreeze } from '../lib/deep-freeze.js';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MIN_PAGE_SIZE } from '../lib/paging.js';

export const MIN_PASSWORD_LENGTH = 10;

export const MAX_DISPLAY_NAME = 80;

export const MAX_INVITE_LABEL = 80;

export const RESET_HOURS = 24;


export const TUNABLES = deepFreeze({
  itemsPerPage: {
    env: 'ITEMS_PER_PAGE',
    defaultValue: DEFAULT_PAGE_SIZE,
    min: MIN_PAGE_SIZE,
    max: MAX_PAGE_SIZE,
    label: 'Items per page',
    card: 'Lists',
    help: 'Rows per page on My activity and Admin → Activity.',
    settingKey: 'items_per_page',
    overrideKey: 'override_items_per_page',
  },
  inviteDays: {
    env: 'INVITE_DAYS',
    defaultValue: 7,
    min: 1,
    max: 90,
    label: 'Invite lifetime (days)',
    card: 'Invites',
    help: 'How long a new invite link works; invites already made keep their own expiry.',
    settingKey: 'invite_days',
    overrideKey: 'override_invite_days',
  },
});

export function isTunableValue(name, value) {
  const def = Object.hasOwn(TUNABLES, name) ? TUNABLES[name] : null;
  return Boolean(def) && Number.isInteger(value) && value >= def.min && value <= def.max;
}

export const tunableMessage = (name) => `Enter a number from ${TUNABLES[name].min} to ${TUNABLES[name].max}.`;

export function storedTunable(values, name) {
  const saved = values[TUNABLES[name].settingKey];
  return isTunableValue(name, saved) ? saved : null;
}

export const envTunable = (env, name) => env[name];
