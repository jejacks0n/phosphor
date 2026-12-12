/**
 * Handles exporting the character buffer to various ANSI file formats (.ans, .utf8ans).
 * Supports standard ANSI SGR, legacy iCE colors via SAUCE, and modern 256-color UTF-8 output.
 */
import { Sauce } from './Sauce.js';
import { ansByte, cp437Substitute } from './Cp437.js';
import { PALETTES } from './ColorUtils.js';
import { FormatError } from './FormatError.js';
import { CENTER, crlfBreaks, leftOut, recordParts } from './codeLayout.js';
import { countAll, countCodes, placeKey } from './codes.js';
import { CODES_LEVEL } from '@/plugins/manifest.js';

const utf8Encoder = new TextEncoder();

const toBytes = (input) => Array.from(input).map((b) => b.charCodeAt(0));

// A palette color's index (VGA's 256, CGA's 16), 0 for a color without one.
const indexOf = (color) => (Number.isInteger(Number(color.c)) ? Number(color.c) : 0);

// A character's UTF-8 bytes, worked out once per character (a file is a character per cell).
const utf8Bytes = new Map();
const utf8Of = (char) => {
  let bytes = utf8Bytes.get(char);
  if (!bytes) utf8Bytes.set(char, bytes = utf8Encoder.encode(char));
  return bytes;
};

const isByte = (n) => Number.isInteger(n) && n >= 0 && n <= 255;
const MOST_CODE_BYTES = 4096;
// The character as CellWriter.cell writes it: a trail, or a cell whose colors match, is a space.
export const shown = (cell) => (cell.wide === 'trail' || cell.fg.hex === cell.bg.hex ? ' ' : cell.char);

// What a format is handed to write with: whole bytes, and text in ASCII (anything else is the format's mistake).
const outOf = (output) => Object.freeze({
  bytes(...bytes) {
    if (!bytes.every(isByte)) throw new FormatError('out');
    output.pushAll(bytes);
  },
  text(text) {
    if (typeof text !== 'string' || [...text].some((c) => c.codePointAt(0) > 127)) throw new FormatError('out');
    output.pushAll(toBytes(text));
  },
});

// The byte a format writes for a character, or null: its own chars count, then CP437's .ans bytes but for the
// characters it cannot write. A UTF-8 format writes any character.
export const formatByte = (write) => (char) => {
  if (write.chars?.[char]) return write.chars[char][0];
  if (write.text === 'utf8') return utf8Of(char)[0];
  return write.cannot?.includes(char) ? null : ansByte(char);
};

const CRLF = [13, 10];
// A back-quote code kept (a hot spot), as caretOf writes it: it marks the character after it, so it goes last in its
// record, and a laid record's is written with the next cell written.
const BACK_QUOTE = '^A`';
// A cell a row leaves out at its end: one that shows nothing on black, as a board's screen is where nothing's written
// (a space's foreground isn't seen; a new canvas's cells are hidden ones).
const BLACK = PALETTES.cga[0].hex.toLowerCase();
const isBlank = (cell) => !cell || ((cell.wide === 'trail' || cell.fg.hex === cell.bg.hex || cell.char === ' ') && cell.bg.hex.toLowerCase() === BLACK);

// A record's codes as a file writes them: each @-code (Synchronet's, which Phosphor lays out) its own characters, and
// each run of other codes between them one piece the format's code writes (text); the whole text one piece when the
// layout can't cut it (another format's codes). every: false for a file that writes the @-codes alone.
function piecesOf(parts, every = true) {
  const pieces = [];
  for (const part of parts) {
    if (part.kind === 'at') pieces.push({ at: part });
    else if (!every) continue;
    else if (pieces.at(-1)?.text) pieces.at(-1).text += part.text;
    else pieces.push({ text: part.text });
  }
  return pieces;
}
const ascii = (text) => Array.from(text, (c) => c.charCodeAt(0));

// Where a file writes a drawing's codes (a place's 'col,row' to its { text }), so the bytes and the Export dialog's
// count can't disagree. A record goes with the cell at its place (CellWriter.cell) and the one at the end of the screen
// after the last row's line end; one anywhere else off the grid, or on no cell, isn't written (unwritten). every: a
// format that writes codes, which writes every part of a record; Phosphor's own .ans and .utf8ans write the @-codes of
// laid rows and the end of the screen's alone, the rest unwritten. laid (the store's laidCodes, with @-codes on): a row
// with an @-code is written as a board prints it, each record at its laid column, an @-code that takes cells after its
// first cell's colors, so the board prints it in them, and the cells the codes cover left out (skip, the art a
// @CENTER@ passes over aside) for the board to fill; a back-quote last is held for the next cell written, whose
// character it marks. screen: a format's, the board's width: in a drawing wider than it every row's blank cells at its
// end are left out too. plans: how each such row is written: its cells up to end (the blank ones at its end left out,
// but one on a last row with nothing else, so a reader counts the row), its records, how far it reaches, and whether
// it's centered. Placeholders are never written.
function placedCodes(cols, rows, cells, codes, { laid = null, every = true, screen = null } = {}) {
  const at = new Map(); // a cell's index -> the text of the record at it
  const plans = new Map(); // a row -> { end, records, reach, centered }
  const skip = laid && leftOut(laid, cells, cols, isBlank);
  let end = null, unwritten = 0;
  for (const [key, { text }] of Object.entries(codes ?? {})) {
    const [col, row] = key.split(',').map(Number), i = row * cols + col;
    const onGrid = /^\d+,\d+$/.test(key) && key === placeKey(col, row) && col < cols && row < rows; // as placeKey writes it
    if (key === placeKey(0, rows)) end = text;
    else if (onGrid && laid?.rows.has(row)) continue; // with its row's layout
    else if (every && onGrid && cells[i]) at.set(i, text);
    else unwritten += countCodes(text); // at no cell, or an .ans's on a row with none laid
  }
  if (end !== null && !every) unwritten += countCodes(end) - (recordParts(end)?.filter(({ kind }) => kind === 'at').length ?? 0);
  for (let row = 0; row < rows; row++) {
    const laidRow = laid?.rows.get(row) ?? [];
    if (!laidRow.length && !(screen && cols > screen)) continue;
    const base = row * cols, covered = (x) => !!skip?.has(base + x);
    let last = cols - 1; // the last cell that shows something or has a record, the cells a code covers aside
    while (last >= 0 && (covered(last) || (isBlank(cells[base + last]) && !at.has(base + last)))) last--;
    const plan = { end: last + 1, records: [], reach: 0, centered: false };
    for (const { col, width, parts: all } of laidRow) {
      const parts = all.filter(({ kind }) => every || kind === 'at');
      unwritten += all.length - parts.length; // an .ans's codes that aren't @-codes
      plan.centered ||= parts.some(({ text }) => text === CENTER);
      let quote = null;
      if (parts.at(-1)?.text === BACK_QUOTE) {
        let next = col;
        while (next < cols && covered(next)) next++;
        if (next < cols && cells[base + next]) { // else it's written where it is, as at the end of the screen
          quote = parts.pop().text;
          plan.end = Math.max(plan.end, next + 1);
        }
      }
      if (!parts.length && !quote) continue;
      plan.end = Math.max(plan.end, col);
      plan.reach = Math.max(plan.reach, Math.min(cols, col + width));
      plan.records.push({ col, pieces: piecesOf(parts), quote });
    }
    plan.reach = Math.max(plan.reach, plan.end);
    if (row === rows - 1 && !plan.reach) plan.end = plan.reach = 1;
    plans.set(row, plan);
  }
  return { at, end, unwritten, plans, skip };
}

// The file's bytes as they're written, in a Uint8Array that doubles as it fills: an export can be
// tens of MB, and an array of numbers would take several times that.
class Bytes {
  #buffer = new Uint8Array(1 << 16);
  length = 0;

  push(...bytes) {
    this.pushAll(bytes);
  }

  pushAll(bytes) {
    if (this.length + bytes.length > this.#buffer.length) {
      const grown = new Uint8Array(Math.max(this.#buffer.length * 2, this.length + bytes.length));
      grown.set(this.#buffer.subarray(0, this.length));
      this.#buffer = grown;
    }
    this.#buffer.set(bytes, this.length);
    this.length += bytes.length;
  }

  get bytes() {
    return this.#buffer.subarray(0, this.length);
  }
}


// Cells as bytes, one after another: an art file's colors, as few as say what changed, and its characters.
export class CellWriter {
  output = new Bytes();
  #utf8;
  #colorMode;
  #active = { fg: { hex: null }, bg: { hex: null }, blink: false, bold: false };
  #leadAsSpace = false;
  #format;
  #base;
  #info;
  #out;
  unwritten = 0; // the kept codes the format's code left out

  // format: a format's `write` part, which says the colors, the text and every code in between; info is what it's told
  // (AnsiFile#toBlob's). Without one, the colors are SGR codes.
  constructor({ utf8 = false, colorMode = 'none', iceColors = true, format = null, info = {} } = {}) {
    if (format) {
      utf8 = format.text === 'utf8';
      colorMode = { cga: 'cga', vga: 'vga', any: 'none' }[format.colors];
      this.#out = outOf(this.output);
      this.#base = info;
      this.#atRow(0);
    }
    this.#utf8 = utf8;
    this.#colorMode = colorMode;
    this.#format = format;
    this.sgr = this.sgr.bind(this);
    // CGA in CP437 writes a bright background as blink (5). With iCE colors, SAUCE's flag says to show it bright, and
    // ESC[?33h says the same to a viewer that ignores SAUCE but knows it (SyncTERM, some BBS terminals); without, both
    // leave it blinking, so the record and the code never disagree.
    if (colorMode === 'cga' && !utf8 && iceColors && !format) this.output.pushAll(toBytes('\x1b[?33h'));
  }

  // What a format's calls are told: info, at the row being written.
  #atRow(row) {
    this.#info = Object.freeze({ ...this.#base, row });
  }

  // The colors that changed, as SGR numbers: a format says them its own way. A format's calls are plain functions:
  // `this` is undefined, as for a reader's.
  sgr(...codes) {
    if (this.#format) return this.#format.color.call(undefined, this.#out, codes, this.#info);
    this.output.push(27, 91, ...toBytes(codes.join(';')), 109);
  }

  // A format's start, the end of row `row` (the next is written after it), and the end of the last.
  start() {
    this.#format.start?.call(undefined, this.#out, this.#info);
  }

  // At level 4 a row's end, and the end after the last row, are told the row's facts: how far its written text reaches,
  // whether a code centers it and whether a code broke the line (the whole row, no and no when not given).
  #rowInfo(facts) {
    return this.#format.level >= CODES_LEVEL ? Object.freeze({ ...this.#info, reach: this.#info.cols, centered: false, broken: false, ...facts }) : this.#info;
  }

  lineEnd(row, facts = {}) {
    this.#atRow(row);
    this.#format.lineEnd.call(undefined, this.#out, this.#rowInfo(facts));
    this.#atRow(row + 1);
    this.forgetColors();
  }

  end(row, facts = {}) {
    this.#atRow(row);
    this.#format.end?.call(undefined, this.#out, this.#rowInfo(facts));
  }

  // The end with a record at the end of the screen: the last row's line end, then the record (pieces, told the last
  // row), then end, told the line is broken.
  endWith(pieces, row, facts) {
    this.lineEnd(row, facts);
    this.#atRow(row);
    this.record(pieces, null);
    this.end(row, { ...facts, broken: true });
  }

  // A code the drawing kept, as the format's code writes it (level 4), checked: { bytes, first }, or null when it isn't
  // written, which is counted. It's told the cells' info and next, the first byte of the character after it (null: none).
  code(text, next) {
    const answer = this.#format.code.call(undefined, text, Object.freeze({ ...this.#info, next }));
    if (answer === null) {
      this.unwritten += countCodes(text);
      return null;
    }
    const { bytes: raw, first } = answer ?? {}, bytes = Array.isArray(raw) ? [...raw] : null; // each field read once
    if (typeof answer !== 'object' || Object.keys(answer).length !== 2 || typeof first !== 'boolean' || !bytes?.length
      || bytes.length > MOST_CODE_BYTES || !bytes.every(isByte)) throw new FormatError('code');
    return { bytes, first };
  }

  // A record's pieces written (piecesOf): an @-code's characters, after the colors of colorsOf(its part) when it takes
  // cells (null: as they are), and a run of other codes through the format's code, told the byte after it (an @-code's
  // @, else next). Returns whether its last piece wants the colors said in full after it (code's first).
  record(pieces, next, colorsOf = () => null) {
    let first = false;
    pieces.forEach(({ at, text }, k) => {
      first = false;
      if (at) {
        const colors = colorsOf(at);
        if (colors) this.colors(colors);
        this.output.pushAll(ascii(at.text));
        return;
      }
      const code = this.code(text, pieces[k + 1]?.at ? 0x40 : next);
      if (code) this.output.pushAll(code.bytes);
      first = !!code?.first;
    });
    return { first };
  }

  // A cell's colors alone, in as few codes as say what changed.
  colors({ fg, bg }) {
    switch (this.#colorMode) {
      case 'cga':
        this.#addCgaBytes(this.sgr, fg, bg, this.#active, this.#utf8 && !this.#format);
        break;
      case 'vga':
        this.#addVgaBytes(this.sgr, fg, bg, this.#active);
        break;
      case 'none':
      case 'count':
      case 'palette':
      default:
        this.#addTrueColorBytes(this.sgr, fg, bg, this.#active);
        break;
    }
  }

  // After an SGR 0: the next cell says its colors in full.
  forgetColors() {
    this.#active = { fg: { hex: null }, bg: { hex: null }, blink: false, bold: false };
  }

  clear() {
    this.output.push(27, 91, 50, 74);
  }

  moveTo(col, row) {
    this.output.pushAll(toBytes(`\x1b[${row + 1};${col + 1}H`));
  }

  // What's been written since the last time, for a format that keeps frames apart.
  take() {
    const bytes = this.output.bytes.slice();
    this.output = new Bytes();
    return bytes;
  }

  // A wide character's trail: in UTF-8 the terminal has already moved two columns, so it writes
  // nothing, unless its lead went out as a space; in CP437 the lead's stand-in is one column, so
  // the trail is a space (its colors are the lead's: no SGR change).
  // text: a code the drawing kept at this cell, written through the format's code after the cell's colors and before
  // its character, or before the colors when code says first, which are then said in full. A record with @-codes is
  // written after the colors, piece by piece (record), the colors said in full again when its last piece is first.
  cell(cell, text = null) {
    const { fg, bg } = cell, utf8 = this.#utf8;
    const trail = cell.wide === 'trail';
    // In 256 colors, 16 on 0 (or 231 on 15) is a fixed color on a terminal's own: it shows there.
    const hidden = fg.hex === bg.hex && (this.#colorMode !== 'vga' || indexOf(fg) === indexOf(bg));
    const char = trail ? (utf8 && !this.#leadAsSpace ? '' : ' ') : hidden ? ' ' : cell.char;
    this.#leadAsSpace = cell.wide === 'lead' && char === ' ';
    const bytes = this.#bytesOf(char), next = bytes.length ? bytes[0] : null;
    const pieces = text === null ? [] : piecesOf(recordParts(text) ?? [{ text }]);
    const code = pieces.length === 1 && !pieces[0].at ? this.code(text, next) : null;
    if (code?.first) {
      this.output.pushAll(code.bytes);
      this.sgr(0);
      this.forgetColors();
    }
    this.colors({ fg, bg });
    if (code && !code.first) this.output.pushAll(code.bytes);
    if (pieces.length > 1 || pieces[0]?.at) {
      if (this.record(pieces, next).first) {
        this.sgr(0);
        this.forgetColors();
        this.colors({ fg, bg });
      }
    }
    this.output.pushAll(bytes);
  }

  // A character's bytes: a format's own chars first, then UTF-8, or CP437 (a format's, else .ans's).
  #bytesOf(char) {
    const chars = this.#format?.chars;
    if (chars?.[char]) return chars[char];
    if (this.#utf8) return utf8Of(char);
    if (!this.#format) return [AnsiFile.unicodeToCP437(char)];
    const byteOf = formatByte(this.#format), stand = cp437Substitute(char, byteOf);
    return chars?.[stand] ?? [byteOf(stand)];
  }

  #addTrueColorBytes(add, fg, bg, active) {
    if (fg.hex !== active.fg.hex) {
      const c = (Array.isArray(fg.c)) ? fg.c : [fg.r, fg.g, fg.b];
      add(38, 2, ...c);
      active.fg = fg;
    }

    if (bg.hex !== active.bg.hex) {
      const c = (Array.isArray(bg.c)) ? bg.c : [bg.r, bg.g, bg.b];
      add(48, 2, ...c);
      active.bg = bg;
    }
  }

  // By index, not color: 16 and 231 are 0's and 15's colors, but fixed where those follow a terminal's theme.
  #addVgaBytes(add, fg, bg, active) {
    if (fg.hex !== active.fg.hex || indexOf(fg) !== indexOf(active.fg)) {
      add(38, 5, indexOf(fg));
      active.fg = fg;
    }

    if (bg.hex !== active.bg.hex || indexOf(bg) !== indexOf(active.bg)) {
      add(48, 5, indexOf(bg));
      active.bg = bg;
    }
  }

  #addCgaBytes(add, fg, bg, active, utf8) {
    const sgr = [];
    let bold = false;
    let blink = false;
    let fgCode = Number.isInteger(Number(fg.c)) ? Number(fg.c) : 0;
    let bgCode = Number.isInteger(Number(bg.c)) ? Number(bg.c) : 0;

    if (fgCode > 7 && fgCode < 16) {
      bold = true;
      fgCode = fgCode - 8;
    }

    if (bgCode > 7 && bgCode < 16) {
      blink = true;
      bgCode = bgCode - 8;
    }

    // Reset if we need to turn off attributes
    if ((active.bold && !bold) || (active.blink && !blink)) {
      sgr.push(0);
      active.fg = { hex: null };
      active.bg = { hex: null };
      active.bold = false;
      active.blink = false;
    }

    if (utf8) {
      // Modern terminal codes using explicit 256-color indices (0-15)
      if (fg.hex !== active.fg.hex) {
        const fullFgCode = Number.isInteger(Number(fg.c)) ? Number(fg.c) : 0;
        add(38, 5, fullFgCode);
        active.fg = fg;
      }
      if (bg.hex !== active.bg.hex) {
        const fullBgCode = Number.isInteger(Number(bg.c)) ? Number(bg.c) : 0;
        add(48, 5, fullBgCode);
        active.bg = bg;
      }
    } else {
      // Legacy ANSI codes with Bold/Blink hacks
      if (bold && !active.bold) {
        sgr.push(1);
        active.bold = true;
      }
      if (blink && !active.blink) {
        sgr.push(5);
        active.blink = true;
      }
      if (fg.hex !== active.fg.hex) {
        sgr.push(30 + fgCode);
        active.fg = fg;
      }
      if (bg.hex !== active.bg.hex) {
        sgr.push(40 + bgCode);
        active.bg = bg;
      }
    }

    if (sgr.length) add(...sgr);
  }
}

const sameCell = (a, b) => a === b || (a.char === b.char && a.wide === b.wide && a.fg.hex === b.fg.hex && a.bg.hex === b.bg.hex);

// The cells of next that differ from prev (null: nothing's been drawn), a run at a time. A wide character is
// written whole, since a terminal can't take half of one.
export function frameDiffBytes(prev, next, cols, writer) {
  const differs = (i) => !prev || !sameCell(prev[i], next[i]);
  const rows = next.length / cols;
  for (let row = 0; row < rows; row++) {
    const start = row * cols;
    for (let col = 0; col < cols; col++) {
      const i = start + col;
      if (!differs(i)) continue;
      let first = col;
      if (next[i].wide === 'trail' && col > 0) first = col - 1;
      writer.moveTo(first, row);
      let at = first;
      for (; at < cols; at++) {
        const j = start + at;
        if (at > col && !differs(j) && next[j].wide !== 'trail') break;
        writer.cell(next[j]);
      }
      col = at - 1;
    }
  }
}

export class AnsiFile {
  constructor(cols, rows, cells) {
    this.cols = cols;
    this.rows = rows;
    this.cells = cells;
  }

  // .ans is CP437: a character it can't encode is written as its closest lookalike, or '?'
  // (exportFile lists them first).
  static unicodeToCP437(char) {
    return ansByte(char) ?? ansByte(cp437Substitute(char));
  }

  // Characters in cells that CP437 can't encode: how often each appears and what's written instead
  // (most frequent first). A cell whose colors match is written as a space, so it doesn't count; a
  // wide character counts once (its trail is written as a space). byteOf: the byte a format writes for a character,
  // or null (.ans's, by default; a .bin has no control bytes, so its is cp437Byte; a format's is formatByte).
  static unmappable(cells, byteOf = ansByte) {
    const found = new Map();
    for (const cell of cells) {
      if (!cell || cell.wide === 'trail' || cell.fg.hex === cell.bg.hex || byteOf(cell.char) !== null) continue;
      const entry = found.get(cell.char) ?? { count: 0, as: cp437Substitute(cell.char, byteOf) };
      entry.count++;
      found.set(cell.char, entry);
    }
    return new Map([...found].sort((a, b) => b[1].count - a[1].count));
  }

  toBlob(opts = {}) {
    return new Blob([this.#asBytes(opts).bytes], { type: 'application/octet-stream' });
  }

  // How many of the drawing's kept codes a file written with these options (toBlob's) leaves out: every one, but in a
  // format that writes codes (its code, level 4), where it's those code answered null for and those at no cell, and in
  // an .ans given the layout (laid), which writes the @-codes of laid rows alone. Counted by writing the file, so the
  // count and the bytes agree. ponytail: the whole file is written for a count; count from the records' own cells if a
  // large drawing's count is ever slow.
  unwrittenCodes(opts = {}) {
    return (opts.format ? opts.format.code : opts.laid) ? this.#asBytes(opts).unwritten : countAll(opts.codes ?? {});
  }

  // codes: the drawing's kept codes (a place's 'col,row' to its { text }), written by a format that writes codes (its
  // code, level 4), each with the cell at its place (CellWriter.cell), the one at the end of the screen after the last
  // row's line end; one at no cell isn't written. laid: the store's laidCodes, with @-codes on: a row with an @-code is
  // written as a board prints it (placedCodes), by a format that writes codes and by Phosphor's own .ans and .utf8ans,
  // which write its @-codes alone. A row's line end is told how far the row reaches, whether it's centered and whether a
  // @CRLF@ is its line break (crlfBreaks), and a format's screen leaves out the blank cells at a row's end in a drawing
  // wider than it. Returns the bytes, and how many codes were left out.
  #asBytes({ utf8 = false, colorMode = 'none', iceColors = true, sauce = null, format = null, options = {}, language = 'en', codes = null, laid = null } = {}) {
    const { cols, rows, cells } = this;
    // A viewer that ignores SAUCE wraps at 80 columns, so narrower .ans rows end in CR LF too.
    const lineFeeds = utf8 || cols < 80;
    const info = { cols, rows, iceColors, sauce: sauce !== false, options, language };
    const writer = new CellWriter({ utf8, colorMode, iceColors, format, info });
    const writes = format ? !!format.code : !!laid; // codes, or an .ans's @-codes
    const written = writes ? laid : null; // a @CRLF@ a file doesn't write is no line break
    const placed = placedCodes(cols, rows, cells, writes ? codes : null, { laid: written, every: !!format, screen: format?.screen });
    writer.unwritten = placed.unwritten;
    const facts = (y) => {
      const { end = cols, reach = cols, centered = false } = placed.plans.get(y) ?? {};
      return { reach, centered, broken: crlfBreaks(written, y, end, reach, cols) };
    };
    // Whether an .ans row ends in CR LF: in a narrow or UTF-8 file, or after a laid row short of the width or centered;
    // not where a @CRLF@ is its line break.
    const ansBreaks = (y) => {
      const { reach, centered, broken } = facts(y);
      return !broken && (lineFeeds || reach < cols || centered);
    };
    const endPieces = placed.end === null ? [] : piecesOf(recordParts(placed.end) ?? (format ? [{ text: placed.end }] : []), !!format);
    if (format) writer.start();
    else writer.sgr(0);

    for (let y = 0; y < rows; y++) {
      if (y > 0) {
        if (format) writer.lineEnd(y - 1, facts(y - 1));
        else if (ansBreaks(y - 1)) {
          writer.sgr(0);
          writer.output.pushAll(CRLF);
          writer.forgetColors();
        }
      }
      const base = y * cols, { end = cols, records = [] } = placed.plans.get(y) ?? {};
      // A laid record at its column, its @-codes that take cells in their first cell's colors, and after an included
      // file's name (code's first) the colors said in full.
      const colorsOf = ({ width, text, at }) => (width && text !== CENTER && at < cols ? cells[base + at] ?? null : null);
      let k = 0, held = null; // the next laid record; a back-quote held for the next cell
      const laidUpTo = (x) => {
        for (; k < records.length && records[k].col <= x; k++) {
          const { pieces, quote } = records[k];
          if (writer.record(pieces, null, colorsOf).first) { writer.sgr(0); writer.forgetColors(); }
          held = quote ?? held;
        }
      };
      for (let x = 0; x < cols; x++) {
        laidUpTo(x);
        const i = base + x;
        if (x >= end || placed.skip?.has(i) || !cells[i]) continue;
        writer.cell(cells[i], held ?? placed.at.get(i) ?? null);
        held = null;
      }
      laidUpTo(cols);
    }

    if (format) {
      if (endPieces.length) writer.endWith(endPieces, rows - 1, facts(rows - 1));
      else writer.end(rows - 1, facts(rows - 1));
      const bytes = format.sauce ? this.#appendSauce(writer.output.bytes, sauce, format.sauce === 'ansi' ? 1 : 0) : writer.output.bytes;
      return { bytes, unwritten: writer.unwritten };
    }
    writer.sgr(0);
    if (utf8 || (endPieces.length && ansBreaks(rows - 1))) writer.output.pushAll(CRLF);
    writer.record(endPieces, null);

    return { bytes: this.#appendSauce(writer.output.bytes, sauce, 1), unwritten: placed.unwritten };
  }

  // An ANSiMation: a screen cleared once, then each frame as only the cells that differ from the one before, so a
  // viewer shows the art moving as the bytes arrive. Every run starts with a cursor move, so nothing can scroll.
  // Timing is the viewer's: a file has none.
  static animationBytes(cols, rows, frames, { utf8 = false, colorMode = 'none', iceColors = true, sauce = null } = {}) {
    const writer = new CellWriter({ utf8, colorMode, iceColors });
    writer.sgr(0);
    writer.clear();
    frames.forEach((frame, i) => frameDiffBytes(frames[i - 1] ?? null, frame, cols, writer));
    writer.sgr(0);
    return new AnsiFile(cols, rows, null).#appendSauce(writer.output.bytes, sauce, 2);
  }

  // sauce: the record's fields (null: Phosphor's own), or false for a file with no record, and no EOF before it.
  #appendSauce(output, sauce, fileType) {
    if (sauce === false) return output;
    return new Sauce(this, {
      ...sauce,
      fileType,
      dataType: 1,
      fileSize: output.length,
    }).appendTo(output);
  }
}
