import { describe, expect, it } from 'vitest';
import { readArtFile } from '@/lib/ArtFile.js';
import { FormatError, Terminal, isAppError } from '@/lib/Terminal.js';
import { CP437 } from '@/lib/Cp437.js';

const ESC = '\x1b';
const WIDTH = 80;
const bytes = (text) => new TextEncoder().encode(text);
const fromCodes = (text) => readArtFile(bytes(text), 'a.ans');
const fromFace = (run) => {
  const terminal = new Terminal({ width: WIDTH });
  run(terminal.face(), terminal);
  return terminal.finish();
};
const withFace = (run) => run(new Terminal({ width: WIDTH }).face());
const write = (face, text) => { for (const char of text) face.put(char); };
const same = (a, b) => {
  expect(a.cols).toBe(b.cols);
  expect(a.rows).toBe(b.rows);
  expect(a.cells).toEqual(b.cells);
};

describe('the face mirrors the escape codes', () => {
  it('right(3) is ESC[3C', () => {
    same(fromFace((f) => { write(f, 'ab'); f.right(3); write(f, 'X'); }), fromCodes(`ab${ESC}[3CX`));
  });

  it('right(3) at a pending wrap moves to the next line first', () => {
    const full = 'a'.repeat(WIDTH);
    same(fromFace((f) => { write(f, full); f.right(3); write(f, 'X'); }), fromCodes(`${full}${ESC}[3CX`));
  });

  it.each([[0, 'K'], [1, '1K'], [2, '2K']])('clearLine(%i) is ESC[%s', (mode, code) => {
    same(fromFace((f) => { write(f, 'abcde'); f.left(3); f.clearLine(mode); }), fromCodes(`abcde${ESC}[3D${ESC}[${code}`));
  });

  it('clearScreen() is ESC[2J', () => {
    same(fromFace((f) => { write(f, 'abc'); f.newline(); write(f, 'de'); f.clearScreen(); write(f, 'x'); }), fromCodes(`abc\nde${ESC}[2Jx`));
  });

  it('sgr(1, 31) is ESC[1;31m', () => {
    same(fromFace((f) => { f.sgr(1, 31); write(f, 'A'); }), fromCodes(`${ESC}[1;31mA`));
  });

  it('wrapping is true after the last column is written and false after carriageReturn()', () => {
    fromFace((f) => {
      expect(f.wrapping).toBe(false);
      write(f, 'a'.repeat(WIDTH));
      expect(f.wrapping).toBe(true);
      f.carriageReturn();
      expect(f.wrapping).toBe(false);
    });
  });
});

describe('colors() is a public view, and setColors puts everything back', () => {
  it('names bold, blink and inverse, and each color by its basic number (0 to 7) or null', () => {
    withFace((f) => {
      expect(f.colors()).toEqual({ bold: false, blink: false, inverse: false, fg: 7, bg: 0 });
      f.sgr(1, 5, 7, 31, 44);
      expect(f.colors()).toEqual({ bold: true, blink: true, inverse: true, fg: 1, bg: 4 });
      f.sgr(0, 39, 49);
      expect(f.colors()).toEqual({ bold: false, blink: false, inverse: false, fg: 7, bg: 0 });
      for (const codes of [[91, 101], [38, 5, 9, 48, 5, 12], [38, 2, 1, 2, 3, 48, 2, 4, 5, 6]]) {
        f.sgr(0, ...codes);
        expect(f.colors(), String(codes)).toEqual({ bold: false, blink: false, inverse: false, fg: null, bg: null });
      }
    });
  });

  it('holds nothing of the terminal\'s own: its keys are the five, frozen, and its colors plain numbers or null', () => {
    withFace((f) => {
      f.sgr(38, 2, 1, 2, 3, 44);
      const snapshot = f.colors();
      expect(Object.keys(snapshot).sort()).toEqual(['bg', 'blink', 'bold', 'fg', 'inverse']);
      expect(Object.isFrozen(snapshot)).toBe(true);
      expect([snapshot.fg, snapshot.bg]).toEqual([null, 4]);
    });
  });

  it('setColors brings back exactly what colors() saw, true colors and all', () => {
    const set = `${ESC}[38;2;10;20;30;101;1;5;7m`;
    same(fromFace((f) => {
      f.sgr(38, 2, 10, 20, 30, 101, 1, 5, 7);
      write(f, 'A');
      const kept = f.colors();
      f.sgr(0, 32);
      write(f, 'B');
      f.setColors(kept);
      write(f, 'C');
    }), fromCodes(`${set}A${ESC}[0;32mB${set}C`));
  });
});

describe('the face refuses what it can not mean', () => {
  it('setColors takes only a snapshot colors() gave', () => {
    withFace((f) => {
      expect(() => f.setColors({})).toThrow(FormatError);
      expect(() => f.setColors({ ...f.colors() })).toThrow(FormatError); // a copy isn't one
      expect(() => f.setColors(f.colors())).not.toThrow();
      expect(Object.isFrozen(f.colors())).toBe(true);
    });
  });

  it.each([0, 1.5, -1, '2', NaN])('right(%s) throws', (n) => {
    withFace((f) => expect(() => f.right(n)).toThrow(FormatError));
  });

  it.each(['', 'ab', 'a\x1b', '\x85', '\x7f', 'e\u0301x', 5])('put(%j) is refused: not one grapheme without a control code', (char) => {
    withFace((f) => expect(() => f.put(char)).toThrow(FormatError));
  });

  it('put takes one grapheme of several code points', () => {
    withFace((f) => { f.put('e\u0301'); expect(f.col).toBe(1); });
  });

  it("a CP437 terminal's put refuses a character wider than a cell, and takes every CP437 glyph; UTF-8's takes it at two", () => {
    const cp437 = new Terminal({ width: WIDTH, cp437: true }).face();
    for (const wide of ['中', '😀']) expect(() => cp437.put(wide)).toThrow(expect.objectContaining({ field: 'terminal', constructor: FormatError }));
    expect(cp437.col).toBe(0);
    for (const glyph of CP437.slice(1)) cp437.put(glyph); // byte 0 is a space here, and so is 255's no-break space
    expect([cp437.row, cp437.col]).toEqual([3, 15]);
    withFace((f) => { f.put('中'); expect(f.col).toBe(2); });
  });

  it('a control character is refused by put, and a face is frozen', () => {
    withFace((f) => {
      expect(() => f.put('\x1b')).toThrow(FormatError);
      expect(Object.isFrozen(f)).toBe(true);
    });
  });
});

describe('isAppError', () => {
  it('is true for the words the reader raised and false for a stranger\'s look-alike', () => {
    let empty;
    try { new Terminal({ width: 0 }).finish(); } catch (e) { empty = e; }
    expect(isAppError(empty)).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
    expect(isAppError(Object.assign(new Error('x'), { userMessage: 'x' }))).toBe(false);
    expect(isAppError(Object.assign(new Error('x'), { userMessage: 'x', tooBig: true }))).toBe(false);
  });

  it('is true for a size refusal, which says it\'s one (tooBig) where an empty file\'s doesn\'t', () => {
    const refused = (run) => { try { run(); } catch (e) { return e; } return null; };
    const wide = refused(() => readArtFile(bytes('x'.repeat(301)), 'a.txt'));
    expect([isAppError(wide), wide.tooBig]).toEqual([true, true]);
    expect(refused(() => new Terminal({ width: 0 }).finish()).tooBig).toBe(undefined);
  });
});
