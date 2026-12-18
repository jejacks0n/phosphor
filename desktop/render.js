// The desktop app's render service: Phosphor run with --serve or --render draws a .pho without a window. This is the
// part that needs no Electron: the command line read, a request checked, and the loop that answers one JSON object per
// line. docs/desktop.md has the protocol. This file imports nothing from src/: the package ships desktop/ and
// dist-desktop/ only, so what it shares with the app is copied here, and tests/unit/desktop-render.test.js holds each
// copy equal to its original.
import { createInterface } from 'node:readline';
import path from 'node:path';

// src/lib/Cells.js: the largest grid (MAX_COLS wide, MAX_LINES lines of two pixel rows, MAX_CELLS in all) and gridFits.
export const LIMITS = { MAX_COLS: 300, MAX_LINES: 5000, MAX_CELLS: 500_000 };
const charRowsOf = (rows) => Math.floor(rows / 2);
export const gridFits = (cols, rows) => cols <= LIMITS.MAX_COLS && rows <= 2 * LIMITS.MAX_LINES && cols * charRowsOf(rows) <= LIMITS.MAX_CELLS;
// src/document/projectIO.js: the ids of EXPORT_FORMATS whose group is 'still'.
export const FORMATS = ['ans', 'utf8ans', 'txt', 'xb', 'bin', 'png'];

// src/plugins/manifest.js: a plugin's id (ID, MOST_ID) and goodPluginId.
const ID = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const MOST_ID = 64;
export const goodPluginId = (value) => typeof value === 'string' && value.length <= MOST_ID && ID.test(value);
// A plugin format's ref, plugin:<plugin id>/<format id>; the format id rule is src/plugins/script.js's ID.
const FORMAT_ID = /^(?=.{1,40}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
export const FORMAT_REF = {
  test: (value) => {
    if (typeof value !== 'string' || !value.startsWith('plugin:')) return false;
    const [plugin, format, ...rest] = value.slice(7).split('/');
    return !rest.length && goodPluginId(plugin) && FORMAT_ID.test(format ?? '');
  },
};

const KEYS = ['id', 'file', 'cols', 'rows', 'format', 'sauce'];
const whole = (n, most) => Number.isInteger(n) && n >= 1 && n <= most;

// A request from outside, checked: { request } with rows null and sauce true when absent, or { error } naming the field.
export function checkRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'The request is not an object' };
  const extra = Object.keys(value).find((key) => !KEYS.includes(key));
  if (extra) return { error: `Unknown field: ${extra}` };
  const { id, file, cols, rows = null, format, sauce = true } = value;
  if (!(typeof id === 'string' || Number.isFinite(id))) return { error: 'id must be a string or a number' };
  if (typeof file !== 'string' || !path.isAbsolute(file)) return { error: 'file must be an absolute path' };
  if (!whole(cols, LIMITS.MAX_COLS)) return { error: `cols must be a whole number from 1 to ${LIMITS.MAX_COLS}` };
  if (rows !== null && !(whole(rows, LIMITS.MAX_LINES) && gridFits(cols, rows * 2))) return { error: `rows must be a whole number from 1 to ${LIMITS.MAX_LINES} that fits beside cols` };
  if (!FORMATS.includes(format) && !FORMAT_REF.test(format)) return { error: `format must be one of ${FORMATS.join(', ')}, or a plugin format's ref (plugin:<id>/<format>)` };
  if (typeof sauce !== 'boolean') return { error: 'sauce must be true or false' };
  return { request: { id, file, cols, rows, format, sauce } };
}

// The command line: null when neither flag is there, { mode: 'serve', plugins }, or { mode: 'render', request, out,
// plugins } (or { mode, error }) for --render <file> --cols N [--rows N] --format F [--out <file>]. Flags can be anywhere:
// after the binary packaged, after desktop/main.js unpackaged.
// --plugins <list>, comma-separated and repeatable: each entry a { entry, path } (a path, made absolute) or { entry, id }.
function readPlugins(argv) {
  const plugins = [];
  for (let i = argv.indexOf('--plugins'); i >= 0; i = argv.indexOf('--plugins', i + 1)) {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: '--plugins needs a value' };
    for (const entry of value.split(',')) {
      if (!entry) return { error: '--plugins has an empty entry' };
      if (/[\\/]/.test(entry) || /\.(zip|json)$/i.test(entry)) plugins.push({ entry, path: path.resolve(entry) });
      else if (goodPluginId(entry)) plugins.push({ entry, id: entry });
      else return { error: `--plugins: "${entry}" is neither a path nor a plugin id` };
    }
  }
  return { plugins };
}

export function readRenderArgs(argv) {
  const serve = argv.includes('--serve');
  const at = argv.indexOf('--render');
  if (!serve && at < 0) return null;
  const read = readPlugins(argv);
  const mode = serve ? 'serve' : 'render';
  if (read.error) return { mode, error: read.error };
  const { plugins } = read;
  if (serve) return { mode, plugins };
  const after = (flag) => { const i = argv.indexOf(flag); return i < 0 ? undefined : argv[i + 1]; };
  const bare = ['--cols', '--rows', '--format', '--out'].find((flag) => argv.includes(flag) && (after(flag) ?? '--').startsWith('--'));
  if (bare) return { mode: 'render', error: `${bare} needs a value` };
  const number = (text) => (text === undefined ? undefined : Number(text));
  const file = argv[at + 1];
  const checked = checkRequest({
    id: 1,
    file: typeof file === 'string' && !file.startsWith('--') ? path.resolve(file) : undefined,
    cols: number(after('--cols')),
    rows: number(after('--rows')),
    format: after('--format'),
  });
  return checked.error ? { mode: 'render', error: checked.error } : { mode: 'render', request: checked.request, out: after('--out') ?? null, plugins };
}

// How long a render, or the page's start, may take.
export const LIMIT_MS = 30_000;
// `promise`, or a rejection with `words` (and `late` set) once `ms` have gone by.
export function within(promise, ms, words) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(words), { late: true })), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// The loop: a ready line once `ready` resolves, then each line of `input` answered, one at a time, in order. `render`
// takes a checked request and gives { cols, rows, bytes }; one that takes past limitMs is answered as an error, and
// `afterTimeout` (the caller's cleanup of the render left running) finishes before the next request starts.
// Resolves when input ends and the last answer is written. `write` takes one line, without its newline.
// `ready` resolves to extra fields for the ready line (plugins, formats); `render` may give `missing`, ids kept in the answer only when there are some.
export async function serveLines({ input, write, ready, render, version, limitMs = LIMIT_MS, afterTimeout = async () => {} }) {
  const send = (object) => write(JSON.stringify(object));
  const answer = async (line) => {
    let value;
    try { value = JSON.parse(line); } catch { return send({ id: null, ok: false, error: 'The line is not JSON' }); }
    const checked = checkRequest(value);
    const id = value && typeof value === 'object' && (typeof value.id === 'string' || Number.isFinite(value.id)) ? value.id : null;
    if (checked.error) return send({ id, ok: false, error: checked.error });
    let timedOut = false;
    try {
      const drawn = await within(render(checked.request), limitMs, `The render took more than ${limitMs / 1000} seconds`);
      send({ id, ok: true, cols: drawn.cols, rows: drawn.rows, data: Buffer.from(drawn.bytes).toString('base64'), ...(drawn.missing?.length ? { missing: drawn.missing } : {}) });
    } catch (error) {
      timedOut = !!error?.late;
      send({ id, ok: false, error: error?.userMessage ?? error?.message ?? String(error) });
    }
    if (timedOut) await afterTimeout();
  };
  let chain = ready.then((extra) => send({ ready: true, ...(version === undefined ? {} : { version }), ...extra }));
  for await (const line of createInterface({ input })) if (line.trim()) chain = chain.then(() => answer(line));
  await chain;
}
