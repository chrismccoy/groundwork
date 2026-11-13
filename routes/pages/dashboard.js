import { Router } from 'express';
import { renderInShell, seeOther } from '../view/respond.js';
import { RECENT_ACTIVITY, toActivityRow } from '../view/activity-page.js';
import { PATHS } from '../../config/urls.js';

export function createDashboardRouter({ activityService, timeFormat }) {
  const router = Router();

  router.get(PATHS.front, (_req, res) => seeOther(res, PATHS.dashboard));

  router.get(PATHS.dashboard, (req, res) => {
    const format = timeFormat();
    return renderInShell(res, 'pages/dashboard', {
      title: 'Dashboard',
      activity: activityService
        .listForUser(req.user, { limit: RECENT_ACTIVITY })
        .map((row) => toActivityRow(row, format)),
    });
  });

  return router;
}
