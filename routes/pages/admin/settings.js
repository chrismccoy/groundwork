import { Router } from 'express';
import { ADMIN_ROUTES, PATHS } from '../../../config/urls.js';
import { TUNABLES } from '../../../domain/limits.js';
import { OVERRIDE_SWITCHES, SETTING_KEYS } from '../../../domain/settings.js';
import { optionButtons } from '../../../domain/choice.js';
import { TIME_FORMATS, TIME_FORMAT_CHOICE, timeFormatLabel } from '../../../domain/time-formats.js';
import { noticeFor } from '../../../lib/params.js';
import { noStore, renderInShell, seeOther, withFormErrors, withNotice } from '../../view/respond.js';

const NOTICES = { saved: 'Settings saved.' };

const SOURCE_LABELS = Object.freeze({ settings: 'Settings', env: '.env' });

const onOffLabel = (on) => (on ? 'On' : 'Off');

const inEffect = (label, { value, source }) => `${label(value)} (${SOURCE_LABELS[source]})`;

const fieldText = (value, envValue) => {
  if (value !== null) return String(value);
  return envValue === undefined ? '' : String(envValue);
};

const postedText = (value) => (typeof value === 'string' ? value.trim() : '');

export function formFromSettings(stored, env = {}) {
  return {
    switches: stored.switches,
    ...Object.fromEntries(Object.keys(TUNABLES).map((name) => [name, fieldText(stored[name], env[name])])),
    newAccounts: stored.newAccounts ?? env.allowNewAccounts !== false,
    timeFormat: stored.timeFormat ?? env.timeFormat,
  };
}

export function formFromBody(body) {
  return {
    switches: Object.fromEntries(
      OVERRIDE_SWITCHES.map((switchDef) => [switchDef.name, body[switchDef.name] !== undefined]),
    ),
    ...Object.fromEntries(Object.entries(TUNABLES).map(([name, def]) => [name, postedText(body[def.settingKey])])),
    newAccounts: body[SETTING_KEYS.newAccounts] !== undefined,
    timeFormat: typeof body[SETTING_KEYS.timeFormat] === 'string' ? body[SETTING_KEYS.timeFormat] : undefined,
  };
}

export function createAdminSettingsRouter({ settingsService, effectiveConfigService }) {
  const router = Router();

  function render(_req, res, { status = 200, error = null, notice = null, form } = {}) {
    const state = effectiveConfigService.status();
    const values = form ?? formFromSettings(settingsService.current(), settingsService.envValues());
    noStore(res);
    return renderInShell(res.status(status), 'pages/admin/settings', {
      title: 'Settings',
      scripts: ['save-bar'],
      error,
      notice,
      switches: OVERRIDE_SWITCHES.map((switchDef) => ({
        ...switchDef,
        checked: values.switches[switchDef.name] === true,
      })),
      tunables: Object.fromEntries(
        Object.entries(TUNABLES).map(([name, def]) => [
          name,
          {
            name,
            label: def.label,
            card: def.card,
            help: def.help,
            field: def.settingKey,
            min: def.min,
            max: def.max,
            value: values[name],
            effective: { value: state[name].value, sourceLabel: SOURCE_LABELS[state[name].source] },
          },
        ]),
      ),
      newAccounts: values.newAccounts === true,
      newAccountsInEffect: inEffect(onOffLabel, state.newAccounts),
      timeFormatChoices: optionButtons(TIME_FORMATS),
      timeFormat: TIME_FORMAT_CHOICE.stored(values.timeFormat),
      timeFormatInEffect: inEffect(timeFormatLabel, state.timeFormat),
    });
  }

  router.get(ADMIN_ROUTES.settings, (req, res) => render(req, res, { notice: noticeFor(NOTICES, req.query.notice) }));

  router.post(ADMIN_ROUTES.settings, (req, res) => {
    const form = formFromBody(req.body ?? {});
    return withFormErrors(
      res,
      () => {
        settingsService.save(form, req.user.id);
        return seeOther(res, withNotice(PATHS.admin.settings, 'saved'));
      },
      (message) => render(req, res, { status: 400, error: message, form }),
    );
  });

  return router;
}
