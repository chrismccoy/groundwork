import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, assertConfig } from '../config/index.js';
import { openDatabase } from '../db/database.js';
import { migrate } from '../db/migrations.js';
import { createAppContext, createRepositories } from '../app/context.js';
import { syncEnvAdmin } from '../app/env-admin-sync.js';
import { createLogger } from '../lib/logger.js';
import { MS_PER_DAY } from '../lib/time.js';
import { USER, isAdmin } from '../domain/roles.js';
import { DEMO_DOMAIN, DEMO_INVITE_LABEL, DEMO_PASSWORD, DEMO_USERS } from './seed-demo/data.js';
import { demoActivity, writeDemoActivity } from './seed-demo/activity.js';
import { OVERRIDE_SWITCHES } from '../domain/settings.js';

function openUnseededDatabase(config) {
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  const db = openDatabase(config.databasePath);
  const hasUsers = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (hasUsers && db.prepare('SELECT 1 FROM users WHERE email LIKE ?').get(`%@${DEMO_DOMAIN}`)) {
    db.close();
    return null;
  }
  return db;
}

async function backUp(db, databasePath) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(path.dirname(databasePath), `backup-before-demo-${stamp}.sqlite`);
  await db.backup(backupPath);
  return backupPath;
}

const daysAgo = (days) => new Date(Date.now() - days * MS_PER_DAY).toISOString();

function removeDemoRows(db, { users, invites }) {
  const removeInvite = db.prepare('DELETE FROM invites WHERE id = ?');
  const removeUser = db.prepare('DELETE FROM users WHERE id = ?');
  for (const id of invites) removeInvite.run(id);
  for (const id of users) removeUser.run(id);
}

async function seedUsersOrRollBack(ctx, db, admin) {
  const created = { users: [], invites: [] };
  const activityBefore = ctx.activity.lastId();
  try {
    const people = [];
    for (const person of DEMO_USERS) {
      const invite = ctx.invitesService.create({ role: USER, label: `For ${person.name}`, createdBy: admin.id });
      created.invites.push(invite.id);
      const id = await ctx.invitesService.redeem(invite.token, {
        email: `${person.first}@${DEMO_DOMAIN}`,
        displayName: person.name,
        password: DEMO_PASSWORD,
      });
      created.users.push(id);
      ctx.users.backdate(id, daysAgo(person.joinedDaysAgo));
      people.push({ user: ctx.users.byId(id), joinedDaysAgo: person.joinedDaysAgo });
    }
    created.invites.push(ctx.invitesService.create({ role: USER, label: DEMO_INVITE_LABEL, createdBy: admin.id }).id);
    const switches = ctx.settingsService.current().switches;
    const events = demoActivity({
      admin,
      people,
      inviteLabel: DEMO_INVITE_LABEL,
      switchTitles: OVERRIDE_SWITCHES.filter(({ name }) => !switches[name]).map(({ title }) => title),
      serverUrl: ctx.config.publicUrl ?? `http://${ctx.config.host}:${ctx.config.port}`,
    });
    ctx.activity.deleteAfter(activityBefore);
    const written = writeDemoActivity(db, ctx, events);
    ctx.activityService.record({
      kind: 'demoSeeded',
      actor: 'system',
      details: `${people.length} users, ${created.invites.length} invites, ${written} activity events`,
    });
    return { users: people.length, invites: created.invites.length, activity: written };
  } catch (error) {
    ctx.activity.deleteAfter(activityBefore);
    removeDemoRows(db, created);
    throw error;
  }
}

export const PRODUCTION_REFUSAL =
  'Refusing to write demo data with NODE_ENV=production: the demo accounts use a public password. Nothing was written.';

const withoutActivityLines = (logger) => ({
  ...logger,
  info: (message, fields) => {
    if (!fields?.kind) logger.info(message, fields);
  },
});

export async function main({ logger = createLogger({ color: Boolean(process.stdout.isTTY) }) } = {}) {
  const config = loadConfig();
  if (config.isProduction) throw new Error(PRODUCTION_REFUSAL);
  assertConfig(config);
  const db = openUnseededDatabase(config);
  if (!db) {
    logger.info('Demo data already present; nothing written', { database: config.databasePath });
    return;
  }
  try {
    logger.info('Backup written', { file: await backUp(db, config.databasePath) });
    migrate(db);
    logger.info('Migrations applied');

    const repositories = createRepositories(db);
    const context = createAppContext({ config, db, logger: withoutActivityLines(logger), repositories });
    const ctx = { ...repositories, ...context };
    await syncEnvAdmin(ctx);
    const admin = config.admin?.email ? ctx.users.byEmail(config.admin.email) : ctx.users.all().find(isAdmin);
    if (!admin) throw new Error('No admin account found; set ADMIN_EMAIL and ADMIN_PASSWORD in .env.');

    logger.info('Demo data written', await seedUsersOrRollBack(ctx, db, admin));
    logger.info('Demo sign-in', {
      summary: `${DEMO_USERS.map((person) => person.first).join(', ')} @${DEMO_DOMAIN} with password ${DEMO_PASSWORD}`,
    });
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const logger = createLogger({ color: Boolean(process.stdout.isTTY) });
  try {
    await main({ logger });
  } catch (error) {
    if (error.message === PRODUCTION_REFUSAL) logger.error(PRODUCTION_REFUSAL);
    else logger.error('Demo seed failed', { error: error.message, cause: error.cause?.message });
    process.exitCode = 1;
  }
}
