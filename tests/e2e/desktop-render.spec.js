// The desktop app's render service (desktop/render.js, docs/desktop.md's Rendering from the command line): Phosphor
// run with --serve or --render draws a .pho with no window, as euphio runs it. The picture-only .pho is made here, by an
// open app saving the gradient as a project, and that app stays open for the tests that need one beside the service.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, launchApp, openImage, runRender } from './desktop-support.js';
import { fixture, settled, store } from './support.js';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const NOT_A_PROJECT = 'Not a Phosphor project: open it in Phosphor and use Save project';
const OUTLINES_ZIP = fileURLToPath(new URL('../fixtures/plugins/outlines.zip', import.meta.url));
const OUTLINES_REF = 'plugin:phosphor.outlines/outlines';
const pngWidth = (bytes) => bytes.readUInt32BE(16);   // the IHDR's width

// The service's page: the process under it (on Linux, under its zygote) started as a renderer for --phosphor-render.
function rendererOf(pid) {
  const rows = execFileSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,command=']).toString().trim().split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter(Boolean)
    .map(([, child, parent, command]) => ({ pid: Number(child), ppid: Number(parent), command }));
  const under = new Set([pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const row of rows) if (under.has(row.ppid) && !under.has(row.pid)) grew = !!under.add(row.pid);
  }
  return rows.find((row) => under.has(row.pid) && row.command.includes('--type=renderer') && row.command.includes('--phosphor-render'))?.pid;
}

// Outlines installed from its zip in an open app, or taken out again (the plugin store, as Settings > Plugins does).
const withOutlines = (page, zip, on) => page.evaluate(async ([bytes, on]) => {
  const plugins = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('plugins');
  if (!on) return plugins.uninstall('phosphor.outlines');
  const read = await plugins.read(new File([Uint8Array.from(bytes)], 'outlines.zip'));
  await plugins.install(read.manifest, { script: read.script });
}, [zip, on]);

let ann, dir, picture, outlined;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'phosphor-render-files-'));
  picture = join(dir, 'picture.pho');
  ann = await launchApp();
  await openImage(ann.page);
  const bytes = await store(ann.page, 'project', async (p) => Array.from(new Uint8Array(await (await p.projectFile()).arrayBuffer())));
  writeFileSync(picture, Uint8Array.from(bytes));
  // The same drawing with its characters on Outlines, which the app has only while it's installed.
  outlined = join(dir, 'outlined.pho');
  const zip = Array.from(readFileSync(OUTLINES_ZIP));
  await withOutlines(ann.page, zip, true);
  await store(ann.page, 'project', `(p) => p.setLayerChars('base', { charChoice: '${OUTLINES_REF}' })`);   // store() runs the function's source in the page: nothing from here is in scope there
  await settled(ann.page);
  const drawn = await store(ann.page, 'project', async (p) => Array.from(new Uint8Array(await (await p.projectFile()).arrayBuffer())));
  writeFileSync(outlined, Uint8Array.from(drawn));
  await withOutlines(ann.page, zip, false);
});
test.afterAll(async () => {
  await ann?.close();
  rmSync(dir, { recursive: true, force: true });
});

// Every service a test starts is gone after it, whatever the test did.
let runs = [];
const run = (options) => { const started = runRender(options); runs.push(started); return started; };
test.afterEach(async () => {
  await Promise.all(runs.map((started) => started.kill()));
  runs = [];
});

// First and alone: a hidden window that draws no frames shows here, not as a time limit in the tests after it. Then its
// page is killed, as a crash would end it, and a fresh one takes the next request.
test('--serve answers a request within 10 s of being ready, and after its page is killed, the next', async () => {
  const service = run({ args: ['--serve'] });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(1);
  service.write({ id: 1, file: picture, cols: 80, format: 'utf8ans' });
  await expect.poll(() => service.lines().length, { timeout: 10_000 }).toBe(2);
  expect(JSON.parse(service.lines()[1])).toMatchObject({ id: 1, ok: true, cols: 80 });

  const page = rendererOf(service.pid);
  expect(page).toBeTruthy();
  process.kill(page, 'SIGKILL');
  await expect.poll(() => service.stderr()).toContain('The page stopped');
  service.write({ id: 2, file: picture, cols: 80, format: 'utf8ans' });
  // a whole page load first, as slow as a cold start on a loaded CI runner
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(3);
  expect(JSON.parse(service.lines()[2])).toMatchObject({ id: 2, ok: true, cols: 80 });
});

test('--render writes the export to --out, or the same bytes alone on stdout', async () => {
  const out = join(dir, 'picture.png');
  const args = ['--render', picture, '--cols', '160', '--format', 'png'];
  const written = await run({ args: [...args, '--out', out] }).exited;
  expect(written.code, written.stderr).toBe(0);
  expect(written.stdout.length).toBe(0);
  const png = readFileSync(out);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(pngWidth(png) % 160).toBe(0);
  expect(pngWidth(png) / 160).toBeGreaterThanOrEqual(8);

  // More than a pipe holds at once (64 KB), so an exit before stdout drained would cut it short.
  const piped = await run({ args }).exited;
  expect(piped.code, piped.stderr).toBe(0);
  expect(png.length).toBeGreaterThan(65_536);
  expect(piped.stdout.equals(png)).toBe(true);
});

test('--render with a bad command line says so and how to use it, and exits 2', async () => {
  const { code, stdout, stderr } = await run({ args: ['--render', picture, '--cols'] }).exited;
  expect(code).toBe(2);
  expect(stdout.length).toBe(0);
  expect(stderr).toContain('--cols needs a value');
  expect(stderr).toContain('Usage: Phosphor --serve');
});

test('--serve: ready with the version, then each request answered in order, a bad one between, until stdin closes', async () => {
  const service = run({ args: ['--serve'] });
  service.write({ id: 'a', file: picture, cols: 80, format: 'utf8ans' });
  service.write({ id: 'b', file: fixture('ansi/256-colors.ans'), cols: 80, format: 'utf8ans' });
  service.write({ id: 'c', file: picture, cols: 132, rows: 50, format: 'png' });
  service.end();
  const { code, stdout } = await service.exited;
  expect(code).toBe(0);
  const lines = stdout.toString().split('\n');
  expect(lines.pop()).toBe('');   // every line ends with its newline
  const [ready, a, b, c] = lines.map((line) => JSON.parse(line));
  expect(lines).toHaveLength(4);
  expect(ready).toEqual({ ready: true, version: VERSION, plugins: [], formats: [] });
  expect(a).toMatchObject({ id: 'a', ok: true, cols: 80 });
  expect(Buffer.from(a.data, 'base64').toString()).toContain('\x1b[');
  expect(b).toEqual({ id: 'b', ok: false, error: NOT_A_PROJECT });
  expect(c).toMatchObject({ id: 'c', ok: true, cols: 132, rows: 50 });
  expect(Buffer.from(c.data, 'base64').subarray(1, 4).toString()).toBe('PNG');
});

// The app takes no single-instance lock in render mode, so a second launch never reaches the open app: this holds that
// no file is delivered to its window (no second window, its drawing untouched), which a lock taken would do.
test('--render beside an open app renders on its own: the file goes to no window of the app\'s', async () => {
  const { code, stdout } = await run({ args: ['--render', picture, '--cols', '80', '--format', 'txt'], env: { PHOSPHOR_USER_DATA: ann.userData } }).exited;
  expect(code).toBe(0);
  expect(stdout.toString().split('\n').length).toBeGreaterThan(10);
  expect(ann.app.windows()).toHaveLength(1);
  expect(await store(ann.page, 'project', (p) => p.cols)).toBe(80);
});

// Each run keeps its storage in a folder of its own, so a second beside a first doesn't wait on the first's (it did,
// about 8 s, when they shared one). A run removes its folder as it exits, but Chromium's last writes on the way out can
// put it back (on Linux they do), so the next run removes every folder whose run is gone.
test('--render while --serve runs answers at once, and a finished run\'s folder is gone by the next run', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'phosphor-render-shared-'));
  try {
    const env = { PHOSPHOR_USER_DATA: userData };
    const folders = () => readdirSync(join(userData, 'render')).filter((name) => name.startsWith('run-'));
    const service = run({ args: ['--serve'], env });
    await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(1);
    const started = Date.now();
    const first = run({ args: ['--render', picture, '--cols', '80', '--format', 'ans'], env });
    expect((await first.exited).code).toBe(0);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(folders()).toContain(`run-${service.pid}`);   // the service's, still running
    service.end();
    expect((await service.exited).code).toBe(0);
    const next = run({ args: ['--render', picture, '--cols', '80', '--format', 'ans'], env });
    expect((await next.exited).code).toBe(0);
    expect(folders()).not.toContain(`run-${service.pid}`);
    expect(folders()).not.toContain(`run-${first.pid}`);
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});

test('a request\'s utf8ans is what Export writes for that file at that size, by columns alone or with rows', async () => {
  const by100 = (await run({ args: ['--render', picture, '--cols', '100', '--format', 'utf8ans'] }).exited).stdout;
  const by60x20 = (await run({ args: ['--render', picture, '--cols', '60', '--rows', '20', '--format', 'utf8ans'] }).exited).stdout;
  // The file opened in an app of its own, as a double-click opens it, sized as Dimensions sizes it and Exported.
  const bob = await launchApp({ name: 'bob', port: 31402, files: [picture] });
  const exported = async (size) => {
    await store(bob.page, 'project', size);
    await settled(bob.page);
    return Buffer.from(await store(bob.page, 'project', async (p) => {
      let blob;
      await p.exportFile('utf8ans', { deliver: (made) => { blob = made; } });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    })).toString();
  };
  try {
    await expect.poll(() => store(bob.page, 'project', (p) => p.filename)).toBe('picture');
    await settled(bob.page);
    expect(by100.toString()).toBe(await exported((p) => p.updateCols(100)));
    // Rows given: the aspect lock off, as a person would turn it off to set both.
    expect(by60x20.toString()).toBe(await exported((p) => {
      p.setAspectLock(false);
      p.updateCols(60);
      p.updateRows(40);
    }));
  } finally {
    await bob.close();
  }
});

// A utf8ans export of the drawing at 60 columns, from an app of its own: with Outlines installed in it, or not.
async function exportedBy(file, { outlines }) {
  const bob = await launchApp({ name: 'bob', port: 31402, files: [file] });
  try {
    await expect.poll(() => store(bob.page, 'project', (p) => p.filename)).toBe('outlined');
    if (outlines) await withOutlines(bob.page, Array.from(readFileSync(OUTLINES_ZIP)), true);
    await store(bob.page, 'project', (p) => p.updateCols(60));
    await settled(bob.page);
    return Buffer.from(await store(bob.page, 'project', async (p) => {
      let blob;
      await p.exportFile('utf8ans', { deliver: (made) => { blob = made; } });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    })).toString();
  } finally {
    await bob.close();
  }
}

test('--plugins with a zip: the ready line lists it, and the drawing is what Export writes with it on', async () => {
  const service = run({ args: ['--serve', '--plugins', OUTLINES_ZIP] });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(1);
  expect(JSON.parse(service.lines()[0])).toMatchObject({ ready: true, plugins: [{ id: 'phosphor.outlines', version: '1.1.0', from: 'file' }] });
  service.write({ id: 1, file: outlined, cols: 60, format: 'utf8ans' });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(2);
  const answer = JSON.parse(service.lines()[1]);
  expect(answer).toMatchObject({ id: 1, ok: true, cols: 60 });
  expect(answer.missing).toBeUndefined();
  expect(Buffer.from(answer.data, 'base64').toString()).toBe(await exportedBy(outlined, { outlines: true }));
});

// A page restarted after a crash installs the same plugins again from the same list, so the run's plugins don't change.
test('--plugins with a zip: after the page is killed, the next answer is still drawn with it', async () => {
  const service = run({ args: ['--serve', '--plugins', OUTLINES_ZIP] });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(1);
  service.write({ id: 1, file: outlined, cols: 60, format: 'utf8ans' });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(2);
  process.kill(rendererOf(service.pid), 'SIGKILL');
  await expect.poll(() => service.stderr()).toContain('The page stopped');
  service.write({ id: 2, file: outlined, cols: 60, format: 'utf8ans' });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(3);
  const [first, again] = [JSON.parse(service.lines()[1]), JSON.parse(service.lines()[2])];
  expect(again).toMatchObject({ id: 2, ok: true });
  expect(again.missing).toBeUndefined();
  expect(again.data).toBe(first.data);
});

test('without the plugin: drawn as with it off, missing names it, on --serve and on --render\'s stderr', async () => {
  const service = run({ args: ['--serve'] });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(1);
  service.write({ id: 1, file: outlined, cols: 60, format: 'utf8ans' });
  await expect.poll(() => service.lines().length, { timeout: 30_000 }).toBe(2);
  const answer = JSON.parse(service.lines()[1]);
  expect(answer).toMatchObject({ id: 1, ok: true, missing: ['phosphor.outlines'] });
  expect(Buffer.from(answer.data, 'base64').toString()).toBe(await exportedBy(outlined, { outlines: false }));

  const { code, stderr } = await run({ args: ['--render', outlined, '--cols', '60', '--format', 'utf8ans'] }).exited;
  expect(code).toBe(0);
  expect(stderr).toContain('Not loaded, drawn as with it off: phosphor.outlines');
});

test('a --plugins path that is not there ends the start with exit 1, naming it', async () => {
  const { code, stdout, stderr } = await run({ args: ['--serve', '--plugins', '/nope/x.zip'] }).exited;
  expect(code).toBe(1);
  expect(stderr).toContain('No plugin at /nope/x.zip');
  expect(stdout.length).toBe(0);
});
