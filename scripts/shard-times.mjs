// Writes the times CI's shards are dealt by: each test's median time over main's last successful runs of deploy.yml,
// read from its jobs' logs with gh. `node scripts/shard-times.mjs browser|e2e [runs]`, 5 runs by default. Run it once a
// split, a new test or a slower one has been through main, and commit what it writes.
//
// - browser: tests/support/browser-times.json (tests/support/sequencer.js deals by it), a time for each file.
// - e2e: tests/support/e2e-times.json (tests/support/shard.mjs deals by it), a time for each test, by its file and its
//   titles (a describe's, then its own: file › describe › title), which stay put while the lines around it move.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const MS = { ms: 1, s: 1000, m: 60_000 };
const LAYERS = {
  // ✓ browser (chromium) tests/browser/undo.test.js (24 tests) 160512ms
  browser: {
    jobs: 'browser', out: 'tests/support/browser-times.json', counts: 'files',
    passed: /✓\s+browser(?:-desktop)? \(chromium\)\s+(tests\/\S+\.test\.js) \(\d+ tests?[^)]*\)\s*(\d+)ms/,
    read: ([, file, ms]) => [file, Number(ms)],
  },
  // ✓   2 [chromium] › tests/e2e/edit-mode.spec.js:9:1 › its title (3.0s). A retry's pass, (retry #1) before its time,
  // counts its own time only, so a test is counted once a run.
  e2e: {
    jobs: 'e2e', out: 'tests/support/e2e-times.json', counts: 'tests', once: true,
    passed: /✓\s+\d+ \[chromium\] › (tests\/e2e\/\S+?\.spec\.js):\d+:\d+ › (.*?)(?: \(retry #\d+\))? \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/,
    read: ([, file, titles, n, unit]) => [`${file} › ${titles}`, Math.round(Number(n) * MS[unit])],
  },
};

const layer = LAYERS[process.argv[2]];
if (!layer) {
  console.error('node scripts/shard-times.mjs browser|e2e [runs]');
  process.exit(1);
}
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 << 20 });
const limit = String(Number(process.argv[3]) || 5);
const runs = JSON.parse(gh('run', 'list', '--workflow', 'deploy.yml', '--branch', 'main', '--status', 'success', '--limit', limit, '--json', 'databaseId'));

// The lines are perhaps colored, the escapes written out as ^[ in gh's logs.
// eslint-disable-next-line no-control-regex
const COLOR = /(?:\x1b|\^\[)\[[0-9;]*m/g;

const times = {};
for (const { databaseId } of runs) {
  const { jobs } = JSON.parse(gh('run', 'view', String(databaseId), '--json', 'jobs'));
  const run = [];
  for (const job of jobs.filter(({ name }) => name.startsWith(layer.jobs))) {
    for (const line of gh('run', 'view', '--job', String(job.databaseId), '--log').split('\n')) {
      const match = line.replace(COLOR, '').match(layer.passed);
      if (match) run.push(layer.read(match));
    }
  }
  for (const [key, ms] of layer.once ? Object.entries(Object.fromEntries(run)) : run) (times[key] ??= []).push(ms);
}

const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = Object.fromEntries(Object.keys(times).sort().map((key) => [key, median(times[key])]));
writeFileSync(layer.out, `${JSON.stringify(table, null, 2)}\n`);
console.log(`${Object.keys(table).length} ${layer.counts}, from ${runs.length} runs of main`);
