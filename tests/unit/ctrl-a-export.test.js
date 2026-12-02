// A drawing written as a Synchronet Ctrl-A file, byte for byte, through the official Synchronet plugin's format
// (plugins/synchronet), read as an install reads it; and the note its Export dialog shows.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { AnsiFile } from '../../src/lib/AnsiFile.js';
import { readScript } from '../../src/plugins/script.js';
import { buildCell } from '../../src/lib/Cells.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { readSauce } from '../../src/lib/Sauce.js';

const format = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 3).formats[0];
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
