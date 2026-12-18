// The desktop app's render service (desktop/render.js): its command line, a request's check and the JSON-lines loop.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { MAX_CELLS, MAX_COLS, MAX_LINES, charRowsOf, gridFits } from '../../src/lib/Cells.js';
import { EXPORT_FORMATS } from '../../src/document/projectIO.js';
import { ID as scriptId } from '../../src/plugins/script.js';
import path from 'node:path';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readPluginSources } from '../../desktop/renderPlugins.js';
import { goodPluginId as appPluginId } from '../../src/plugins/manifest.js';
import { FORMATS, FORMAT_REF, LIMITS, checkRequest, goodPluginId, gridFits as copyFits, readRenderArgs, serveLines, within } from '../../desktop/render.js';

const good = { id: 1, file: '/a/b.pho', cols: 132, rows: 40, format: 'utf8ans', sauce: false };

test('the copies of the app\'s limits and still formats equal the originals', () => {
  assert.deepEqual(LIMITS, { MAX_COLS, MAX_LINES, MAX_CELLS });
  assert.deepEqual(FORMATS, EXPORT_FORMATS.filter((f) => f.group === 'still').map((f) => f.id));
  for (const [cols, rows] of [[300, 10000], [300, 3334], [301, 2], [80, 10001], [1, 1], [132, 40], [10, 99999]]) {
    assert.equal(copyFits(cols, rows), gridFits(cols, rows), `${cols}x${rows}`);
  }
  assert.equal(charRowsOf(5), 2);
  for (const id of ['phosphor.outlines', 'a.b', 'A.b', 'a', 'a.b.c', '-a.b', 'x'.repeat(63) + '.y']) assert.equal(goodPluginId(id), appPluginId(id), id);
  for (const id of ['a', 'A', '-a', 'a-', 'x'.repeat(40), 'x'.repeat(41), 'a.b']) assert.equal(FORMAT_REF.test(`plugin:a.b/${id}`), scriptId.test(id), id);
});

test('the command line: no flag is no mode, --serve serves, --render reads one request', () => {
  assert.equal(readRenderArgs(['/x/Phosphor']), null);
  assert.deepEqual(readRenderArgs(['electron', 'desktop/main.js', '--serve']), { mode: 'serve', plugins: [] });
  assert.deepEqual(readRenderArgs(['/x/Phosphor', '--render', '/a/b.pho', '--cols', '132', '--format', 'utf8ans']), {
    mode: 'render', request: { id: 1, file: '/a/b.pho', cols: 132, rows: null, format: 'utf8ans', sauce: true }, out: null, plugins: [],
  });
  const set = readRenderArgs(['/x/Phosphor', '--render', '/a/b.pho', '--cols', '80', '--rows', '40', '--format', 'txt', '--out', '/tmp/x.txt']);
  assert.equal(set.request.rows, 40);
  assert.equal(set.out, '/tmp/x.txt');
  const missing = readRenderArgs(['/x/Phosphor', '--render', '/a/b.pho', '--format', 'txt']);
  assert.equal(missing.mode, 'render');
  assert.match(missing.error, /cols/);
  const base = ['/x/Phosphor', '--render', '/a/b.pho', '--cols', '80'];
  assert.deepEqual(readRenderArgs([...base, '--format', 'txt', '--out']), { mode: 'render', error: '--out needs a value' });
  assert.deepEqual(readRenderArgs([...base, '--out', '--format', 'txt']), { mode: 'render', error: '--out needs a value' });
  assert.deepEqual(readRenderArgs([...base, '--format']), { mode: 'render', error: '--format needs a value' });
});

test('--plugins: paths and ids told apart, the flag repeated, on both modes', () => {
  const list = [
    { entry: 'phosphor.outlines', id: 'phosphor.outlines' },
    { entry: './mine', path: path.resolve('./mine') },
    { entry: 'x.zip', path: path.resolve('x.zip') },
    { entry: 'C:\\p\\y.zip', path: path.resolve('C:\\p\\y.zip') },
  ];
  const flags = ['--plugins', 'phosphor.outlines,./mine', '--plugins', 'x.zip,C:\\p\\y.zip'];
  assert.deepEqual(readRenderArgs(['--serve', ...flags]), { mode: 'serve', plugins: list });
  assert.deepEqual(readRenderArgs(['--render', 'a.pho', '--cols', '80', '--format', 'txt', ...flags]).plugins, list);
  assert.deepEqual(readRenderArgs(['--render', 'a.pho', '--cols', '80', '--format', 'txt']).plugins, []);
});

test('--plugins refused: no value, an empty entry, neither a path nor an id', () => {
  for (const [args, error] of [
    [['--plugins'], '--plugins needs a value'],
    [['--plugins', 'a.b,,c.d'], '--plugins has an empty entry'],
    [['--plugins', 'my plugins'], '--plugins: "my plugins" is neither a path nor a plugin id'],
  ]) assert.deepEqual(readRenderArgs(['--serve', ...args]), { mode: 'serve', error });
});

test('a request is checked, each refusal naming its field', () => {
  assert.deepEqual(checkRequest(good), { request: { ...good } });
  assert.deepEqual(checkRequest({ id: 'a', file: '/a.pho', cols: 80, format: 'png' }).request, { id: 'a', file: '/a.pho', cols: 80, rows: null, format: 'png', sauce: true });
  const refused = (change, field) => assert.match(checkRequest({ ...good, ...change }).error, new RegExp(field), JSON.stringify(change));
  refused({ file: 'b.pho' }, 'file');
  for (const cols of [0, 301, 1.5, '80']) refused({ cols }, 'cols');
  refused({ rows: 5001 }, 'rows');
  refused({ rows: 0 }, 'rows');
  refused({ cols: 300, rows: 3334 }, 'rows');
  refused({ format: 'gif' }, 'format');
  refused({ format: 'synchronet:msg' }, 'format');
  assert.ok(checkRequest({ ...good, format: 'plugin:phosphor.synchronet/msg' }).request);
  assert.equal(checkRequest({ ...good, format: 'plugin:nope/x' }).error, "format must be one of ans, utf8ans, txt, xb, bin, png, or a plugin format's ref (plugin:<id>/<format>)");
  refused({ sauce: 'yes' }, 'sauce');
  refused({ x: 1 }, 'x');
  refused({ id: {} }, 'id');
  assert.match(checkRequest([]).error, /request/);
  assert.match(checkRequest(null).error, /request/);
});

// A service on a PassThrough: the lines it writes, and a way to feed it.
function service(render, options = {}) {
  const input = new PassThrough(), lines = [];
  let ready;
  const readyPromise = new Promise((resolve) => { ready = resolve; });
  const done = serveLines({ input, write: (line) => lines.push(line), ready: options.ready ?? readyPromise, render, ...options });
  return { input, lines, ready, done };
}
const bytesOf = (bytes) => async () => ({ cols: 3, rows: 2, bytes });

test('lines are answered in order: a bad line gets an error, and base64 data comes back', async () => {
  const { input, lines, done } = service(bytesOf(Uint8Array.of(1, 2, 255)), { ready: Promise.resolve(), version: '1.2.3' });
  input.end(`${JSON.stringify(good)}\nnot json\n${JSON.stringify({ ...good, id: 7, format: 'gif' })}\n${JSON.stringify({ ...good, id: 'c' })}\n`);
  await done;
  const answers = lines.map((line) => JSON.parse(line));
  assert.equal(answers.length, 5);
  assert.deepEqual(answers[0], { ready: true, version: '1.2.3' });
  assert.deepEqual(answers[1], { id: 1, ok: true, cols: 3, rows: 2, data: Buffer.from([1, 2, 255]).toString('base64') });
  assert.equal(answers[2].id, null);
  assert.equal(answers[2].ok, false);
  assert.equal(answers[3].id, 7);
  assert.equal(answers[3].ok, false);
  assert.match(answers[3].error, /format/);
  assert.equal(answers[4].id, 'c');
  assert.equal(answers[4].ok, true);
});

test('lines written before it is ready are answered after the ready line', async () => {
  const { input, lines, ready, done } = service(bytesOf(Uint8Array.of(7)));
  input.write(`${JSON.stringify(good)}\n`);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(lines, []);
  ready();
  input.end();
  await done;
  assert.deepEqual(lines.map((l) => Object.keys(JSON.parse(l))[0]), ['ready', 'id']);
});

test('a render that fails answers its userMessage, then the next request is answered', async () => {
  let calls = 0;
  const render = async () => {
    if (!calls++) throw Object.assign(new Error('x'), { userMessage: 'XBin holds 16 colors' });
    return { cols: 1, rows: 1, bytes: Uint8Array.of(1) };
  };
  const { input, lines, done } = service(render, { ready: Promise.resolve() });
  input.end(`${JSON.stringify(good)}\n${JSON.stringify({ ...good, id: 2 })}\n`);
  await done;
  const answers = lines.map((l) => JSON.parse(l));
  assert.deepEqual(answers[1], { id: 1, ok: false, error: 'XBin holds 16 colors' });
  assert.equal(answers[2].ok, true);
});

test('a render past its limit answers an error, is cleaned up after, and the next request is answered', async () => {
  const order = [];
  let calls = 0;
  const render = async () => {
    order.push(`start ${++calls}`);
    if (calls === 1) return new Promise(() => {});
    return { cols: 1, rows: 1, bytes: Uint8Array.of(1) };
  };
  const afterTimeout = async () => { await new Promise((r) => setTimeout(r, 20)); order.push('cleaned'); };
  const { input, lines, done } = service(render, { ready: Promise.resolve(), limitMs: 50, afterTimeout });
  input.end(`${JSON.stringify(good)}\n${JSON.stringify({ ...good, id: 2 })}\n`);
  await done;
  const answers = lines.map((l) => JSON.parse(l));
  assert.equal(answers[1].ok, false);
  assert.equal(answers[2].ok, true);
  assert.deepEqual(order, ['start 1', 'cleaned', 'start 2']);
});

test('within: what the promise gives in time, its own failure, or the words once the time is up', async () => {
  assert.equal(await within(Promise.resolve(7), 50, 'late'), 7);
  await assert.rejects(within(Promise.reject(new Error('broke')), 50, 'late'), (error) => error.message === 'broke' && !error.late);
  await assert.rejects(within(new Promise(() => {}), 10, 'The page didn\'t start'), (error) => error.message === 'The page didn\'t start' && error.late);
});

test('a request starts only when the one before is answered', async () => {
  let running = 0, overlap = false;
  const render = async () => {
    overlap ||= ++running > 1;
    await new Promise((r) => setTimeout(r, 10));
    running--;
    return { cols: 1, rows: 1, bytes: Uint8Array.of(1) };
  };
  const { input, done } = service(render, { ready: Promise.resolve() });
  input.end([1, 2, 3].map((id) => JSON.stringify({ ...good, id })).join('\n') + '\n');
  await done;
  assert.equal(overlap, false);
});

test('the ready line carries what ready gave, and an answer its missing plugins when there are any', async () => {
  const plugins = [{ id: 'a.b', version: '1', from: 'file' }];
  const run = async (missing) => {
    const { input, lines, done } = service(async () => ({ cols: 1, rows: 1, bytes: Uint8Array.of(1), missing }), { ready: Promise.resolve({ plugins, formats: [] }), version: '9' });
    input.end(`${JSON.stringify(good)}\n`);
    await done;
    return lines;
  };
  const withMissing = await run(['a.b']);
  assert.equal(withMissing[0], JSON.stringify({ ready: true, version: '9', plugins, formats: [] }));
  assert.deepEqual(JSON.parse(withMissing[1]).missing, ['a.b']);
  assert.equal('missing' in JSON.parse((await run([]))[1]), false);
});

test('plugin paths read from disk: a zip, a manifest, a plugin folder, a folder of plugins', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'plugins-'));
  const put = (name, text) => { mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); writeFileSync(path.join(dir, name), text); };
  put('one.zip', 'ZIP'); put('UP.ZIP', 'U'); put('lone.json', '{}');
  put('plug/phosphor-plugin.json', '{"script":"main.js"}'); put('plug/main.js', 'js'); put('plug/notes.txt', 'n');
  put('many/a.zip', 'A'); put('many/b/phosphor-plugin.json', '{"script":"gone.js"}'); put('many/.hidden.zip', 'H'); put('many/package.json', '{}'); put('many/C.ZIP', 'C'); put('esc/phosphor-plugin.json', '{"script":"../one.zip"}');
  const at = (n) => ({ entry: n, path: path.join(dir, n) });
  const got = await readPluginSources([at('one.zip'), at('lone.json'), at('plug'), { entry: './many', path: path.join(dir, 'many') }, { entry: 'a.b', id: 'a.b' }, at('UP.ZIP'), at('esc')]);
  const text = (b) => new TextDecoder().decode(b);
  assert.deepEqual(got.map((s) => Object.keys(s).join()), ['entry,zip', 'entry,manifest', 'entry,files', 'entry,zip', 'entry,zip', 'entry,files', 'entry,id', 'entry,zip', 'entry,files']);
  assert.deepEqual([got[0].zip.name, text(got[0].zip.bytes), got[1].manifest.name], ['one.zip', 'ZIP', 'lone.json']);
  assert.deepEqual(got[2].files.map((f) => f.path), ['phosphor-plugin.json', 'main.js']);
  assert.equal(text(got[2].files[1].bytes), 'js');
  // a folder of plugins: each .zip (any case) and each folder with a manifest, never a stray .json, each named by its own path
  assert.deepEqual(got.slice(3, 6).map((g) => g.entry), ['./many/C.ZIP', './many/a.zip', './many/b']);
  assert.deepEqual(got[6], { entry: 'a.b', id: 'a.b' });
  assert.equal(got[7].zip.name, 'UP.ZIP');
  assert.deepEqual(got[8].files.map((f) => f.path), ['phosphor-plugin.json']);   // a script outside the folder isn't read
});

test('plugin paths refused, naming the entry', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'plugins-'));
  writeFileSync(path.join(dir, 'x.txt'), '');
  mkdirSync(path.join(dir, 'empty'));
  const at = (n) => [{ entry: n, path: path.join(dir, n) }];
  await assert.rejects(readPluginSources(at('nope.zip')), { message: 'No plugin at nope.zip' });
  await assert.rejects(readPluginSources(at('x.txt')), { message: '"x.txt" is not a plugin: a .zip, a phosphor-plugin.json or a folder' });
  await assert.rejects(readPluginSources(at('empty')), { message: 'empty has no plugin in it' });
});
