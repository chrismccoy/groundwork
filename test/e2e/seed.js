import fs from 'node:fs';
import { openDatabase } from '../../db/database.js';
import { migrate } from '../../db/migrations.js';
import { createUsersRepository } from '../../db/users.repository.js';
import { hashPassword } from '../../lib/password.js';
import { USERS } from './support/accounts.js';
import { e2eDbPath, e2eDir, isSafeE2eDir } from './support/env.js';

export async function seed() {
  const dir = e2eDir();
  const dbPath = e2eDbPath(dir);
  if (!isSafeE2eDir(dir)) throw new Error(`Refusing to delete ${dir}: it is not a groundwork-e2e- temp folder.`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const db = openDatabase(dbPath);
  try {
    migrate(db);
    const users = createUsersRepository(db);
    for (const u of Object.values(USERS)) {
      users.insert({
        email: u.email,
        displayName: u.name,
        passwordHash: await hashPassword(u.password),
        role: 'user',
      });
    }
  } finally {
    db.close();
  }
  console.log(`Seeded ${dbPath}`);
}
