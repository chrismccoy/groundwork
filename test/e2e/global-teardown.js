import fs from 'node:fs';
import { E2E_DIR_ENV, isSafeE2eDir } from './support/env.js';

export default async function globalTeardown() {
  const dir = process.env[E2E_DIR_ENV];
  if (!dir) return;
  if (!isSafeE2eDir(dir)) {
    console.warn(`Not removing ${dir}: it is not a groundwork-e2e- temp folder.`);
    return;
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
  } catch (err) {
    console.warn(`Could not remove ${dir}: ${err.message}`);
  }
}
