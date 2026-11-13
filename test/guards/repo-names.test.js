import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from '../../config/root.js';
import { NO_GIT_REASON, projectFiles } from '../helpers/project-files.js';

const join = (...parts) => parts.join('');
const BANNED = [
  {
    name: 'previous app name',
    pattern: new RegExp(join('gallery', '[ _-]?', 'share'), 'i'),
    examples: [
      join('Gallery', 'Share'),
      join('gallery', 'share'),
      join('GALLERY', 'SHARE_E2E_DIR'),
      join('gallery', ' share'),
      join('gallery', '-share'),
    ],
  },
  {
    name: 'previous app initials as a prefix',
    pattern: new RegExp(join('[\'"`]g', 's-')),
    examples: [join("'g", "s-log-'"), join('"g', 's-open-"'), join('`g', 's-respond-`')],
  },
];

const PROJECT_FILES = projectFiles({ untracked: true });

test('no tracked or new file mentions the previous app name', { skip: PROJECT_FILES === null && NO_GIT_REASON }, () => {
  const files = PROJECT_FILES;
  assert.ok(files.length > 100, `found ${files.length} project files`);
  const hits = [];
  for (const file of files) {
    const full = path.join(PROJECT_ROOT, file);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full).toString('latin1');
    for (const { name, pattern } of BANNED) {
      if (pattern.test(file)) hits.push(`${file}: ${name} (path)`);
      if (pattern.test(text)) hits.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(hits, []);
});

test('the banned patterns catch what they are meant to, and leave ordinary words alone', () => {
  const caught = (text) => BANNED.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
  for (const { name, examples } of BANNED) {
    for (const text of examples) assert.deepEqual(caught(text), [name], text);
  }
  for (const ok of ['gallery', 'share', 'shared', 'galleries shared', 'share gallery', "'logs-'", "'settings-'"]) {
    assert.deepEqual(caught(ok), [], ok);
  }
});
