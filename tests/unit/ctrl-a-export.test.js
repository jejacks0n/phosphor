// A drawing written as a Synchronet Ctrl-A file, byte for byte, through the official Synchronet plugin's format
// (plugins/synchronet), read as an install reads it, with the codes it kept; and the note its Export dialog shows.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { AnsiFile } from '../../src/lib/AnsiFile.js';
import { readArtFile } from '../../src/lib/ArtFile.js';
import { readScript } from '../../src/plugins/script.js';
import { buildCell } from '../../src/lib/Cells.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { laidOut } from '../../src/lib/codeLayout.js';
import { readSauce } from '../../src/lib/Sauce.js';
import { cleanCodes } from '../../src/lib/codeCheck.js';
import { MOST_CODES_JSON } from '../../src/lib/codes.js';

const format = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 4).formats[0];
const A = '\x01';
const SAUCE = { title: 'Phosphor tests', author: 'Test Author', group: 'Test Group', date: '20261024', fontName: 'IBM VGA', use9pxFont: false, comments: [] };
const cell = (char, fg, bg) => buildCell(PALETTES.cga[bg], PALETTES.cga[fg], char, 'ansi'); // top -> bg, bottom -> fg
const bytesOf = async (cols, rows, cells, opts) => new Uint8Array(await new AnsiFile(cols, rows, cells).toBlob({ format: format.write, sauce: false, ...opts }).arrayBuffer());
const str = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

test('colors are written as Ctrl-A codes only where they change, each row ending N and CR LF', async () => {
  const cells = [cell('a', 1, 0), cell('b', 1, 0), cell('c', 15, 4), cell('d', 15, 4), cell('e', 7, 0), cell('f', 7, 0)];
  assert.equal(str(await bytesOf(3, 2, cells)), `${A}N${A}R${A}0ab${A}H${A}W${A}4c${A}N\r\n${A}H${A}W${A}4d${A}N${A}W${A}0ef${A}N\r\n`);
});

test('a bright background is E with iCE colors and I without, and no escape code is written', async () => {
  const cells = [cell('x', 7, 12)];
  assert.equal(str(await bytesOf(1, 1, cells, { iceColors: true })), `${A}N${A}E${A}W${A}4x${A}N\r\n`);
  assert.equal(str(await bytesOf(1, 1, cells, { iceColors: false })), `${A}N${A}I${A}W${A}4x${A}N\r\n`);
});

test('a row 80 columns or wider ends in a conditional newline, not CR LF', async () => {
  const row = `${A}W${A}0${'x'.repeat(80)}${A}N${A}/`;
  assert.equal(str(await bytesOf(80, 2, Array.from({ length: 160 }, () => cell('x', 7, 0)))), `${A}N${row}${row}`);
});

test('a ☺ is written Ctrl-A A, so it doesn\'t take the next character as its code', async () => {
  assert.equal(str(await bytesOf(2, 1, [cell('☺', 7, 0), cell('R', 7, 0)])), `${A}N${A}W${A}0${A}AR${A}N\r\n`);
});

test('a ♀ is written as a stand-in, since a board clears the screen on its byte (12)', async () => {
  const bytes = await bytesOf(2, 1, [cell('♀', 7, 0), cell('x', 7, 0)]);
  assert.ok(!bytes.includes(12));
  assert.equal(str(bytes), `${A}N${A}W${A}0?x${A}N\r\n`);
});

test('with SAUCE: Ctrl-A Z, then a record of the ASCII type', async () => {
  const bytes = await bytesOf(3, 1, [cell('a', 7, 0), cell('b', 7, 0), cell('c', 7, 0)], { sauce: SAUCE });
  const end = str(bytes).indexOf(`${A}Z`);
  assert.equal(str(bytes.subarray(0, end)), `${A}N${A}W${A}0abc${A}N\r\n`);
  assert.equal(bytes[end + 2], 0x1a);
  const sauce = readSauce(bytes);
  assert.deepEqual([sauce.dataType, sauce.fileType, sauce.width, sauce.height], [1, 0, 3, 1]);
});

// An older board ignores the bright-background code, so with iCE colors on a bright background shows plain there.
// notes gets the cells as the export writes them, each color a CGA index.
test('the note on bright backgrounds: only with iCE colors on and a background of 8 to 15, in the language asked', () => {
  const drawing = (bg, iceColors, language = 'en') => ({ cols: 1, rows: 1, cells: [[{ char: 'x', fg: 7, bg }]], iceColors, language });
  assert.deepEqual(format.write.notes(drawing(12, true)), ['An older Synchronet board ignores the bright-background code, so this drawing\'s bright backgrounds show as plain ones there.']);
  assert.deepEqual(format.write.notes(drawing(12, true, 'fr')), ['Un ancien BBS Synchronet ignore le code de fond clair : les fonds clairs de ce dessin y apparaissent comme des fonds ordinaires.']);
  assert.deepEqual(format.write.notes(drawing(12, false)), []);
  assert.deepEqual(format.write.notes(drawing(4, true)), []);
});

test('the format is named in English and French, and opens and exports .msg and .asc', () => {
  assert.deepEqual([format.id, format.name, format.extensions], ['ctrl-a', { en: 'Synchronet Ctrl-A', fr: 'Synchronet Ctrl-A' }, ['msg', 'asc']]);
});

// The codes a drawing kept (codes, a place's 'col,row' to its { text }), written back through the format's write.code
// (level 4), each read back by the format's reader at its place.
const SYNCHRONET_10 = readScript({ default: (await import('../fixtures/plugins/synchronet-1.0/synchronet.js')).default }, 3).formats[0];
const readBack = (bytes) => readArtFile(bytes, 'a.msg', undefined, format);
const unwritten = (cols, rows, cells, codes, write = format.write) => new AnsiFile(cols, rows, cells).unwrittenCodes({ format: write, codes, sauce: false });

test('a kept code is written before its cell\'s character, and the one at the end of the screen after the last row\'s line end', async () => {
  const cells = [cell('a', 7, 0), cell('b', 7, 0)];
  assert.equal(str(await bytesOf(2, 1, cells, { codes: { '1,0': { text: '^A,' } } })), `${A}N${A}W${A}0a${A},b${A}N\r\n`);
  assert.equal(str(await bytesOf(2, 1, cells, { codes: { '0,1': { text: '^AP' } } })), `${A}N${A}W${A}0ab${A}N\r\n${A}P${A}N`);
  assert.equal(str(await bytesOf(2, 1, cells, { codes: {} })), `${A}N${A}W${A}0ab${A}N\r\n`); // none: as it was
});

test('every record reads back as itself: at a color change, at a row\'s start, an included file before art', async () => {
  const cells = [cell('a', 7, 0), cell('b', 4, 1), cell('c', 4, 1), cell('d', 14, 0)];
  const codes = { '1,0': { text: '^A,' }, '0,1': { text: '^A"tide.msg' }, '1,1': { text: '^A`' }, '0,2': { text: '^AP^A,' } };
  const art = readBack(await bytesOf(2, 2, cells, { codes, sauce: SAUCE })); // the record gives the width, so the last cell leaves a pending wrap
  assert.deepEqual(art.codes, codes);
  assert.deepEqual(art.cells.map((c) => c.char), ['a', 'b', 'c', 'd']);
});

// A map whose JSON is exactly size characters, in 80 columns: waits, then an included file whose name makes up the rest.
function mapOfSize(size) {
  const codes = {};
  let i = 0;
  while (JSON.stringify(codes).length < size - 60) codes[`${i % 80},${Math.floor(i++ / 80)}`] = { text: '^A,' };
  const key = `${i % 80},${Math.floor(i / 80)}`;
  codes[key] = { text: '^A"' };
  codes[key] = { text: `^A"${'n'.repeat(size - JSON.stringify(codes).length)}` };
  assert.equal(JSON.stringify(codes).length, size);
  return codes;
}

// The codes' size counted one way, as its JSON's length: by cleanCodes (a map from outside) and by the reader alike.
test('a map of exactly the limit is kept whole, by cleanCodes and by the reader, and one a character over loses its last record', async () => {
  const full = mapOfSize(MOST_CODES_JSON), over = mapOfSize(MOST_CODES_JSON + 1);
  const last = (codes) => Object.keys(codes).at(-1);
  assert.deepEqual(cleanCodes(full), full);
  assert.deepEqual(Object.keys(cleanCodes(over)), Object.keys(over).slice(0, -1));
  const read = async (codes) => readBack(await bytesOf(80, 12, Array(960).fill(cell('x', 7, 0)), { codes }));
  assert.deepEqual((await read(full)).codes, full);
  const short = await read(over);
  assert.deepEqual([short.codes[last(over)], Object.keys(short.codes).length, short.codesLeft.over], [undefined, Object.keys(over).length - 1, 1]);
});

test('a code that can\'t be written where it is is left out and counted', async () => {
  const cells = [cell('a', 7, 0), cell('☺', 7, 0)];
  const codes = { '1,0': { text: '^A`' }, '0,1': { text: '^A`' }, '5,0': { text: '^A,' }, '0,0': { text: '^A,' } };
  assert.equal(unwritten(2, 1, cells, codes), 3); // a back-quote before a ☺, one at the end, and one off the grid
  const bytes = await bytesOf(2, 1, cells, { codes });
  assert.equal([...bytes].includes(0x60), false);
  assert.deepEqual(readBack(bytes).codes, { '0,0': { text: '^A,' } });
  assert.equal(unwritten(2, 1, cells, codes, SYNCHRONET_10.write), 4); // a format that writes no codes leaves every one out
});

// A back-quote before a control byte is home, and a board writes ♥, ► and the like as theirs: the code is left out
// there, as before a ☺, and the art stays where it was. Only a record code answers null for is counted: the ►'s ^A,
// is written, its back-quote alone left out.
test('a back-quote is left out before any character written as a control byte', async () => {
  const cells = [cell('a', 7, 0), cell('♥', 7, 0), cell('►', 7, 0), cell('b', 7, 7)];
  const codes = { '1,0': { text: '^A`' }, '2,0': { text: '^A,^A`' }, '3,0': { text: '^A`' } };
  assert.equal(unwritten(4, 1, cells, codes), 1); // the ♥'s; the hidden b is written as a space
  const art = readBack(await bytesOf(4, 1, cells, { codes, sauce: SAUCE }));
  assert.deepEqual(art.codes, { '2,0': { text: '^A,' }, '3,0': { text: '^A`' } });
  assert.deepEqual(art.cells.map((c) => c.char), ['a', '♥', '►', ' ']);
});

// An included file's name runs to the next control byte: it's written before the cell's colors and a reset, so the
// reset's N ends the name, and a plain cell after a bright one reads back plain.
test('an included file mid-row leaves the colors after it as they were', async () => {
  const cells = [cell('a', 15, 12), cell('b', 2, 0), cell('c', 2, 0)];
  const codes = { '1,0': { text: '^A"tide.msg' } };
  const bytes = await bytesOf(3, 1, cells, { codes, sauce: SAUCE });
  assert.ok(str(bytes).includes(`${A}"tide.msg${A}N${A}G${A}0b`));
  const art = readBack(bytes);
  assert.deepEqual(art.codes, codes);
  assert.deepEqual(art.cells.map((c) => [c.char, c.fg, c.bg]), [['a', '#ffffff', '#5555ff'], ['b', '#00aa00', '#000000'], ['c', '#00aa00', '#000000']]);
});

// A record from outside may hold a code Synchronet doesn't keep (^A1, a background color): it isn't written, so the art
// is as it was, and it's counted.
test('a code the format doesn\'t keep is left out and counted, the art as it was', async () => {
  const cells = [cell('a', 7, 0), cell('b', 7, 0)];
  const codes = { '1,0': { text: '^A1' } };
  assert.equal(str(await bytesOf(2, 1, cells, { codes })), `${A}N${A}W${A}0ab${A}N\r\n`);
  assert.equal(unwritten(2, 1, cells, codes), 1);
});

// A format's calls at level 4: a row's end, and the end after the last row, are told how far the row reaches and
// whether a code centers or broke it, and code gets the cells' info with next, the first byte of the character after
// the code (null at the end), as a plain function. A record at the end of the screen goes after the last row's line
// end, so end is told the line is broken. Below level 4 a row's end and the end get what they always have, and a level
// 4 format that writes no codes is told of no @CRLF@ it didn't write.
test('a level 4 format\'s calls are told more than a level 3 one\'s', () => {
  const seen = { ends: [], codes: [], last: null };
  const writeOf = (level, codes = level >= 4) => readScript({ default: { formats: [{
    id: 'pip', name: 'Pip', extensions: ['pip'],
    write: {
      colors: 'cga', text: 'cp437', color() {}, lineEnd(out, info) { seen.ends.push(info); }, end(out, info) { seen.last = info; },
      ...(codes && { code(text, info) { seen.codes.push([this, text, info]); return null; } }),
    },
  }] } }, level).formats[0].write;
  const cells = [cell('a', 7, 0), cell('b', 7, 0), cell('☺', 7, 0), cell('d', 7, 0)];
  const info = { cols: 2, rows: 2, iceColors: true, sauce: false, options: {}, language: 'en' };
  new AnsiFile(2, 2, cells).toBlob({ format: writeOf(3), sauce: false, codes: { '1,0': { text: '^AP' } } });
  assert.deepEqual([seen.ends, seen.last], [[{ ...info, row: 0 }], { ...info, row: 1 }]);
  seen.ends.length = 0;
  new AnsiFile(2, 2, cells).toBlob({ format: writeOf(4), sauce: false, codes: { '1,0': { text: '^AP' }, '0,1': { text: '^A,' }, '0,2': { text: '^AQ' } } });
  const facts = { reach: 2, centered: false, broken: false };
  assert.deepEqual(seen.ends, [{ ...info, row: 0, ...facts }, { ...info, row: 1, ...facts }]);
  assert.deepEqual(seen.last, { ...info, row: 1, ...facts, broken: true });
  assert.ok([...seen.ends, seen.last].every(Object.isFrozen));
  assert.deepEqual(seen.codes, [[undefined, '^AP', { ...info, row: 0, next: 0x62 }], [undefined, '^A,', { ...info, row: 1, next: 1 }], [undefined, '^AQ', { ...info, row: 1, next: null }]]);
  seen.ends.length = 0;
  const crlf = { '0,1': { text: '@CRLF@' } }; // after a full row, a line break for a format that writes it
  new AnsiFile(2, 2, cells).toBlob({ format: writeOf(4, false), sauce: false, codes: crlf, laid: laidOut({ codes: crlf, values: {}, cols: 2, lines: 2 }) });
  assert.deepEqual(seen.ends, [{ ...info, row: 0, ...facts }]);
  seen.ends.length = 0;
  const center = { '0,0': { text: '@CENTER@' }, '0,1': { text: '@CENTER@' } }; // each row centered
  new AnsiFile(2, 2, cells).toBlob({ format: writeOf(4), sauce: false, codes: center, laid: laidOut({ codes: center, values: {}, cols: 2, lines: 2 }) });
  assert.deepEqual([seen.ends, seen.last], [[{ ...info, row: 0, ...facts, centered: true }], { ...info, row: 1, ...facts, centered: true }]);
});

// A menu's @-codes, laid out as the store's laidCodes lays them: each record where it was, and the cells its codes
// cover left for the board to fill.
const CGA = Object.fromEntries(PALETTES.cga.map((color) => [color.hex.toLowerCase(), color]));
const menu = (text) => {
  const art = readArtFile(Uint8Array.from(text, (c) => c.charCodeAt(0)), 'menu.msg', undefined, format);
  const cells = art.cells.map((c) => ({ ...c, fg: CGA[c.fg], bg: CGA[c.bg] }));
  return { ...art, cells, laid: laidOut({ codes: art.codes, values: {}, cols: art.cols, lines: art.rows }) };
};
const menuBytes = ({ cols, rows, cells, codes, laid }) => bytesOf(cols, rows, cells, { codes, laid });

// The last row ends through end, told how far it reaches: short of 80 columns, in CR LF.
test('a value\'s cells are left out, its colors written before it, and the row ends where its art does', async () => {
  const art = menu('A \x01H\x01C@FileNoun@\x01N menu');
  assert.equal(str(await menuBytes(art)), `${A}N${A}W${A}0A ${A}H${A}C@FileNoun@${A}N${A}W${A}0 menu${A}N\r\n`);
  assert.equal(new AnsiFile(art.cols, art.rows, art.cells).unwrittenCodes({ format: format.write, codes: art.codes, laid: art.laid, sauce: false }), 0);
});

test('a row ending in @CRLF@ has no line end of its own', async () => {
  const art = menu('A@CRLF@B');
  assert.equal(str(await menuBytes(art)), `${A}N${A}W${A}0A@CRLF@${A}N${A}W${A}0B${' '.repeat(79)}${A}N${A}/`);
});

// A board wraps at 80, so a wider drawing's row ends at its last character: in CR LF before column 80, else ^A/. A cell
// that shows nothing on black is blank, a new canvas's hidden ones too.
test('wide drawing trims blanks', async () => {
  const cols = 90, cells = Array.from({ length: cols * 2 }, () => cell(' ', 7, 0));
  cells[0] = cell('x', 7, 0);
  cells[84] = cell('y', 7, 0);
  cells[85] = cell('▓', 0, 0);
  cells[cols] = cell('z', 7, 0);
  const bytes = await bytesOf(cols, 2, cells, { sauce: SAUCE });
  assert.equal(str(bytes.subarray(0, str(bytes).indexOf(`${A}Z`))), `${A}N${A}W${A}0x${' '.repeat(83)}y${A}N${A}/${A}W${A}0z${A}N\r\n`);
  const art = readArtFile(bytes, 'wide.msg', undefined, format);
  assert.deepEqual([art.cols, art.rows, art.cells[84].char, art.cells[cols].char], [cols, 2, 'y', 'z']);
  // Synchronet 1.0, a format with no screen, writes every cell of a row and its line end is told only the width
  const all = str(await bytesOf(cols, 1, cells.slice(cols), { format: SYNCHRONET_10.write }));
  assert.equal(all, `${A}N${A}W${A}0z${' '.repeat(cols - 1)}${A}N${A}/`);
});

// A row trimmed to nothing still ends in a line break, and a last one writes a blank cell, so a reader counts it.
test('a wide drawing keeps its blank bottom rows', async () => {
  const cols = 90, blank = () => Array.from({ length: cols * 3 }, () => cell(' ', 7, 0));
  const cells = blank();
  cells[0] = cell('x', 7, 0);
  const art = readArtFile(await bytesOf(cols, 3, cells, { sauce: SAUCE }), 'wide.msg', undefined, format);
  assert.deepEqual([art.cols, art.rows, art.cells[0].char], [cols, 3, 'x']);
  const empty = readArtFile(await bytesOf(cols, 3, blank(), { sauce: SAUCE }), 'blank.msg', undefined, format);
  assert.deepEqual([empty.cols, empty.rows], [cols, 3]);
});
