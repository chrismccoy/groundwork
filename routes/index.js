import { Router } from 'express';
import { requireAdmin } from './middleware/guards.js';
import { createLinks } from './view/links.js';
import { ADMIN_PREFIX } from '../config/urls.js';
import { createAuthRouter } from './pages/auth.js';
import { createInviteRouter } from './pages/invite.js';
import { createResetRouter } from './pages/reset.js';
import { createAccountRouter } from './pages/account.js';
import { createDashboardRouter } from './pages/dashboard.js';
import { createAdminOverviewRouter } from './pages/admin/overview.js';
import { createActivityRouter } from './pages/activity.js';
import { createAdminActivityRouter } from './pages/admin/activity.js';
import { createAdminUsersRouter } from './pages/admin/users.js';
import { createAdminSettingsRouter } from './pages/admin/settings.js';
import { createAdminInvitesRouter } from './pages/admin/invites.js';

function pageSizeReader(effectiveConfigService) {
  return () => effectiveConfigService.pageSize().value;
}

function inviteDaysReader(effectiveConfigService) {
  return () => effectiveConfigService.inviteDays().value;
}

function timeFormatReader(effectiveConfigService) {
  return () => effectiveConfigService.timeFormat().value;
}

export function mountPublicRoutes(app, context) {
  const { authService, config, invitesService, resetService, publicFormLimiter, signInIpLimiter, activityService } =
    context;
  const { session } = config;
  app.use(createAuthRouter({ authService, session, publicFormLimiter, signInIpLimiter, activityService }));
  app.use(createInviteRouter({ authService, session, invitesService, publicFormLimiter, activityService }));
  app.use(createResetRouter({ resetService, publicFormLimiter, activityService }));
}

export function mountUserRoutes(app, context) {
  const { config, authService, usersService, effectiveConfigService, activityService } = context;
  const { session } = config;
  const pageSize = pageSizeReader(effectiveConfigService);
  const timeFormat = timeFormatReader(effectiveConfigService);
  app.use(createDashboardRouter({ activityService, timeFormat }));
  app.use(createAccountRouter({ authService, usersService, session }));
  app.use(
    createActivityRouter({ activityService, retentionDays: config.activity.retentionDays, pageSize, timeFormat }),
  );
}

export function mountAdminRoutes(app, context) {
  const { config, usersService, resetService, invitesService, settingsService, effectiveConfigService } = context;
  const { activityService } = context;
  const links = createLinks(config.publicUrl);
  const pageSize = pageSizeReader(effectiveConfigService);
  const timeFormat = timeFormatReader(effectiveConfigService);
  const adminRouter = Router();
  adminRouter.use(createAdminOverviewRouter({ usersService, invitesService, activityService, timeFormat }));
  adminRouter.use(
    createAdminActivityRouter({
      activityService,
      retentionDays: config.activity.retentionDays,
      pageSize,
      timeFormat,
    }),
  );
  adminRouter.use(createAdminUsersRouter({ links, usersService, resetService, timeFormat }));
  adminRouter.use(
    createAdminInvitesRouter({
      links,
      invitesService,
      timeFormat,
      inviteDays: inviteDaysReader(effectiveConfigService),
    }),
  );
  adminRouter.use(createAdminSettingsRouter({ settingsService, effectiveConfigService }));
  app.use(ADMIN_PREFIX, requireAdmin(), adminRouter);
}
