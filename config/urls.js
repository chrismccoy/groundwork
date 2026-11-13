import { deepFreeze } from '../lib/deep-freeze.js';

export const ADMIN_PREFIX = '/admin';

export const ADMIN_ROUTES = deepFreeze({
  overview: '/',
  users: '/users',
  invites: '/invites',
  activity: '/activity',
  settings: '/settings',
});

const ADMIN_PATHS = Object.fromEntries(
  Object.entries(ADMIN_ROUTES).map(([key, route]) => [key, route === '/' ? ADMIN_PREFIX : `${ADMIN_PREFIX}${route}`]),
);

export const PATHS = deepFreeze({
  front: '/',
  login: '/login',
  logout: '/logout',
  account: '/account',
  accountPassword: '/account/password',
  dashboard: '/dashboard',
  activity: '/dashboard/activity',
  invite: '/invite',
  reset: '/reset',
  admin: ADMIN_PATHS,
});

export const ROUTES = deepFreeze({
  invite: `${PATHS.invite}/:token`,
  reset: `${PATHS.reset}/:token`,
});

export const ADMIN_ITEM_ROUTES = deepFreeze({
  user: `${ADMIN_ROUTES.users}/:id`,
  userResetLink: `${ADMIN_ROUTES.users}/:id/reset-link`,
  userDisable: `${ADMIN_ROUTES.users}/:id/disable`,
  userEnable: `${ADMIN_ROUTES.users}/:id/enable`,
  userRole: `${ADMIN_ROUTES.users}/:id/role`,
  userDelete: `${ADMIN_ROUTES.users}/:id/delete`,
  inviteRevoke: `${ADMIN_ROUTES.invites}/:id/revoke`,
});

function itemPath(prefix) {
  return (id, action) => {
    const item = `${prefix}/${encodeURIComponent(id)}`;
    return action ? `${item}/${action}` : item;
  };
}

export const PATH_TO = Object.freeze({
  login: (next) => (!next || next === PATHS.front ? PATHS.login : `${PATHS.login}?next=${encodeURIComponent(next)}`),
  invite: (token) => `${PATHS.invite}/${encodeURIComponent(token)}`,
  reset: (token) => `${PATHS.reset}/${encodeURIComponent(token)}`,
  asset: (file) => `/${file}`,
  adminUser: itemPath(ADMIN_PATHS.users),
  adminInvite: itemPath(ADMIN_PATHS.invites),
});
