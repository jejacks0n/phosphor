import { describe, expect, it } from 'vitest';
import { MOST_VALUES_JSON, cleanCodeValues, callerCells, centerPlace, hasAtPart, laidOut, layRow, partWidth, posShifted, recordParts, rowAfter, rowCopies, rowMoves, stopOf } from '../../src/lib/codeLayout.js';

const COLS = 80;
const GRAY = { fg: '#aaaaaa', bg: '#000000' };
// A hand-written menu line as a layer holds it (a code's cells blank) and its records at their places, on row 0.
const row = (text, places = [], cols = COLS) => ({
  cells: Array.from(text.padEnd(cols).slice(0, cols), (char) => ({ char, ...GRAY })),
  records: places,
});
const lay = (places, values = {}) => layRow({ row: 0, records: places, cols: COLS, values });
const ends = (laid) => laid.map(({ col, width }) => [col, col + width]);
const range = (from, until) => Array.from({ length: until - from }, (_, i) => from + i);

describe('recordParts', () => {
  it('parts', () => {
    expect(recordParts('^AP@FileNoun@^AQ')).toEqual([
      { kind: 'ctrlA', text: '^AP' }, { kind: 'at', text: '@FileNoun@' }, { kind: 'ctrlA', text: '^AQ' },
    ]);
    expect(recordParts('^A')).toBeNull();
    expect(recordParts('@FILE NOUN@')).toBeNull();
    // ^A takes the byte after it, an @ too, and an included file's " its whole name.
    expect(recordParts('^A@@Quit@').map(({ text }) => text)).toEqual(['^A@', '@Quit@']);
    expect(recordParts('^A"a@b@.msg')).toEqual([{ kind: 'ctrlA', text: '^A"a@b@.msg' }]);
    expect([hasAtPart('^AP@FileNoun@'), hasAtPart('^AP^AQ'), hasAtPart('@FILE NOUN@')]).toEqual([true, false, false]);
  });
});

describe('layRow', () => {
  it('word code and aligned code', () => {
    const laid = lay([[20, '@PROTNAME-L15@'], [2, '@FileNoun@']]);
    expect(laid.map(({ width }) => width)).toEqual([4, 15]);
    expect(laid.map(({ parts }) => parts[0].shows)).toEqual(['File', 'PROTNAME       ']);
    expect(laid[0]).toEqual({
      place: '2,0', col: 2, width: 4,
      parts: [{ kind: 'at', text: '@FileNoun@', at: 2, width: 4, shows: 'File', value: true, name: 'FileNoun' }],
    });
    const [rest] = lay([[0, '^AH@~Quit~Q@@CLS@']]);
    expect(rest.parts.map(({ width, shows, value }) => [width, shows, value])).toEqual([[0, '', false], [4, 'Quit', false], [0, '', false]]);
  });

  it('placeholder', () => {
    const laid = lay([[2, '@FileNoun@'], [20, '@PROTNAME-L15@']], { PROTNAME: 'Zmodem' });
    expect(laid[1].parts[0].shows).toBe('Zmodem         ');
  });

  it('pos absorbs', () => {
    const before = lay([[1, '@FileNoun@'], [10, '@POS:39@']]);
    expect(ends(before)).toEqual([[1, 5], [10, 38]]);
    expect(before[1].parts[0]).toMatchObject({ shows: ' '.repeat(28), value: false });
    const after = rowAfter({ before, values: { FileNoun: 'Files' }, cells: row('').cells, cols: COLS });
    expect(ends(after)).toEqual([[1, 6], [11, 38]]);
    expect(after.map(({ place }) => place)).toEqual(['1,0', '10,0']);
    // The art after the code and the padding's cells it keeps move as one run; File's grow by one, as its first cell held.
    expect([rowMoves(before, after, COLS), rowCopies(before, after, COLS)]).toEqual([[{ from: 5, until: 37, delta: 1 }], [{ source: 1, from: 5, until: 6 }]]);
    const shorter = rowAfter({ before, values: { FileNoun: 'Fi' }, cells: row('').cells, cols: COLS });
    expect(ends(shorter)).toEqual([[1, 3], [8, 38]]);
    expect([rowMoves(before, shorter, COLS), rowCopies(before, shorter, COLS)]).toEqual([[{ from: 5, until: 38, delta: -2 }], [{ source: 10, from: 36, until: 38 }]]);
    // On a narrower row a part's run stops at the edge, its room past it no art to push off.
    expect(rowMoves(before, after, 20)).toEqual([{ from: 5, until: 19, delta: 1 }]);
    expect([partWidth({ kind: 'at', text: '@POS:39@' }, 11, {}), partWidth({ kind: 'at', text: '@FileNoun@' }, 1, { FileNoun: 'Files' })]).toEqual([27, 5]);
  });

  it('a code\'s cells move with it, and a new one takes the cell it comes before', () => {
    // @FileNoun@@Quit@, one record: File shorter, Quit's cells go with it, the art after them by the same.
    const two = lay([[0, '@FileNoun@@Quit@']]);
    const shorter = rowAfter({ before: two, values: { FileNoun: 'F' }, cells: row('').cells, cols: COLS });
    expect([rowMoves(two, shorter, COLS), rowCopies(two, shorter, COLS)]).toEqual([[{ from: 4, until: 80, delta: -3 }], []]);
    // @FileNoun@ added at 6: the art from there moves on, and its cells take what cell 6 held.
    const added = lay([[6, '']]);
    const after = rowAfter({ before: added.map((laid) => ({ ...laid, parts: recordParts('@FileNoun@') })), values: {}, cells: row('').cells, cols: COLS });
    expect([rowMoves(added, after, COLS), rowCopies(added, after, COLS)]).toEqual([[{ from: 6, until: 80, delta: 4 }], [{ source: 6, from: 6, until: 10 }]]);
  });

  it('a part keeps its own cells by which part it is: one taken out of the middle of a record moves the next onto its place', () => {
    const relaid = (before, text) => rowAfter({ before: before.map((laid) => ({ ...laid, parts: recordParts(text) })), values: {}, cells: row('').cells, cols: COLS });
    // FileNoun's taken out of @FileNoun@@Quit@: Quit's cells, 4 to 8, go to 0, and the art after them by the same.
    const two = lay([[0, '@FileNoun@@Quit@']]);
    expect([rowMoves(two, relaid(two, '@Quit@'), COLS), rowCopies(two, relaid(two, '@Quit@'), COLS)]).toEqual([[{ from: 4, until: 80, delta: -4 }], []]);
    // So with a Ctrl-A code and an @CLS@ between them; and two of one name pair in order.
    const between = lay([[0, '@FileNoun@^AY@CLS@@Quit@']]);
    expect(rowMoves(between, relaid(between, '^AY@CLS@@Quit@'), COLS)).toEqual([{ from: 4, until: 80, delta: -4 }]);
    const twice = lay([[0, '@Quit@@FileNoun@@Quit@']]);
    expect(rowMoves(twice, relaid(twice, '@Quit@@Quit@'), COLS)).toEqual([{ from: 8, until: 80, delta: -4 }]);
  });

  it('passed pos', () => {
    expect(lay([[0, '@POS:5@'], [10, '@POS:5@']]).map(({ width }) => width)).toEqual([4, 0]);
  });

  it('fill', () => {
    const [fill] = lay([[30, '@FILL:-@']]);
    expect(fill.width).toBe(49);
    expect(fill.parts[0]).toMatchObject({ shows: '-'.repeat(49), value: false });
    expect(lay([[70, '@FILL:\\x3d.@']])[0].parts[0].shows).toBe('=.=.=.=.=');
    expect(lay([[70, '@FILL:\\xC4\\315@']])[0].parts[0].shows).toBe('─═─═─═─═─'); // a byte is CP437's, as a board shows it
    expect(lay([[30, '@FILL:-|C@']])[0].width).toBe(20);
  });

  it('narrow drawing', () => {
    const { covered } = laidOut({ codes: { '30,0': { text: '@FILL:-@' } }, values: {}, cols: 40, lines: 1 });
    expect([...covered]).toEqual(range(30, 40));
  });

  it('center', () => {
    const out = laidOut({ codes: { '35,0': { text: '@CENTER@' } }, values: {}, cols: COLS, lines: 1 });
    expect([...out.covered]).toEqual(range(0, 35));
    expect(out.rows.get(0)).toEqual([{
      place: '35,0', col: 35, width: 0,
      parts: [{ kind: 'at', text: '@CENTER@', at: 0, width: 35, shows: ' '.repeat(35), value: false, name: 'CENTER' }],
    }]);

    const { cells } = row(`${' '.repeat(39)} Menu`);
    const before = lay([[35, '@CENTER@@FileNoun@']]);
    expect(ends(before)).toEqual([[35, 39]]);
    const floppy = rowAfter({ before, values: { FileNoun: 'Floppy' }, cells, cols: COLS });
    expect(floppy[0]).toMatchObject({ place: '35,0', col: 34, width: 6 });
    expect(floppy[0].parts.map(({ at, width, shows }) => [at, width, shows])).toEqual([[0, 34, ' '.repeat(34)], [34, 6, 'Floppy']]);
    expect(rowMoves(before, floppy, 44)).toEqual([{ from: 35, until: 39, delta: -1 }, { from: 39, until: 44, delta: 1 }]);
    expect(rowCopies(before, floppy, 44)).toEqual([{ source: 35, from: 38, until: 40 }]);
    expect(rowAfter({ before, values: { FileNoun: 'Files' }, cells, cols: COLS })[0].col).toBe(35);
    expect([centerPlace(9), centerPlace(11), centerPlace(80), centerPlace(90)]).toEqual([35, 34, 0, 0]);
  });

  it('center after a record', () => {
    const { cells } = row('  ');
    cells.splice(35, 9, ...row('Main Menu').cells.slice(0, 9));
    const laid = laidOut({ codes: { '2,0': { text: '@FileNoun@' }, '35,0': { text: '@CENTER@' } }, values: {}, cols: COLS, lines: 1 });
    const [file, center] = laid.rows.get(0);
    expect(center.parts[0]).toMatchObject({ at: 6, width: 29 });
    expect([...laid.covered]).toEqual([...range(2, 6), ...range(6, 35)]);
    expect([...laid.room]).toEqual(range(2, 6)); // the cells a @CENTER@ passes are the art's
    expect(laid.covered.size).toBe(file.width + center.parts[0].width);
    expect(callerCells(cells, COLS, laid).slice(2, 6).map(({ char }) => char).join('')).toBe('File');
  });

  it('centered row ending in a padded code', () => {
    // Protocol: @PROTNAME-L15@, centered as a board centers it: truncsp leaves 'Protocol: Zmodem', 16 cells, at 32.
    const values = { PROTNAME: 'Zmodem' };
    const protocol = row(`${' '.repeat(32)}Protocol:`);
    const before = lay([[32, '@CENTER@'], [42, '@PROTNAME-L15@']], values);
    const after = rowAfter({ before, values, cells: protocol.cells, cols: COLS });
    expect(ends(after)).toEqual(ends(before));
    expect(rowMoves(before, after, COLS)).toEqual([]);
    // Protocol: @POS:70@ pads with spaces truncsp takes off, leaving 'Protocol:', 9 cells, at 35.
    const pos = row(`${' '.repeat(35)}Protocol:`);
    const padded = lay([[35, '@CENTER@'], [45, '@POS:70@']]);
    const again = rowAfter({ before: padded, values: {}, cells: pos.cells, cols: COLS });
    expect(ends(again)).toEqual([[35, 35], [45, 69]]);
    expect(rowMoves(padded, again, COLS)).toEqual([]);
    // A Ctrl-A code after the padding keeps the spaces before it: 'Protocol: Zmodem' and 9 more, 25 cells, at 27.
    const colored = lay([[32, '@CENTER@'], [42, '@PROTNAME-L15@^AN']], values);
    expect(rowAfter({ before: colored, values, cells: protocol.cells, cols: COLS })[0].col).toBe(27);
  });

  it('edge cut', () => {
    expect([lay([[70, '@PROTNAME-L15@']])[0].width, lay([[79, '@PROTNAME-L15@']])[0].width]).toEqual([9, 0]);
  });

  it('overlap', () => {
    expect(lay([[2, '@PROTNAME-L15@'], [5, '@FileNoun@']])[1]).toMatchObject({ place: '5,0', col: 17, width: 4 });
  });
});

describe('laidOut and the caller', () => {
  it('ctrl-a only rows', () => {
    const { rows, covered } = laidOut({ codes: { '0,0': { text: '^AP' } }, values: {}, cols: COLS, lines: 1 });
    expect([rows.size, covered.size]).toEqual([0, 0]);
  });

  it("caller's view", () => {
    const { cells } = row('A      scan'); // A, then @FileNoun@'s four blank cells at 2, then " scan"
    cells[2] = { char: ' ', fg: '#ffff55', bg: '#0000aa' };
    const laid = laidOut({ codes: { '2,0': { text: '@FileNoun@' } }, values: {}, cols: COLS, lines: 1 });
    const seen = callerCells(cells, COLS, laid);
    expect(seen.slice(0, 11).map(({ char }) => char).join('')).toBe('A File scan');
    expect(seen.slice(2, 6).map(({ fg, bg }) => [fg, bg])).toEqual(Array(4).fill(['#ffff55', '#0000aa']));
    expect([seen[1], seen[6]]).toEqual([cells[1], cells[6]]);
    expect(cells[3].char).toBe(' ');
    const none = laidOut({ codes: { '0,0': { text: '^AP' } }, values: {}, cols: COLS, lines: 1 });
    expect(callerCells(cells, COLS, none)).toBe(cells);
  });

  it('a @CENTER@ leaves the cells it passes as they are', () => {
    const { cells } = row(`ab${' '.repeat(37)}hi`); // a board's cursor passes over the art before a centered line
    const laid = laidOut({ codes: { '39,0': { text: '@CENTER@' } }, values: {}, cols: COLS, lines: 1 });
    expect(laid.covered.has(0)).toBe(true);
    expect(callerCells(cells, COLS, laid).slice(0, 41)).toEqual(cells.slice(0, 41));
  });

  it('stops', () => {
    // A @FileNoun@ scan@POS:20@|
    const laid = lay([[2, '@FileNoun@'], [11, '@POS:20@']]);
    expect(laid[1].width).toBe(8);
    expect([stopOf(laid, 6, 1, COLS), stopOf(laid, 6, -1, COLS), stopOf(laid, 6, 9, COLS), stopOf(laid, 12, -1, COLS)])
      .toEqual([11, 11, COLS, COLS]);
    // A @POS:@ with no room is passed for the next one with room.
    const two = lay([[2, '@FileNoun@'], [11, '@POS:13@'], [20, '@POS:40@']]);
    expect(two.map(({ width }) => width)).toEqual([4, 1, 19]);
    expect(stopOf(two, 6, 2, COLS)).toBe(20);
  });

  it('a @POS:@ cut from the left', () => {
    expect([posShifted('^AP@POS:20@@FileNoun@', 5), posShifted('@POS:3@', 5), posShifted('@POSITION@', 5)]).toEqual(['^AP@POS:15@@FileNoun@', '@POS:1@', '@POSITION@']);
  });
});

describe('cleanCodeValues', () => {
  it('keeps a good name and value, and leaves out the rest', () => {
    expect(cleanCodeValues({ FileNoun: 'File' })).toEqual({ FileNoun: 'File' });
    for (const bad of [{ 'A B': 'x' }, { X: 'a@b' }, { X: '\x01' }, { X: 'y'.repeat(81) }, { X: '' }]) expect(cleanCodeValues(bad)).toEqual({});
    class Values { constructor() { this.X = 'y'; } }
    expect([cleanCodeValues([]), cleanCodeValues(null), cleanCodeValues(new Values())]).toEqual([{}, {}, {}]);
    expect(Object.isFrozen(cleanCodeValues({ X: 'y' }))).toBe(true);
  });

  it('stops under its JSON limit', () => {
    const many = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => [`N${i}`, 'value']));
    expect(JSON.stringify(cleanCodeValues(many)).length).toBeLessThanOrEqual(MOST_VALUES_JSON);
    expect(Object.keys(cleanCodeValues(many)).length).toBeGreaterThan(100);
  });
});
