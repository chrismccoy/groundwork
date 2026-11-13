import { nowIso, systemNow } from '../lib/time.js';
import { NOOP_LOGGER } from '../lib/logger.js';
import { readJsonColumn, writeJsonColumn } from './json-column.js';


export function createSettingsRepository(db, { now = systemNow, logger = NOOP_LOGGER } = {}) {
  const allStmt = db.prepare('SELECT key, value FROM settings');
  const getStmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const setStmt = db.prepare(
    `INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  );
  const warned = new Set();

  const readValue = (key, text) => {
    try {
      return readJsonColumn(text);
    } catch (error) {
      if (!warned.has(key)) {
        warned.add(key);
        logger.warn('a stored setting is not valid JSON and is ignored', { key, error: error.message });
      }
      return null;
    }
  };

  return {
    all() {
      const out = {};
      for (const row of allStmt.all()) {
        const value = readValue(row.key, row.value);
        if (value !== null) out[row.key] = value;
      }
      return out;
    },
    get(key) {
      const row = getStmt.get(key);
      return readValue(key, row?.value);
    },
    set(key, value, updatedBy = null) {
      setStmt.run(key, writeJsonColumn(value), updatedBy, nowIso(now));
    },
  };
}
