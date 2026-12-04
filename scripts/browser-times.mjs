// Writes tests/support/browser-times.json, which CI's browser shards are dealt by (tests/support/sequencer.js): each
// browser-test file's median time over main's last successful runs of deploy.yml, read from the browser jobs' logs with
// gh. `node scripts/browser-times.mjs [runs]`, 5 runs by default. Run it once a split, a new file or a slower one has
// been through main, and commit what it writes.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 << 20 });
const limit = String(Number(process.argv[2]) || 5);
const runs = JSON.parse(gh('run', 'list', '--workflow', 'deploy.yml', '--branch', 'main', '--status', 'success', '--limit', limit, '--json', 'databaseId'));

// A passed file's line: ✓ browser (chromium) tests/browser/undo.test.js (24 tests) 160512ms, colored, the escapes
// written out as ^[ in gh's logs.
// eslint-disable-next-line no-control-regex
const COLOR = /(?:\x1b|\^\[)\[[0-9;]*m/g;
const PASSED = /✓\s+browser(?:-desktop)? \(chromium\)\s+(tests\/\S+\.test\.js) \(\d+ tests?[^)]*\)\s*(\d+)ms/;

const times = {};
for (const { databaseId } of runs) {
  const { jobs } = JSON.parse(gh('run', 'view', String(databaseId), '--json', 'jobs'));
  for (const job of jobs.filter(({ name }) => name.startsWith('browser'))) {
    for (const line of gh('run', 'view', '--job', String(job.databaseId), '--log').split('\n')) {
      const [, file, ms] = line.replace(COLOR, '').match(PASSED) ?? [];
      if (file) (times[file] ??= []).push(Number(ms));
    }
  }
}

const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = Object.fromEntries(Object.keys(times).sort().map((file) => [file, median(times[file])]));
writeFileSync('tests/support/browser-times.json', `${JSON.stringify(table, null, 2)}\n`);
console.log(`${Object.keys(table).length} files, from ${runs.length} runs of main`);
