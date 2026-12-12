// The plain-text export's bytes (src/lib/TextFile.js): today's padded UTF-8 rows, or with a drawing's pipe colors the
// screen they say, in UTF-8 or in CP437 with CR LF.
import { expect, test } from 'vitest';
import { readArtFile } from '../../src/lib/ArtFile.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { selectionText } from '../../src/lib/Cells.js';
import { laidOut } from '../../src/lib/codeLayout.js';
import { colorMap } from '../../src/lib/colorCodes.js';
import { textFile } from '../../src/lib/TextFile.js';

// A board's screen, written by hand, in the writer's form: no row is as wide as the grid with a code after it, so the
// widest row ends in a character.
const SCREEN = '|09Phosphor BBS|07\n|08--------------------\n|15Name|07: |11%UN|07\n';
const BOARD = SCREEN.replaceAll('\n', '\r\n').replace('--------------------', '█'.repeat(20));
const BOARD_BYTES = Uint8Array.from(BOARD, (c) => (c === '█' ? 0xdb : c.charCodeAt(0)));

const CGA = Object.fromEntries(PALETTES.cga.map((color) => [color.hex.toLowerCase(), color]));
// A reader's cells as a drawing's: each color the CGA entry it names.
const drawn = (art) => art.cells.map((cell) => cell && { ...cell, fg: CGA[cell.fg.toLowerCase()], bg: CGA[cell.bg.toLowerCase()] });
const read = (bytes, name = 'screen.asc') => readArtFile(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, name, undefined, undefined, { pipeColors: true });
const written = (art, options = {}) => textFile(drawn(art), art.cols, art.rows, { colors: colorMap(art.colorCodes), ...options });
const text = (bytes) => new TextDecoder().decode(bytes);

test('with no color list a UTF-8 file is byte for byte today\'s', () => {
  const art = readArtFile(new TextEncoder().encode('Hi\n░  x'), 'a.txt');
  const cells = drawn(art);
  const bytes = textFile(cells, art.cols, art.rows);
  expect(bytes).toEqual(new TextEncoder().encode(`${selectionText(cells, art.cols, { c0: 0, r0: 0, c1: art.cols - 1, r1: art.rows - 1 })}\n`));
  expect(text(bytes)).toBe('Hi  \n░  x\n'); // each row the grid's width
});

test('a screen in the writer\'s form comes back byte for byte', () => {
  expect(text(written(read(SCREEN)))).toBe(SCREEN);
});

test('the same in CP437 with CR LF', () => {
  const art = read(BOARD_BYTES);
  expect(art.cells[art.cols].char).toBe('█');
  expect(written(art, { encoding: 'cp437' })).toEqual(BOARD_BYTES);
});

test('a screen not in that form comes back as the same art and chips', () => {
  // The widest row has a code after its last character; the second is padded with spaces and still short of the grid.
  const first = read('|04ABCDEF|07\nxy  \n|01z');
  expect(first.cols).toBe(6);
  const again = read(written(first));
  expect(again.cells).toEqual(first.cells);
  expect(again.colorCodes).toBe(first.colorCodes);
});

test('padding in a color comes back as the same art: a space\'s foreground isn\'t seen', () => {
  // The padding took the color then running, where the written row ends at its tail and its unwritten cells are the
  // reader's gray.
  const first = read('|04ABCDEF|07\n|01xy  \nz');
  const again = read(written(first));
  const shown = (art) => art.cells.map(({ char, fg, bg }) => [char, char === ' ' ? null : fg, bg]);
  expect(shown(again)).toEqual(shown(first));
  expect(again.colorCodes).toBe(first.colorCodes);
});

test('a repainted cell is written in its new color and the rest as the file had them', () => {
  const art = read(SCREEN);
  const cells = drawn(art);
  cells[0] = { ...cells[0], fg: PALETTES.cga[1] }; // red: |04
  const bytes = textFile(cells, art.cols, art.rows, { colors: colorMap(art.colorCodes) });
  expect(text(bytes)).toBe(SCREEN.replace('|09P', '|04P|09'));
});

test('the chip at the end of the screen is written after the last line end', () => {
  const art = read('Hi|04\nthere|07');
  expect(art.colorCodes).toBe('2,0|04 0,2|07');
  expect(text(written(art))).toBe('Hi|04\nthere\n|07');
});

test('CP437 writes a character it lacks as its stand-in and keeps a wide character\'s row its width', () => {
  const at = (char, wide) => ({ char, fg: PALETTES.cga[7], bg: PALETTES.cga[0], ...(wide && { wide }) });
  const cells = [at('ж'), at('▁'), at('漢', 'lead'), at('漢', 'trail'), at('x')];
  const row = [0x3f, 0x5f, 0x3f, 0x20, 0x78, 0x0d, 0x0a]; // ? _ ? (the trail a space) x
  expect(textFile(cells, 5, 1, { encoding: 'cp437' })).toEqual(Uint8Array.from(row));
  expect(textFile(cells, 5, 1, { colors: {}, encoding: 'cp437' })).toEqual(Uint8Array.from(row));
});

// With @-codes on, a record's codes go before the cell at its place, after a pipe color there, and the cells they cover
// are left out for the board to fill.
test('a record is written at its place and its cells left out', () => {
  const art = readArtFile(new TextEncoder().encode('A |09@FileNoun@ menu\nB@CRLF@C\n@PAUSE@'), 'menu.asc', undefined, null, { pipeColors: true, atCodes: true });
  expect(art.codes[`0,${art.rows}`]).toEqual({ text: '@PAUSE@' }); // the end of the screen's, after the last line end
  const laid = laidOut({ codes: art.codes, values: {}, cols: art.cols, lines: art.rows });
  const options = { laid, codes: art.codes };
  expect(text(written(art, options))).toBe('A |09@FileNoun@ menu\nB@CRLF@C\n@PAUSE@');
  expect(text(textFile(drawn(art), art.cols, art.rows, options))).toBe('A @FileNoun@ menu\nB@CRLF@C\n@PAUSE@'); // no color list
});

// A @CRLF@ after a full row is keyed at the next row's start by a reader; the full row gets no line end of its own. The
// art before a @CENTER@ that isn't first on its line is written, as a board's cursor passes over it.
test('a @CRLF@ after a full row adds no row, and art before a @CENTER@ stays', () => {
  for (const screen of ['AB@CRLF@C\n', 'Hello@CRLF@Wor\nHi\n', 'ab@CENTER@hi\n']) {
    const art = readArtFile(new TextEncoder().encode(screen), 'menu.txt', undefined, null, { atCodes: true });
    const laid = laidOut({ codes: art.codes, values: {}, cols: art.cols, lines: art.rows });
    const bytes = textFile(drawn(art), art.cols, art.rows, { laid, codes: art.codes });
    expect(text(bytes)).toBe(screen);
    const again = readArtFile(bytes, 'again.txt', undefined, null, { atCodes: true });
    expect([again.rows, again.codes, again.cells]).toEqual([art.rows, art.codes, art.cells]);
  }
});
