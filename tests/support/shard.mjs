// Runs one CI shard of the end-to-end tests: `node tests/support/shard.mjs 2/6` (more arguments go to Playwright).
// Playwright's own --shard cuts the list into blocks, and the slow specs (the SOCIAL ones) sort together, so a few
// shards got most of the time; every Nth test location instead still left one shard a minute behind the rest, and which
// one moved as tests were added. So the locations are dealt by time, as the browser shards' files are (sequencer.js's
// deal): the longest first, each to the shard with the least so far. A location's time is its tests' in
// tests/support/e2e-times.json, each test's median over main's last runs by its file and titles (node
// scripts/shard-times.mjs e2e writes it); a test it doesn't have counts as the median of those it does.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deal } from './sequencer.js';

const [current, total] = (process.argv[2] ?? '').split('/').map(Number);
if (!(total >= 1 && current >= 1 && current <= total)) throw new Error('Usage: node tests/support/shard.mjs <current>/<total>');

const report = JSON.parse(execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], { encoding: 'utf8', maxBuffer: 64 << 20 }));
const times = JSON.parse(readFileSync(new URL('./e2e-times.json', import.meta.url), 'utf8'));
const sorted = Object.values(times).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)] ?? 1;
// Each location (file:line, once: tests made in a loop share a line, and a location runs all of them) with its tests'
// time; a test's key is its file, its describes' titles and its own, as the list reporter writes them.
const locations = new Map();
const visit = (suite, titles) => {
  for (const spec of suite.specs ?? []) {
    const file = path.join('tests/e2e', spec.file).split(path.sep).join('/');
    const location = `${file}:${spec.line}`;
    locations.set(location, (locations.get(location) ?? 0) + (times[[file, ...titles, spec.title].join(' › ')] ?? median));
  }
  for (const child of suite.suites ?? []) visit(child, [...titles, child.title]);
};
report.suites.forEach((file) => visit(file, []));

const mine = deal([...locations].map(([key, ms]) => ({ key, ms })), total)[current - 1].keys;
const { status } = spawnSync('npx', ['playwright', 'test', ...mine, ...process.argv.slice(3)], { stdio: 'inherit' });
process.exit(status ?? 1);
