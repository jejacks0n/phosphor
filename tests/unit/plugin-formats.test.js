// Which plugin format opens a file (plugins/formats.js): the formats that name its extension, in the Plugins dialog's
// order and then the script's; claims on Phosphor's own extensions, a refusal's words, and a claims that fails; what a
// format's notes are handed, and their failures.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { FORMATS_WAIT_MS, chooseFormat, fileBytes, formatLayout, formatNotes, formatsReady } from '@/plugins/formats.js';
import { FormatError, fail } from '@/lib/Terminal.js';
import { PALETTES } from '@/lib/ColorUtils.js';
import { allOf, registerScript, solverRef, unregisterScript } from '@/plugins/solvers.js';
import { HANG_KEY } from '@/plugins/hangMark.js';
import { closeToast, toastMessage } from '@/composables/useToast.js';

const READ = Object.freeze({ text: 'cp437', width: 0, starts: [0x7c], begin: null, code: (file, at) => at, end: null });
const format = (id, extensions, claims = null, read = READ) => ({ id, name: `Format ${id}`, extensions, claims, read, write: null, options: [] });

// The registry is the module's, so each test's plugins are dropped after it.
const registered = [];
const plugin = (id, ...formats) => {
  registerScript(id, `hash-${id}`, { formats });
  registered.push(id);
};
afterEach(() => {
  registered.splice(0).forEach(unregisterScript);
  closeToast();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// A plugin store as chooseFormat reads it: the plugins in the dialog's order, which are on, and the formats slice.
const store = (order, { off = false, disabled = [] } = {}) => ({
  off,
  problems: {},
  plugins: order.map((id) => ({ id, enabled: !disabled.includes(id) })),
  formats: Object.fromEntries(allOf('formats').map(([ref, pluginId, { name }, index]) => [ref, { pluginId, name, index }])),
});
const BYTES = Uint8Array.from([0x61, 0x7c, 0x31]);
const chosen = (pluginId, id) => ({ ref: solverRef(pluginId, id), pluginId, def: expect.objectContaining({ id }), hash: `hash-${pluginId}` });

describe('chooseFormat', () => {
  it("on Phosphor's own extension, the first claims that says yes wins, and with none it's null", () => {
    plugin('jane.art', format('no', ['asc'], () => false), format('yes', ['asc'], () => true), format('also', ['asc'], () => true));
    expect(chooseFormat(BYTES, 'boat.ASC', store(['jane.art']))).toEqual(chosen('jane.art', 'yes'));
    plugin('jane.none', format('no', ['ans'], () => false));
    expect(chooseFormat(BYTES, 'boat.ans', store(['jane.art', 'jane.none']))).toBe(null);
  });

  it('on another extension, a format without claims wins; one with only a writer is never asked', () => {
    let asked = false;
    plugin('jane.pip', format('writes', ['pip'], () => { asked = true; return true; }, null), format('picky', ['pip'], () => false), format('any', ['pip']));
    expect(chooseFormat(BYTES, 'boat.pip', store(['jane.pip']))).toEqual(chosen('jane.pip', 'any'));
    expect(asked).toBe(false);
    expect(chooseFormat(BYTES, 'boat.txt', store(['jane.pip']))).toBe(null);
  });

  it("goes by the Plugins dialog's order, not the order scripts loaded; off, the next plugin's format reads it", () => {
    plugin('jane.a', format('a', ['pip']));
    plugin('kim.b', format('b', ['pip']));
    expect(chooseFormat(BYTES, 'x.pip', store(['kim.b', 'jane.a']))).toEqual(chosen('kim.b', 'b'));
    expect(chooseFormat(BYTES, 'x.pip', store(['kim.b', 'jane.a'], { disabled: ['kim.b'] }))).toEqual(chosen('jane.a', 'a'));
  });

  it('offers none with plugins off', () => {
    plugin('jane.a', format('a', ['pip']), format('asc', ['asc'], () => true));
    expect(chooseFormat(BYTES, 'x.pip', store(['jane.a'], { off: true }))).toBe(null);
    expect(chooseFormat(BYTES, 'x.asc', store(['jane.a'], { off: true }))).toBe(null);
  });

  it("a claims' words refuse the file, and leave nothing on the plugin's row", () => {
    plugin('jane.a', format('mail', ['msg'], () => "That's a mail program's message."), format('later', ['msg'], () => true));
    const plugins = store(['jane.a']);
    expect(chooseFormat(BYTES, 'x.msg', plugins)).toEqual({ refused: "That's a mail program's message." });
    expect(plugins.problems).toEqual({});
  });

  it('claims gets a frozen copy of the file, its name, extension and language, with no this', () => {
    let seen, self = 'unset';
    plugin('jane.a', format('look', ['pip'], function (file) { seen = file; self = this; return true; }));
    chooseFormat(BYTES, 'Boat.PIP', store(['jane.a']));
    expect(Object.isFrozen(seen)).toBe(true);
    expect(seen).toEqual({ bytes: BYTES, name: 'Boat.PIP', extension: 'pip', language: 'en' });
    expect(seen.bytes).not.toBe(BYTES);
    expect(self).toBe(undefined);
  });

  it.each([
    ['throws', () => { throw new Error('no such pipe'); }, 'no such pipe'],
    ['answers a number', () => 1, 'The plugin\'s script has a problem at “claims”.'],
    ['answers no words', () => '', 'The plugin\'s script has a problem at “claims”.'],
    ['answers words with a control in them', () => 'bad\u0007', 'The plugin\'s script has a problem at “claims”.'],
    ['answers words over 300 characters', () => 'x'.repeat(301), 'The plugin\'s script has a problem at “claims”.'],
  ])('a claims that %s is skipped, the next format asked, and the failure kept on its row', (_, claims, message) => {
    plugin('jane.a', format('boom', ['pip'], claims));
    plugin('kim.b', format('next', ['pip']));
    const plugins = store(['jane.a', 'kim.b']);
    expect(chooseFormat(BYTES, 'x.pip', plugins)).toEqual(chosen('kim.b', 'next'));
    expect(plugins.problems).toEqual({ 'jane.a': `Format boom failed while checking x.pip: ${message}` });
    expect(toastMessage.value).toBe(plugins.problems['jane.a']);
  });
});

describe('formatNotes', () => {
  const DRAWING = { cols: 1, rows: 1, cells: [{ char: 'A', fg: PALETTES.cga[1], bg: PALETTES.cga[0] }], iceColors: true };
  const notesOf = (notes, colors = 'cga') => {
    const plugins = { problems: {} };
    const def = { id: 'n', name: 'Notes', write: { colors, notes } };
    return [formatNotes({ pluginId: 'jane.a', def }, DRAWING, plugins), plugins];
  };

  it.each(['cga', 'any'])('hands %s notes every row, cell and color frozen', (colors) => {
    let cells;
    notesOf((drawing) => { ({ cells } = drawing); return []; }, colors);
    const [cell] = cells[0];
    expect([cells, cells[0], cell].map(Object.isFrozen)).toEqual([true, true, true]);
    if (colors === 'any') expect([cell.fg, cell.bg].map(Object.isFrozen)).toEqual([true, true]);
  });

  it("a plugin's failure is kept on its row and shows no note, and Phosphor's own error is warned of, not hidden", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [failed, plugins] = notesOf(() => { throw new Error('no ink'); });
    expect([failed, plugins.problems['jane.a'], warn.mock.calls.length]).toEqual([[], "Notes couldn't say what its file holds: no ink", 0]);
    const [own, quiet] = notesOf(() => fail('Too big.'));
    expect([own, quiet.problems]).toEqual([[], {}]);
    expect(warn).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ userMessage: 'Too big.' }));
  });
});

describe('formatsReady', () => {
  // A plugin store whose first load never settles (a script's top-level await that never ends), and one that's done.
  const NEVER = new Promise(() => {});
  const hung = { ready: () => NEVER };
  const waited = (name, plugins) => {
    const state = { done: false };
    formatsReady(name, plugins).then(() => { state.done = true; });
    return state;
  };

  it("a file with one of Phosphor's reserved extensions never waits on the plugins", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const files = ['dot.png', 'a.JPG', 'art.pho', 'art.phosphor', 'shapes.svg', 'art.xb', 'art.bin'].map((name) => waited(name, hung));
    await vi.advanceTimersByTimeAsync(0);
    expect(files.map(({ done }) => done)).toEqual(files.map(() => true));
  });

  it('an art file waits at most FORMATS_WAIT_MS, and once the wait has given up the next is at once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const first = waited('boat.ans', hung);
    await vi.advanceTimersByTimeAsync(FORMATS_WAIT_MS - 1);
    expect(first.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(first.done).toBe(true);
    const next = waited('boat.pip', hung);
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(true);
  });

  it('a first load that ends sooner is all it waits for, and leaves no timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let finish;
    const loading = new Promise((resolve) => { finish = resolve; });
    const file = waited('boat.asc', { ready: () => loading });
    await vi.advanceTimersByTimeAsync(10);
    expect(file.done).toBe(false);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect([file.done, vi.getTimerCount()]).toEqual([true, 0]);
  });
});

describe('fileBytes', () => {
  // file is synchronous: an async one's promise is its failure at file, and its own rejection is not left unhandled.
  it('fails at file on an async file that throws, with no unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    onTestFinished(() => process.off('unhandledRejection', unhandled));
    const file = async () => { throw new Error('no ink'); };
    expect(() => fileBytes(file())).toThrow(expect.objectContaining({ field: 'file', constructor: FormatError }));
    await new Promise((resolve) => setImmediate(resolve)); // Node says a rejection is unhandled once the microtasks of its turn are done
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe('formatLayout', () => {
  // A drawn 2 × 1 grid with a base, a cells layer and a vector layer.
  const DRAWING = Object.freeze({
    cols: 2, rows: 1, cells: [], data: {}, iceColors: false, language: 'en',
    layers: [{ id: 'base', kind: 'base' }, { id: 'l1', kind: 'cells' }, { id: 'v1', kind: 'vector' }],
  });
  const INFO = Object.freeze({ size: { cols: 3, rows: 1 }, options: {}, language: 'en' });
  const ask = (answer, drawing = DRAWING, plugins = { problems: {} }) => {
    const def = { id: 'n', name: 'Layout', write: { colors: 'any', file() {}, layout: () => answer } };
    return formatLayout({ pluginId: 'jane.a', def }, drawing, INFO, plugins);
  };
  const good = () => ({ cols: 3, rows: 1, layers: { base: [0, -1, 1], l1: new Int32Array([1, 1, -1]) } });

  it('hands layout the drawing and info', () => {
    let args;
    const def = { id: 'n', name: 'Layout', write: { colors: 'any', file() {}, layout: (...given) => { args = given; return null; } } };
    formatLayout({ pluginId: 'jane.a', def }, DRAWING, INFO, { problems: {} });
    expect(args).toEqual([DRAWING, INFO]);
  });
  it.each([{ cols: 100, rows: 5000 }, { cols: 300, rows: 1666 }])('lets the largest grid through: %o', (size) => {
    expect(ask({ ...size, layers: {} })).toEqual({ ...size, layers: {} });
  });
  it('lets null pass', () => expect(ask(null)).toBe(null));
  it('answers a good one frozen, its maps as Int32Arrays by layer id', () => {
    const answer = ask(good());
    expect(answer).toEqual({ cols: 3, rows: 1, layers: { base: new Int32Array([0, -1, 1]), l1: new Int32Array([1, 1, -1]) } });
    expect(answer.layers.base).toBeInstanceOf(Int32Array);
    expect([answer, answer.layers].map(Object.isFrozen)).toEqual([true, true]);
  });
  it('lets a plugin\'s own failure be kept on its row', () => {
    const plugins = { problems: {} };
    const def = { id: 'n', name: 'Layout', write: { colors: 'any', file() {}, layout() { throw new Error('no ink'); } } };
    expect(() => formatLayout({ pluginId: 'jane.a', def }, DRAWING, INFO, plugins)).toThrow('no ink');
    expect(plugins.problems['jane.a']).toMatch(/no ink/);
  });
  it('reads the answer under the hang mark, and keeps a failing getter in it on the plugin\'s row', () => {
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
    onTestFinished(() => vi.unstubAllGlobals());
    const marks = [];
    const answer = { get cols() { marks.push(localStorage.getItem(HANG_KEY)); throw new Error('no ink'); }, rows: 1, layers: {} };
    const plugins = { problems: {} };
    expect(() => ask(answer, DRAWING, plugins)).toThrow('no ink');
    expect(marks).toEqual([expect.stringContaining('jane.a')]);
    expect(plugins.problems['jane.a']).toMatch(/no ink/);
    expect(localStorage.getItem(HANG_KEY)).toBe(null);
  });
  it('keeps a bad answer on the plugin\'s row too', () => {
    const plugins = { problems: {} };
    expect(() => ask('x', DRAWING, plugins)).toThrow(/“layout”/);
    expect(plugins.problems['jane.a']).toMatch(/layout/);
  });
  it.each([
    ['undefined', undefined], ['a string', 'x'], ['an array', []], ['a number', 3], ['no layers', { cols: 3, rows: 1 }], ['layers an array', { cols: 3, rows: 1, layers: [] }],
    ['cols not whole', { ...good(), cols: 2.5 }], ['rows not a number', { ...good(), rows: '1' }], ['cols zero', { ...good(), cols: 0 }],
    ['a grid wider than the most', { cols: 301, rows: 1, layers: {} }], ['a grid past the most lines', { cols: 100, rows: 5001, layers: {} }],
    ['a grid past the most cells', { cols: 300, rows: 1667, layers: {} }],
    ['a map too short', { ...good(), layers: { base: [0, 1] } }], ['a map too long', { ...good(), layers: { base: [0, 1, 0, 1] } }],
    ['a map not an array', { ...good(), layers: { base: { length: 3 } } }], ['a map a string', { ...good(), layers: { base: '012' } }],
    ['an index below -1', { ...good(), layers: { base: [0, -2, 1] } }], ['an index past the drawn cells', { ...good(), layers: { base: [0, 2, 1] } }],
    ['an index not whole', { ...good(), layers: { base: [0, 0.5, 1] } }], ['an index a string', { ...good(), layers: { base: [0, '1', 1] } }],
    ['a vector layer', { ...good(), layers: { v1: [0, 0, 0] } }], ['an id the drawing lacks', { ...good(), layers: { zz: [0, 0, 0] } }],
  ])('refuses %s at layout', (_, answer) => {
    const plugins = { problems: {} };
    let thrown;
    try { ask(answer, DRAWING, plugins); } catch (error) { thrown = error; }
    expect(thrown.userMessage).toBe(plugins.problems['jane.a']);
    expect(thrown.userMessage).toMatch(/“layout”/);
  });
  it('reads each map entry once', () => {
    let reads = 0;
    const map = new Proxy([0, -1, 1], { get: (target, key) => (key === '1' ? (reads++ ? 99 : -1) : target[key]) });
    expect(ask({ cols: 3, rows: 1, layers: { base: map } }).layers.base).toEqual(new Int32Array([0, -1, 1]));
    expect(reads).toBe(1);
  });

  // A scale box: { scale: { col, row, cols, rows } } in cells, rows in lines, rounded to grid pixels.
  const boxed = (scale, id = 'l1') => ({ cols: 3, rows: 1, layers: { [id]: { scale } } });
  it('answers a box rounded to grid pixels (a column, half a line), frozen, beside a map', () => {
    const answer = ask({ cols: 3, rows: 1, layers: { base: { scale: { col: -2.4, row: 0.3, cols: 5.6, rows: 1.2 } }, l1: [0, 1, -1] } });
    expect(answer.layers).toEqual({ base: { scale: { col: -2, row: 0.5, cols: 6, rows: 1 } }, l1: new Int32Array([0, 1, -1]) });
    expect([answer.layers.base, answer.layers.base.scale].map(Object.isFrozen)).toEqual([true, true]);
  });
  it('keeps a box\'s smooth, true or false, and leaves it out when it isn\'t there', () => {
    const scale = { col: 0, row: 0, cols: 1, rows: 1 };
    expect(ask({ cols: 3, rows: 1, layers: { l1: { scale, smooth: false }, base: { scale, smooth: true } } }).layers).toEqual({ l1: { scale, smooth: false }, base: { scale, smooth: true } });
    expect(ask(boxed(scale)).layers.l1).not.toHaveProperty('smooth');
  });
  it('takes a box on a vector layer (its shapes scaled there), but no map', () => {
    expect(ask(boxed({ col: 1, row: 0, cols: 2, rows: 1 }, 'v1')).layers.v1).toEqual({ scale: { col: 1, row: 0, cols: 2, rows: 1 } });
  });
  it('holds a box that rounds to nothing to one grid pixel', () => {
    expect(ask(boxed({ col: 0, row: 0, cols: 0.2, rows: 0.1 })).layers.l1.scale).toEqual({ col: 0, row: 0, cols: 1, rows: 0.5 });
  });
  it('lets a box far past the grid through, up to 500,000 columns or lines', () => {
    const scale = { col: -500_000, row: -500_000, cols: 500_000, rows: 500_000 };
    expect(ask(boxed(scale)).layers.l1.scale).toEqual(scale);
  });
  it('reads each of a box\'s numbers once', () => {
    let reads = 0;
    const scale = { col: 0, row: 0, get cols() { return reads++ ? 0 : 2; }, rows: 1 };
    expect(ask(boxed(scale)).layers.l1.scale.cols).toBe(2);
    expect(reads).toBe(1);
  });
  it.each([
    ['a box on an id the drawing lacks', boxed({ col: 0, row: 0, cols: 1, rows: 1 }, 'zz')],
    ['a box not an object', { ...good(), layers: { l1: { scale: [0, 0, 1, 1] } } }], ['a box beside another key', { ...good(), layers: { l1: { scale: { col: 0, row: 0, cols: 1, rows: 1 }, at: 1 } } }],
    ['a smooth that isn\'t true or false', { ...good(), layers: { l1: { scale: { col: 0, row: 0, cols: 1, rows: 1 }, smooth: 0 } } }], ['a smooth with no box', { ...good(), layers: { l1: { smooth: false } } }],
    ['an object with no box', { ...good(), layers: { l1: {} } }], ['a box missing a number', boxed({ col: 0, row: 0, cols: 1 })],
    ['a box with a string', boxed({ col: '0', row: 0, cols: 1, rows: 1 })], ['a box with NaN', boxed({ col: 0, row: NaN, cols: 1, rows: 1 })],
    ['a box with Infinity', boxed({ col: 0, row: 0, cols: Infinity, rows: 1 })], ['a box of no width', boxed({ col: 0, row: 0, cols: 0, rows: 1 })],
    ['a box of negative height', boxed({ col: 0, row: 0, cols: 1, rows: -1 })], ['a box one past the most wide', boxed({ col: 0, row: 0, cols: 500_001, rows: 1 })],
    ['a box one past the most to the left', boxed({ col: -500_001, row: 0, cols: 1, rows: 1 })],
  ])('refuses %s at layout', (_, answer) => {
    expect(() => ask(answer)).toThrow(/“layout”/);
  });
});
