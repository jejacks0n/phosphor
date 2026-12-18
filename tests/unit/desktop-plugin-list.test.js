// The desktop app's marketplace fetches (desktop/pluginList.js): the main process asks only for the one list (phosphor.work's,
// or next.phosphor.work's for an alpha) and raw GitHub files, follows no redirect, and stops reading a body past its cap.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { keptList, keptFile, listUrl, MOST_FILE_BYTES, allowedUrl, fetchText, fetchFile } from '../../desktop/pluginList.js';
import { MOST_SCRIPT_BYTES } from '../../src/plugins/manifest.js';

const LIST_URL = 'https://phosphor.work/plugins.json';
const NEXT_URL = 'https://next.phosphor.work/plugins.json';
const RAW = 'https://raw.githubusercontent.com/kim/phosphor-rain/0123456789abcdef0123456789abcdef01234567/phosphor-plugin.json';

// A body of `chunks` chunks of `size` bytes each, counting the chunks pulled and whether it was canceled.
function streamed(chunks, size) {
  const seen = { pulled: 0, canceled: false };
  const body = new ReadableStream({
    pull(controller) {
      if (seen.pulled === chunks) return controller.close();
      seen.pulled++;
      controller.enqueue(new Uint8Array(size).fill(97));
    },
    cancel() { seen.canceled = true; },
  }, { highWaterMark: 0 });
  return { body, seen };
}
const answering = (response) => {
  const calls = [];
  return { calls, fetch: async (url, options) => { calls.push({ url, options }); return response; } };
};

test('only the list and raw GitHub URLs are allowed', () => {
  assert.ok(allowedUrl(LIST_URL, LIST_URL));
  assert.ok(allowedUrl(RAW, LIST_URL));
  for (const url of [
    'https://phosphor.work/x', 'https://raw.githubusercontent.com.evil.test/x', 'http://raw.githubusercontent.com/x',
    'file:///etc/passwd', 'https://raw.githubusercontent.com/kim/rain/../../x', 'https://raw.githubusercontent.com/kim/%2e%2e/x',
    'https://raw.githubusercontent.com\\kim/x', 'https://user@raw.githubusercontent.com/x', 'https://phosphor.work/plugins.json?x',
    undefined, null, 42, { toString: () => LIST_URL },
  ]) assert.equal(allowedUrl(url, LIST_URL), false, String(url));
});

test('listUrl is next for an alpha version or site next, production for a release or a beta', () => {
  assert.equal(listUrl({ version: '1.2.3' }), LIST_URL);
  assert.equal(listUrl({ version: '1.2.3+build' }), LIST_URL);
  assert.equal(listUrl({ version: '1.2.3-beta' }), LIST_URL);
  assert.equal(listUrl({ version: '1.2.3-beta.2' }), LIST_URL);
  assert.equal(listUrl({ version: '1.2.3-alpha' }), NEXT_URL);
  assert.equal(listUrl({ version: '1.2.3-alpha.2' }), NEXT_URL);
  assert.equal(listUrl({ version: '1.2.3-beta', site: 'next' }), NEXT_URL);
  assert.equal(listUrl({ version: '1.2.3', site: 'next' }), NEXT_URL);
  assert.equal(listUrl({ version: '1.2.3', site: 'prod' }), LIST_URL);
});

test('exactly one list URL is allowed', () => {
  assert.equal(allowedUrl(NEXT_URL, LIST_URL), false);
  assert.equal(allowedUrl(LIST_URL, NEXT_URL), false);
  assert.ok(allowedUrl(NEXT_URL, NEXT_URL));
  assert.equal(allowedUrl(LIST_URL), false);
});

test('a disallowed URL is refused without a fetch', async () => {
  const { calls, fetch } = answering(new Response('{}'));
  await assert.rejects(fetchText('https://phosphor.work/x', { fetch, most: 100 }), /notAllowed/);
  assert.equal(calls.length, 0);
});

test('a fetch follows no redirect, has a timeout, and gives the text with a BOM dropped', async () => {
  const { calls, fetch } = answering(new Response('﻿{"a":1}'));
  assert.equal(await fetchText(LIST_URL, { fetch, most: 100, listUrl: LIST_URL }), '{"a":1}');
  assert.equal(calls[0].options.redirect, 'error');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
});

test('a 404 is refused', async () => {
  const { fetch } = answering(new Response('gone', { status: 404 }));
  await assert.rejects(fetchText(RAW, { fetch, most: 100 }), /status 404/);
});

test('a body one byte over the cap is refused, and reading stops there', async () => {
  const { body, seen } = streamed(100, 10);
  const { fetch } = answering(new Response(body));
  await assert.rejects(fetchText(RAW, { fetch, most: 49 }), /tooBig/);
  assert.ok(seen.canceled);
  assert.ok(seen.pulled < 100, `pulled ${seen.pulled}`);

  const exact = streamed(5, 10);
  assert.equal((await fetchText(RAW, { fetch: answering(new Response(exact.body)).fetch, most: 50 })).length, 50);
});

test('a file asked for is capped at a script\'s cap, whatever the page asks', async () => {
  assert.equal(MOST_FILE_BYTES, MOST_SCRIPT_BYTES);
  for (const most of [MOST_FILE_BYTES + 1, Infinity, NaN, '9999999', undefined, -1]) {
    const { body } = streamed(1, MOST_FILE_BYTES + 1);
    assert.deepEqual(await fetchFile(RAW, most, { fetch: answering(new Response(body)).fetch }), { failed: 'changed' }, String(most));
  }
  const { body } = streamed(1, 11);
  assert.deepEqual(await fetchFile(RAW, 10, { fetch: answering(new Response(body)).fetch }), { failed: 'changed' });
});

// IPC keeps only an Error's message, so a file comes to the page as { text } or { failed }: changed for a 404 or a body
// over its cap (the listing isn't what was listed), unreachable for anything else.
test('a file is given as { text }, or why it failed in a word the page can tell apart', async () => {
  assert.deepEqual(await fetchFile(RAW, 100, { fetch: answering(new Response('{"a":1}')).fetch }), { text: '{"a":1}' });
  assert.deepEqual(await fetchFile(RAW, 100, { fetch: answering(new Response('gone', { status: 404 })).fetch }), { failed: 'changed' });
  for (const fetch of [
    answering(new Response('down', { status: 500 })).fetch,
    answering(new Response('no', { status: 403 })).fetch,
    async () => { throw new TypeError('fetch failed'); },
    async () => { throw new DOMException('timed out', 'TimeoutError'); },
  ]) assert.deepEqual(await fetchFile(RAW, 100, { fetch }), { failed: 'unreachable' });
  assert.deepEqual(await fetchFile('https://phosphor.work/x', 100, { fetch: answering(new Response('')).fetch }), { failed: 'unreachable' });
});

test('render mode keeps the list: fetched each time, the kept one when it can\'t be', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kept-'));
  assert.deepEqual(await keptList(dir, async () => '["L1"]'), { text: '["L1"]', stale: false });
  assert.equal(readFileSync(path.join(dir, 'plugins.json'), 'utf8'), '["L1"]');
  const down = async () => { throw new Error('offline'); };
  assert.deepEqual(await keptList(dir, down), { text: '["L1"]', stale: true });
  await assert.rejects(keptList(mkdtempSync(path.join(tmpdir(), 'kept-')), down), { message: 'offline' });
});

test('render mode never keeps a reply that isn\'t JSON over a good list', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kept-'));
  await keptList(dir, async () => '{"a":1}');
  assert.deepEqual(await keptList(dir, async () => '<html>sign in</html>'), { text: '{"a":1}', stale: true });
  assert.equal(readFileSync(path.join(dir, 'plugins.json'), 'utf8'), '{"a":1}');
  const none = mkdtempSync(path.join(tmpdir(), 'kept-'));
  assert.deepEqual(await keptList(none, async () => '<html>'), { text: '<html>', stale: false });
  assert.equal(readdirSync(none).length, 0);
});

test('render mode keeps a listed file by its address, fetched once', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kept-'));
  let calls = 0, answer = { text: 'T' };
  const fetcher = async () => { calls++; return answer; };
  assert.deepEqual(await keptFile(dir, RAW, 100, fetcher), { text: 'T' });
  assert.deepEqual(await keptFile(dir, RAW, 100, fetcher), { text: 'T' });
  assert.equal(calls, 1);
  answer = { failed: 'changed' };
  assert.deepEqual(await keptFile(dir, RAW + '2', 100, fetcher), { failed: 'changed' });
  await keptFile(dir, RAW + '2', 100, fetcher);
  assert.equal(calls, 3);
});

test('two runs keeping the same file at once both get it whole', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kept-'));
  const T = 'x'.repeat(5000);
  const fetcher = async () => { await new Promise((r) => setTimeout(r, 5)); return { text: T }; };
  const both = await Promise.all([keptFile(dir, RAW, 100, fetcher), keptFile(dir, RAW, 100, fetcher)]);
  assert.deepEqual(both, [{ text: T }, { text: T }]);
  const files = readdirSync(dir);
  assert.equal(files.length, 1);
  assert.equal(readFileSync(path.join(dir, files[0]), 'utf8'), T);
});

test('a kept file or list that can\'t be written still gives what was fetched', async () => {
  const base = mkdtempSync(path.join(tmpdir(), 'kept-'));
  writeFileSync(path.join(base, 'file'), '');
  const dir = path.join(base, 'file', 'under'); // under a regular file: nothing can be written there
  assert.deepEqual(await keptList(dir, async () => '["fresh"]'), { text: '["fresh"]', stale: false });
  assert.deepEqual(await keptFile(dir, RAW, 100, async () => ({ text: 'T' })), { text: 'T' });
});
