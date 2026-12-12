// Synchronet's codes as plain text: caret notation, splitting a run, typed codes and the map of what's where.
import { test, expect } from 'vitest';
import assert from 'node:assert/strict';
import { TEXT_KINDS, READER_KINDS, bytesOfCaret, caretOf, cleanKinds, codesSize, countAll, countCodes, cropped, hiddenCells, isPipeColors, kindOfCode, kindsOf, linesMoved, movedCode, rereads, rowShifted, scanKinds, splitCodes, typedCode, typedCodes, typedCodesIn, withCode, withKinds } from '../../src/lib/codes.js';

const b = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test('caret notation writes a control byte as ^ and its letter and a caret twice, and reads back to the same bytes', () => {
  assert.equal(caretOf(b('\x01,')), '^A,');
  assert.equal(caretOf([1, 4]), '^A^D');
  assert.equal(caretOf([1, 0x5e]), '^A^^');
  assert.equal(caretOf(b('\x01"tide.msg')), '^A"tide.msg');
  for (const text of ['^A,', '^A^D', '^A^^', '^A"tide.msg', '^A,^A,^A,', '^A`']) assert.equal(caretOf(bytesOfCaret(text)), text);
  assert.deepEqual([caretOf([27]), caretOf([200]), caretOf([0])], [null, null, null]);
  assert.deepEqual([bytesOfCaret('^'), bytesOfCaret('^a'), bytesOfCaret('^A^'), bytesOfCaret('é')], [null, null, null, null]);
});

test('a run of codes splits into its codes, an included file taking its name', () => {
  assert.deepEqual(splitCodes(b('\x01,\x01"a b.msg\x01\x04\x01~')).map((code) => caretOf(code)), ['^A,', '^A"a b.msg', '^A^D', '^A~']);
  assert.deepEqual([splitCodes(b('hi')), splitCodes(b('\x01')), splitCodes(b('\x01,x')), splitCodes([])], [null, null, null, null]);
  assert.deepEqual([countCodes('^A,^A,^A,'), countCodes('^A"tide.msg'), countCodes('hello'), countCodes('')], [3, 1, 0, 0]);
  assert.equal(countAll({ '0,0': { text: '^A,^A,' }, '4,1': { text: '^A"x' } }), 3);
});

test('a typed code is found by its shape, within one row', () => {
  assert.deepEqual(typedCodes('Hi @ALIAS@, see @POS:28@x'), [{ col: 3, length: 7, text: '@ALIAS@', kind: 'at' }, { col: 16, length: 8, text: '@POS:28@', kind: 'at' }]);
  assert.deepEqual([typedCodes('a@b.c and d@e.f'), typedCodes('@1x@'), typedCodes('@@@@'), typedCodes('')], [[], [], [], []]);
  const row = (text) => Array.from(text, (char) => ({ char }));
  assert.deepEqual(typedCodesIn([...row('ab@X@   '), ...row('  @AB@ @')], 8), [{ col: 2, row: 0, length: 3, text: '@X@', kind: 'at' }, { col: 2, row: 1, length: 4, text: '@AB@', kind: 'at' }]);
  assert.deepEqual(typedCodesIn([...row('     @AB'), ...row('C@      ')], 8), []); // never across a row's end
  assert.deepEqual(typedCodesIn([{ char: '@' }, undefined, { char: 'A' }, { char: '@' }], 4), []); // a missing cell is a space
});

test('what\'s typed in a code\'s box is read as the code it means: ^A put in front, a real control byte and a small ^a as their carets', () => {
  const cases = [
    ['P', '^AP'], [',', '^A,'], ['  ^AP ', '^AP'], ['^aP', '^AP'], ['^Ap', '^Ap'], ['\x01P', '^AP'], ['\x01\x04', '^A^D'],
    ['^a^d', '^A^D'], ['"tide.msg', '^A"tide.msg'], ['^A,^A,', '^A,^A,'], ['', ''], ['^A', ''], [' ^a ', ''],
    ['@USER@', '@USER@'], ['^A@USER@', '^A@USER@'], // an @-code stays one; ^A before @ is Ctrl-A's
    ['@USER@^AP', '@USER@^AP'], // whole codes, an @-code first, stay as they are
  ];
  for (const [typed, text] of cases) assert.equal(typedCode(typed), text, JSON.stringify(typed));
});

test('the map is replaced on a change and is itself when nothing changes', () => {
  const one = withCode({}, 3, 1, '^A,');
  assert.deepEqual(one, { '3,1': { text: '^A,' } });
  assert.ok(Object.isFrozen(one['3,1']));
  assert.equal(withCode(one, 3, 1, '^A,'), one);
  assert.deepEqual(withCode(one, 3, 1, ''), {});
  assert.equal(withCode(one, 9, 9, ''), one);
  const two = withCode(one, 5, 2, '^AP');
  assert.deepEqual(movedCode(two, { col: 3, row: 1 }, { col: 5, row: 2 }), { '5,2': { text: '^AP^A,' } });
  assert.deepEqual(movedCode(two, { col: 3, row: 1 }, { col: 0, row: 0 }), { '0,0': { text: '^A,' }, '5,2': { text: '^AP' } });
  assert.equal(movedCode(two, { col: 7, row: 7 }, { col: 0, row: 0 }), two);
  assert.equal(movedCode(two, { col: 3, row: 1 }, { col: 3, row: 1 }), two);
});

test('hidden, a typed code\'s cells are spaces on their own backgrounds, and nothing else changes', () => {
  const cells = Array.from('a@X@b', (char, i) => ({ char, fg: { hex: '#fff' }, bg: { hex: i === 2 ? '#00a' : '#000' } }));
  const hidden = hiddenCells(cells, [{ col: 1, row: 0, length: 3 }], 5);
  assert.deepEqual(hidden.map((c) => c.char).join(''), 'a   b');
  assert.equal(hidden[2].bg, cells[2].bg);
  assert.equal(hidden[0], cells[0]);
  assert.equal(cells[1].char, '@'); // the cells given are untouched
  assert.equal(hiddenCells(cells, [], 5), cells);
});

const all = () => true, none = () => false;

test('a row shifting right carries the codes on cells that move; one pushed past the edge goes to the start of the next row', () => {
  const codes = { '1,0': { text: '^A,' }, '4,0': { text: '^AP' }, '7,0': { text: '^A~' }, '4,1': { text: '^A!' }, '0,1': { text: '^A#' } };
  assert.deepEqual(rowShifted(codes, 0, 3, 1, 8, all), { '1,0': { text: '^A,' }, '5,0': { text: '^AP' }, '0,1': { text: '^A~^A#' }, '4,1': { text: '^A!' } });
  assert.equal(rowShifted(codes, 0, 3, 1, 8, none), codes); // the layer holds none of those cells
  assert.equal(rowShifted(codes, 2, 0, 1, 8, all), codes);
  // two pushed past the edge go in their order, both ahead of what's there
  assert.deepEqual(rowShifted(codes, 0, 3, 2, 8, all), { '1,0': { text: '^A,' }, '6,0': { text: '^AP' }, '0,1': { text: '^A~^A#' }, '4,1': { text: '^A!' } });
  assert.deepEqual(rowShifted({ '6,0': { text: '^A,' }, '7,0': { text: '^A~' } }, 0, 0, 2, 8, all), { '0,1': { text: '^A,^A~' } });
});

test('a row shifting left carries the codes after the gap, and one on a removed cell stays, the moved one after it', () => {
  const codes = { '2,0': { text: '^A,' }, '3,0': { text: '^AP' }, '6,0': { text: '^A~' } };
  assert.deepEqual(rowShifted(codes, 0, 3, -1, 8, all), { '2,0': { text: '^A,^AP' }, '5,0': { text: '^A~' } });
  // a join the check would refuse leaves the mover where it was
  assert.deepEqual(rowShifted(codes, 0, 3, -1, 8, all, () => false), { '2,0': { text: '^A,' }, '3,0': { text: '^AP' }, '5,0': { text: '^A~' } });
  assert.equal(rowShifted(codes, 0, 0, -1, 8, all), codes); // nothing left of the row's start to pull into
});

test('a row shifting up to until carries the codes before it, and the one at it when anything the layer holds moves or is covered', () => {
  const codes = { '3,0': { text: '^AP' }, '6,0': { text: '@POS:20@' }, '9,0': { text: '^A,' } };
  assert.deepEqual(rowShifted(codes, 0, 2, 1, 12, all, undefined, 6), { '4,0': { text: '^AP' }, '7,0': { text: '@POS:20@' }, '9,0': { text: '^A,' } });
  const four = (col) => col === 4; // a cell with no code of its own
  assert.deepEqual(rowShifted(codes, 0, 2, -1, 12, four, undefined, 6), { '3,0': { text: '^AP' }, '5,0': { text: '@POS:20@' }, '9,0': { text: '^A,' } });
  assert.equal(rowShifted(codes, 0, 2, -1, 12, none, undefined, 6), codes); // nothing the layer holds moves, so neither does the @POS:@
  const five = (col) => col === 5; // the last cell before the @POS:@, taken by a Backspace at 6
  assert.deepEqual(rowShifted({ '6,0': { text: '@POS:20@' } }, 0, 6, -1, 12, five, undefined, 6), { '5,0': { text: '@POS:20@' } });
  // a right shift stopping where it starts covers the cell at until: the @POS:@ there goes when the layer holds it
  const six = (col) => col === 6;
  assert.deepEqual(rowShifted({ '6,0': { text: '@POS:20@' } }, 0, 6, 1, 12, six, undefined, 6), { '7,0': { text: '@POS:20@' } });
  assert.deepEqual(rowShifted({ '6,0': { text: '@POS:20@' } }, 0, 6, 1, 12, none, undefined, 6), { '6,0': { text: '@POS:20@' } });
});

test('lines and columns moved carry the codes on their cells, a deleted one\'s go, and the end of the screen follows nothing', () => {
  const codes = { '2,0': { text: '^A,' }, '2,1': { text: '^AP' }, '2,2': { text: '^A~' }, '0,3': { text: '^A!' } };
  const grid = { c0: 0, r0: 0, c1: 7, r1: 2 };
  const insertAt1 = [{ span: { ...grid, r0: 1 }, from: { ...grid, r0: 1 }, dx: 0, dy: 1 }]; // rows 1 and 2 go down one, row 2 off the grid
  assert.deepEqual(linesMoved(codes, insertAt1, all), { '2,0': { text: '^A,' }, '2,2': { text: '^AP' }, '0,3': { text: '^A!' } });
  const deleteAt1 = [{ span: { ...grid, r0: 1 }, from: { ...grid, r0: 2 }, dx: 0, dy: -1 }];      // row 1 goes, row 2 comes up
  assert.deepEqual(linesMoved(codes, deleteAt1, all), { '2,0': { text: '^A,' }, '2,1': { text: '^A~' }, '0,3': { text: '^A!' } });
  assert.equal(linesMoved(codes, insertAt1, none), codes);
  assert.equal(linesMoved(codes, [], all), codes);
  // one on a cell the layer doesn't hold stays, and one landing there goes after it, unless the two can't join
  const own = (col, row) => row !== 2;
  assert.deepEqual(linesMoved(codes, insertAt1, own), { '2,0': { text: '^A,' }, '2,2': { text: '^A~^AP' }, '0,3': { text: '^A!' } });
  assert.deepEqual(linesMoved(codes, insertAt1, own, () => false), codes);
  // a column cut at a @POS:@'s stop: the record there goes with the cells when the layer holds one before it
  const row = { '3,0': { text: '^AP' }, '6,0': { text: '@POS:20@' } };
  const insert = [{ span: { c0: 2, r0: 0, c1: 6, r1: 0 }, from: { c0: 2, r0: 0, c1: 6, r1: 0 }, dx: 1, dy: 0, stop: 6 }];
  assert.deepEqual(linesMoved(row, insert, (col) => col !== 6), { '4,0': { text: '^AP' }, '7,0': { text: '@POS:20@' } });
  const remove = [{ span: { c0: 2, r0: 0, c1: 5, r1: 0 }, from: { c0: 3, r0: 0, c1: 5, r1: 0 }, dx: -1, dy: 0, stop: 6 }];
  assert.deepEqual(linesMoved(row, remove, (col) => col === 4), { '3,0': { text: '^AP' }, '5,0': { text: '@POS:20@' } });
  assert.equal(linesMoved(row, insert, none), row);
  // the column just before the stop taken out: nothing moves, and the record at the stop comes back a cell
  const last = [{ span: { c0: 5, r0: 0, c1: 5, r1: 0 }, from: null, dx: -1, dy: 0, stop: 6 }];
  assert.deepEqual(linesMoved({ '6,0': { text: '@POS:20@' } }, last, (col) => col === 5), { '5,0': { text: '@POS:20@' } });
});

test('a crop moves the codes with the art and drops what\'s outside, the end of the screen staying the end', () => {
  const codes = { '1,0': { text: '^A,' }, '4,2': { text: '^AP' }, '0,5': { text: '^A~' } }; // 5 lines; the last is the end of the screen
  assert.deepEqual(cropped(codes, -2, -1, 4, 3, 5), { '2,1': { text: '^AP' }, '0,3': { text: '^A~' } });
  assert.equal(cropped(codes, 0, 0, 8, 5, 5), codes);
  // a @POS:@ is a column of the screen: cut from the left, it pads to as many columns fewer, at least 1
  const menu = { '6,0': { text: '@POS:20@' }, '9,0': { text: '^AP@POS:3@' }, '7,0': { text: '^A,' } };
  const cut = cropped(menu, -5, 0, 10, 1, 1);
  assert.deepEqual(cut, { '1,0': { text: '@POS:15@' }, '4,0': { text: '^AP@POS:1@' }, '2,0': { text: '^A,' } });
  assert.equal(cut['2,0'], menu['7,0']);
});

test('a map\'s size is its JSON\'s length', () => {
  for (const codes of [{ '0,0': { text: '^A,' } }, { '0,0': { text: '^A,' }, '12,345': { text: '^A"a "b" \\c.msg' } }]) assert.equal(codesSize(codes), JSON.stringify(codes).length);
});

const found = (text, kinds) => typedCodes(text, kinds).map(({ col, text: t, kind }) => [col, t, kind]);

test('each kind takes its shapes', () => {
  expect(found('Hi %UN, %TL1 %BT2(a,b)(c) %XY01;05% %DFwelcome%', ['percent']).map(([, t]) => t)).toEqual(['%UN', '%TL1', '%BT2(a,b)(c)', '%XY01;05%', '%DFwelcome%']);
  expect(found('|PA |UN |T1 |$C40 |$D10- |[X05 |SF12 |FD1a |HX0f |CHx |DFmenu| |#B#one#two#', ['mystic']).map(([, t]) => t))
    .toEqual(['|PA', '|UN', '|T1', '|$C40', '|$D10-', '|[X05', '|SF12', '|FD1a', '|HX0f', '|CHx', '|DFmenu|', '|#B#one#two#']);
  expect(found('{userName} {userName!styleFirstLower} {node.name:<20} {o}', ['enigma']).map(([, t]) => t))
    .toEqual(['{userName}', '{userName!styleFirstLower}', '{node.name:<20}', '{o}']);
});

test('what a shape leaves as text, and exactly what it takes of a near miss', () => {
  expect(found('|__| | | |--| |ab |12 |07', ['mystic'])).toEqual([]);            // box art; two digits are never Mystic's
  expect(found('{ } {-} {} {1}', ['enigma'])).toEqual([]);
  expect(found('100% % %a %Ab', ['percent'])).toEqual([]);
  expect(found('50%OFF', ['percent'])).toEqual([[2, '%OF', 'percent']]);        // the 50 and the last F stay text
  expect(found('|ID|NAME|', ['mystic'])).toEqual([[0, '|ID', 'mystic'], [3, '|NA', 'mystic']]);
});

test('only the kinds asked for are found, and two that meet settle by start, then length', () => {
  expect(found('@A@ %UN |PA', ['at'])).toEqual([[0, '@A@', 'at']]);
  expect(found('@A@ %UN |PA', [])).toEqual([]);
  expect(found('{a:%UN}', ['percent', 'enigma'])).toEqual([[0, '{a:%UN}', 'enigma']]);   // starts first
  expect(found('@UN%UN@', ['at', 'percent'])).toEqual([[0, '@UN%UN@', 'at']]);
});

test('a whole code names its kind', () => {
  expect(['@ALIAS@', '%UN', '|PA', '{userName}', '|07', 'P', '%UN x'].map(kindOfCode)).toEqual(['at', 'percent', 'mystic', 'enigma', null, null, null]);
  expect(['|07', '|16|07', '|7', '|07 ', ''].map(isPipeColors)).toEqual([true, true, false, false, false]);
});

test('the scan counts every text kind together and pipe colors alone', () => {
  const cells = [...'|07Hi %UN |PA  %UN |12'].map((char) => ({ char }));
  expect(scanKinds(cells, cells.length)).toEqual({
    pipeColors: { count: 2, samples: ['|07', '|12'] }, at: { count: 0, samples: [] },
    percent: { count: 2, samples: ['%UN'] }, mystic: { count: 1, samples: ['|PA'] }, enigma: { count: 0, samples: [] },
  });
});

test('the kinds a drawing has, as one string', () => {
  expect(cleanKinds('enigma at bogus at ctrlA')).toBe('ctrlA at enigma');
  expect([cleanKinds(7), cleanKinds(null), cleanKinds('')]).toEqual(['', '', '']);
  expect(kindsOf('ctrlA at')).toEqual(['ctrlA', 'at']);
  expect(withKinds('at', ['percent', 'ctrlA'], true)).toBe('ctrlA at percent');
  expect(withKinds('ctrlA at', ['at'], false)).toBe('ctrlA');
});

test('Read reads the held file again only when what its reader\'s rows ask differs from how it was last read', () => {
  // how a file was read, as readArt says it: its pipe colors, and Ctrl-A by Synchronet's format (keptBy), a file it took
  // though Phosphor reads its kind (guessed) read plain when it wasn't
  const file = (pipes, guessed, pipeColors, ctrlA) => ({ pipes, guessed, reads: { pipeColors, plain: guessed && !ctrlA }, keptBy: ctrlA ? { pluginId: 'phosphor.synchronet', formatId: 'ctrl-a' } : null });
  const plainFile = file(3, false, false, false), coloredFile = file(3, false, true, false);
  expect(rereads({ on: [], next: ['pipeColors'], held: null })).toBe(null); // no file: the kinds alone
  expect(rereads({ on: [], next: ['pipeColors', 'percent'], held: plainFile })).toEqual({ pipeColors: true, plain: false, atCodes: false });
  expect(rereads({ on: ['pipeColors', 'at'], next: ['at'], held: coloredFile })).toEqual({ pipeColors: false, plain: false, atCodes: false });
  expect(rereads({ on: ['pipeColors'], next: ['pipeColors', 'percent'], held: coloredFile })).toBe(null); // a text kind
  expect(rereads({ on: [], next: ['pipeColors'], held: file(0, false, false, false) })).toBe(null); // none found
  // a row unchanged keeps how the file was read: after Turn off codes, checking it again reads nothing again
  expect(rereads({ on: [], next: ['pipeColors'], held: coloredFile })).toBe(null);
  expect(rereads({ on: [], next: ['percent'], held: coloredFile })).toBe(null);
  // an .asc the Synchronet plugin took (guessed)
  const guessed = file(0, true, false, true);
  expect(rereads({ on: ['ctrlA', 'at'], next: ['at'], held: guessed })).toEqual({ pipeColors: false, plain: true, atCodes: false });
  expect(rereads({ on: ['at'], next: ['ctrlA', 'at'], held: file(0, true, false, false) })).toEqual({ pipeColors: false, plain: false, atCodes: false });
  // its kinds off and another row checked: still read as Ctrl-A
  expect(rereads({ on: [], next: ['pipeColors'], held: { ...guessed, pipes: 2 } })).toEqual({ pipeColors: true, plain: false, atCodes: false });
  // a .msg is always one: its Ctrl-A row never reads it again
  expect(rereads({ on: ['ctrlA', 'at'], next: ['at'], held: file(0, false, false, true) })).toBe(null);
  expect(rereads({ on: ['ctrlA'], next: [], held: { ...file(0, false, false, true), reads: { pipeColors: false, plain: true } } })).toBe(null); // plain asked of a .msg means nothing
  // an .asc a format with no measure took (Synchronet 1.0): read through it, though it keeps nothing (no keptBy)
  const older = { pipes: 0, guessed: true, reads: { pipeColors: false, plain: false }, keptBy: null };
  expect(rereads({ on: [], next: ['ctrlA'], held: older })).toBe(null);
  expect(rereads({ on: ['ctrlA'], next: [], held: older })).toEqual({ pipeColors: false, plain: true, atCodes: false });
});

test('an @-code is a reader\'s kind: counted as a part, typed as itself, and read again by Read', () => {
  assert.equal(countCodes('^AP@FileNoun@^AQ'), 3);
  assert.deepEqual([typedCode('@FileNoun@'), typedCode('^A@'), typedCode('P')], ['@FileNoun@', '^A@', '^AP']);
  assert.deepEqual([TEXT_KINDS, READER_KINDS], [['percent', 'mystic', 'enigma'], ['ctrlA', 'pipeColors', 'at']]);
  const keptBy = { pluginId: 'phosphor.synchronet', formatId: 'ctrl-a' };
  const held = (ats, atCodes = false) => ({ pipes: 0, ats, guessed: false, reads: { pipeColors: false, plain: false, atCodes }, keptBy });
  assert.deepEqual(rereads({ on: [], next: ['at'], held: held(2) }), { pipeColors: false, plain: false, atCodes: true });
  assert.deepEqual(rereads({ on: ['at'], next: [], held: held(2, true) }), { pipeColors: false, plain: false, atCodes: false });
  assert.equal(rereads({ on: [], next: ['at'], held: held(0) }), null);
});
