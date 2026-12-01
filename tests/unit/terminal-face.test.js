import { describe, expect, it } from 'vitest';
import { readArtFile } from '@/lib/ArtFile.js';
import { FormatError, Terminal, isAppError } from '@/lib/Terminal.js';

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

describe('the face refuses what it can not mean', () => {
  it('setColors takes only a snapshot colors() gave', () => {
    withFace((f) => {
      expect(() => f.setColors({})).toThrow(FormatError);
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
  });
});
