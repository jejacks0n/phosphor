// The interface's text takes its sizes and its monospace face from global.css's tokens, which a theme's fonts change
// (--ui-font-scale, --ui-font-snap, --ui-mono-font-family); only a line marked fixed, the art's own characters, keeps
// its own. Each use carries Phosphor's own value as its fallback (var(--ui-12, 12px)), so a component drawn without
// global.css, as the browser tests mount them, is the size it always was.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const styleFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return styleFiles(path);
  return /\.(vue|css)$/.test(entry.name) && path !== join('src', 'assets', 'fonts.css') ? [path] : [];
});
const lines = styleFiles('src').flatMap((file) => readFileSync(file, 'utf8').split('\n').map((line, i) => ({ at: `${file}:${i + 1}`, line })));
const global = readFileSync('src/assets/global.css', 'utf8');
const MONO = 'var(--ui-mono-font-family, "JetBrains Mono", monospace)';
const withoutTokens = (line) => line.replace(/var\(--ui-\d+, \d+px\)/g, '').replaceAll(MONO, '');

test('no interface text has a size of its own in px', () => {
  const bare = lines.filter(({ line }) => !line.includes('/* fixed') && /(?<![-\w])font(?:-size)?:[^;]*?\b\d+px/.test(withoutTokens(line)) && !/^\s*--ui-\d+:/.test(line));
  expect(bare.map(({ at }) => at)).toEqual([]);
});

test('every size used is a token global.css defines, with its own size as the fallback', () => {
  const used = lines.flatMap(({ at, line }) => [...line.matchAll(/var\(--ui-(\d+)(?:, (\d+)px)?\)/g)].map(([, n, px]) => ({ at, n, px })));
  expect(used.length).toBeGreaterThan(200);
  expect(used.filter(({ n, px }) => px !== n).map(({ at }) => at)).toEqual([]);
  const missing = [...new Set(used.map(({ n }) => n))].filter((n) => !new RegExp(`--ui-${n}: max\\(`).test(global));
  expect(missing).toEqual([]);
});

test('the interface names no monospace face but the token', () => {
  const named = lines.filter(({ line }) => !line.includes('/* fixed') && /'JetBrains Mono'|ui-monospace/.test(line.replaceAll(MONO, '')));
  expect(named.map(({ at }) => at)).toEqual([]);
});
