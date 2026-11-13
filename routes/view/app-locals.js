import { MIN_PASSWORD_LENGTH } from '../../domain/limits.js';
import { ROLES, ROLE_LABELS } from '../../domain/roles.js';
import { plural } from '../../lib/plural.js';
import { PATHS, PATH_TO } from '../../config/urls.js';

export function backLink(user) {
  return user ? { href: PATHS.dashboard, label: 'Back to dashboard' } : { href: PATHS.login, label: 'Back to sign in' };
}

export const APP_LOCALS = Object.freeze({
  roles: ROLES,
  roleLabels: ROLE_LABELS,
  paths: PATHS,
  pathTo: PATH_TO,
  minPassword: MIN_PASSWORD_LENGTH,
  backLink,
  plural,
});
