// The desktop app's render service (desktop/render.js): its command line, a request's check and the JSON-lines loop.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { MAX_CELLS, MAX_COLS, MAX_LINES, charRowsOf, gridFits } from '../../src/lib/Cells.js';
import { EXPORT_FORMATS } from '../../src/document/projectIO.js';
import { FORMATS, LIMITS, checkRequest, gridFits as copyFits, readRenderArgs, serveLines, within } from '../../desktop/render.js';

const good = { id: 1, file: '/a/b.pho', cols: 132, rows: 40, format: 'utf8ans', sauce: false };

test('the copies of the app\'s limits and still formats equal the originals', () => {
  assert.deepEqual(LIMITS, { MAX_COLS, MAX_LINES, MAX_CELLS });
  assert.deepEqual(FORMATS, EXPORT_FORMATS.filter((f) => f.group === 'still').map((f) => f.id));
  for (const [cols, rows] of [[300, 10000], [300, 3334], [301, 2], [80, 10001], [1, 1], [132, 40], [10, 99999]]) {
    assert.equal(copyFits(cols, rows), gridFits(cols, rows), `${cols}x${rows}`);
  }
  assert.equal(charRowsOf(5), 2);
});

test('the command line: no flag is no mode, --serve serves, --render reads one request', () => {
  assert.equal(readRenderArgs(['/x/Phosphor']), null);
  assert.deepEqual(readRenderArgs(['electron', 'desktop/main.js', '--serve']), { mode: 'serve' });
  assert.deepEqual(readRenderArgs(['/x/Phosphor', '--render', '/a/b.pho', '--cols', '132', '--format', 'utf8ans']), {
    mode: 'render', request: { id: 1, file: '/a/b.pho', cols: 132, rows: null, format: 'utf8ans', sauce: true }, out: null,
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
