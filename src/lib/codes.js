// Synchronet's codes as plain text, and the map of where a drawing keeps them. A Ctrl-A code is byte 1 and the byte
// after it; it's written in caret notation (^A, then the letter or character), so a person can read and type it.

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
// there. Nothing, or ^A alone, is ''.
export function typedCode(text) {
  const read = Array.from(text.trim(), (c) => (c >= '\x01' && c <= '\x1a' ? `^${String.fromCharCode(64 + c.charCodeAt(0))}` : c))
    .join('').replace(/\^(.)/g, (pair, c) => (c >= 'a' && c <= 'z' ? `^${c.toUpperCase()}` : pair));
  const code = read.startsWith('^A') ? read : `^A${read}`;
  return code === '^A' ? '' : code;
}

export function countCodes(text) {
  const bytes = bytesOfCaret(text);
  return (bytes && splitCodes(bytes)?.length) || 0;
}

export const countAll = (codes) => Object.values(codes).reduce((sum, record) => sum + countCodes(record.text), 0);

// The codes typed in a line of text, as they stand there.
export function typedCodes(text) {
  return Array.from(text.matchAll(AT_CODE), (m) => ({ col: m.index, length: m[0].length, text: m[0] }));
}

// The same in a grid of cells, row by row. A missing cell, or a character of more than one unit, counts as a space.
export function typedCodesIn(cells, cols) {
  const found = [];
  for (let row = 0; row * cols < cells.length; row++) {
    let line = '';
    for (let col = 0; col < cols; col++) {
      const char = cells[row * cols + col]?.char;
      line += char?.length === 1 ? char : ' ';
    }
    for (const code of typedCodes(line)) found.push({ ...code, row });
  }
  return found;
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

// A row's cells from fromCol moved by delta (typing's Insert, Backspace, Delete): the records on those the layer holds
// (own) go with them, settled from the leading edge; one on a cell a left shift covers stays, and one pushed past the
// last column goes to the start of the next row, ahead of what's there, since it came earlier.
export function rowShifted(codes, row, fromCol, delta, cols, own, good = () => true) {
  if (!delta || (delta < 0 && fromCol < 1)) return codes;
  const moves = Object.keys(codes).flatMap((key) => {
    const [col, at] = placeOf(key);
    if (at !== row || col < fromCol || col >= cols || !own(col, row)) return [];
    const to = col + delta;
    return [[col, key, to < cols ? placeKey(to, row) : placeKey(0, row + 1), to >= cols]];
  });
  moves.sort(([a], [b]) => (delta > 0 ? b - a : a - b));
  // Pushed past the edge, the ones nearest it settle first, each going ahead of them: the earliest ends up first.
  return withMoves(codes, moves.map(([, ...move]) => move), good);
}

// Lines and columns moved (lineMoves' [{ span, from, dx, dy }], as moveCells makes them): a record on a cell the layer
// holds (own), in a span, goes with it when it's in from and lands inside the span, and goes otherwise. The end of the
// screen is in no span.
export function linesMoved(codes, moves, own, good = () => true) {
  const inside = (rect, col, row) => !!rect && col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1;
  const found = Object.keys(codes).flatMap((key) => {
    const [col, row] = placeOf(key), move = moves.find(({ span }) => inside(span, col, row));
    if (!move || !own(col, row)) return [];
    const to = [col + move.dx, row + move.dy];
    return [[col * move.dx + row * move.dy, key, inside(move.from, col, row) && inside(move.span, ...to) ? placeKey(...to) : null, false]];
  });
  found.sort(([a], [b]) => b - a); // from the leading edge
  return withMoves(codes, found.map(([, ...move]) => move), good);
}

// A crop: each record moved by dc, dr and dropped outside cols by lines; the end of the screen, (0, linesBefore), stays
// the end, (0, lines). Itself when nothing moves.
export function cropped(codes, dc, dr, cols, lines, linesBefore) {
  const end = placeKey(0, linesBefore), next = {};
  for (const [key, record] of Object.entries(codes)) {
    const [col, row] = key === end ? [0, lines] : placeOf(key).map((v, i) => v + (i ? dr : dc));
    if (key === end || (col >= 0 && col < cols && row >= 0 && row < lines)) next[placeKey(col, row)] = record;
  }
  const keys = Object.keys(codes);
  return keys.length === Object.keys(next).length && keys.every((key) => next[key] === codes[key]) ? codes : next;
}
