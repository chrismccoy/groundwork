# Groundwork

Groundwork is a starter for small, private web apps that invites users. It holds the part app needs and nothing else: sign-in, accounts made only from an admin's invite link, an admin area to manage users and invites, an activity log, and a settings page where admins override values from `.env`. Build your app's own pages on top of it.

It runs on Node.js with Express 5, EJS views, SQLite (`better-sqlite3`), Tailwind CSS and Winston, and is tested with `node:test` and Playwright.

## Accounts and Sign In

- Sign in with your email and password; email addresses are not case sensitive.
- New accounts are made only from an invite link from an admin, where you choose your name, email and password.
- A used, expired or revoked invite link explains that you need a new one.
- After signing in you return to the page you were trying to open.
- Change your password from your account page by entering your current one, which signs you out on your other devices.
- An admin can give you a one-time reset link, valid for 24 hours, to set a new password; asking for a new one cancels any earlier unused link.
- Passwords must be at least 10 characters long.
- Sign-ins last a set number of days (`SESSION_DAYS`) before you need to sign in again.
- Nothing is ever emailed, so invite and reset links are passed on by the admin.
- Every signed-in person lands on the dashboard, a placeholder for your app's home page, above their five latest My activity entries.

## Admin Tools

- An overview page counts users, admins, disabled accounts and pending invites, and shows the five newest activity entries.
- Admins see a list of every user with their role, status and join date.
- Admins can disable or re-enable an account, change a user's role, or delete a user after a separate confirmation page.
- Admins can create a password reset link for a user, which is shown once for the admin to pass on.
- Admins can create single-use invite links for a new user or a new admin, with an optional label, and revoke unused ones.
- A pending invite link can be copied again later only when the server has a storage key (`SETTINGS_ENC_KEY`) set.
- Admin → Activity lists what happened across the app, with the IP address and browser of each event (see [Activity](#activity)).
- The admin account set up on the server cannot be changed, disabled or deleted from the app.
- An admin cannot disable, demote or delete their own account, and at least one active admin always remains.
- Badges in the menu show how many entries your My activity holds; admins also see the number of Activity entries, users and pending invites. A badge is hidden at zero.

## Activity

- The app records what happens, by area: Accounts (sign-ins and sign-outs, password changes and resets, invites, disabling, re-enabling, role changes and deleting users), Settings (a setting changed), Security (failed sign-ins, refused sign-ups while new accounts are closed, rate limits hit) and System (server started or stopped, demo data written).
- Admins see everything on Admin → Activity, with the IP address and browser of each event.
- Each user sees My activity in the side menu: their own actions and what happened to their account. Visitors show as "Visitor" and admins as "An admin". It shows no IP addresses and no Security or System events, and never another user's activity.
- Both pages can be filtered by area; admins can also filter by person, including deleted users (marked "(deleted)"). Long lists show an "Older activity" link to page back.
- The Area pill is coloured by what happened: green when something was created or used, amber when it was changed, red when it was removed, revoked, refused or failed, grey otherwise.
- Events of a deleted user stay and keep their names.
- A burst of refused requests shows as one "Rate limit hit" entry per limit window, not one per request.
- Activity is kept for `ACTIVITY_RETENTION_DAYS` (90 by default) and then removed automatically, once an hour.
- The server also logs the events (with Winston): one readable line per event on the console, and JSON lines in one log file per day under `LOG_DIR`, kept for `LOG_RETENTION_DAYS` (30 by default). `LOG_LEVEL` sets how much the console shows. Passwords, tokens and invite and reset links are never logged.

## Settings

Admin → Settings lets an admin change values without a restart. Each one starts from `.env`, and each has a "Use custom …" switch: while the switch is off, `.env` decides; while it is on, the value saved on the page decides. An "In effect now" panel shows every value and whether it comes from `.env` or Settings. Save settings sits on a bar pinned to the bottom of the screen that appears once something changes, with the unsaved count, Discard and a "Leave without saving?" dialog. Every change is recorded in the activity log.

The sample settings show the three kinds you can copy:

- **An on/off switch: New accounts** (`ALLOW_NEW_ACCOUNTS`). Turned off, invite links say that new accounts are closed and refuse sign-ups, and admins cannot create invites. Pending invites are kept, can still be copied and revoked, and work again once it is back on. Signing in, reset links and the `.env` owner admin are not affected.
- **A number: Invite lifetime** (`INVITE_DAYS`, 1 to 90 days) **and Items per page** (`ITEMS_PER_PAGE`, 5 to 100). A new invite uses the lifetime in effect when it is made; invites already made keep their own expiry. A number field with nothing saved shows its `.env` value; saved unchanged with its switch off, it is not stored, so it keeps following `.env`.
- **A choice: Time format** (`TIME_FORMAT`, `24h` or `12h`). It changes how times show on the activity, user and invite pages.

Invalid values in `.env` follow two rules. An invalid on/off or choice value (`ALLOW_NEW_ACCOUNTS`, `TIME_FORMAT`) stops the app at start with a message naming it. An invalid number falls back to its default without stopping the app.

## Security

- Repeated sign-in, invite and reset attempts are slowed down per IP address to stop guessing. Sign-in counts each email separately (`RATE_LIMIT_PUBLIC_FORM_MAX` tries per window) and also caps one address at five times that across all emails, so it cannot try one password against many accounts.
- Without `PUBLIC_URL`, invite and reset links are built from the address the request was sent to, which a forged request can change. Production requires `PUBLIC_URL`; set it on any server other people can reach.
- Forms are protected against being submitted from other websites and expire if left open too long.
- A strict Content Security Policy allows only the app's own scripts and styles.
- Error messages never reveal which accounts exist or any internal details.
- A disabled or deleted user is signed out everywhere at once.
- The app refuses to open a database with a newer schema version than it knows, instead of failing later.

## Mobile and Accessibility

- On a mobile device the side menu becomes a scrolling strip at the top with a sign-out button, and every page fits the screen without sideways scrolling.
- Messages are announced to screen readers.
- Every card has a heading, so screen readers can jump between them.
- The "Leave without saving?" dialog opens with focus on Stay on this page; Esc or a click beside it also stays.
- Saved and error messages can be closed with their × button.

## Setup

1. Install the dependencies and create your `.env`:

   ```bash
   npm install
   cp .env.example .env
   ```

2. Generate two secrets. Run this command twice and paste one value into `SESSION_SECRET` and the other into `SETTINGS_ENC_KEY`:

   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('hex'))"
   ```

   `SESSION_SECRET` signs anonymous form tokens. Outside production the app starts without it, using a random secret for that process and logging a warning; open sign-in forms then stop working at every restart, so set it. In production it is required.

   `SETTINGS_ENC_KEY` encrypts pending invite links so Admin → Invites can copy them again. Without it invite links are shown once only.

3. Set the owner admin in `.env`: `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 10 characters) and, optionally, `ADMIN_NAME`. The app creates this admin at every start, or makes it an enabled admin again.

4. Choose where data lives, or keep the defaults: `DATABASE_PATH` (`./data/groundwork.sqlite`) and `LOG_DIR` (`./data/logs`). Back up the database.

5. Start the app:

   ```bash
   npm run dev
   ```

   This builds the stylesheet and serves on `http://127.0.0.1:3000`, restarting when files change. For a plain start use `npm run build:css` once, then `npm start`.

6. Open `http://127.0.0.1:3000` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

Other scripts:

- `npm test` builds the stylesheet and runs the unit and route tests; `npm run test:e2e` runs the Playwright browser tests (install the browser once with `npx playwright install chromium`).
- `npm run seed:demo` fills a database with three demo users who joined by invite, one pending invite and a few weeks of activity, after writing a backup. It refuses to run with `NODE_ENV=production` or twice on the same database.
- `npm run format` and `npm run format:check` run Prettier.

## Configuration

Every setting lives in `.env` (see `.env.example`).

| Variable | Default | What it does |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` requires the secrets, the admin pair and `PUBLIC_URL` |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | where the app listens (`PORT` 1 to 65535) |
| `TRUST_PROXY` | off | `1` behind nginx; also makes the session cookie Secure |
| `ADMIN_ALLOWED_IPS` | | addresses or CIDR ranges allowed into the admin area, comma separated; empty allows everyone; needs `TRUST_PROXY`, and a bad entry stops the app at start |
| `PUBLIC_URL` | | base of invite and reset links, an absolute `http` or `https` address; required in production (elsewhere links use the request host, and the server warns at start) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | | the owner admin, synced at every start (role, enabled, password); `ADMIN_NAME` names the account when it is created, at most 80 characters |
| `SESSION_SECRET` | | signs anonymous form tokens; required in production |
| `SESSION_DAYS` | `30` | how long a sign-in lasts, in days (1 to 3650) |
| `COOKIE_SECURE` | `false` | `true` (or `yes`, `on`, `1`) forces Secure cookies (always on in production or behind a trusted proxy) |
| `SETTINGS_ENC_KEY` | | encrypts the invite links kept for Copy |
| `DATABASE_PATH` | `./data/groundwork.sqlite` | SQLite file (or `:memory:`); a relative path is resolved from the project folder; `file:` URIs are refused |
| `ACTIVITY_RETENTION_DAYS` | `90` | days the Activity pages keep events (1 to 3650) |
| `LOG_DIR` | `./data/logs` | folder for the daily log files; a relative path is resolved from the project folder |
| `LOG_RETENTION_DAYS` | `30` | days a log file is kept (1 to 3650) |
| `LOG_LEVEL` | `info` | least important level the console shows: `error`, `warn`, `info` or `debug`; the log files are not affected |
| `RATE_LIMIT_PUBLIC_FORM_MAX` | `10` | sign-in, invite and reset submissions per IP per window |
| `RATE_LIMIT_WINDOW_MS` | `900000` | the rate-limit window (at most `86400000`, one day) |
| `ITEMS_PER_PAGE` | `25` | rows per page on My activity and Admin → Activity (5 to 100); Settings can override it |
| `INVITE_DAYS` | `7` | days a new invite link works (1 to 90); Settings can override it |
| `ALLOW_NEW_ACCOUNTS` | `true` | `false` closes new accounts: invite links stop working and no invite can be created; Settings can override it |
| `TIME_FORMAT` | `24h` | how times show: `24h` (14:05) or `12h` (2:05 PM); Settings can override it |

## Building Your App on Groundwork

Add your app beside on top of what is here, following the samples.

- **A page and its route:** a router in `routes/pages/` (take services from the app context, never from `db/`), a view in `views/pages/`, and a line in `routes/index.js` under the public, user or admin routes. Add the path to `config/urls.js`, and point the dashboard card in `views/pages/dashboard.ejs` at your home page.
- **A sidebar link:** an entry in `config/navigation.js`, in the Main group or the admin-only Admin group; `badgeKey` adds a count from `routes/middleware/request-locals.js`.
- **A setting:**
  - A number goes in `TUNABLES` in `domain/limits.js`; the config, the override switch, the settings page field and the "In effect now" row follow from that entry.
  - An on/off switch or a choice goes in `domain/settings.js` (`SETTING_KEYS`, a stored reader, an `OVERRIDE_SWITCHES` entry). Parse its `.env` value in `config/index.js` (refuse a bad value in `assertConfig`) and resolve it in `services/effective-config.service.js`. Save and log it in `services/settings.service.js`, and show it in `routes/pages/admin/settings.js` and `views/pages/admin/settings.ejs`. New accounts and Time format are the patterns.
  - Add the variable to `.env.example` and the Configuration table here.
- **An activity event:** add it to `EVENTS` in `domain/activity.js` with its area and label, give it a pill tone in `routes/view/activity-page.js` if it is not grey, and record it from a service with `activityService.record({ kind, actor, subject, details, ip, userAgent })`.
- **A database change:** add `{ version: 2, up }` to `MIGRATIONS` in `db/migrations.js`; never edit version 1 once a database exists. Repositories in `db/` hold the SQL.
- **Tests:** unit and route tests sit under `test/` beside the layer they cover; `test/helpers/app-client.js` starts the app in-process. Browser tests are in `test/e2e/`.
