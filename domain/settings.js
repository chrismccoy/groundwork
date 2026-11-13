import { deepFreeze } from '../lib/deep-freeze.js';
import { TUNABLES } from './limits.js';
import { TIME_FORMAT_CHOICE } from './time-formats.js';

export const SETTING_KEYS = deepFreeze({
  itemsPerPage: TUNABLES.itemsPerPage.settingKey,
  overrideItemsPerPage: TUNABLES.itemsPerPage.overrideKey,
  newAccounts: 'new_accounts',
  overrideNewAccounts: 'override_new_accounts',
  timeFormat: 'time_format',
  overrideTimeFormat: 'override_time_format',
});

export const storedNewAccounts = (values) => values[SETTING_KEYS.newAccounts] !== false;

export const storedTimeFormat = (values) => TIME_FORMAT_CHOICE.stored(values[SETTING_KEYS.timeFormat]);

export const OVERRIDE_SWITCHES = deepFreeze([
  ...Object.values(TUNABLES).map((def) => ({
    name: def.overrideKey,
    title: `Use custom ${def.label[0].toLowerCase()}${def.label.slice(1)}`,
    help: `Use the number saved below instead of ${def.env} from .env.`,
  })),
  {
    name: SETTING_KEYS.overrideNewAccounts,
    title: 'Use custom new accounts setting',
    help: 'Use the "New accounts" switch below instead of ALLOW_NEW_ACCOUNTS from .env.',
  },
  {
    name: SETTING_KEYS.overrideTimeFormat,
    title: 'Use custom time format',
    help: 'Use the "Time format" chosen below instead of TIME_FORMAT from .env.',
  },
]);
