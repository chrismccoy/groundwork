import { formatUtc } from '../../lib/format.js';
import { positiveInt } from '../../lib/params.js';
import { listPage } from './list-page.js';
import { noStore, renderInShell } from './respond.js';

export const RECENT_ACTIVITY = 5;

export const KIND_TONES = Object.freeze({
  inviteCreated: 'green',
  inviteUsed: 'green',
  userEnabled: 'green',
  signedIn: 'green',
  serverStarted: 'green',
  settingChanged: 'amber',
  userRoleChanged: 'amber',
  passwordChanged: 'amber',
  resetLinkIssued: 'amber',
  passwordResetDone: 'amber',
  inviteRevoked: 'red',
  userDisabled: 'red',
  userDeleted: 'red',
  signInFailed: 'red',
  rateLimitHit: 'red',
  newAccountRefused: 'red',
});

const areaLabel = (area) => area.charAt(0).toUpperCase() + area.slice(1);


export const toActivityRow = (row, timeFormat) => ({
  when: formatUtc(row.when, timeFormat),
  who: row.who,
  area: { text: areaLabel(row.area), tone: KIND_TONES[row.kind] ?? 'neutral' },
  what: row.what,
  details: row.details ?? '',
  from: row.from ?? '',
});

const offeredOptionId = (value, options) => {
  const id = positiveInt(value);
  return options.some((option) => option.id === id) ? id : null;
};

export function renderActivityPage(
  req,
  res,
  { title, path, admin, areas, retentionDays, pageSize, timeFormat, people, list },
) {
  const area = areas.includes(req.query.area) ? req.query.area : null;
  const personId = offeredOptionId(req.query.person_id, admin ? people : []);
  const { rows, olderUrl } = listPage(req, {
    pageSize,
    path,
    params: { person_id: personId, area },
    fetch: ({ beforeId, limit }) => list({ beforeId, limit, personId, area }),
  });
  noStore(res);
  return renderInShell(res, 'pages/activity', {
    title,
    admin,
    path,
    rows: rows.map((row) => toActivityRow(row, timeFormat)),
    filters: { personId, area },
    people,
    areaOptions: areas.map((key) => ({ key, label: areaLabel(key) })),
    retentionDays,
    olderUrl,
  });
}
