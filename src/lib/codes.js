// Synchronet's codes as plain text, and the map of where a drawing keeps them. A Ctrl-A code is byte 1 and the byte
// after it; it's written in caret notation (^A, then the letter or character), so a person can read and type it.

import { posShifted, recordParts } from './codeLayout.js';

export const MOST_CODE_TEXT = 256;
export const MOST_CODES_JSON = 16 * 1024;

// An @-code: a board puts text in its place (the caller's name, a count, a column to move to). It stays typed text. A
// board's own rule is @, anything but white space up to the next @; a letter first keeps ASCII shading out.
export const AT_CODE = /@[A-Za-z][^\s@]{0,126}@/g;

const CARET = 0x5e;

// Bytes 1 to 26 as ^A to ^Z, a caret as ^^, the printable ones as themselves; null when any other byte is there.
export function caretOf(bytes) {
  let text = '';
  for (const byte of bytes) {
    if (byte >= 1 && byte <= 26) text += `^${String.fromCharCode(64 + byte)}`;
    else if (byte === CARET) text += '^^';
    else if (byte >= 0x20 && byte <= 0x7e) text += String.fromCharCode(byte);
    else return null;
  }
  return text;
}

// The bytes caretOf wrote; null for a lone ^, a ^ before anything but A to Z or ^, or a character it can't hold.
export function bytesOfCaret(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === CARET) {
      const next = text[++i];
      if (next === '^') bytes.push(CARET);
      else if (next >= 'A' && next <= 'Z') bytes.push(next.charCodeAt(0) - 64);
      else return null;
    } else if (code >= 0x20 && code <= 0x7e) bytes.push(code);
    else return null;
  }
  return Uint8Array.from(bytes);
}

// A run's codes, each byte 1 and the byte after it; a " also takes an included file's name, up to a \ or /. Null when
// the run doesn't start at a byte 1, ends on one, or has a byte no code took.
export function splitCodes(bytes) {
  if (!bytes.length) return null;
  const codes = [];
  for (let i = 0; i < bytes.length; ) {
    if (bytes[i] !== 1 || i + 1 >= bytes.length) return null;
    let end = i + 2;
    if (bytes[i + 1] === 0x22) while (bytes[end] >= 0x20 && bytes[end] <= 0x7e && bytes[end] !== 0x5c && bytes[end] !== 0x2f) end++;
    codes.push(Uint8Array.from(Array.prototype.slice.call(bytes, i, end)));
    i = end;
  }
  return codes;
}

// What's typed in a code's box as the text to try: trimmed, a real byte 1 to 26 as its caret, a ^ before a small letter
// read as its capital (the character after ^A is left as typed: ^Ap isn't ^AP), and ^A put in front when it isn't
// there and the text isn't whole codes (@USER@^AP stays). Nothing, or ^A alone, is ''.
export function typedCode(text) {
  const read = Array.from(text.trim(), (c) => (c >= '\x01' && c <= '\x1a' ? `^${String.fromCharCode(64 + c.charCodeAt(0))}` : c))
    .join('').replace(/\^(.)/g, (pair, c) => (c >= 'a' && c <= 'z' ? `^${c.toUpperCase()}` : pair));
  const code = read.startsWith('^A') || recordParts(read) ? read : `^A${read}`;
  return code === '^A' ? '' : code;
}

// Every code in a record's text, Ctrl-A's and @-codes; 0 for a text that isn't whole codes.
export const countCodes = (text) => recordParts(text)?.length ?? 0;

export const countAll = (codes) => Object.values(codes).reduce((sum, record) => sum + countCodes(record.text), 0);

// The kinds of code, in the order everything lists them. A reader kind is read as the file is: ctrlA by a format that
// keeps codes (a plugin's, keptBy in plugins/formats.js), pipe colors by the art reader; a text kind is found in the
// art's text by its shape. A kind is its shapes and nothing else.
export const KINDS = Object.freeze([
  Object.freeze({ id: 'ctrlA', reader: true }), Object.freeze({ id: 'pipeColors', reader: true }), Object.freeze({ id: 'at', reader: true }),
  Object.freeze({ id: 'percent' }), Object.freeze({ id: 'mystic' }), Object.freeze({ id: 'enigma' }),
]);
export const KIND_IDS = KINDS.map(({ id }) => id);
export const TEXT_KINDS = ['percent', 'mystic', 'enigma'];
export const READER_KINDS = ['ctrlA', 'pipeColors', 'at'];
export const FOUND_KINDS = ['at', ...TEXT_KINDS]; // the shapes found in text

export const PIPE_COLOR = /\|\d\d/g;
export const PERCENT_CODE = /%DF[^\s%]{1,60}%|%XY\d{1,3};\d{1,3}%|%[A-Z]{2}(?:\d{1,2})?(?:\([0-9A-Za-z,]{0,40}\))*/g;
// Each longer form comes before the two-character one; two digits are never one of these (they're pipe colors').
export const MYSTIC_CODE = new RegExp([
  '\\|\\$[CLRT]\\d\\d', '\\|\\$[DXclr]\\d\\d.', '\\|\\[[ABCDXY]\\d\\d', '\\|(?:SF|IN|IS|RP|DI)\\d\\d', '\\|F[DL]\\d[A-Za-z]',
  '\\|HX[0-9A-Fa-f]{2}', '\\|CH.', '\\|DF[^\\s|]{1,60}\\|', '\\|#[BIVXYH].*#',
  '\\|(?!\\d\\d)[A-Z0-9$\\[\\-#&!][A-Z0-9#]',
].join('|'), 'g');
export const ENIGMA_FIELD = /\{[A-Za-z][A-Za-z0-9_.]*(?:![A-Za-z][A-Za-z0-9_.]*)?(?::[^}]{0,60})?\}/g;

const SHAPES = { at: AT_CODE, percent: PERCENT_CODE, mystic: MYSTIC_CODE, enigma: ENIGMA_FIELD };

// The codes of the kinds asked for typed in a line of text, as they stand there. Where two meet, the one that starts
// first is taken, and of two that start together the longer; a later one that starts inside it is left as text.
export function typedCodes(text, kinds = ['at']) {
  const all = FOUND_KINDS.filter((kind) => kinds.includes(kind)).flatMap((kind) =>
    Array.from(text.matchAll(SHAPES[kind]), (m) => ({ col: m.index, length: m[0].length, text: m[0], kind })));
  all.sort((a, b) => a.col - b.col || b.length - a.length);
  const found = [];
  let end = 0;
  for (const code of all) {
    if (code.col < end) continue;
    found.push(code);
    end = code.col + code.length;
  }
  return found;
}

// A grid's rows as text. A missing cell, or a character of more than one unit, counts as a space.
function rowsOf(cells, cols) {
  const rows = [];
  for (let row = 0; row * cols < cells.length; row++) {
    let line = '';
    for (let col = 0; col < cols; col++) {
      const char = cells[row * cols + col]?.char;
      line += char?.length === 1 ? char : ' ';
    }
    rows.push(line);
  }
  return rows;
}

// The same in a grid of cells, row by row.
export function typedCodesIn(cells, cols, kinds = ['at']) {
  return rowsOf(cells, cols).flatMap((line, row) => typedCodes(line, kinds).map((code) => ({ ...code, row })));
}

// The text kind whose shape the whole text is, the table's first when two are; null when none.
export function kindOfCode(text) {
  return FOUND_KINDS.find((kind) => Array.from(text.matchAll(SHAPES[kind])).some((m) => m.index === 0 && m[0].length === text.length)) ?? null;
}

// One or more pipe colors and nothing else.
export const isPipeColors = (text) => /^(?:\|\d\d)+$/.test(text);

// What a drawing's text holds of each kind that's found in text: pipe colors alone, the four text kinds together (so their
// counts add up to what checking them all would give). samples are the first three different texts.
export function scanKinds(cells, cols) {
  const out = Object.fromEntries(['pipeColors', ...FOUND_KINDS].map((id) => [id, { count: 0, samples: [] }]));
  const add = (id, text) => {
    out[id].count++;
    if (out[id].samples.length < 3 && !out[id].samples.includes(text)) out[id].samples.push(text);
  };
  for (const line of rowsOf(cells, cols)) {
    for (const m of line.matchAll(PIPE_COLOR)) add('pipeColors', m[0]);
    for (const { kind, text } of typedCodes(line, FOUND_KINDS)) add(kind, text);
  }
  return out;
}

// The kinds a drawing has are kept as one string of ids, a space apart.
export const kindsOf = (text) => cleanKinds(text).split(' ').filter(Boolean);
export const cleanKinds = (value) => {
  const ids = typeof value === 'string' ? value.split(/\s+/) : [];
  return KIND_IDS.filter((id) => ids.includes(id)).join(' ');
};
export const withKinds = (text, ids, on) => {
  const have = kindsOf(text);
  return cleanKinds((on ? [...have, ...ids] : have.filter((id) => !ids.includes(id))).join(' '));
};

// Whether the held file was read through its format, as Ctrl-A: one that keeps codes (keptBy), or one that took it
// though Phosphor reads its kind (guessed: an .asc the Synchronet plugin took, at any level) and wasn't asked to leave
// it (plain, which says nothing of a file that wasn't guessed). held: { guessed, reads: { plain }, keptBy }.
export const readThrough = (held) => !!held.keptBy || (held.guessed && !held.reads.plain);

// How Read reads the held file again, or null when it needn't. A reader's row that changed asks for the file read that
// way (pipe colors only when some were found in it, Ctrl-A only for a file a format took though Phosphor reads its kind,
// guessed); one that didn't keeps how it was last read, Ctrl-A through its format (readThrough). held: null with no
// file, or { pipes, ats, guessed, reads: { pipeColors, plain, atCodes }, keptBy }. The answer is the reader's options,
// { pipeColors, plain, atCodes }.
export function rereads({ on, next, held }) {
  if (!held) return null;
  const changed = (id) => on.includes(id) !== next.includes(id), wasCtrlA = readThrough(held);
  const pipeColors = changed('pipeColors') && held.pipes > 0 ? next.includes('pipeColors') : held.reads.pipeColors;
  const ctrlA = changed('ctrlA') && held.guessed ? next.includes('ctrlA') : wasCtrlA;
  const atCodes = changed('at') && held.ats > 0 ? next.includes('at') : !!held.reads.atCodes;
  if (pipeColors === held.reads.pipeColors && ctrlA === wasCtrlA && atCodes === !!held.reads.atCodes) return null;
  return { pipeColors, plain: held.guessed && !ctrlA, atCodes };
}

// A copy of the cells with each typed code's cells blanked to a space on its own colors: the art as a caller sees it.
// The array itself when there's nothing to blank.
export function hiddenCells(cells, typed, cols) {
  if (!typed.length) return cells;
  const out = cells.slice();
  for (const { col, row, length } of typed) {
    for (let c = col; c < col + length; c++) {
      const i = row * cols + c;
      if (out[i]) out[i] = { ...out[i], char: ' ' };
    }
  }
  return out;
}

export const placeKey = (col, row) => `${col},${row}`;

// The length of a map's JSON (each record a { text } alone), counted one entry at a time as the reader, cleanCodes and
// the store all count it against MOST_CODES_JSON: the opening brace, then each entry's key, colon and record with the
// comma or closing brace after it. An empty map counts 1, under its 2, which no limit is near.
export const codeEntrySize = (key, text) => JSON.stringify(key).length + JSON.stringify({ text }).length + 2;
export const codesSize = (codes) => Object.entries(codes).reduce((size, [key, { text }]) => size + codeEntrySize(key, text), 1);

// The map with a place's record set, or gone when its text is ''; itself when nothing changes.
export function withCode(codes, col, row, text) {
  const key = placeKey(col, row);
  if (codes[key]?.text === text || (!codes[key] && text === '')) return codes;
  const next = { ...codes };
  if (text === '') delete next[key];
  else next[key] = Object.freeze({ text });
  return next;
}

// A record moved to another place, its text after the one already there; itself when nothing moves.
export function movedCode(codes, from, to) {
  const fromKey = placeKey(from.col, from.row);
  const toKey = placeKey(to.col, to.row);
  if (!codes[fromKey] || fromKey === toKey) return codes;
  const next = { ...codes };
  delete next[fromKey];
  next[toKey] = Object.freeze({ text: (codes[toKey]?.text ?? '') + codes[fromKey].text });
  return next;
}

// The map with each of moves' records ([from key, to key or null for gone, ahead]) taken from its place and put at the
// other, after the record there (ahead: before it). They're settled in order, so one landing where an earlier one was
// refused joins it. A join good refuses leaves the record where it was. Itself when there are none.
function withMoves(codes, moves, good) {
  if (!moves.length) return codes;
  const next = { ...codes };
  for (const [from] of moves) delete next[from];
  for (const [from, to, ahead] of moves) {
    if (to === null) continue;
    const there = next[to]?.text, text = codes[from].text;
    if (there === undefined) next[to] = codes[from];
    else {
      const joined = ahead ? text + there : there + text;
      if (good(joined)) next[to] = Object.freeze({ text: joined });
      else next[from] = codes[from];
    }
  }
  return next;
}

const placeOf = (key) => key.split(',').map(Number);
// Whether the layer holds (own) a cell of row from from up to until.
const heldIn = (own, row, from, until) => {
  for (let col = from; col < until; col++) if (own(col, row)) return true;
  return false;
};

// A row's cells from fromCol moved by delta (typing's Insert, Backspace, Delete): the records on those the layer holds
// (own) go with them, settled from the leading edge; one on a cell a left shift covers stays, and one pushed past the
// last column goes to the start of the next row, ahead of what's there, since it came earlier. until: only the cells
// before it move, and the record at it (a @POS:@ taking up the difference) goes along when the layer holds a cell that
// moves or that the shift covers (a left one's before fromCol, a right one's from until). follows (its key): true or
// false decides whether a record goes, undefined leaves it to own and the rules above (the store decides every laid
// record, a @POS:@ at the stop among them, by laidFollows).
export function rowShifted(codes, row, fromCol, delta, cols, own, good = () => true, until = cols, follows = () => undefined) {
  if (!delta || (delta < 0 && fromCol < 1)) return codes;
  const carried = () => heldIn(own, row, fromCol + Math.min(delta, 0), until + Math.max(delta, 0));
  const moves = Object.keys(codes).flatMap((key) => {
    const [col, at] = placeOf(key);
    if (at !== row || col < fromCol || col >= cols || col > until || !(follows(key) ?? (col < until ? own(col, row) : carried()))) return [];
    const to = col + delta;
    return [[col, key, to < cols ? placeKey(to, row) : placeKey(0, row + 1), to >= cols]];
  });
  moves.sort(([a], [b]) => (delta > 0 ? b - a : a - b));
  // Pushed past the edge, the ones nearest it settle first, each going ahead of them: the earliest ends up first.
  return withMoves(codes, moves.map(([, ...move]) => move), good);
}

// Lines and columns moved (lineMoves' [{ span, from, dx, dy, stop }], as moveCells makes them): a record on a cell the
// layer holds (own), in a span, goes with it when it's in from and lands inside the span, and goes otherwise. A span cut
// at a @POS:@ (stop, its column) takes the record there along when the layer holds a cell of the span before it. The
// end of the screen is in no span. follows (its key): true or false decides whether a record goes, the stop's too, as
// for rowShifted.
export function linesMoved(codes, moves, own, good = () => true, follows = () => undefined) {
  const inside = (rect, col, row) => !!rect && col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1;
  const found = Object.keys(codes).flatMap((key) => {
    const [col, row] = placeOf(key);
    const move = moves.find(({ span, stop }) => inside(span, col, row) || (col === stop && row >= span.r0 && row <= span.r1));
    const stops = col === move?.stop;
    if (!move || !(follows(key) ?? (stops ? heldIn(own, row, move.span.c0, col) : own(col, row)))) return [];
    const to = [col + move.dx, row + move.dy];
    return [[col * move.dx + row * move.dy, key, stops || (inside(move.from, col, row) && inside(move.span, ...to)) ? placeKey(...to) : null, false]];
  });
  found.sort(([a], [b]) => b - a); // from the leading edge
  return withMoves(codes, found.map(([, ...move]) => move), good);
}

// A crop: each record moved by dc, dr and dropped outside cols by lines; the end of the screen, (0, linesBefore), stays
// the end, (0, lines). Cut from the left (dc < 0), each @POS:n@ pads to as many columns fewer (posShifted). Itself when
// nothing moves.
export function cropped(codes, dc, dr, cols, lines, linesBefore) {
  const end = placeKey(0, linesBefore), next = {};
  for (const [key, record] of Object.entries(codes)) {
    const [col, row] = key === end ? [0, lines] : placeOf(key).map((v, i) => v + (i ? dr : dc));
    if (key !== end && !(col >= 0 && col < cols && row >= 0 && row < lines)) continue;
    const text = dc < 0 ? posShifted(record.text, -dc) : record.text;
    next[placeKey(col, row)] = text === record.text ? record : Object.freeze({ text });
  }
  const keys = Object.keys(codes);
  return keys.length === Object.keys(next).length && keys.every((key) => next[key] === codes[key]) ? codes : next;
}
