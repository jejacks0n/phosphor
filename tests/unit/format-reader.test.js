// readArtFile asked to read through a format: its start bytes, its handler, and the answers it checks.
import { describe, expect, it } from 'vitest';
import { readArtFile } from '@/lib/ArtFile.js';
import { FormatError } from '@/lib/Terminal.js';
import { PALETTES } from '@/lib/ColorUtils.js';

const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const cga = (i) => PALETTES.cga[i].hex.toLowerCase();
const PIPE = (over = {}) => ({
  read: {
    text: 'cp437', width: 80, starts: [0x7c],
    code(file, at) {
      if (file.chars[at + 1] === '1') file.terminal.sgr(31);
      return at + 1;
    },
    ...over,
  },
});
const read = (text, over, name = 'x.pip') => readArtFile(cp(text), name, undefined, PIPE(over));

describe('a format reads through the terminal', () => {
  it('turns |1 into red', () => {
    const art = read('a|1b');
    expect([art.cells[0].fg, art.cells[1].fg]).toEqual([cga(7), cga(1)]);
    expect([art.cells[0].char, art.cells[1].char]).toEqual(['a', 'b']);
  });

  it.each([1.5, 99, '2', undefined, -2])('a code answering %j is a FormatError at code', (answer) => {
    expect(() => read('a|1b', { code: () => answer })).toThrow(expect.objectContaining({ field: 'code', constructor: FormatError }));
  });

  it.each([{ note: 5 }, { other: 1 }, { iceColors: 1 }, { note: 'a\nb' }, { note: 'x'.repeat(301) }, null, 3])('an end answering %j throws', (answer) => {
    expect(() => read('a|1b', { end: () => answer })).toThrow(FormatError);
  });

  it('an end may answer nothing, a note, or iceColors', () => {
    expect(read('ab', { end: () => undefined }).note).toBe('');
    const art = read('ab', { end: () => ({ iceColors: false, note: 'Hello.' }) });
    expect([art.note, art.iceColors]).toEqual(['Hello.', false]);
  });

  it('an end may answer waits at level 4; below it, or with no level, waits is a key it does not know', () => {
    const waits = (answer, level) => readArtFile(cp('ab'), 'x.pip', undefined, { ...PIPE({ end: () => ({ waits: answer }) }), level });
    expect(waits(true, 4).animates).toBe(false); // it waits, but nothing was written over
    expect(waits(false, 4).note).toBe('');
    for (const level of [3, undefined]) expect(() => waits(true, level), String(level)).toThrow(expect.objectContaining({ field: 'end', constructor: FormatError }));
    expect(() => waits(1, 4)).toThrow(expect.objectContaining({ field: 'end' }));
  });

  it('end is told where reading stopped', () => {
    const stops = [];
    read('ab\x1acd', { end: (file, at) => { stops.push(at); } });
    read('ab', { end: (file, at) => { stops.push(at); } });
    read('ab|', { code: () => -1, end: (file, at) => { stops.push(at); } });
    expect(stops).toEqual([2, 2, 2]);
  });

  it('file is frozen and its bytes are a copy', () => {
    let seen;
    const input = cp('ab');
    // A start byte written into file.bytes would be acted on if bytes were the caller's own.
    const art = readArtFile(input, 'x.pip', undefined, PIPE({ begin: (file) => { seen = file; file.bytes[1] = 0x7c; } }));
    expect([Object.isFrozen(seen), Object.isFrozen(seen.chars), Object.isFrozen(seen.terminal)]).toEqual([true, true, true]);
    expect(art.cells.slice(0, 2).map((c) => c.char)).toEqual(['a', 'b']);
    expect(Array.from(input)).toEqual([0x61, 0x62]);
    expect(seen.name).toBe('x.pip');
    expect(seen.own).toEqual({});

    // measure, asked along an @-code's line (a @CENTER@ measures the rest of it), does nothing: a plain function, its
    // frozen file the same characters with no terminal and an own of its own
    const measured = [];
    const measure = function (file, at) { measured.push([this, file, at]); return { last: at + 1, moves: false, keeps: false }; };
    readArtFile(cp('@CENTER@a|1b'), 'x.pip', undefined, PIPE({ begin: (file) => { seen = file; }, measure }));
    const [[self, file, at]] = measured;
    expect([self, at, Object.isFrozen(file), file.terminal, file.own === seen.own, file.own, file.name]).toEqual([undefined, 9, true, null, false, {}, 'x.pip']);
    expect([...file.bytes]).toEqual([...seen.bytes]);
    expect(file.chars).toEqual(seen.chars);
  });

  it('a code answering before where it was called is a FormatError at code', () => {
    expect(() => read('ab|c', { code: (file, at) => at - 1 })).toThrow(expect.objectContaining({ field: 'code' }));
  });

  it('text utf8 reads é as one character, at indexing chars', () => {
    const ats = [];
    const art = readArtFile(new TextEncoder().encode('é|1b'), 'x.pip', undefined, PIPE({ text: 'utf8', code: (file, at) => { ats.push([at, file.chars[at]]); return at; } }));
    expect(ats).toEqual([[1, '|']]);
    expect(art.cells[0].char).toBe('é');
  });

  it("under 'either', starts are bytes when the file was read as CP437 and characters when it was read as UTF-8", () => {
    const ats = [];
    const over = { text: 'either', starts: [1], code: (file, at) => { ats.push(at); return at; } };
    const cp437 = readArtFile(cp('a\x01b'), 'x.pip', undefined, PIPE(over)); // no UTF-8 sequence: CP437, byte 1 a ☺
    const utf8 = readArtFile(new TextEncoder().encode('é\x01b'), 'x.pip', undefined, PIPE(over));
    expect(ats).toEqual([1, 1]);
    expect([cp437.text, utf8.text]).toEqual([false, true]);
  });

  it('width 0 with no SAUCE reads to the widest line', () => {
    const art = read('abc\r\nd', { width: 0 });
    expect([art.cols, art.rows]).toEqual([3, 2]);
  });

  it('a Ctrl-A coded .asc with no plugin to read it is plain text: its ^A a ☺, and no note', () => {
    const art = readArtFile(cp('\x01rred'), 'a.asc');
    expect([art.cells.map((c) => c.char).join(''), art.note]).toEqual(['☺rred', '']);
  });

  it('a null format reads as Phosphor always has', () => {
    expect(readArtFile(cp('a|1b'), 'x.asc', undefined, null).cells.map((c) => c.char).join('')).toBe('a|1b');
  });
});
