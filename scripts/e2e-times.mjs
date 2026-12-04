// Writes tests/support/e2e-times.json, which CI's end-to-end shards are dealt by (tests/support/shard.mjs): each test's
// median time over main's last successful runs of deploy.yml, read from the e2e jobs' logs with gh. A test is its file
// and its titles (a describe's, then its own: file › describe › title), which stay put while the lines around it move.
// `node scripts/e2e-times.mjs [runs]`, 5 runs by default. Run it once a new spec, a split or a slower test has been
// through main, and commit what it writes.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 << 20 });
const limit = String(Number(process.argv[2]) || 5);
const runs = JSON.parse(gh('run', 'list', '--workflow', 'deploy.yml', '--branch', 'main', '--status', 'success', '--limit', limit, '--json', 'databaseId'));

// A passed test's line in the list reporter: ✓   2 [chromium] › tests/e2e/edit-mode.spec.js:9:1 › its title (3.0s),
// perhaps colored, the escapes written out as ^[ in gh's logs. A retry's pass, (retry #1) before its time, counts its
// own time only.
// eslint-disable-next-line no-control-regex
const COLOR = /(?:\x1b|\^\[)\[[0-9;]*m/g;
const PASSED = /✓\s+\d+ \[chromium\] › (tests\/e2e\/\S+?\.spec\.js):\d+:\d+ › (.*?)(?: \(retry #\d+\))? \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;
const MS = { ms: 1, s: 1000, m: 60_000 };

const times = {};
for (const { databaseId } of runs) {
  const { jobs } = JSON.parse(gh('run', 'view', String(databaseId), '--json', 'jobs'));
  const run = {};
  for (const job of jobs.filter(({ name }) => name.startsWith('e2e'))) {
    for (const line of gh('run', 'view', '--job', String(job.databaseId), '--log').split('\n')) {
      const [, file, titles, n, unit] = line.replace(COLOR, '').match(PASSED) ?? [];
      if (file) run[`${file} › ${titles}`] = Math.round(Number(n) * MS[unit]);
    }
  }
  for (const [test, ms] of Object.entries(run)) (times[test] ??= []).push(ms);
}

const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = Object.fromEntries(Object.keys(times).sort().map((test) => [test, median(times[test])]));
writeFileSync('tests/support/e2e-times.json', `${JSON.stringify(table, null, 2)}\n`);
console.log(`${Object.keys(table).length} tests, from ${runs.length} runs of main`);
