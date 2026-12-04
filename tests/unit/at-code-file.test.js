// Reading Synchronet @-codes laid out as a board prints them: each a record taking the cells its value takes, in hand-
// written CP437 lines, a file the Synchronet plugin claims read through its format (plugins/synchronet), as an install
// reads it, and the look along a line stepping over its Ctrl-A codes by the format's measure.
import { expect, test } from 'vitest';
import { extensionOf, readArtFile } from '../../src/lib/ArtFile.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { laidOut, rowAfter, rowMoves } from '../../src/lib/codeLayout.js';
import { readScript } from '../../src/plugins/script.js';

const format = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 4).formats[0];
// Synchronet 1.0, a level 3 plugin with no measure.
const format10 = readScript({ default: (await import('../fixtures/plugins/synchronet-1.0/synchronet.js')).default }, 3).formats[0];
const cp437 = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const read = (text, name = 'menu.msg', opts, through = format) => {
  const bytes = cp437(text);
  const claimed = through.claims({ bytes, name, extension: extensionOf(name), language: 'en' }) === true;
  return readArtFile(bytes, name, null, claimed ? through : null, opts);
};
const at = (art, col, row = 0) => art.cells[row * art.cols + col];
const text = (art, row = 0) => art.cells.slice(row * art.cols, (row + 1) * art.cols).map((c) => c.char).join('');
const cga = (i) => PALETTES.cga[i].hex.toLowerCase();
const A = '\x01';
const MENU = `${A}H${A}CA @FileNoun@ menu\r\n`;

test('a word code takes its name\'s room', () => {
  const art = read(MENU);
  expect(art.codes).toEqual({ '2,0': { text: '@FileNoun@' } });
  for (let c = 2; c < 6; c++) expect([at(art, c).char, at(art, c).fg]).toEqual([' ', cga(14)]);
  expect(text(art).slice(0, 11)).toBe('A      menu');
});

test('a run is one record', () => {
  const art = read('\x01P@FileNoun@\x01Qx');
  expect(art.codes).toEqual({ '0,0': { text: '^AP@FileNoun@^AQ' } });
  expect(at(art, 4).char).toBe('x');
});

test('colors inside a run', () => {
  const art = read('@FileNoun@\x01Y@Quit@x');
  expect(art.codes).toEqual({ '0,0': { text: '@FileNoun@@Quit@' } });
  expect([0, 4, 7].map((c) => at(art, c).fg)).toEqual([cga(7), cga(3), cga(3)]);
  expect(at(art, 8).char).toBe('x');
});

test('pos pads to its column, and takes nothing past it', () => {
  const art = read('A@POS:10@B');
  expect([art.codes, at(art, 9).char]).toEqual([{ '1,0': { text: '@POS:10@' } }, 'B']);
  const past = read('ABCDEFGHIJK@POS:5@L');
  expect([past.codes, at(past, 11).char]).toEqual([{ '11,0': { text: '@POS:5@' } }, 'L']);
});

test('fill', () => {
  const art = read('@FILL:-@x');
  expect([art.codes, art.cols, art.rows, at(art, 79).char, text(art).slice(0, 79)]).toEqual([{ '0,0': { text: '@FILL:-@' } }, 80, 1, 'x', ' '.repeat(79)]);
});

test('center', () => {
  const art = read('\x014@CENTER@Main Menu   \r\nx');
  expect([art.codes, at(art, 35).char, at(art, 0, 1).char]).toEqual([{ '35,0': { text: '@CENTER@' } }, 'M', 'x']);
  // the cursor moves over the cells before the text, writing nothing (as a board's cursor right), and the line's trailing
  // spaces aren't written
  expect([at(art, 34).bg, at(art, 35).bg, at(art, 43).bg, at(art, 44).bg]).toEqual([cga(0), cga(4), cga(4), cga(0)]);
  // the codes of its run go with it, and a line ending in a padded code is as long as its text
  expect(read('\x01P@CENTER@Hi').codes).toEqual({ '39,0': { text: '^AP@CENTER@' } });
  expect(read('@CENTER@Name @ALIAS-L10@\r\n').codes).toEqual({ '35,0': { text: '@CENTER@' }, '40,0': { text: '@ALIAS-L10@' } });
  // a color code after the text counts for nothing, as the layout measures it
  const colored = read('@CENTER@Title  \x01N');
  expect([colored.codes, at(colored, 37).char]).toEqual([{ '37,0': { text: '@CENTER@' } }, 'T']);
  expect(movesOf(colored)).toEqual([[]]);
});

test('a centered line ends in a line break that takes one CR and then one LF', () => {
  const lone = read('a\n@CENTER@Title\rNext\n');
  expect([at(lone, 37, 1).char, text(lone, 2).trimEnd()]).toEqual(['T', 'Next']);
  const twice = read('@CENTER@Title\r\r\nNext'); // the second CR returns on the next row, and the LF is one more
  expect([twice.rows, text(twice, 2).trimEnd()]).toEqual([3, 'Next']);
});

// A board's @CENTER@ takes the rest of its line and centers it, the codes in it printed there: a later @CENTER@ on that
// line is a code that prints nothing, kept where it's met. So a line of thousands is looked along once.
test('a @CENTER@ on a line another centers is kept where it\'s met, and centers nothing', () => {
  const two = read('@CENTER@ab@CENTER@cd');
  expect([two.codes, text(two).trimEnd()]).toEqual([{ '38,0': { text: '@CENTER@' }, '40,0': { text: '@CENTER@' } }, `${' '.repeat(38)}abcd`]);
  const started = performance.now();
  const many = read(`${'@CENTER@'.repeat(5000)}Hi`), spaced = read('@CENTER@x'.repeat(2000)), colored = read(`${`@CENTER@${A}N`.repeat(2000)}Hi`);
  expect(performance.now() - started).toBeLessThan(500);
  const joined = '@CENTER@'.repeat(32); // 256 characters, a record's most
  expect([many.codes, many.codesLeft.over, at(many, 39).char]).toEqual([{ '39,0': { text: joined } }, 4968, 'H']);
  expect([colored.codes, colored.codesLeft.over, at(colored, 39).char]).toEqual([{ '39,0': { text: joined } }, 1968, 'H']);
  // a line as long as the screen centers from its first column, and wraps; each @CENTER@ kept before its x
  expect([spaced.rows, text(spaced, 24), spaced.codes['0,0'], spaced.codes['1,0'], spaced.codes['0,1']]).toEqual([25, 'x'.repeat(80), { text: '@CENTER@' }, { text: '@CENTER@' }, { text: '@CENTER@' }]);
  expect(Object.keys(spaced.codes).length + spaced.codesLeft.over).toBe(2000);
});

// A centered line's trailing spaces aren't written (truncsp), a format's code before them read whole wherever it ends:
// a code one character long leaves the space after it unwritten, as any other.
test('a centered line\'s trailing space after a format\'s code of one character isn\'t written', () => {
  const one = readScript({ default: { formats: [{
    id: 'tilde', name: 'Tilde', extensions: ['msg'], claims: () => true,
    read: { text: 'cp437', width: 80, starts: [0x7e], code: (file, i) => i, measure: (file, at) => ({ last: at, moves: false, keeps: false }) },
  }] } }, 4).formats[0];
  const art = read('\x1b[41m@CENTER@Hi~ ', 'menu.msg', undefined, one);
  expect([at(art, 39).char, at(art, 40).char, at(art, 41).bg]).toEqual(['H', 'i', cga(0)]);
});

test('clear swallows its line breaks', () => {
  const art = read('@CLEAR@\r\nA');
  expect([art.codes, at(art, 0).char, art.rows]).toEqual([{ '0,0': { text: '@CLEAR@' } }, 'A', 1]);
  expect([at(read('@CLEAR@\r\n\r\nA'), 0).char, read('@CLEAR@\n\r\rA').rows]).toEqual(['A', 1]); // every one after it
  expect(read(`@CLEAR@\r\n${'x'.repeat(76)}@ALIAS@`).cols).toBe(83); // the line after it is a line of its own
  // after the start it clears, as Ctrl-A L does, and is kept where the clear leaves the cursor; so does @CLS@
  for (const code of ['@CLEAR@', '@CLS@']) {
    const cleared = read(`x\x01,\r\n${code}A`);
    expect([cleared.codes, cleared.codesLeft, text(cleared).trimEnd(), cleared.rows]).toEqual([{ '0,0': { text: code } }, { cleared: 1, over: 0 }, 'A', 1]);
  }
});

test('crlf', () => {
  const art = read('A@CRLF@B');
  expect([art.codes, at(art, 0, 1).char]).toEqual([{ '1,0': { text: '@CRLF@' } }, 'B']);
});

test('a long line only for its codes stays whole', () => {
  const art = read(`${'x'.repeat(76)}@ALIAS@`);
  expect([art.cols, art.rows, art.codes]).toEqual([83, 1, { '76,0': { text: '@ALIAS@' } }]);
  const pending = read(`${'x'.repeat(80)}@ALIAS@`); // the wrap was pending when the code came
  expect([pending.cols, pending.rows, pending.codes]).toEqual([87, 1, { '80,0': { text: '@ALIAS@' } }]);
  // a fixed-width code can't make one: it's cut before the last column
  const cut = read(`${'x'.repeat(70)}@PROTNAME-L15@y`);
  expect([cut.cols, cut.rows, at(cut, 79).char]).toEqual([80, 1, 'y']);
  // a line is as long as its @CRLF@
  expect(read(`${'x'.repeat(76)}@ALIAS@@CRLF@${'y'.repeat(60)}`).cols).toBe(83);
  // a plain line after one still wraps at 80
  const after = read(`${'x'.repeat(76)}@ALIAS@\r\n${'y'.repeat(90)}`);
  expect([after.cols, after.rows, text(after, 1), text(after, 2).trimEnd()]).toEqual([83, 3, `${'y'.repeat(80)}   `, 'y'.repeat(10)]);
});

// The look along a line steps over a format's code by its measure: one that takes no room (a color, a pause kept) goes
// on, one that moves the cursor stops it, so the line wraps at 80. A format with no measure stops at each of its codes.
test('the look along a line steps over a Ctrl-A code by the format\'s measure', () => {
  const line = (code) => `${'x'.repeat(76)}@ALIAS@${code}y`;
  expect([`${A}N`, `${A}P`, `${A}<`].map((code) => read(line(code)).cols)).toEqual([84, 84, 80]);
  expect(read(line(`${A}N`), 'menu.msg', { atCodes: true }, format10).cols).toBe(80);
  // a centered line is as long as its last kept code (the spaces before it stay), and a color code counts for nothing
  expect(read(`@CENTER@Hi  ${A}P`).codes).toEqual({ '38,0': { text: '@CENTER@' }, '42,0': { text: '^AP' } });
  expect(read(`@CENTER@Hi  ${A}N`).codes).toEqual({ '39,0': { text: '@CENTER@' } });
});

test('a long line that isn\'t wraps', () => {
  const art = read(`${'x'.repeat(40)}@NAME@${'x'.repeat(50)}`);
  expect([art.cols, art.rows, art.codes, text(art, 1).trimEnd()]).toEqual([80, 2, { '40,0': { text: '@NAME@' } }, 'x'.repeat(16)]);
  // a code at a pending wrap takes its cells and its place on the next row
  const wrapped = read(`${'x'.repeat(80)}@NAME-L5@y`);
  expect([wrapped.rows, wrapped.codes, text(wrapped, 1).slice(0, 6)]).toEqual([2, { '0,1': { text: '@NAME-L5@' } }, '     y']);
  // a code that runs past the row's end takes the cells left on its row, and what comes after it starts the next
  const cut = read(`${'x'.repeat(78)}@ALIAS@${'y'.repeat(10)}`);
  expect([cut.codes, text(cut).slice(76), text(cut, 1).trimEnd()]).toEqual([{ '78,0': { text: '@ALIAS@' } }, 'xx  ', 'y'.repeat(10)]);
});

// The cells the layout says a record covers are the reader's code blanks exactly: every covered cell is a blank, and
// a blank that isn't covered is past the row's art (the lines' own art has no spaces). Laid again with nothing
// changed, no row moves.
const covered = (art) => laidOut({ codes: art.codes, values: {}, cols: art.cols, lines: art.rows }).covered;
const movesOf = (art) => [...laidOut({ codes: art.codes, values: {}, cols: art.cols, lines: art.rows }).rows.values()]
  .map((before) => rowMoves(before, rowAfter({ before, values: {}, cells: art.cells, cols: art.cols }), art.cols));
test('the reader and the layout agree', () => {
  const menus = [
    'Read.@MessagesNoun@.@POS:29@.files.@FILL:.@\r\n@CENTER@\x01h@BBS@.main.menu  \r\n[Q].@Quit@.[@TIME-R8@]\r\n',
    `${'x'.repeat(76)}@ALIAS@\r\n${'y'.repeat(90)}`,
    `${'x'.repeat(78)}@ALIAS@${'y'.repeat(10)}`,
    `${'x'.repeat(80)}@NAME-L5@y`,
  ];
  for (const menu of menus) {
    const art = read(menu), cover = covered(art);
    expect(cover.size, menu).toBeGreaterThan(0);
    art.cells.forEach((cell, i) => {
      if (cover.has(i)) expect(cell.char, `${menu} ${i}`).toBe(' ');
      else if (cell.char === ' ') {
        const rowEnd = (Math.floor(i / art.cols) + 1) * art.cols;
        for (let j = i; j < rowEnd; j++) expect([art.cells[j].char, cover.has(j)], `${menu} ${i}`).toEqual([' ', false]);
      }
    });
    expect(movesOf(art).every((moves) => moves.length === 0), menu).toBe(true);
  }
});

test('asc is text unless asked', () => {
  const asc = read(MENU, 'menu.asc'); // read through the format (its colors), its @-codes text
  expect([at(asc, 0).fg, asc.codes, text(asc).slice(0, 17), asc.found.at.count, asc.reads.atCodes]).toEqual([cga(14), {}, 'A @FileNoun@ menu', 1, false]);
  const asked = read(MENU, 'menu.asc', { atCodes: true });
  expect([asked.codes, asked.found.at.count, asked.reads.atCodes]).toEqual([{ '2,0': { text: '@FileNoun@' } }, 1, true]);
  expect(read(MENU).reads).toEqual({ pipeColors: false, plain: false, atCodes: true });
  // an @-code's closing @ doesn't open another, either way
  expect([read('@A@B@x', 'a.asc').found.at.count, read('@A@B@x', 'a.asc', { atCodes: true }).found.at.count]).toEqual([1, 1]);
});

test('ans', () => {
  const art = read('A @FileNoun@ menu', 'menu.ans', { atCodes: true });
  expect([art.codes, text(art).slice(0, 11)]).toEqual([{ '2,0': { text: '@FileNoun@' } }, 'A      menu']);
  expect(read('A @FileNoun@ menu', 'menu.ans').codes).toEqual({});
});

test('what isn\'t an @-code a board reads stays text', () => {
  const long = `@${'A'.repeat(127)}@`, most = `@${'A'.repeat(126)}@`; // 129 characters, past what a board reads as one, and 128
  expect([read(long).codes, read(long).found.at.count]).toEqual([{}, 0]);
  expect(read(most).codes).toEqual({ '0,0': { text: most } });
  expect(read('@AB\x01H@x').found.at.count).toBe(0); // a Ctrl-A code inside
});
