// A drawing's pipe colors: the list the file had, kept as one string, and what's shown and written, that list caught up
// to the art. Pipe numbers are DOS order; a cell's colors (fg.c, bg.c) are ANSI order, and ANSI_OF_DOS turns either into
// the other.
import { PIPE_COLOR, isPipeColors, placeKey } from './codes.js';
import { crlfBreaks, leftOut } from './codeLayout.js';
import { showsChar } from './Cells.js';
import { ANSI_OF_DOS } from './XBinFile.js';

export const MOST_COLOR_CODES = 2000;
export const MOST_COLOR_TEXT = 24 * 1024;

export const countColorCodes = (text) => text.match(PIPE_COLOR)?.length ?? 0;

// The records ([col, row, text]) that are a place as placeKey writes it and one or more pipe colors, a place's first
// alone, in reading order (row, then column).
function recordsOf(text) {
  const records = new Map();
  for (const record of text.split(/\s+/)) {
    const m = /^(\d+),(\d+)(.*)$/.exec(record);
    if (!m) continue;
    const col = Number(m[1]), row = Number(m[2]);
    if (placeKey(col, row) === `${m[1]},${m[2]}` && isPipeColors(m[3]) && !records.has(placeKey(col, row))) records.set(placeKey(col, row), [col, row, m[3]]);
  }
  return [...records.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

// The list as it may be kept: up to MOST_COLOR_CODES codes and MOST_COLOR_TEXT characters, taken in reading order, so
// what's lost is the end, as the reader loses it. A record that would pass either is left out and the ones after tried.
export function cleanColorCodes(value) {
  if (typeof value !== 'string') return '';
  const kept = [];
  let codes = 0, size = -1;
  for (const [col, row, text] of recordsOf(value)) {
    const record = `${col},${row}${text}`, count = countColorCodes(text);
    if (codes + count > MOST_COLOR_CODES || size + 1 + record.length > MOST_COLOR_TEXT) continue;
    kept.push(record);
    codes += count;
    size += 1 + record.length;
  }
  return kept.join(' ');
}

// The list as a map shaped as the kept codes' ({ 'col,row': { text } }, each record frozen), so their shift functions
// take it. The last string read is remembered: chips are worked out often from a list that rarely changes.
let lastText = '', lastMap = {};
export function colorMap(text) {
  if (text !== lastText) {
    lastMap = Object.fromEntries(recordsOf(text ?? '').map(([col, row, t]) => [placeKey(col, row), Object.freeze({ text: t })]));
    lastText = text;
  }
  return lastMap;
}

const placeOf = (key) => key.split(',').map(Number);
const byReading = ([a], [b]) => { const [ac, ar] = placeOf(a), [bc, br] = placeOf(b); return ar - br || ac - bc; };

export const colorText = (map) => Object.entries(map).sort(byReading).map(([key, { text }]) => key + text).join(' ');

const pipe = (n) => `|${String(n).padStart(2, '0')}`;

// The running colors ({ fg, bg }, pipe numbers) after a chip's codes: 0 to 15 a foreground, 16 to 31 a background (24 to
// 31 the bright ones), 32 to 99 nothing.
function applied(colors, text) {
  let { fg, bg } = colors;
  for (const [code] of text.matchAll(PIPE_COLOR)) {
    const n = Number(code.slice(1));
    if (n < 16) fg = n;
    else if (n < 32) bg = n - 16;
  }
  return { fg, bg };
}

// What a cell needs of the running colors, in pipe numbers: its background, and its foreground when it shows a character
// (fg undefined when it doesn't). A missing cell is a blank on black; a wide character's trail has its lead's colors, so
// it needs nothing (null).
function needsOf(cell) {
  if (!cell) return { bg: 0 };
  if (cell.wide === 'trail') return null;
  const bg = pipeOf(cell.bg);
  return showsChar(cell) && cell.char !== ' ' ? { fg: pipeOf(cell.fg), bg } : { bg };
}

// A color's pipe number. A color with no CGA index (c missing, or an [r, g, b] on a cell that isn't one of the 16) is
// read as 0, as the .ans writer reads it, so a chip is always a | and two digits.
function pipeOf(color) {
  const c = Number(color.c);
  return Number.isInteger(c) && c >= 0 && c < 16 ? ANSI_OF_DOS[c] : 0;
}

const meets = (colors, needs) => !needs || (colors.bg === needs.bg && (needs.fg === undefined || colors.fg === needs.fg));

// The first column of a row's tail: after its last cell that shows a character or has a background other than black.
// A file's short row never wrote those cells. cols when the row has none.
const isContent = (cell) => cell && ((showsChar(cell) && cell.char !== ' ') || pipeOf(cell.bg) !== 0);
export function rowTail(cells, cols, row) {
  for (let col = cols - 1; col >= 0; col--) if (isContent(cells[row * cols + col])) return col + 1;
  return 0;
}

// The chips to show and write, in reading order: the list caught up to the art, with the colors a caller's screen would
// have (gray on black to begin). In a row's tail a remembered chip stands. Before it, the remembered chip stands where it
// leaves the cell's needs met; where it doesn't it's replaced by the fewest codes from the colors before it to the cell's
// needs, the background's first, or by nothing when those colors already met them. The chip at the end of the screen,
// (0, lines), stands last; one anywhere else off the grid is skipped. own: the remembered chip, as the file had it.
export function caughtUp(map, cells, cols, lines) {
  const chips = [];
  let colors = { fg: 7, bg: 0 };
  for (let row = 0; row < lines; row++) {
    const tail = rowTail(cells, cols, row);
    for (let col = 0; col < cols; col++) {
      const text = map[placeKey(col, row)]?.text;
      const tried = text ? applied(colors, text) : colors;
      const needs = col < tail ? needsOf(cells[row * cols + col]) : null;
      if (meets(tried, needs)) {
        if (text) chips.push({ col, row, text, own: true });
        colors = tried;
        continue;
      }
      const codes = (colors.bg !== needs.bg ? pipe(16 + needs.bg) : '') + (needs.fg !== undefined && colors.fg !== needs.fg ? pipe(needs.fg) : '');
      if (codes) chips.push({ col, row, text: codes, own: false });
      colors = { fg: needs.fg ?? colors.fg, bg: needs.bg };
    }
  }
  const end = map[placeKey(0, lines)]?.text;
  if (end) chips.push({ col: 0, row: lines, text: end, own: true });
  return chips;
}

// A plain-text export's rows: each row's characters up to its tail, a chip's text before the cell it comes before, then
// the chips in the tail. A character is written as selectionText writes it: a cell that shows nothing is a space, and a
// wide character's trail adds nothing. end is the end of the screen's chip, or ''. laid (with @-codes on): each
// record's @-codes before the cell at its laid column, after a chip there, the row written up to it, and the cells
// they cover left out for the board to fill (the art a @CENTER@ passes over aside, leftOut); a row whose line break is
// a @CRLF@ (crlfBreaks) runs on into the next.
export function pipeRows(cells, cols, lines, chips, laid = null) {
  const at = new Map(chips.map(({ col, row, text }) => [placeKey(col, row), text]));
  const rows = [], skip = laid && leftOut(laid, cells, cols, (cell) => !isContent(cell));
  let carried = '';
  for (let row = 0; row < lines; row++) {
    const records = (laid?.rows.get(row) ?? []).map(({ col, width, parts }) => [col, parts.filter(({ kind }) => kind === 'at').map(({ text }) => text).join(''), width]).filter(([, text]) => text);
    const tail = Math.max(rowTail(cells, cols, row), ...records.map(([col]) => col));
    let line = '', k = 0;
    for (let col = 0; col < cols; col++) {
      line += at.get(placeKey(col, row)) ?? '';
      for (; k < records.length && records[k][0] <= col; k++) line += records[k][1];
      const cell = cells[row * cols + col];
      if (col < tail && !skip?.has(row * cols + col) && cell?.wide !== 'trail') line += cell && showsChar(cell) ? cell.char : ' ';
    }
    for (; k < records.length; k++) line += records[k][1];
    const reach = Math.max(tail, ...records.map(([col, , width]) => Math.min(cols, col + width)));
    if (row < lines - 1 && crlfBreaks(laid, row, tail, reach, cols)) carried += line;
    else { rows.push(carried + line); carried = ''; }
  }
  return { rows, end: at.get(placeKey(0, lines)) ?? '' };
}
