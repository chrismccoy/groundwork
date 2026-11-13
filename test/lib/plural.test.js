import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plural } from '../../lib/plural.js';

test('plural adds an s to a regular noun unless the count is 1', () => {
  assert.equal(plural(1, 'invite'), '1 invite');
  assert.equal(plural(0, 'invite'), '0 invites');
  assert.equal(plural(3, 'reset link'), '3 reset links');
});

test('plural takes an irregular plural form', () => {
  assert.equal(plural(1, 'entry', 'entries'), '1 entry');
  assert.equal(plural(2, 'entry', 'entries'), '2 entries');
  assert.equal(plural(4, 'more file was', 'more files were'), '4 more files were');
});
