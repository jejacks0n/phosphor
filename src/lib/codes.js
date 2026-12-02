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
