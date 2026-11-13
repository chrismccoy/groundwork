import { Router } from 'express';
import { ADMIN_ROUTES } from '../../../config/urls.js';
import { renderInShell } from '../../view/respond.js';
import { RECENT_ACTIVITY, toActivityRow } from '../../view/activity-page.js';
import { toKpiTiles } from '../../view/kpi-tiles.js';

export function createAdminOverviewRouter({ usersService, invitesService, activityService, timeFormat }) {
  const router = Router();

  router.get(ADMIN_ROUTES.overview, (_req, res) => {
    const format = timeFormat();
    return renderInShell(res, 'pages/admin/overview', {
      title: 'Overview',
      tiles: toKpiTiles({ userStats: usersService.stats(), pendingInvites: invitesService.countPending() }),
      activity: activityService.listForAdmin({ limit: RECENT_ACTIVITY }).map((row) => toActivityRow(row, format)),
    });
  });

  return router;
}
