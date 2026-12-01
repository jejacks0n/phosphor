/**
 * Reads a text-art file (.ans, .utf8ans, .asc, .msg, .txt, .nfo, .diz; an XBin or BinaryText goes to XBinFile.js) into cells, the way a terminal would show it:
 * a cursor, wrapping at the file's width, and the escape sequences art files use (cursor moves,
 * clear, erase and colors), and in a Synchronet Ctrl-A file its codes, byte 1 and a character. Nothing here
 * touches the store; the caller decides what to do with the cells.
 */
import { CP437 } from './Cp437.js';
import { cellWidth, graphemes } from './CharWidth.js';
import { PALETTES } from './ColorUtils.js';
import { MAX_CELLS, MAX_COLS, MAX_LINES } from './Cells.js';
import { artEndOf, readSauce } from './Sauce.js';
import { isXBin, readBinaryText, readXBin } from './XBinFile.js';
import { t } from '@/i18n';
import { formatList, formatNumber } from '@/i18n/format';

export const ART_EXTENSIONS = ['ans', 'utf8ans', 'asc', 'msg', 'txt', 'nfo', 'diz', 'xb', 'bin'];

const extensionOf = (name) => /\.([^./\\]+)$/.exec(name ?? '')?.[1].toLowerCase() ?? '';
export const isArtFile = (name) => ART_EXTENSIONS.includes(extensionOf(name));

// The Ctrl-A codes a drawing can't keep, by kind, in the order the note names them. A control byte after byte 1 is an
// access code too, " an included file, and any code not named anywhere is other.
const LEFT_OUT = { pause: 'PQ', delay: ',;.', dateTime: 'DT', access: '!@#$%^&*()', hotSpot: '~', include: '"', boardColors: 'UVX', other: 'S' };
// A Synchronet Ctrl-A file: byte 1, then a character saying what it does. A .msg always is one; an .asc is when, before
// any SAUCE record, a byte 1 comes before a color or attribute code, or there are two or more and every one comes before
// a printable code Synchronet names (a file of access gates alone). A control or high byte after byte 1 doesn't count
// for that: plain art puts a ☺ before a line end, another ☺ or a block. Else its byte 1 is a ☺, as it always was.
const COLOR_CODES = 'KRGYBMCWHIEN01234567';
const NAMED_CODES = COLOR_CODES + '-_+F<[]/?\\LJ>\'`AZ' + Object.values(LEFT_OUT).join(''); // letters either case
export function isCtrlA(bytes, name) {
  const ext = extensionOf(name);
  if (ext !== 'asc') return ext === 'msg';
  const end = artEndOf(bytes);
  let codes = 0, named = 0;
  for (let i = 0; i < end; i++) {
    if (bytes[i] !== 1) continue;
    codes++;
    const code = ++i < end ? bytes[i] : 0, c = String.fromCharCode(code).toUpperCase();
    if (code > 26 && code < 128 && COLOR_CODES.includes(c)) return true;
    if (code > 26 && code < 128 && NAMED_CODES.includes(c)) named++;
  }
  return codes > 1 && named === codes;
}

// An @-code: a board puts text in its place (the caller's name, a count, a column to move to). It stays typed text. A
// board's own rule is @, anything but white space up to the next @; a letter first keeps ASCII shading out.
const AT_CODE = /@[A-Za-z][^\s@]{0,126}@/g;

// The note on opening a Ctrl-A file: what was left out, by kind, and the @-codes shown as text. '' when there's nothing to say.
export function ctrlANote({ leftOut, atCodes }) {
  const total = Object.values(leftOut).reduce((sum, n) => sum + n, 0);
  const kinds = Object.keys(LEFT_OUT).filter((kind) => leftOut[kind]).map((kind) => t(`document.ctrlA.kinds.${kind}`, { count: leftOut[kind] }, leftOut[kind]));
  return [
    total && t('document.ctrlA.leftOut', { list: formatList(kinds) }, total),
    atCodes && t('document.ctrlA.atCodes', { count: atCodes }, atCodes),
  ].filter(Boolean).join(' ');
}

// A mail program's .msg (Outlook's) starts with these bytes.
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const fail = (userMessage) => { throw Object.assign(new Error(userMessage), { userMessage }); };

const CGA = PALETTES.cga.map((c) => c.hex.toLowerCase());
const VGA = PALETTES.vga.map((c) => c.hex.toLowerCase());
const hex2 = (n) => Math.max(0, Math.min(255, n | 0)).toString(16).padStart(2, '0');
const DEFAULT_FG = CGA[7], DEFAULT_BG = CGA[0];

// Bytes below 0x20 that are controls; every other byte shows as its CP437 glyph.
const CONTROLS = new Set([7, 8, 9, 10, 13, 26, 27]);

// The text as one string per character: UTF-8 when the file is (another kind when it's valid UTF-8 with a multi-byte
// sequence), else CP437 a byte at a time. A .utf8ans is UTF-8 even with a stray bad byte (a �), at most one for every
// 20 good characters past ASCII. More, and it's no UTF-8 at all (an .ans renamed, say, where a block and a shade can
// pass for a UTF-8 pair), so it reads as an .ans does, saying so (notUtf8). A Ctrl-A file is always CP437.
function decode(bytes, name, ctrlA) {
  const utf8 = extensionOf(name) === 'utf8ans';
  let text = null, notUtf8 = false;
  if (!ctrlA) try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!utf8 && !bytes.some((byte) => byte >= 0x80)) text = null; // valid UTF-8 with a high byte has a multi-byte sequence (a BOM is one)
  } catch {
    if (utf8) {
      const loose = new TextDecoder().decode(bytes), count = (re) => (loose.match(re) ?? []).length;
      if (count(/\uFFFD/g) * 20 <= count(/[^\p{ASCII}\uFFFD]/gu)) text = loose;
      else notUtf8 = true;
    }
  }
  if (text !== null) return { items: graphemes(text), cp437: false, notUtf8 };
  return { items: Array.from(bytes, (byte) => (CONTROLS.has(byte) ? String.fromCharCode(byte) : CP437[byte])), cp437: true, notUtf8 };
}

export function readArtFile(bytes, name, knownBlocks) {
  const none = { ctrlA: false, leftOut: {}, atCodes: 0 }; // what an XBin or BinaryText leaves out: nothing
  if (isXBin(bytes) || extensionOf(name) === 'xb') return { ...readXBin(bytes, name, knownBlocks), ...none }; // by its bytes, whatever the name; a .xb without them is broken
  if (extensionOf(name) === 'bin') return { ...readBinaryText(bytes, name), ...none };
  if (extensionOf(name) === 'msg' && OLE.every((byte, k) => bytes[k] === byte)) fail(t('document.notCtrlA', { name }));
  const sauce = readSauce(bytes);
  const ctrlA = isCtrlA(bytes, name);
  const art = bytes.subarray(0, artEndOf(bytes)); // a CP437 file's items are its bytes, one for one
  const { items, cp437, notUtf8 } = decode(art, name, ctrlA);
  const fixed = sauce && sauce.dataType === 1 && sauce.width > 0 ? sauce.width : extensionOf(name) === 'ans' || notUtf8 || ctrlA ? 80 : 0; // 0: no wrapping

  const end = items.indexOf('\x1a');
  const crOnly = !items.slice(0, end < 0 ? items.length : end).some((item) => item === '\n' || item === '\r\n'); // no LF in the art: a CR ends the line

  const lines = new Map(); // row -> sparse array of cells
  let widest = 0; // the widest line reached, used when there's no fixed width
  let maxRow = -1; // the last line a character or erase reached
  let wrote = false, over = false;
  let depth = 0; // the deepest color a cell got: 0 the 16 colors, 1 one of the other 240, 2 a 24-bit one
  let col = 0, row = 0, pending = false, saved = [0, 0];
  let bold = false, blink = false, inverse = false, fg = { i: 7 }, bg = { i: 0 };
  let blinked = false, iceCode = null; // whether SGR 5 or 6 came, and the last ESC[?33h (true) or ESC[?33l (false)
  let pen = null; // fg and bg as a cell gets them; cleared when the colors change
  let usedE = false; // whether a Ctrl-A E came: a bright background that's always bright
  const stack = []; // the colors a Ctrl-A + kept, for its - to bring back
  const leftOut = Object.fromEntries(Object.keys(LEFT_OUT).map((kind) => [kind, 0])); // the Ctrl-A codes left out, by kind

  const colsNow = () => fixed || widest;
  const tooBig = () => colsNow() > MAX_COLS || maxRow + 1 > MAX_LINES || colsNow() * (maxRow + 1) > MAX_CELLS;
  const failTooBig = () => fail(t('document.artTooBig', {
    cols: colsNow(), rows: maxRow + 1, maxCols: MAX_COLS, maxLines: formatNumber(MAX_LINES), maxCells: formatNumber(MAX_CELLS),
  }));
  // A file with no width stops at the first limit it passes. One with a width is read to the end for its true size, but stops keeping cells.
  const checkSize = () => {
    if (!tooBig()) return;
    if (!fixed) failTooBig();
    over = true;
  };

  const colors = () => {
    if (pen) return pen;
    const f = fg.hex ? fg : { hex: CGA[bold && fg.i < 8 ? fg.i + 8 : fg.i], depth: 0 };
    const b = bg.hex ? bg : { hex: CGA[blink && bg.i < 8 ? bg.i + 8 : bg.i], depth: 0 };
    const d = Math.max(f.depth, b.depth);
    pen = inverse ? { fg: b.hex, bg: f.hex, fgIndex: b.index, bgIndex: f.index, depth: d } : { fg: f.hex, bg: b.hex, fgIndex: f.index, bgIndex: b.index, depth: d };
    return pen;
  };

  const setCell = (c, char, trail = false) => {
    if (over) return;
    const { fg: f, bg: b, fgIndex, bgIndex, depth: d } = colors();
    let line = lines.get(row);
    if (!line) lines.set(row, line = []);
    if (!trail && c > 0 && line[c - 1] && cellWidth(line[c - 1].char) === 2) line[c - 1] = { ...line[c - 1], char: ' ' }; // its trail is gone
    line[c] = { char, fg: f, bg: b, ...(fgIndex !== undefined && { fgIndex }), ...(bgIndex !== undefined && { bgIndex }) };
    depth = Math.max(depth, d);
  };

  const put = (char, width) => {
    if (fixed && (pending || (col + width > fixed && col > 0))) { col = 0; row++; }
    pending = false;
    setCell(col, char);
    if (width === 2 && (!fixed || col + 1 < fixed)) setCell(col + 1, ' ', true); // the trail
    wrote = true;
    maxRow = Math.max(maxRow, row);
    widest = Math.max(widest, col + width);
    checkSize();
    col += width;
    if (fixed && col >= fixed) { col = fixed - 1; pending = true; }
  };

  // ESC[K: the cursor to the end of the line; ESC[1K: the start through the cursor; ESC[2K: the whole line.
  const erase = (mode) => {
    const from = mode === 1 || mode === 2 ? 0 : col;
    const to = Math.min(mode === 1 ? col + 1 : Infinity, fixed || widest); // cells past widest are blank, so a far cursor never makes the walk long
    if (!over) for (let c = from; c < to; c++) setCell(c, ' '); // past the limits nothing is kept, so skip the walk
    wrote = true;
    maxRow = Math.max(maxRow, row);
    checkSize();
  };

  const clampCol = (c) => Math.max(0, fixed ? Math.min(fixed - 1, c) : c);

  const sgr = (params) => {
    pen = null;
    for (let k = 0; k < params.length; k++) {
      const p = params[k];
      if (p === 0) { bold = blink = inverse = false; fg = { i: 7 }; bg = { i: 0 }; }
      else if (p === 1) bold = true;
      else if (p === 22) bold = false;
      else if (p === 5 || p === 6) blink = blinked = true;
      else if (p === 25) blink = false;
      else if (p === 7) inverse = true;
      else if (p === 27) inverse = false;
      else if (p >= 30 && p <= 37) fg = { i: p - 30 };
      else if (p === 39) fg = { i: 7 };
      else if (p >= 40 && p <= 47) bg = { i: p - 40 };
      else if (p === 49) bg = { i: 0 };
      else if (p >= 90 && p <= 97) fg = { hex: CGA[p - 82], depth: 0 };
      else if (p >= 100 && p <= 107) bg = { hex: CGA[p - 92], depth: 0 };
      else if (p === 38 || p === 48) {
        let color = null;
        if (params[k + 1] === 5) {
          const n = params[k + 2];
          if (n >= 0 && n < 256) color = { hex: VGA[n], depth: n < 16 ? 0 : 1 }; // the 16 are CGA's, as a CGA .utf8ans writes them
          // 16 and 231 are fixed black and white, 0 and 15 the terminal's own (its theme's): the same colors, so the cell
          // keeps the index, for the export to write back (effectiveColor).
          if (color && VGA.indexOf(VGA[n]) !== n) color.index = n;
          k += 2;
        } else if (params[k + 1] === 2) {
          const [r, g, b] = params.slice(k + 2, k + 5);
          if (b !== undefined) color = { hex: '#' + hex2(r) + hex2(g) + hex2(b), depth: 2 };
          k += 4;
        }
        if (color) { if (p === 38) fg = color; else bg = color; }
      }
    }
  };

  const csi = (params, final) => {
    const n = (params[0] || 1);
    switch (final) {
      case 'A': row = Math.max(0, row - n); pending = false; break;
      case 'B': row += n; pending = false; break;
      // DOS wrapped as the last column was written, so art that runs past the edge moves right from the next line's start.
      case 'C': if (pending) { col = 0; row++; } col = clampCol(col + n); pending = false; break;
      case 'D': col = clampCol(col - n); pending = false; break;
      case 'H': case 'f': row = (params[0] || 1) - 1; col = clampCol((params[1] || 1) - 1); pending = false; break;
      case 's': saved = [col, row]; break;
      case 'u': [col, row] = saved; pending = false; break;
      case 'J':
        if (params[0] === 2) { lines.clear(); maxRow = -1; widest = 0; wrote = over = false; depth = 0; col = row = 0; pending = false; }
        break;
      case 'K': erase(params[0]); break;
      case 'm': sgr(params.length ? params : [0]); break;
    }
  };

  const back = () => { col = Math.max(0, col - 1); pending = false; }; // a backspace, and Ctrl-A <
  const newline = () => { col = 0; row++; pending = false; };

  // A Ctrl-A code, by the byte at k after byte 1 (the byte, not its glyph). The colors and attributes change the state
  // the escape codes do, and the cursor and screen codes move and clear as theirs do. The codes a drawing can't keep are
  // counted by kind, the text after them reading on. Returns the last byte the code took, or -1 where the art ends: at
  // Z, or a byte 1 with nothing after it.
  const ctrlACode = (k) => {
    const code = art[k];
    if (code === undefined || code === 0x5a) return -1;
    const c = String.fromCharCode(code), up = c.toUpperCase();
    pen = null;
    if (code >= 128) csi([code - 127], 'C'); // cursor right, as a board sends ESC[nC
    else if (code >= 1 && code <= 26) leftOut.access++; // an access gate; the text it gates shows
    else if ('KRGYBMCW'.includes(up)) fg = { i: 'KRGYBMCW'.indexOf(up) };
    else if (c >= '0' && c <= '7') bg = { i: +c };
    else if (up === 'H' || c === 'F') bold = true;
    else if (up === 'I') blink = blinked = true;
    else if (up === 'E') blink = usedE = true;
    else if (up === 'N') sgr([0]);
    else if (c === '+') stack.push({ fg, bg, bold, blink, inverse });
    else if (c === '-' && stack.length) ({ fg, bg, bold, blink, inverse } = stack.pop());
    else if (c === '-' || c === '_') { if (blink || bg.i !== 0 || (c === '-' && bold)) sgr([0]); } // only with something to turn off
    else if (c === '<') back();
    else if (c === '[') { col = 0; pending = false; } // a carriage return, never a new line as a lone CR can be
    else if (c === ']') csi([], 'B'); // down a line, keeping the column
    // A newline when the column is past 0. At a pending wrap the column is the last, so the wrap is taken and nothing more.
    else if (c === '/' || c === '?') { if (pending || col > 0) newline(); if (c === '?') newline(); }
    else if (up === 'L') csi([2], 'J');
    else if (up === 'J') { erase(0); if (maxRow > row) for (const r of lines.keys()) if (r > row) lines.delete(r); } // the height stays
    else if (c === '>') erase(0);
    else if (c === '\'' || (c === '`' && !(art[k + 1] >= 0x20))) csi([], 'H'); // ` is home before a control or the end
    else if (c === '`') leftOut.hotSpot++; // a hot spot; the character after it shows
    else if (up === 'A') put(CP437[1], 1);
    else if (c === '"') { // an included file, its name up to \, / or a control
      leftOut.include++;
      while (art[k + 1] >= 0x20 && art[k + 1] <= 0x7e && art[k + 1] !== 0x5c && art[k + 1] !== 0x2f) k++;
    } else if (!'\\zf'.includes(c)) leftOut[Object.keys(LEFT_OUT).find((kind) => LEFT_OUT[kind].includes(up)) ?? 'other']++; // \ (it only acts under 80 columns), z and f do nothing
    return k;
  };

  const single = (item) => (item.length === 1 ? item.charCodeAt(0) : -1);

  let i = 0;
  for (; i < items.length; i++) {
    const item = items[i];
    const code = single(item);
    if (ctrlA && art[i] === 1) {
      const last = ctrlACode(i + 1);
      if (last < 0) break;
      for (let k = i; k <= last; k++) items[k] = '\x01'; // a code's own characters are never part of an @-code
      i = last;
      continue;
    }
    if (code === 27) {
      if (items[i + 1] !== '[') { i++; continue; } // ESC x
      let j = i + 2, text = '';
      while (j < items.length && single(items[j]) >= 0x20 && single(items[j]) <= 0x3f) text += items[j++];
      const final = single(items[j] ?? '');
      if (final < 0x40 || final > 0x7e) { i = j - 1; continue; } // not a sequence after all
      if (!/^[?=<>]/.test(text)) csi(text === '' ? [] : text.split(';').map((s) => parseInt(s, 10) || 0), items[j]);
      else if (text === '?33' && (items[j] === 'h' || items[j] === 'l')) iceCode = items[j] === 'h';
      i = j;
    } else if (code === 26) break;
    else if (code === 10 || (code === 13 && crOnly)) newline();
    else if (code === 13 || item === '\r\n') { col = 0; pending = false; if (item === '\r\n') { row++; } }
    else if (code === 9) { col = clampCol((col & ~7) + 8); pending = false; }
    else if (code === 8) back();
    else if (code === 7) continue;
    else {
      const width = cp437 ? 1 : cellWidth(item);
      if (width) put(item, width);
    }
  }

  const cols = colsNow(), rows = maxRow + 1;
  if (!wrote || !cols) fail(t('document.artEmpty'));
  if (tooBig()) failTooBig();

  const cells = new Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const line = lines.get(r);
    for (let c = 0; c < cols; c++) cells[r * cols + c] = line?.[c] ?? { char: ' ', fg: DEFAULT_FG, bg: DEFAULT_BG };
  }
  // iCE colors: whether a bright background (blink, SGR 5, kept as bright) shows bright or blinks. A Ctrl-A file that
  // uses E is on, as E is always a bright background on a board. Else the record says (its flag, bit 0), so an export
  // writes it back as it came. With none, a UTF-8 file is on (its bright backgrounds are colors of their own), and a
  // CP437 one is on with ESC[?33h, else off when it blinks, as on DOS, and on when it never does (nothing in it blinks
  // either way).
  const iceColors = usedE || (sauce ? sauce.iceColors : !cp437 || (iceCode ?? !blinked));
  // What the note on opening says: the kinds left out (only those seen), and the @-codes in the art, up to where it ended.
  const left = Object.fromEntries(Object.entries(leftOut).filter(([, n]) => n));
  const atCodes = ctrlA ? (items.slice(0, i).join('').match(AT_CODE) ?? []).length : 0;
  return { cols, rows, cells, sauce, palette: ['cga', 'vga', 'none'][depth], notUtf8, iceColors, text: !cp437, ctrlA, leftOut: left, atCodes }; // text: read as UTF-8, so its characters are text (BitmapFont.fromText), not bytes
}
