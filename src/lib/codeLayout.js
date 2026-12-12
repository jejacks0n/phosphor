// A row of code records laid out as a board prints it: one cursor along the row, each record's codes taking their cells
// from its place, the cells a caller sees there, and the row laid again when a value changes. The one place a width is
// decided; one code alone is src/lib/atCodes.js's (see docs/layers.md, Codes).
import { AT_TOKEN, SCREEN, parseAtCode, printed, printsNothing, valueOf } from './atCodes.js';
import { CP437, isCp437 } from './Cp437.js';
import { bytesOfCaret, placeKey, splitCodes } from './codes.js';

export const AT = new RegExp(AT_TOKEN.source, 'y'); // sticky: set lastIndex before each exec
// One Ctrl-A code in caret notation: ^A and the byte after it, an included file's " taking its name up to a \ or /.
const CTRL_A = /\^A(?:"(?:\^\^|[^\\/^])*|\^[A-Z^]|[^^])/y;
export const CENTER = '@CENTER@';
export const TAKES_UP = /^@(?:POS|FILL):/;

// A record's text cut into its codes in order, each Ctrl-A one as splitCodes cuts it; null when anything is left over.
export function recordParts(text) {
  const parts = [];
  for (let i = 0; i < text.length; i += parts.at(-1).text.length) {
    AT.lastIndex = CTRL_A.lastIndex = i;
    const at = AT.exec(text)?.[0];
    const piece = at ?? CTRL_A.exec(text)?.[0];
    if (!piece || (!at && splitCodes(bytesOfCaret(piece) ?? [])?.length !== 1)) return null;
    parts.push({ kind: at ? 'at' : 'ctrlA', text: piece });
  }
  return parts;
}

export const hasAtPart = (text) => !!recordParts(text)?.some(({ kind }) => kind === 'at');

// A @FILL:@'s text as C writes an escape: \n, \t, \\, \xHH, octal, a byte as CP437 shows it (\xC4 a ─).
const ESCAPES = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const unescaped = (s) => s.replace(/\\(x[\dA-Fa-f]{1,2}|[0-7]{1,3}|.)/g, (_, e) => {
  if (e.length > 1 && e[0] === 'x') return CP437[parseInt(e.slice(1), 16)];
  return /^[0-7]/.test(e) ? CP437[parseInt(e, 8) & 0xff] : (ESCAPES[e] ?? e);
});

// One part at column at: what the caller sees there (its length the part's width), whether a placeholder can fill it,
// and an @-code's name. @POS:n@ pads to column n (1-based), @FILL:x@ repeats x to the last column but one (a |C one
// leaves as many columns as it starts from), and @CENTER@ takes nothing here.
function measure({ kind, text }, at, values) {
  if (kind !== 'at') return { shows: '', value: false };
  const code = parseAtCode(text), { name } = code;
  if (name.startsWith('POS:')) {
    return { shows: ' '.repeat(Math.max(0, (parseInt(name.slice(4), 10) || 0) - 1 - at)), value: false, name };
  }
  if (name.startsWith('FILL:')) {
    const x = unescaped(name.slice(5)), margin = code.align === 'center' ? Math.max(1, at) : 1;
    const width = x ? Math.max(0, SCREEN - margin - at) : 0;
    return { shows: x.repeat(Math.ceil(width / (x.length || 1))).slice(0, width), value: false, name };
  }
  return { shows: printed(code, valueOf(code, values), at), value: code.shows === null && !printsNothing(name), name };
}

export const partWidth = (part, at, values) => measure(part, at, values).shows.length;

// One part at column at: its width, and where it ends in a centered line's length, as center() takes the line after
// truncsp: a code's text without its trailing spaces, a Ctrl-A code's place; null for a part that shows nothing there.
export function partSpan(part, at, values) {
  const { shows } = measure(part, at, values), shown = shows.trimEnd().length;
  return { width: shows.length, end: part.text !== CENTER && (part.kind === 'ctrlA' || shown) ? at + shown : null };
}

// A centered line of len cells begins here (terminal.h's center()).
export const centerPlace = (len) => (len < SCREEN ? Math.floor((SCREEN - len) / 2) : 0);

// A record (its key place) laid from col: its parts one after another, a @CENTER@ covering the cells from the end of
// the record before it (from) up to it, so two records never share a cell.
function layRecord(place, col, parts, values, from) {
  let cursor = col;
  const laid = parts.map(({ kind, text }) => {
    const at = cursor, m = measure({ kind, text }, at, values);
    cursor += m.shows.length;
    if (text === CENTER) return { kind, text, at: from, width: col - from, ...m, shows: ' '.repeat(col - from) };
    return { kind, text, at, width: m.shows.length, ...m };
  });
  return { place, col, width: cursor - col, parts: laid };
}

// A row's records ([[col, text], …]) laid in column order, each from its own column or the end of the one before it.
export function layRow({ row, records, values }) {
  let end = 0;
  return [...records].sort(([a], [b]) => a - b).map(([col, text]) => {
    const laid = layRecord(placeKey(col, row), Math.max(col, end), recordParts(text) ?? [], values, end);
    end = laid.col + laid.width;
    return laid;
  });
}

// Every row with an @-code in a record, laid, the cells (row * cols + col) the codes cover, and of those the codes'
// room (docs/model.md R19): all but the cells a @CENTER@ passes, which are the art's.
export function laidOut({ codes, values, cols, lines }) {
  const byRow = new Map();
  for (const [key, { text }] of Object.entries(codes)) {
    const [col, row] = key.split(',').map(Number);
    if (row < lines) byRow.set(row, [...(byRow.get(row) ?? []), [col, text]]);
  }
  const rows = new Map(), covered = new Set(), room = new Set();
  for (const [row, records] of byRow) {
    if (!records.some(([, text]) => hasAtPart(text))) continue;
    const laid = layRow({ row, records, values });
    rows.set(row, laid);
    for (const { parts } of laid) {
      for (const { text, at, width } of parts) {
        for (let c = at; c < Math.min(at + width, cols); c++) {
          covered.add(row * cols + c);
          if (text !== CENTER) room.add(row * cols + c);
        }
      }
    }
  }
  return { rows, covered, room };
}

// The cells a writer leaves out for the board to fill: those the codes cover, but for the art before a @CENTER@ up to
// its last cell that isn't blank (blank(cell)), which a board's cursor passes over and leaves showing.
export function leftOut({ rows, covered }, cells, cols, blank) {
  let out = covered;
  for (const [row, laid] of rows) {
    for (const { parts } of laid) {
      for (const { text, at, width } of parts) {
        if (text !== CENTER) continue;
        let last = Math.min(at + width, cols) - 1;
        while (last >= at && blank(cells[row * cols + last])) last--;
        if (last >= at && out === covered) out = new Set(covered);
        for (let c = at; c <= last; c++) out.delete(row * cols + c);
      }
    }
  }
  return out;
}

const endsInCrlf = (laid) => laid?.parts.at(-1)?.text === '@CRLF@';

// Whether a @CRLF@ is a row's line break, so a writer writes none of its own: the row's last record ends in one with
// nothing written after it (end: where its written cells end), or the row reaches the width (reach), where a board has
// wrapped, and the next row's record at its first column ends in one, as a reader keys a @CRLF@ there.
export function crlfBreaks(laid, row, end, reach, cols) {
  const last = laid?.rows.get(row)?.at(-1), next = laid?.rows.get(row + 1)?.[0];
  return (endsInCrlf(last) && end <= last.col) || (reach >= cols && next?.col === 0 && endsInCrlf(next));
}

// A copy of the cells with what the caller sees in each code's cells, in the colors of its first cell; the array itself
// when no code covers a cell. A @CENTER@ prints nothing, so the cells it passes are as they are.
export function callerCells(cells, cols, { rows, covered }) {
  if (!covered.size) return cells;
  const out = cells.slice();
  for (const [row, laid] of rows) {
    for (const { parts } of laid) {
      for (const { text, at, width, shows } of parts) {
        if (text === CENTER) continue;
        const first = cells[row * cols + at];
        for (let c = at; c < Math.min(at + width, cols); c++) {
          const i = row * cols + c;
          if (out[i]) out[i] = { ...out[i], char: shows[c - at], fg: first.fg, bg: first.bg };
        }
      }
    }
  }
  return out;
}

// The row laid again after a change: each run of art between records keeps its length, so a record is laid where the
// runs before it leave the cursor; a @POS:@ or @FILL:@ takes up the difference and a @CENTER@ centers again. A record's
// col is its new column (its place stays its key). cells are needed for a @CENTER@ alone: its length, as center() takes
// it after truncsp, runs from its place to the last cell that isn't a space, the end of a code's text without its
// trailing spaces, or a Ctrl-A code (the spaces before one stay), whichever is latest.
export function rowAfter({ before, values, cells, cols }) {
  const flow = (centered, place) => before.reduce((after, laid, i) => {
    const prev = before[i - 1], last = after[i - 1], end = last ? last.col + last.width : 0;
    const col = i === centered ? place : prev ? end + laid.col - (prev.col + prev.width) : laid.col;
    return [...after, layRecord(laid.place, Math.max(col, end), laid.parts, values, end)];
  }, []);
  const after = flow(-1);
  const c = before.findIndex(({ parts }) => parts.some(({ text }) => text === CENTER));
  if (c < 0) return after;
  const row = Number(before[c].place.split(',')[1]);
  let end = after[c].col;
  for (const { parts } of after.slice(c)) {
    for (const part of parts) end = Math.max(end, partSpan(part, part.at, values).end ?? end);
  }
  for (let col = cols - 1; col >= before[c].col + before[c].width; col--) {
    const char = cells[row * cols + col]?.char;
    if (!char || char === ' ') continue;
    const k = before.findLastIndex((laid) => laid.col + laid.width <= col);
    end = Math.max(end, col + 1 + after[k].col + after[k].width - (before[k].col + before[k].width));
    break;
  }
  return flow(c, centerPlace(end - after[c].col));
}

// A record's parts that take cells of their own, the code's colors in the first (a @CENTER@'s are the art's), each paired
// with the one it is among the record's parts before the change, by its text in order (so one taken out of the middle,
// or put in, leaves the others their own cells): the cell it was laid from (from: a new one's is the cell it comes
// before, in the columns before the change), the cells it keeps (kept), and where it's laid now (at, width).
const ownCells = ({ kind, text }) => kind === 'at' && text !== CENTER;
function pairedParts(was, now) {
  const before = was.parts.filter(ownCells), shift = now.col - was.col, taken = new Set();
  return now.parts.filter(ownCells).map(({ text, at, width }) => {
    const i = before.findIndex((part, j) => !taken.has(j) && part.text === text), old = before[i];
    taken.add(i);
    return old ? { from: old.at, kept: Math.min(old.width, width), at, width }
      : { from: Math.min(Math.max(at - shift, was.col), was.col + was.width), kept: 0, at, width };
  });
}

// The runs a change moves, in the columns before it, until exclusive: each part's cells it keeps, by its own change
// (never past rowEnd: a code's room past the edge isn't art), and the art after each record up to the next one (or
// rowEnd), by its end's change; runs that meet with one change are one. Cells before the first record never move.
export function rowMoves(before, after, rowEnd) {
  const runs = [], add = (from, until, delta) => {
    const last = runs.at(-1);
    if (!delta || until <= from) return;
    if (last?.until === from && last.delta === delta) last.until = until;
    else runs.push({ from, until, delta });
  };
  before.forEach((laid, k) => {
    for (const { from, kept, at } of pairedParts(laid, after[k])) add(from, Math.min(from + kept, rowEnd - Math.max(0, at - from)), at - from);
    const from = laid.col + laid.width;
    add(from, before[k + 1]?.col ?? rowEnd, after[k].col + after[k].width - from);
  });
  return runs;
}

// The cells a change gives a part that it had none in before: a room that grows, or a new part (docs/model.md R19), each
// taking what its first cell held before the change (source, in the columns before it), as a part's colors are its
// first cell's: [{ source, from, until }], from and until where it's laid now, until exclusive and never past rowEnd.
export const rowCopies = (before, after, rowEnd) => before.flatMap((laid, k) => pairedParts(laid, after[k]).flatMap(({ from, kept, at, width }) => {
  const until = Math.min(at + width, rowEnd);
  return from < rowEnd && at + kept < until ? [{ source: from, from: at + kept, until }] : [];
}));

// Where a row's cells moving by delta from fromCol stop: the first @POS:@ or @FILL:@ at or after it with room for delta
// (any one, moving left); cols with none.
export function stopOf(laid, fromCol, delta, cols) {
  for (const { parts } of laid) {
    for (const { text, at, width } of parts) {
      if (at >= fromCol && TAKES_UP.test(text) && (delta < 0 || width >= delta)) return at;
    }
  }
  return cols;
}

// A record's text with each @POS:n@ for a crop that takes dc columns off the left: n - dc, at least 1, so the art after
// it stays the cell after its padding.
export const posShifted = (text, dc) => (recordParts(text) ?? []).map(({ text: part }) => part.replace(/^@POS:(\d+)/, (_, n) => `@POS:${Math.max(1, n - dc)}`)).join('') || text;

export const MOST_VALUE_TEXT = 80;
export const MOST_VALUES_JSON = 8 * 1024;
const printable = (c) => (c >= ' ' && c <= '~') || (c > '\x7f' && isCp437(c));

// Placeholder values from outside (a file, a room, the browser's storage) as a drawing may hold them: a name of 1 to
// 126 characters with no white space or @, a value of printable text with no @, frozen. Entries past MOST_VALUES_JSON
// are left out, the ones after them still taken.
export function cleanCodeValues(value) {
  const clean = {};
  if (value === null || typeof value !== 'object') return Object.freeze(clean);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return Object.freeze(clean);
  let size = 1;
  for (const [name, text] of Object.entries(value)) {
    if (!/^[^\s@]{1,126}$/.test(name) || typeof text !== 'string' || !text.length || text.length > MOST_VALUE_TEXT || text.includes('@') || ![...text].every(printable)) continue;
    const entry = JSON.stringify(name).length + JSON.stringify(text).length + 2;
    if (size + entry > MOST_VALUES_JSON) continue;
    size += entry;
    clean[name] = text;
  }
  return Object.freeze(clean);
}
