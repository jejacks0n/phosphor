// Which plugin format opens a file (plugins/formats.js): the formats that name its extension, in the Plugins dialog's
// order and then the script's; claims on Phosphor's own extensions, a refusal's words, and a claims that fails; what a
// format's notes are handed, and their failures.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { FORMATS_WAIT_MS, chooseFormat, fileBytes, formatNotes, formatsReady } from '@/plugins/formats.js';
import { FormatError, fail } from '@/lib/Terminal.js';
import { PALETTES } from '@/lib/ColorUtils.js';
import { allOf, registerScript, solverRef, unregisterScript } from '@/plugins/solvers.js';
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
