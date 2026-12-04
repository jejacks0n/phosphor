// Which plugin format opens a file (plugins/formats.js): the formats that name its extension, in the Plugins dialog's
// order and then the script's; claims on Phosphor's own extensions, a refusal's words, and a claims that fails; what a
// format's notes are handed, and their failures; a code a person types, asked of the format that measures it; and an
// export whose code fails.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FORMATS_WAIT_MS, chooseFormat, formatNotes, formatsReady, typedCodeOk, writeArt } from '@/plugins/formats.js';
import { readScript } from '@/plugins/script.js';
import { AnsiFile } from '@/lib/AnsiFile.js';
import { goodCodeText } from '@/lib/codeCheck.js';
import { buildCell } from '@/lib/Cells.js';
import { fail } from '@/lib/Terminal.js';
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

describe('typedCodeOk', () => {
  const synchronet = async (path, level) => readScript({ default: (await import(path)).default }, level);
  const on = async (path = '../../plugins/synchronet/synchronet.js', level = 4) => {
    plugin('phosphor.synchronet', ...(await synchronet(path, level)).formats);
    return store(['phosphor.synchronet']);
  };

  it("asks the Synchronet plugin's measure: a code it keeps is ok, one it doesn't isn't kept", async () => {
    const plugins = await on();
    expect(['^AP', '^A,^A`', '^A"tide.msg^A,', '^A1', '^AR^A,'].map((text) => typedCodeOk(text, plugins))).toEqual(['ok', 'ok', 'ok', 'notKept', 'notKept']);
    expect(plugins.problems).toEqual({});
  });

  // A typed code is good when it has the shape a drawing keeps and the format keeps every code in it: together, they
  // take every text the round trip through Ctrl-A's writer and reader took, and refuse every one it refused.
  it('with goodCodeText, takes what the round trip through Ctrl-A took and refuses what it refused', async () => {
    const plugins = await on();
    const typed = (text) => goodCodeText(text) && typedCodeOk(text, plugins) === 'ok';
    const took = ['^A,', '^AP', '^Ap', '^A^D', '^A~', '^A`', '^A"tide.msg', '^A,^A,^A,', '^A"a b.msg^A,'];
    const refused = ['', 'hello', '^AR', '^A0', '^AL', '^A<', '^A[', "^A'", '^A`^A,', '^A^Z', '^AZ', '^A', '^A,x', '^AA', '^Az', 'x^A,', '^A,'.repeat(100), 7, null];
    expect([took.filter(typed), refused.filter(typed)]).toEqual([took, []]);
  });

  // A record's @-codes are Phosphor's, which lays them out: only its Ctrl-A codes are asked of a format.
  it('an @-code needs no format; beside a Ctrl-A code, only that one is asked', async () => {
    expect(['@FileNoun@', '@FileNoun@^AP'].map((text) => typedCodeOk(text, store([])))).toEqual(['ok', 'noFormat']);
    const plugins = await on();
    expect(['^AP@FileNoun@', '@BBS@^A1'].map((text) => typedCodeOk(text, plugins))).toEqual(['ok', 'notKept']);
  });

  it('with Synchronet off, not installed, or 1.0 (level 3, which has no measure), no format measures a code', async () => {
    expect(typedCodeOk('^AP', store([]))).toBe('noFormat');
    const plugins = await on();
    expect(typedCodeOk('^AP', store(['phosphor.synchronet'], { disabled: ['phosphor.synchronet'] }))).toBe('noFormat');
    expect(typedCodeOk('^AP', store(['phosphor.synchronet'], { off: true }))).toBe('noFormat');
    expect(typedCodeOk('^AP', plugins)).toBe('ok');
    expect(typedCodeOk('^AP', await on('../fixtures/plugins/synchronet-1.0/synchronet.js', 3))).toBe('noFormat');
  });

  it.each([
    ['throws', () => { throw new Error('no ruler'); }, 'no ruler'],
    ['answers {}', () => ({}), 'The plugin\'s script has a problem at “measure”.'],
    ['answers a last before the code', () => ({ last: -1, moves: false, keeps: true }), 'The plugin\'s script has a problem at “measure”.'],
  ])('a measure that %s is the plugin\'s failure, kept on its row, and no format measures the code', (_, measure, message) => {
    plugin('jane.a', format('codes', ['pip'], null, { ...READ, starts: [1], measure }));
    const plugins = store(['jane.a']);
    expect(typedCodeOk('^AP', plugins)).toBe('noFormat');
    expect(plugins.problems).toEqual({ 'jane.a': `Format codes failed while checking ^AP: ${message}` });
  });

  it("Phosphor's own error in a measure is its own, not the plugin's failure or a code no format measures", () => {
    plugin('jane.a', format('codes', ['pip'], null, { ...READ, starts: [1], measure: () => fail('Too big.') }));
    const plugins = store(['jane.a']);
    expect(() => typedCodeOk('^AP', plugins)).toThrow(expect.objectContaining({ userMessage: 'Too big.' }));
    expect(plugins.problems).toEqual({});
  });

  it('a text longer than a record can hold is refused before any format is asked', async () => {
    const plugins = await on();
    expect(typedCodeOk('^A,'.repeat(200_000), plugins)).toBe('notKept');
  });

  it('measure gets a frozen file of the code\'s bytes, a character after them, and no terminal, with no this', () => {
    const seen = [];
    plugin('jane.a', format('codes', ['pip'], null, { ...READ, starts: [1], measure(file, at) { seen.push([this, file, at]); return { last: at + 1, moves: false, keeps: true }; } }));
    expect(typedCodeOk('^AP^A,', store(['jane.a']))).toBe('ok');
    const [[self, file, at], [, again, next]] = seen;
    expect([self, at, next, again]).toEqual([undefined, 0, 2, file]);
    expect(Object.isFrozen(file)).toBe(true);
    expect({ ...file, bytes: [...file.bytes] }).toEqual({ bytes: [1, 0x50, 1, 0x2c, 0x78], chars: ['☺', 'P', '☺', ',', 'x'], name: '', sauce: null, language: 'en', own: {}, terminal: null });
  });
});

describe('writeArt', () => {
  const CELLS = [buildCell(PALETTES.cga[0], PALETTES.cga[7], 'a', 'ansi')];
  const exported = (code) => {
    const def = readScript({ default: { formats: [{ id: 'codes', name: 'Codes', extensions: ['pip'], write: { colors: 'cga', text: 'cp437', color() {}, lineEnd() {}, code } }] } }, 4).formats[0];
    const plugins = { problems: {} };
    const write = () => writeArt({ pluginId: 'jane.a', def }, 'menu.pip', {}, (writer) => new AnsiFile(1, 1, CELLS).toBlob({ format: writer, codes: { '0,0': { text: '^AP' } } }), plugins);
    return [write, plugins];
  };

  it.each([
    ['throws', () => { throw new Error('no ink'); }, 'no ink'],
    ['answers {}', () => ({}), 'The plugin\'s script has a problem at “code”.'],
    ['answers no bytes', () => ({ bytes: [], first: false }), 'The plugin\'s script has a problem at “code”.'],
    ['answers a byte past 255', () => ({ bytes: [256], first: false }), 'The plugin\'s script has a problem at “code”.'],
    ['answers first as a word', () => ({ bytes: [1], first: 'yes' }), 'The plugin\'s script has a problem at “code”.'],
    ['answers 99', () => 99, 'The plugin\'s script has a problem at “code”.'],
    ['answers a field more', () => ({ bytes: [1], first: false, more: true }), 'The plugin\'s script has a problem at “code”.'],
    ['answers 4,097 bytes', () => ({ bytes: Array(4097).fill(1), first: false }), 'The plugin\'s script has a problem at “code”.'],
  ])('a code that %s fails the export, nothing written, the failure kept on its row', (_, code, message) => {
    const [write, plugins] = exported(code);
    let thrown = null;
    try { write(); } catch (error) { thrown = error; }
    expect(thrown?.userMessage).toBe(`Codes couldn't export: ${message}`);
    expect(plugins.problems).toEqual({ 'jane.a': `Codes couldn't export: ${message}` });
  });
});
