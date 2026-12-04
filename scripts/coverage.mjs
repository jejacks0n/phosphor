// Which lines of src/ the tests run, by layer: the unit and browser tests (Vitest's coverage, coverage/vitest) and the
// end-to-end tests (coverage/e2e, one file per spec and worker, from tests/e2e/coverage.js), against the build they ran
// on (dist-coverage, with its source maps). A line counts when one of its statements ran; Vitest's map of every file in
// src/ is the whole, since the web build leaves out the desktop app's branches. Lines run, not claims checked: a test
// that stops asserting something still runs its lines.
//
//   npx vitest run --coverage
//   GITHUB_SHA=$(git rev-parse HEAD) VITE_SOCIAL_STUN=none npx vite build --sourcemap --minify false --outDir dist-coverage
//   npx vite preview --port 4180 --strictPort --outDir dist-coverage    (and leave it running)
//   COVERAGE=1 npx playwright test
//   node scripts/coverage.mjs
//
// Against an earlier run, or main's from a checkout of main: copy its coverage/e2e here as coverage/e2e-base and name
// it, `node scripts/coverage.mjs coverage/e2e-base`; the report lists the lines it ran that this run's tests don't. Both
// runs need the same src/, so this compares changes to the tests. Rerunning a spec adds to its files in coverage/e2e
// (they're named by worker), so delete its old ones first, and a deleted spec's with it.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeScriptCovs } from '@bcoe/v8-coverage';
import astV8ToIstanbul from 'ast-v8-to-istanbul';
import { createFileCoverage } from '@vitest/istanbul-lib-coverage';
import { parseAstAsync } from 'vitest/node';

const root = process.cwd();
const short = (file) => relative(root, file);
const assets = resolve('dist-coverage/assets');

// file → Set of lines run, from an Istanbul map.
function linesRun(map, into = new Map()) {
  for (const [file, data] of Object.entries(map)) {
    const lines = into.get(file) ?? into.set(file, new Set()).get(file);
    for (const [line, hits] of Object.entries(createFileCoverage(data).getLineCoverage())) if (hits > 0) lines.add(+line);
  }
  return into;
}

// The chunk of this build a script ran as. An earlier build of the same src/ named its chunks by other hashes (its
// stamp, the commit, is in the code), but its chunk is this one: the same name before the hash, and the same length,
// which a script's first range, the whole script, gives. The length holds only if neither build's stamp says -dirty,
// which a build of a tree with changes in it does: hence GITHUB_SHA above, which stamps the commit alone.
const built = readdirSync(assets).filter((f) => f.endsWith('.js'));
function chunk({ url, functions }) {
  const name = new URL(url).pathname.split('/').pop();
  if (built.includes(name)) return join(assets, name);
  const length = Math.max(...functions.flatMap((f) => f.ranges.map((r) => r.endOffset)));
  const stem = name.replace(/-[\w-]{8}\.js$/, '');
  const same = built.filter((f) => f.replace(/-[\w-]{8}\.js$/, '') === stem && readFileSync(join(assets, f), 'utf8').length === length);
  if (same.length !== 1) throw new Error(`${name}: no chunk of this build matches it; build dist-coverage from the same src/`);
  return join(assets, same[0]);
}

// The end-to-end runs in a folder, merged per chunk of the build and mapped back to src/.
async function e2eLines(dir) {
  const scripts = new Map();
  for (const file of readdirSync(dir)) {
    for (const script of JSON.parse(gunzipSync(readFileSync(join(dir, file))))) {
      const path = chunk(script);
      const previous = scripts.get(path);
      scripts.set(path, previous ? mergeScriptCovs([previous, { ...script, url: path }]) : { ...script, url: path });
    }
  }
  const lines = new Map();
  for (const [path, { functions }] of scripts) {
    const code = readFileSync(path, 'utf8');
    const map = await astV8ToIstanbul({
      code,
      sourceMap: JSON.parse(readFileSync(`${path}.map`, 'utf8')),
      ast: parseAstAsync(code),
      coverage: { functions, url: pathToFileURL(path).href },
    });
    linesRun(map, lines);
  }
  return lines;
}

const whole = JSON.parse(readFileSync('coverage/vitest/coverage-final.json', 'utf8'));
const all = new Map(Object.entries(whole).map(([file, data]) => [file, new Set(Object.keys(createFileCoverage(data).getLineCoverage()).map(Number))]));
const lower = linesRun(whole);

const headE2e = await e2eLines('coverage/e2e');

const count = (pick) => {
  let n = 0;
  for (const [file, lines] of all) for (const line of lines) if (pick(file, line)) n++;
  return n;
};
const has = (map, file, line) => map.get(file)?.has(line) ?? false;
const total = count(() => true);
const pct = (n) => `${((100 * n) / total).toFixed(1)}%`;
const row = (label, n) => console.log(`${label.padEnd(34)}${String(n).padStart(7)}  ${pct(n)}`);

console.log(`Lines of src/ with a statement: ${total}, in ${all.size} files\n`);
row('Unit and browser tests run', count((f, l) => has(lower, f, l)));
row('End-to-end tests run', count((f, l) => has(headE2e, f, l)));
row('Either runs', count((f, l) => has(lower, f, l) || has(headE2e, f, l)));
row('Only end-to-end runs', count((f, l) => has(headE2e, f, l) && !has(lower, f, l)));

const baseDir = process.argv[2];
if (baseDir) {
  const baseE2e = await e2eLines(baseDir);
  const lost = new Map();
  for (const [file, lines] of all) {
    for (const line of lines) {
      if (has(baseE2e, file, line) && !has(headE2e, file, line) && !has(lower, file, line)) (lost.get(file) ?? lost.set(file, []).get(file)).push(line);
    }
  }
  const gained = count((f, l) => has(headE2e, f, l) && !has(baseE2e, f, l) && !has(lower, f, l));
  const baseRuns = count((f, l) => has(lower, f, l) || has(baseE2e, f, l));
  console.log(`\n${baseDir}: either runs ${baseRuns}  ${pct(baseRuns)}`);
  console.log(`Lines its tests ran and these don't: ${[...lost.values()].flat().length}; the other way: ${gained}`);
  for (const [file, lines] of lost) console.log(`  ${short(file)}: ${lines.join(', ')}`);
}
