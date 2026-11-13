import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from '../../config/root.js';
import { NO_GIT_REASON, projectFiles } from '../helpers/project-files.js';
import { buildContext } from '../helpers/context.js';
import { createRepositories } from '../../app/context.js';

const BOOT_ONLY_REPOSITORIES = ['resetTokens', 'sessions', 'users'];

const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function importsOf(source) {
  const code = withoutComments(source);
  const found = [];
  for (const match of code.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/g))
    found.push(match[1]);
  for (const match of code.matchAll(/(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g)) found.push(match[1]);
  for (const match of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(match[1]);
  return found;
}

const JS_FILES = (projectFiles({ untracked: true }) ?? []).filter((file) => file.endsWith('.js'));
const SKIP_SCAN = JS_FILES.length === 0 && NO_GIT_REASON;
const ROUTE_FILES = JS_FILES.filter((file) => file.startsWith('routes/'));
const DOMAIN_FILES = JS_FILES.filter((file) => file.startsWith('domain/'));
const LIB_FILES = JS_FILES.filter((file) => file.startsWith('lib/'));

const DOMAIN_LIB_EDGES = [
  'domain/accounts.js -> lib/errors.js',
  'domain/limits.js -> lib/deep-freeze.js',
  'domain/limits.js -> lib/paging.js',
  'domain/links.js -> lib/errors.js',
  'domain/roles.js -> lib/deep-freeze.js',
  'domain/settings.js -> lib/deep-freeze.js',
];

function importTargets(file) {
  return importsOf(fs.readFileSync(path.join(PROJECT_ROOT, file), 'utf8'))
    .filter((specifier) => specifier.startsWith('.'))
    .map((specifier) => path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)));
}

test('importsOf reads import and export specifiers, not JSDoc type imports', () => {
  const sample = [
    "import { a } from '../db/x.js';",
    "import '../side-effect.js';",
    "export { b } from './b.js';",
    "/** @param {import('../db/y.js').Row} row - Row. */",
    "const later = () => import('../lazy.js');",
  ].join('\n');
  assert.deepEqual(importsOf(sample).sort(), ['../db/x.js', '../lazy.js', '../side-effect.js', './b.js']);
});

test('no file under routes/ imports a db/ module or a service module', { skip: SKIP_SCAN }, () => {
  assert.ok(ROUTE_FILES.length > 15, 'route files are found');
  const offenders = [];
  for (const file of ROUTE_FILES) {
    for (const target of importTargets(file)) {
      if (target.startsWith('db/') || target.startsWith('services/')) offenders.push(`${file} -> ${target}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test(
  'no file under domain/ imports db/ or services/, nor a lib/ module beyond the listed edges',
  { skip: SKIP_SCAN },
  () => {
    assert.ok(DOMAIN_FILES.includes('domain/activity.js'), 'domain files are found');
    const layered = [];
    const lib = [];
    for (const file of DOMAIN_FILES) {
      for (const target of importTargets(file)) {
        if (target.startsWith('db/') || target.startsWith('services/')) layered.push(`${file} -> ${target}`);
        if (target.startsWith('lib/')) lib.push(`${file} -> ${target}`);
      }
    }
    assert.deepEqual(layered, []);
    assert.deepEqual(lib.sort(), DOMAIN_LIB_EDGES);
  },
);

test(
  'no file under lib/ imports an app layer (domain/, db/, services/, routes/, app/, config/)',
  { skip: SKIP_SCAN },
  () => {
    assert.ok(LIB_FILES.length > 10, 'lib files are found');
    const offenders = [];
    for (const file of LIB_FILES) {
      for (const target of importTargets(file)) {
        if (/^(domain|db|services|routes|app|config)\//.test(target)) offenders.push(`${file} -> ${target}`);
      }
    }
    assert.deepEqual(offenders, []);
  },
);

test(
  'no service takes the raw database handle: transactions come through the injected runInTransaction',
  { skip: SKIP_SCAN },
  () => {
    const serviceFiles = JS_FILES.filter((file) => file.startsWith('services/'));
    assert.ok(serviceFiles.length > 5, 'service files are found');
    const offenders = [];
    for (const file of serviceFiles) {
      const code = withoutComments(fs.readFileSync(path.join(PROJECT_ROOT, file), 'utf8'));
      if (/\bdb\s*\.\s*(transaction|prepare|exec)\b/.test(code)) offenders.push(`${file}: uses db directly`);
      if (/export function create\w+\(\s*\{[^}]*\bdb\b/.test(code)) offenders.push(`${file}: takes db`);
    }
    assert.deepEqual(offenders, []);
  },
);

test('the app context the routers receive holds no repository but the boot-task ones', () => {
  const { context } = buildContext();
  const repositoryNames = Object.keys(createRepositories(context.db));
  const leaked = Object.keys(context.app).filter((key) => repositoryNames.includes(key));
  assert.deepEqual(leaked.sort(), BOOT_ONLY_REPOSITORIES);
  context.db.close();
});
