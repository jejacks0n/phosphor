// Script coverage of the built app, only with COVERAGE=1 (scripts/coverage.mjs): every page a test opens, from its
// first script and across the test's own navigations, merged per spec file and written when the worker ends, as
// coverage/e2e/<spec>.<worker>-<pid>.json.gz. Pages only: the GIF worker's thread isn't seen.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gzipSync } from 'node:zlib';
import { mergeScriptCovs } from '@bcoe/v8-coverage';

export const COVERAGE = process.env.COVERAGE === '1';

const kept = new Map(); // spec → url → script coverage
let spec = null;
export const coverageSpec = (file) => { spec = basename(file, '.spec.js'); };

function keep(entries) {
  const scripts = kept.get(spec) ?? kept.set(spec, new Map()).get(spec);
  for (const { url, functions } of entries) {
    if (!/^http:\/\/localhost:\d+\/assets\/[^/]+\.js$/.test(url)) continue; // the app's chunks, not index.html's inline script
    const script = { scriptId: '0', url, functions };
    const previous = scripts.get(url);
    scripts.set(url, previous ? mergeScriptCovs([previous, script]) : script);
  }
}

// Each page has a DevTools session of its own counting what runs (Playwright's coverage can't be read without stopping
// it, and stopping it while a navigation waits aborts the navigation). A read takes the counts so far and starts them
// again, so reads add up.
const sessions = new Map();

async function read(page) {
  const session = sessions.get(page);
  try {
    if (session) keep((await session.send('Profiler.takePreciseCoverage')).result);
  } catch { /* the page crashed or its context already closed */ }
}

// A document's counts are gone once the page leaves it, so they're read before the test navigates: a goto, a reload,
// Back or Forward. (Read while a navigation waits, they abort it.) A navigation the page starts itself, a link or the
// app's own reload, loses what ran before it.
async function watch(context, page) {
  const session = await context.newCDPSession(page);
  await session.send('Profiler.enable');
  await session.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  sessions.set(page, session);
  for (const name of ['goto', 'reload', 'goBack', 'goForward']) {
    const navigate = page[name].bind(page);
    page[name] = async (...args) => {
      await read(page);
      return navigate(...args);
    };
  }
}

// Every page the context opens is covered from before its first navigation, and read before it or the context closes.
export function watchCoverage(context) {
  if (!COVERAGE) return async () => {};
  const pages = new Set();
  const newPage = context.newPage.bind(context);
  context.newPage = async (...args) => {
    const page = await newPage(...args);
    await watch(context, page);
    pages.add(page);
    const closePage = page.close.bind(page);
    page.close = async (...a) => {
      if (pages.delete(page)) await read(page);
      sessions.delete(page);
      return closePage(...a);
    };
    return page;
  };
  const flush = async () => {
    for (const page of pages) if (!page.isClosed()) await read(page);
    for (const page of pages) sessions.delete(page);
    pages.clear();
  };
  const close = context.close.bind(context);
  context.close = async (...args) => {
    await flush();
    return close(...args);
  };
  return flush;
}

export function writeCoverage(workerIndex) {
  mkdirSync('coverage/e2e', { recursive: true });
  for (const [name, scripts] of kept) {
    writeFileSync(`coverage/e2e/${name}.${workerIndex}-${process.pid}.json.gz`, gzipSync(JSON.stringify([...scripts.values()])));
  }
  kept.clear();
}
