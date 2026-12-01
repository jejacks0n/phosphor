// Reading a Synchronet Ctrl-A file (.msg, and an .asc that holds its codes) into cells.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isArtFile, isCtrlA, readArtFile } from '../../src/lib/ArtFile.js';
import { Sauce } from '../../src/lib/Sauce.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';

const A = '\x01';
const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const read = (text, name = 'a.msg') => readArtFile(cp(text), name);
const at = (art, col, row = 0) => art.cells[row * art.cols + col];
const text = (art, row = 0) => art.cells.slice(row * art.cols, (row + 1) * art.cols).map((c) => c.char).join('');
const cga = (i) => PALETTES.cga[i].hex.toLowerCase();
const error = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('did not throw'); };
const withSauce = (body, cols, opts = {}) => new Sauce({ cols, rows: 1 }, opts).appendTo(cp(body));

test('a .msg is always Ctrl-A; an .asc is when its codes say so, wherever they are', () => {
  assert.equal(isArtFile('WELCOME.MSG'), true);
  assert.equal(isCtrlA(cp('plain'), 'a.msg'), true);
  assert.equal(isCtrlA(cp(`${A}rred`), 'a.asc'), true);                    // a color code
  assert.equal(isCtrlA(cp(`@TRUNCATE@${A}l${A}chi`), 'a.asc'), true);      // not at the start
  assert.equal(isCtrlA(cp(`x${A}(y${A})z`), 'a.asc'), true);               // gates alone: every byte 1 before a named code
  assert.equal(isCtrlA(cp('plain text'), 'a.asc'), false);
  assert.equal(isCtrlA(cp(`${A} smile ${A}`), 'a.asc'), false);            // a ☺ before a space, and one at the end
  assert.equal(isCtrlA(withSauce('plain', 0x5201), 'a.asc'), false);       // the record's width is byte 1 then 'R': not a code
  for (const name of ['a.ans', 'a.txt', 'a.nfo']) assert.equal(isCtrlA(cp(`${A}rred`), name), false);
});

test('an .asc with no Ctrl-A code reads as it always did, a ☺ staying a ☺', () => {
  const art = read(`hi ${A} there\r\nbye`, 'a.asc');
  assert.equal(art.ctrlA, false);
  assert.equal(art.cols, 10); // its widest line, not 80
  assert.equal(text(art), 'hi ☺ there');
});

test('a mail program\'s .msg is refused, not opened as art', () => {
  const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  assert.equal(error(() => readArtFile(ole, 'mail.msg')).userMessage, 'mail.msg is a mail message, not a Synchronet file.');
});

test('a Ctrl-A file wraps at 80, or at its SAUCE width', () => {
  assert.deepEqual([read('x'.repeat(81)).cols, read('x'.repeat(81)).rows], [80, 2]);
  assert.equal(read(`${A}r${'x'.repeat(81)}`, 'a.asc').cols, 80);
  const wide = readArtFile(withSauce('x'.repeat(100), 100), 'a.msg');
  assert.deepEqual([wide.cols, wide.rows], [100, 1]);
});

test('a letter sets the foreground, a digit the background, H bright, N everything off', () => {
  const art = read(`${A}r${A}4a${A}hb${A}gc${A}nd`);
  assert.deepEqual([at(art, 0).fg, at(art, 0).bg], [cga(1), cga(4)]);  // red on blue
  assert.deepEqual([at(art, 1).fg, at(art, 1).bg], [cga(9), cga(4)]);  // bright red
  assert.deepEqual([at(art, 2).fg, at(art, 2).bg], [cga(10), cga(4)]); // a letter keeps bright and the background
  assert.deepEqual([at(art, 3).fg, at(art, 3).bg], [cga(7), cga(0)]);  // gray on black
  assert.equal(text(art).trimEnd(), 'abcd');
  assert.deepEqual([art.ctrlA, art.palette], [true, 'cga']);
});

test('every color letter and digit, either case, in ANSI\'s order', () => {
  [...'KRGYBMCW'].forEach((letter, i) => {
    for (const code of [letter, letter.toLowerCase()]) assert.equal(at(read(`${A}${code}x`), 0).fg, cga(i), code);
    assert.equal(at(read(`${A}${i}x`), 0).bg, cga(i), String(i));
  });
});

test('I and E both give a bright background; E turns iCE colors on whatever SAUCE says, I alone leaves them off', () => {
  const blink = read(`${A}4${A}ix`), bright = read(`${A}4${A}ex`);
  assert.deepEqual([at(blink, 0).bg, at(bright, 0).bg], [cga(12), cga(12)]);
  assert.deepEqual([blink.iceColors, bright.iceColors, read('plain').iceColors], [false, true, true]);
  const off = (body) => readArtFile(withSauce(body, 80, { flags: 2 }), 'a.msg'); // a record with iCE colors off
  assert.equal(off(`${A}4${A}ex`).iceColors, true);
  assert.equal(off('plain').iceColors, false);
});

test('+ and - keep and bring back the colors; - and _ are N only with something to turn off; F is bright, f nothing', () => {
  const art = read(`${A}r${A}+${A}g${A}4a${A}-b${A}-c${A}h${A}_d${A}1${A}_e${A}n${A}Ff${A}n${A}fg${A}h${A}-h`);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => at(art, c).fg), [2, 1, 1, 9, 7, 15, 7, 7].map(cga));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => at(art, c).bg), [4, 0, 0, 0, 0, 0, 0, 0].map(cga));
});
