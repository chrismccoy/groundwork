import { NewAccountsClosedError, NotFoundError, ValidationError } from '../lib/errors.js';
import { isUniqueViolation } from '../lib/sqlite-errors.js';
import { hashPassword } from '../lib/password.js';
import { decrypt, encrypt } from '../lib/secret-box.js';
import { newToken } from '../lib/tokens.js';
import { boundedText } from '../lib/params.js';
import { MS_PER_DAY, isoAfter, nowIso, systemNow } from '../lib/time.js';
import { createLinkLookup } from '../domain/links.js';
import { isRole } from '../domain/roles.js';
import { MAX_INVITE_LABEL, TUNABLES } from '../domain/limits.js';
import { NOOP_ACTIVITY } from './activity.service.js';

const NEW_ACCOUNTS_CLOSED = 'New accounts are closed.';

const CREATE_WHILE_CLOSED =
  'New accounts are closed, so invites cannot be created. Open them in Settings or with ALLOW_NEW_ACCOUNTS in .env.';



export function createInvitesService({
  runInTransaction,
  invites,
  users,
  authService,
  encKey = null,
  now = systemNow,
  activityService = NOOP_ACTIVITY,
  inviteDays = () => TUNABLES.inviteDays.defaultValue,
  newAccountsOpen = () => true,
}) {
  const links = createLinkLookup({
    byToken: invites.byToken,
    kind: 'invite',
    nowIso: () => nowIso(now),
  });
  const { statusOf, requireUsable, useOnce } = links;

  const closed = () => !newAccountsOpen();

  const problemForToken = (token) => (closed() ? NEW_ACCOUNTS_CLOSED : links.problemForToken(token));

  function create({ role, label, createdBy, expiresInDays = inviteDays() }) {
    if (closed()) throw new ValidationError(CREATE_WHILE_CLOSED);
    if (!isRole(role)) throw new ValidationError('Choose a role.');
    const text = boundedText(label, MAX_INVITE_LABEL, `Keep the label to ${MAX_INVITE_LABEL} characters or fewer.`, {
      blankAsNull: true,
    });
    const token = newToken();
    const expiresAt = isoAfter(now(), expiresInDays * MS_PER_DAY);
    const id = invites.insert({
      token,
      role,
      label: text,
      createdBy,
      expiresAt,
      tokenEnc: encKey ? encrypt(token, encKey) : null,
    });
    activityService.record({ kind: 'inviteCreated', actor: createdBy, details: text ?? `${role} invite` });
    return { id, token, expiresAt };
  }

  function copyTokenFor(tokenEnc, status) {
    if (!encKey || !tokenEnc || status !== 'pending') return null;
    return decrypt(tokenEnc, encKey);
  }

  const countPending = () => invites.countPending(nowIso(now));

  const list = () =>
    invites.all().map(({ token_enc: tokenEnc, ...row }) => {
      const status = statusOf(row);
      return { ...row, status, copyToken: copyTokenFor(tokenEnc, status) };
    });

  function revoke(id, actorId) {
    const invite = invites.byId(id);
    if (!invites.revoke(id)) throw new NotFoundError('Pending invite not found');
    activityService.record({
      kind: 'inviteRevoked',
      actor: actorId,
      details: invite?.label ?? (invite ? `${invite.role} invite` : null),
    });
  }

  async function redeem(token, { email, displayName, password }, { ip = null, userAgent = null } = {}) {
    if (closed()) {
      activityService.record({ kind: 'newAccountRefused', actor: 'visitor', ip, userAgent });
      throw new NewAccountsClosedError();
    }
    requireUsable(token);
    const account = authService.checkNewAccount({ email, displayName, password });
    const passwordHash = await hashPassword(password);

    const newUserId = runInTransaction(() =>
      useOnce(token, (row) => {
        let userId;
        try {
          userId = users.insert({
            email: account.email,
            displayName: account.displayName,
            passwordHash,
            role: row.role,
          });
        } catch (error) {
          if (isUniqueViolation(error, 'users.email')) {
            throw new ValidationError('An account with that email already exists.', { cause: error });
          }
          throw error;
        }
        return invites.markUsed(row.id, userId) ? userId : false;
      }),
    );
    activityService.record({ kind: 'inviteUsed', actor: newUserId, details: account.email });
    return newUserId;
  }

  const canShowLinks = () => Boolean(encKey);

  return { create, list, revoke, problemForToken, redeem, canShowLinks, countPending, closed };
}
