import { ADMIN, ROLE_LABELS, USER } from '../../domain/roles.js';

export const USERS_LINE_ROLES = Object.freeze([ADMIN, USER]);

function usersLine(stats) {
  const roles = USERS_LINE_ROLES.map((role) => `${stats.byRole[role] ?? 0} ${ROLE_LABELS[role].toLowerCase()}`);
  return [...roles, `${stats.disabled} disabled`].join(', ');
}


export function toKpiTiles({ userStats, pendingInvites }) {
  return [
    { stat: 'users', label: 'Users', value: userStats.total, help: usersLine(userStats), tone: 'brand' },
    {
      stat: 'admins',
      label: 'Admins',
      value: userStats.byRole[ADMIN] ?? 0,
      help: 'Can manage the site',
      tone: 'brand',
    },
    { stat: 'disabled', label: 'Disabled', value: userStats.disabled, help: 'Cannot sign in', tone: 'amber' },
    {
      stat: 'invites',
      label: 'Pending invites',
      value: pendingInvites,
      help: 'Not used, revoked or expired',
      tone: 'green',
      link: 'invites',
    },
  ];
}
