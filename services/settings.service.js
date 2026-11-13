import { TUNABLES, envTunable, isTunableValue, storedTunable, tunableMessage } from '../domain/limits.js';
import { OVERRIDE_SWITCHES, SETTING_KEYS } from '../domain/settings.js';
import { TIME_FORMAT_MESSAGE, isTimeFormat, timeFormatLabel } from '../domain/time-formats.js';
import { ValidationError } from '../lib/errors.js';
import { wholeNumberOrBlank } from '../lib/params.js';
import { NOOP_ACTIVITY } from './activity.service.js';

function savedSwitches(stored) {
  const switches = {};
  for (const { name } of OVERRIDE_SWITCHES) switches[name] = stored[name] === true;
  return switches;
}

const TIME_FORMAT_LABEL = 'Time format';

const NEW_ACCOUNTS_LABEL = 'New accounts';

const onOff = (on) => (on ? 'on' : 'off');

const valueText = (value, envValue, label) => {
  if (value !== null) return label(value);
  return envValue === undefined || envValue === null ? '.env' : `${label(envValue)} (.env)`;
};

const numberText = (value, envValue) => {
  if (value !== null) return String(value);
  return envValue === undefined ? '.env' : `${envValue} (.env)`;
};

function settingChanges(before, after, envValues = {}) {
  const changes = [];
  const diff = (label, from, to) => {
    if (from !== to) changes.push(`${label}: ${from} → ${to}`);
  };
  for (const { name, title } of OVERRIDE_SWITCHES) {
    diff(title, onOff(before.switches[name]), onOff(after.switches[name]));
  }
  const envOpen = envValues.allowNewAccounts;
  diff(NEW_ACCOUNTS_LABEL, valueText(before.newAccounts, envOpen, onOff), valueText(after.newAccounts, envOpen, onOff));
  const envFormat = envValues.timeFormat;
  diff(
    TIME_FORMAT_LABEL,
    valueText(before.timeFormat, envFormat, timeFormatLabel),
    valueText(after.timeFormat, envFormat, timeFormatLabel),
  );
  for (const [name, def] of Object.entries(TUNABLES)) {
    const envValue = envTunable(envValues, name);
    diff(def.label, numberText(before[name], envValue), numberText(after[name], envValue));
  }
  return changes;
}



export function createSettingsService({ runInTransaction, settings, activityService = NOOP_ACTIVITY, envValues = {} }) {
  function current(stored = settings.all()) {
    return {
      switches: savedSwitches(stored),
      ...Object.fromEntries(Object.keys(TUNABLES).map((name) => [name, storedTunable(stored, name)])),
      newAccounts: typeof stored[SETTING_KEYS.newAccounts] === 'boolean' ? stored[SETTING_KEYS.newAccounts] : null,
      timeFormat: isTimeFormat(stored[SETTING_KEYS.timeFormat]) ? stored[SETTING_KEYS.timeFormat] : null,
    };
  }

  function parseTunable(name, raw) {
    const message = tunableMessage(name);
    const number = typeof raw === 'number' ? raw : wholeNumberOrBlank(raw, message);
    if (number !== null && !isTunableValue(name, number)) throw new ValidationError(message);
    return number;
  }

  function recordChanges(before, actorId) {
    for (const details of settingChanges(before, current(), envValues)) {
      activityService.record({ kind: 'settingChanged', actor: actorId, details });
    }
  }

  function parseTunables(submitted, switches, stored) {
    const numbers = {};
    for (const [name, def] of Object.entries(TUNABLES)) {
      const number = parseTunable(name, submitted[name] ?? '');
      const switchedOn = switches[def.overrideKey] === true;
      const nothingSaved = storedTunable(stored, name) === null;
      if (switchedOn && number === null && nothingSaved) throw new ValidationError(tunableMessage(name));
      const untouchedEnv = !switchedOn && nothingSaved && number !== null && number === envTunable(envValues, name);
      numbers[name] = untouchedEnv ? null : number;
    }
    return numbers;
  }

  function save({ switches = {}, newAccounts, timeFormat, ...submitted }, actorId) {
    if (timeFormat !== undefined && !isTimeFormat(timeFormat)) throw new ValidationError(TIME_FORMAT_MESSAGE);
    const stored = settings.all();
    const numbers = parseTunables(submitted, switches, stored);
    const before = current(stored);
    const keep = (value, overrideKey, saved, envValue) =>
      value !== undefined && !(switches[overrideKey] !== true && saved === null && value === envValue);
    const saveOpen = keep(
      newAccounts,
      SETTING_KEYS.overrideNewAccounts,
      before.newAccounts,
      envValues.allowNewAccounts,
    );
    const saveFormat = keep(timeFormat, SETTING_KEYS.overrideTimeFormat, before.timeFormat, envValues.timeFormat);
    runInTransaction(() => {
      for (const s of OVERRIDE_SWITCHES) settings.set(s.name, switches[s.name] === true, actorId);
      if (saveOpen) settings.set(SETTING_KEYS.newAccounts, newAccounts === true, actorId);
      if (saveFormat) settings.set(SETTING_KEYS.timeFormat, timeFormat, actorId);
      for (const [name, number] of Object.entries(numbers)) {
        if (number !== null) settings.set(TUNABLES[name].settingKey, number, actorId);
      }
    });
    recordChanges(before, actorId);
  }

  const readEnvValues = () => envValues;

  return { current, save, envValues: readEnvValues };
}
