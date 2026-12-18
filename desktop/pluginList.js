// The marketplace's fetches for the page (docs/plugins.md): phosphor.work's (or next.phosphor.work's) plugin list and a listed plugin's files on
// raw GitHub, nothing else, following no redirect, and a body read no further than its cap. The page checks the hashes.
// The packaged app carries only desktop/, so the cap is its own copy of MOST_SCRIPT_BYTES (src/plugins/manifest.js).
export const MOST_LIST_BYTES = 4 * 1024 * 1024;
export const MOST_FILE_BYTES = 1048576;
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const RAW = 'https://raw.githubusercontent.com';
const TIMEOUT_MS = 15_000;

// The one list this app reads: next's for an alpha version (1.2.3-alpha, 1.2.3-alpha.2), whose web side is next, or site
// 'next' (PHOSPHOR_SITE); else production's, which a release or a beta publishes from its own commit.
export function listUrl({ version, site }) {
  return site === 'next' || /-alpha(?:\.|$)/.test(String(version)) ? 'https://next.phosphor.work/plugins.json' : 'https://phosphor.work/plugins.json';
}

// The list (exactly `listUrl`), or a raw GitHub URL already in its plain form (no dot segments, escapes of them, backslashes or user).
export function allowedUrl(url, listUrl) {
  if (typeof url !== 'string') return false;
  if (url === listUrl) return true;
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.href === url && parsed.origin === RAW && !parsed.username && !parsed.password && !url.split(/[/?#]/).includes('..');
}

// A body of at most `most` bytes as text (a BOM dropped, as Response.text() does), or an Error: notAllowed, status N
// (with its status), tooBig.
export async function fetchText(url, { fetch, most, listUrl }) {
  if (!allowedUrl(url, listUrl)) throw new Error('notAllowed');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw Object.assign(new Error(`status ${response.status}`), { status: response.status });
  return cappedText(response, most);
}

// A response's body as text, read no further than `most` bytes: past it, Error('tooBig'). Lospec's palettes (lospec.js)
// are read this way too.
export async function cappedText(response, most) {
  if (!response.body) return '';
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > most) {
      reader.cancel().catch(() => {});
      throw new Error('tooBig');
    }
    text += decoder.decode(value, { stream: true });
  }
}

// A file the page asks for, at most `most` bytes and never more than a script's cap, whatever it sends. IPC keeps only
// an Error's message, so it's { text }, or { failed }: changed for a 404 or a body over the cap (the listing isn't what
// was listed), unreachable for anything else.
export async function fetchFile(url, most, { fetch }) {
  try {
    return { text: await fetchText(url, {
      fetch, most: typeof most === 'number' && most >= 0 ? Math.min(most, MOST_FILE_BYTES) : MOST_FILE_BYTES,
    }) };
  } catch (error) {
    return { failed: error.status === 404 || error.message === 'tooBig' ? 'changed' : 'unreachable' };
  }
}

// The render service's keeping (desktop/render.js): Marketplace fetches on disk in `dir`, so a run with no network, or a
// second one, doesn't ask again. Each write goes to a name of its own, then is renamed into place.
let writes = 0;
// Keeping is only a cache: a write that fails (a full or read-only folder) never fails the fetch it was keeping.
async function keep(dir, name, text) {
  try {
    await mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `${name}.${process.pid}.${writes++}.tmp`);
    await writeFile(tmp, text);
    await rename(tmp, path.join(dir, name));
  } catch { /* not kept */ }
}

// The list, fetched each time and kept; when it can't be fetched, the kept one (stale), or the fetch's own error. A reply
// that isn't JSON (a captive portal's page) isn't kept over a good one: with one kept it's the stale answer, with none
// it's handed back as fetched, for the page to say what's wrong.
export async function keptList(dir, fetchList) {
  let text, error;
  try {
    text = await fetchList();
    JSON.parse(text);
  } catch (caught) {
    error = caught;
  }
  if (!error) {
    await keep(dir, 'plugins.json', text);
    return { text, stale: false };
  }
  try { return { text: await readFile(path.join(dir, 'plugins.json'), 'utf8'), stale: true }; } catch { /* none kept */ }
  if (typeof text === 'string') return { text, stale: false };
  throw error;
}

// A listed file, kept by its address (which carries the commit): fetched once, never when kept. A { failed } isn't kept.
export async function keptFile(dir, url, most, fetchFileFn) {
  const name = createHash('sha256').update(url).digest('hex') + '.txt';
  try { return { text: await readFile(path.join(dir, name), 'utf8') }; } catch { /* not kept yet */ }
  const got = await fetchFileFn(url, most);
  if (typeof got.text === 'string') await keep(dir, name, got.text);
  return got;
}
