// The color list: read, written and cleaned, caught up to the art, and written into a plain-text export's rows.
import { test, expect } from 'vitest';
import { caughtUp, cleanColorCodes, colorMap, colorText, countColorCodes, pipeRows, rowTail } from '../../src/lib/colorCodes.js';
import { PALETTES } from '../../src/lib/ColorUtils.js';
import { ANSI_OF_DOS } from '../../src/lib/XBinFile.js';

const color = (dos) => PALETTES.cga[ANSI_OF_DOS[dos]];
// Rows of [char, fgDos, bgDos], one after another.
const grid = (...rows) => rows.flat().map(([char, fg, bg]) => ({ char, fg: color(fg), bg: color(bg) }));
// A run of characters in one pair of colors (DOS numbers), gray on black unless said.
const run = (text, fg = 7, bg = 0) => Array.from(text, (char) => [char, fg, bg]);
const blank = (n) => run(' '.repeat(n));
const map = (text) => colorMap(text);

test('the list is read, written and cleaned', () => {
  expect(colorMap('0,0|07 5,0|16|15')).toEqual({ '0,0': { text: '|07' }, '5,0': { text: '|16|15' } });
  expect(colorText({ '5,1': { text: '|01' }, '9,0': { text: '|02' }, '2,1': { text: '|03' } })).toBe('9,0|02 2,1|03 5,1|01');
  expect(cleanColorCodes('3,0|07 x,1|07 01,0|07 4,0^AP 5,0|7 3,0|09 6,0|16|15 7,0')).toBe('3,0|07 6,0|16|15');
  expect([cleanColorCodes(7), cleanColorCodes(null), cleanColorCodes({})]).toEqual(['', '', '']);
  const many = Array.from({ length: 2001 }, (_, i) => `${i % 80},${Math.floor(i / 80)}|07`).join(' ');
  expect(countColorCodes(cleanColorCodes(many))).toBe(2000);
});

test('the map is frozen records, and the same string gives the same map', () => {
  const read = colorMap('0,0|07 5,0|16|15');
  expect(Object.isFrozen(read['0,0'])).toBe(true);
  expect(colorMap('0,0|07 5,0|16|15')).toBe(read);
});

test('a remembered chip the art agrees with stands as the file had it', () => {
  const cells = grid(run('ABCDEF', 4), blank(6));
  expect(caughtUp(map('0,0|04'), cells, 6, 2)).toEqual([{ col: 0, row: 0, text: '|04', own: true }]);
});

test('a chip that changes nothing stands', () => {
  const cells = grid(run('ABCDEF'), blank(6));
  expect(caughtUp(map('0,0|07|07'), cells, 6, 2)).toEqual([{ col: 0, row: 0, text: '|07|07', own: true }]);
});

const first = () => grid([...run('ABC', 4), ...run('DEF', 2)], blank(6));

test("a repainted cell's chip is replaced by the fewest codes, the background's first, and the file's chips past it stand", () => {
  const list = map('0,0|04 3,0|02');
  const repainted = first();
  repainted[0] = grid([['A', 15, 1]])[0];
  expect(caughtUp(list, repainted, 6, 2)).toEqual([
    { col: 0, row: 0, text: '|17|15', own: false },
    { col: 1, row: 0, text: '|16|04', own: false },
    { col: 3, row: 0, text: '|02', own: true },
  ]);
  const white = first();
  white[0] = grid([['A', 15, 0]])[0];
  expect(caughtUp(list, white, 6, 2)).toEqual([
    { col: 0, row: 0, text: '|15', own: false },
    { col: 1, row: 0, text: '|04', own: false },
    { col: 3, row: 0, text: '|02', own: true },
  ]);
});

test('a chip is made where the art changes color and none is remembered', () => {
  const cells = grid([...run('AB'), ...run('CD', 4), ...run('EF', 2)], blank(6));
  expect(caughtUp({}, cells, 6, 2)).toEqual([
    { col: 2, row: 0, text: '|04', own: false },
    { col: 4, row: 0, text: '|02', own: false },
  ]);
});

test('a remembered chip the art no longer needs is gone', () => {
  const cells = grid(run('ABCDEF'), blank(6));
  expect(caughtUp(map('2,0|04'), cells, 6, 2)).toEqual([]);
});

test('a blank cell needs only its background', () => {
  const cells = grid([...blank(3), ...run('DEF', 4)], blank(6));
  expect(caughtUp(map('0,0|04'), cells, 6, 2)).toEqual([{ col: 0, row: 0, text: '|04', own: true }]);
});

const tailGrid = () => grid([...run('AB', 4), ...blank(4)], [...run('CD'), ...blank(4)]);

test("a row's tail isn't compared, and a chip in it stands", () => {
  const cells = tailGrid();
  expect([rowTail(cells, 6, 0), rowTail(cells, 6, 1)]).toEqual([2, 2]);
  expect(caughtUp(map('0,0|04 2,0|07'), cells, 6, 2)).toEqual([
    { col: 0, row: 0, text: '|04', own: true },
    { col: 2, row: 0, text: '|07', own: true },
  ]);
});

test('colors carry across rows', () => {
  const cells = grid(run('ABCDEF', 4), run('GHIJKL', 4));
  expect(rowTail(cells, 6, 0)).toBe(6);
  expect(caughtUp({}, cells, 6, 2)).toEqual([{ col: 0, row: 0, text: '|04', own: false }]);
});

test('a bright background is 24 to 31', () => {
  const cells = grid([[' ', 7, 9], ...blank(5)], blank(6));
  expect(cells[0].bg.c).toBe(12);
  expect(caughtUp({}, cells, 6, 2)).toEqual([{ col: 0, row: 0, text: '|25', own: false }]);
});

test('a color with no CGA index is read as 0, so every chip is a pipe and two digits', () => {
  const cells = grid(run('ABC'), blank(3));
  cells[0] = { ...cells[0], fg: { ...color(4), c: undefined } };
  cells[1] = { ...cells[1], bg: { ...color(1), c: [0, 0, 170] } };
  cells[2] = { ...cells[2], fg: { hex: '#ffffff' } };
  const chips = caughtUp({}, cells, 3, 2);
  expect(chips).toEqual([
    { col: 0, row: 0, text: '|00', own: false },
    { col: 1, row: 0, text: '|07', own: false },
    { col: 2, row: 0, text: '|00', own: false },
  ]);
  for (const { text } of chips) expect(text).toMatch(/^(\|\d\d)+$/);
});

test('the chip at the end of the screen stands, and one off the grid is skipped', () => {
  const cells = grid(run('ABCDEF'), blank(6));
  expect(caughtUp(map('0,2|04 9,9|02 6,0|01 1,2|03'), cells, 6, 2)).toEqual([{ col: 0, row: 2, text: '|04', own: true }]);
});

test("undoing the repaint brings the file's chip back", () => {
  const list = map('0,0|04 3,0|02');
  const before = caughtUp(list, first(), 6, 2);
  expect(before).toEqual([{ col: 0, row: 0, text: '|04', own: true }, { col: 3, row: 0, text: '|02', own: true }]);
  const repainted = first();
  repainted[0] = grid([['A', 15, 1]])[0];
  expect(caughtUp(list, repainted, 6, 2)).not.toEqual(before);
  expect(caughtUp(list, first(), 6, 2)).toEqual(before);
});

test('pipeRows writes each row to its tail', () => {
  const cells = tailGrid();
  expect(pipeRows(cells, 6, 2, caughtUp(map('0,0|04 2,0|07'), cells, 6, 2))).toEqual({ rows: ['|04AB|07', 'CD'], end: '' });
  const hidden = grid([...run('A'), ['Z', 0, 0], ...run('B'), ...blank(3)]);
  expect(pipeRows(hidden, 6, 1, caughtUp({}, hidden, 6, 1))).toEqual({ rows: ['A B'], end: '' });
  const [lead] = grid([['中', 4, 0]]);
  const wide = [{ ...lead, wide: 'lead' }, { ...lead, wide: 'trail' }, ...grid(run('A'))];
  expect(pipeRows(wide, 3, 1, caughtUp({}, wide, 3, 1))).toEqual({ rows: ['|04中|07A'], end: '' });
  expect(pipeRows(cells, 6, 2, caughtUp(map('0,0|04 2,0|07 0,2|16|07'), cells, 6, 2))).toEqual({ rows: ['|04AB|07', 'CD'], end: '|16|07' });
});
