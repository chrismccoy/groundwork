import { TUNABLES, envTunable, storedTunable } from '../domain/limits.js';
import { SETTING_KEYS, storedNewAccounts, storedTimeFormat } from '../domain/settings.js';
import { DEFAULT_TIME_FORMAT } from '../domain/time-formats.js';




export function createEffectiveConfigService({ settings, config }) {
  function resolveTunable(name, values) {
    const saved = storedTunable(values, name);
    if (values[TUNABLES[name].overrideKey] === true && saved !== null) return { value: saved, source: 'settings' };
    return { value: envTunable(config, name), source: 'env' };
  }

  function resolveSwitchable(values, overrideKey, stored, envValue) {
    if (values[overrideKey] === true) return { value: stored(values), source: 'settings' };
    return { value: envValue, source: 'env' };
  }

  const resolveNewAccounts = (values) =>
    resolveSwitchable(values, SETTING_KEYS.overrideNewAccounts, storedNewAccounts, config.allowNewAccounts !== false);

  const resolveTimeFormat = (values) =>
    resolveSwitchable(
      values,
      SETTING_KEYS.overrideTimeFormat,
      storedTimeFormat,
      config.timeFormat ?? DEFAULT_TIME_FORMAT,
    );

  const tunable = (name) => () => resolveTunable(name, settings.all());

  const pageSize = tunable('itemsPerPage');

  const inviteDays = tunable('inviteDays');

  const newAccountsOpen = () => resolveNewAccounts(settings.all());

  const timeFormat = () => resolveTimeFormat(settings.all());

  function status() {
    const values = settings.all();
    return {
      ...Object.fromEntries(Object.keys(TUNABLES).map((name) => [name, resolveTunable(name, values)])),
      newAccounts: resolveNewAccounts(values),
      timeFormat: resolveTimeFormat(values),
    };
  }

  return { status, pageSize, inviteDays, newAccountsOpen, timeFormat };
}
