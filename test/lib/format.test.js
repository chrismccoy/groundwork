import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatUtc } from '../../lib/format.js';

test('formatUtc prints minutes in UTC and is empty for missing or bad values', () => {
  assert.equal(formatUtc('2026-10-27T14:03:59.000Z'), '2026-10-27 14:03 UTC');
  assert.equal(formatUtc(null), '');
  assert.equal(formatUtc('not a date'), '');
});

test('formatUtc shows 24-hour UTC time by default', () => {
  assert.equal(formatUtc('2026-11-10T14:05:09Z'), '2026-11-10 14:05 UTC');
  assert.equal(formatUtc('2026-11-10T14:05:09Z', '24h'), '2026-11-10 14:05 UTC');
});

test('formatUtc shows 12-hour time, with midnight and noon as 12', () => {
  assert.equal(formatUtc('2026-11-10T14:05:09Z', '12h'), '2026-11-10 2:05 PM UTC');
  assert.equal(formatUtc('2026-11-10T00:30:00Z', '12h'), '2026-11-10 12:30 AM UTC');
  assert.equal(formatUtc('2026-11-10T12:00:00Z', '12h'), '2026-11-10 12:00 PM UTC');
  assert.equal(formatUtc('2026-11-10T09:07:00Z', '12h'), '2026-11-10 9:07 AM UTC');
  assert.equal(formatUtc('', '12h'), '');
});

test('formatUtc prints the epoch (0) as a date; only null, undefined and an empty string are empty', () => {
  assert.equal(formatUtc(0), '1970-01-01 00:00 UTC');
  assert.equal(formatUtc(undefined), '');
  assert.equal(formatUtc(''), '');
});
