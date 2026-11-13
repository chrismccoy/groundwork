import { Router } from 'express';
import { InvalidCredentialsError } from '../../lib/errors.js';
import { setSessionCookie } from '../middleware/session.js';
import { renderInShell, seeOther, withFormErrors, withNotice } from '../view/respond.js';
import { noticeFor } from '../../lib/params.js';
import { PATHS } from '../../config/urls.js';

const WRONG_CURRENT = 'Your current password is incorrect.';

const NOTICES = { changed: 'Password changed.' };

export function createAccountRouter({ authService, usersService, session }) {
  const router = Router();

  function render(req, res, { status = 200, error = null, notice = null } = {}) {
    return renderInShell(res.status(status), 'pages/account', {
      title: 'Account',
      managedByEnv: usersService.isEnvAdmin(req.user),
      error,
      notice,
    });
  }

  router.get(PATHS.account, (req, res) => render(req, res, { notice: noticeFor(NOTICES, req.query.notice) }));

  router.post(PATHS.accountPassword, (req, res) => {
    const current = String(req.body?.current ?? '');
    const newPassword = String(req.body?.next ?? '');
    return withFormErrors(
      res,
      async () => {
        const { token } = await authService.changePassword(req.user.id, current, newPassword);
        setSessionCookie(res, session, token);
        return seeOther(res, withNotice(PATHS.account, 'changed'));
      },
      (message, _error, status) => render(req, res, { status, error: message }),
      { also: [{ type: InvalidCredentialsError, message: WRONG_CURRENT }] },
    );
  });

  return router;
}
