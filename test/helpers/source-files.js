export const EXCLUDED = ['public/vendor/', 'node_modules/'];

export const BROWSER_DIRS = ['public/js/'];

export function selectEnforced(paths) {
  return paths.filter((file) => /\.m?js$/.test(file) && !EXCLUDED.some((prefix) => file.startsWith(prefix))).sort();
}

export function sourceTypeFor(file) {
  return BROWSER_DIRS.some((dir) => file.startsWith(dir)) ? 'script' : 'module';
}
