/**
 * The terminal a text-art file is read onto: a cursor, wrapping at a fixed width (a line long only for its @-codes at
 * its own), colors, the cells written, the codes a format kept and the @-codes laid out, the pipe colors read as colors,
 * and the size limits. ArtFile.js's reader drives it from the escape codes (and a plugin format's codes);
 * `face()` is the frozen public one a plugin's format is handed. Nothing here touches the store.
 */
import { cellWidth, graphemes } from './CharWidth.js';
import { PALETTES } from './ColorUtils.js';
import { MAX_CELLS, MAX_COLS, MAX_LINES } from './Cells.js';
import { MOST_CODE_TEXT, MOST_CODES_JSON, caretOf, codeEntrySize, codesSize, placeKey } from './codes.js';
import { MOST_COLOR_CODES, colorText } from './colorCodes.js';
import { ANSI_OF_DOS } from './XBinFile.js';
import { t } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { FormatError } from './FormatError.js';

// A format's call that was wrong (a bad argument), as opposed to Phosphor's own words below.
export { FormatError };

// An error the reader or terminal raised with its own words (too big, empty), and more fields when given (a size
// refusal's tooBig and pipes). Kept here, so a stranger's code can't make one.
const APP_ERRORS = new WeakSet();
export const fail = (userMessage, more) => {
  const error = Object.assign(new Error(userMessage), { userMessage }, more);
  APP_ERRORS.add(error);
  throw error;
};
export const isAppError = (error) => APP_ERRORS.has(error);

const CGA = PALETTES.cga.map((c) => c.hex.toLowerCase());
const VGA = PALETTES.vga.map((c) => c.hex.toLowerCase());
const hex2 = (n) => Math.max(0, Math.min(255, n | 0)).toString(16).padStart(2, '0');
const DEFAULT_FG = CGA[7], DEFAULT_BG = CGA[0];

// A back-quote code kept (a hot spot), as caretOf writes it: it marks the character after it, so it goes last in its
// record.
const BACK_QUOTE = '^A`';

const whole = (n, least) => Number.isInteger(n) && n >= least;
// Where a code remembered at a place is kept once the art's size is known: one past the last column is the next row's
// start, and past the art is the end of the screen (0, rows). Both lists, the codes kept and the pipe colors, go by it.
const placeOf = (col, row, cols, rows) => {
  const [c, r] = col >= cols ? [0, row + 1] : [col, row];
  return r >= rows ? placeKey(0, rows) : placeKey(c, r);
};
const need = (ok) => { if (!ok) throw new FormatError('terminal'); };

export class Terminal {
  // width: the fixed width, or 0 for no wrapping. cp437: the characters are bytes, each one column wide. met: the
  // reader's count of the pipe colors it has met, read as colors or not ({ count }), which a size refusal says (pipes).
  constructor({ width = 0, cp437 = false, met = { count: 0 } } = {}) {
    this.fixed = width;
    // Where this line wraps: the width, or a line long only for its @-codes. settled: whether that's decided (its first
    // @-code was met, or it wrapped).
    this.lineWidth = width;
    this.settled = false;
    this.cp437 = cp437;
    this.met = met;
    this.lines = new Map(); // row -> sparse array of cells
    this.widest = 0; // the widest line reached, used when there's no fixed width
    this.maxRow = -1; // the last line a character or erase reached
    this.wrote = false;
    this.over = false;
    this.depth = 0; // the deepest color a cell got: 0 the 16 colors, 1 one of the other 240, 2 a 24-bit one
    this.col = 0;
    this.row = 0;
    this.pending = false;
    this.saved = [0, 0];
    this.bold = false;
    this.blink = false;
    this.inverse = false;
    this.fg = { i: 7 };
    this.bg = { i: 0 };
    this.blinked = false; // whether SGR 5 or 6 came
    this.pen = null; // fg and bg as a cell gets them; cleared when the colors change
    this.kept = []; // the codes kept, each { place: { col, row }, text }, in the file's order
    this.run = null; // the place the run of codes being read began (keepText), and the cursor where its last code left it
    this.runEnd = '';
    this.pipes = []; // the pipe colors read as colors, each { col, row, text }, in the file's order
    this.codesLeft = { cleared: 0, over: 0 }; // codes a clear took, and codes past the limits or with no caret text
    this.drawn = new WeakSet(); // the cells a character was put on (an erase's blanks aren't), gone with them on a clear
    this.wroteOver = false; // whether a character landed on a cell one was put on
  }

  colsNow() { return this.fixed ? Math.max(this.fixed, this.widest) : this.widest; } // a line long only for its @-codes is wider

  tooBig() {
    const cols = this.colsNow(), rows = this.maxRow + 1;
    return cols > MAX_COLS || rows > MAX_LINES || cols * rows > MAX_CELLS;
  }

  failTooBig() {
    fail(t('document.artTooBig', {
      cols: this.colsNow(), rows: this.maxRow + 1, maxCols: MAX_COLS, maxLines: formatNumber(MAX_LINES), maxCells: formatNumber(MAX_CELLS),
    }), { tooBig: true, pipes: this.met.count });
  }

  // A file with no width stops at the first limit it passes. One with a width is read to the end for its true size, but stops keeping cells.
  checkSize() {
    if (!this.tooBig()) return;
    if (!this.fixed) this.failTooBig();
    this.over = true;
  }

  colors() {
    if (this.pen) return this.pen;
    const { fg, bg, bold, blink } = this;
    const f = fg.hex ? fg : { hex: CGA[bold && fg.i < 8 ? fg.i + 8 : fg.i], depth: 0 };
    const b = bg.hex ? bg : { hex: CGA[blink && bg.i < 8 ? bg.i + 8 : bg.i], depth: 0 };
    const d = Math.max(f.depth, b.depth);
    this.pen = this.inverse ? { fg: b.hex, bg: f.hex, fgIndex: b.index, bgIndex: f.index, depth: d } : { fg: f.hex, bg: b.hex, fgIndex: f.index, bgIndex: b.index, depth: d };
    return this.pen;
  }

  colorsNow() {
    const { fg, bg, bold, blink, inverse } = this;
    return { fg, bg, bold, blink, inverse };
  }

  setColorsNow({ fg, bg, bold, blink, inverse }) {
    Object.assign(this, { fg, bg, bold, blink, inverse });
    this.pen = null;
  }

  setCell(c, char, trail = false) {
    if (this.over) return;
    const { fg: f, bg: b, fgIndex, bgIndex, depth: d } = this.colors();
    let line = this.lines.get(this.row);
    if (!line) this.lines.set(this.row, line = []);
    if (!trail && c > 0 && line[c - 1] && cellWidth(line[c - 1].char) === 2) line[c - 1] = { ...line[c - 1], char: ' ' }; // its trail is gone
    line[c] = { char, fg: f, bg: b, ...(fgIndex !== undefined && { fgIndex }), ...(bgIndex !== undefined && { bgIndex }) };
    this.depth = Math.max(this.depth, d);
    return line[c];
  }

  put(char, width) {
    const edge = this.lineWidth; // where this line wraps
    if (edge && (this.pending || (this.col + width > edge && this.col > 0))) { this.col = 0; this.row++; this.settled = true; }
    this.pending = false;
    if (this.drawn.has(this.lines.get(this.row)?.[this.col])) this.wroteOver = true;
    const cell = this.setCell(this.col, char);
    if (cell) this.drawn.add(cell);
    if (width === 2 && (!edge || this.col + 1 < edge)) this.setCell(this.col + 1, ' ', true); // the trail
    this.wrote = true;
    this.maxRow = Math.max(this.maxRow, this.row);
    this.widest = Math.max(this.widest, this.col + width);
    this.checkSize();
    this.col += width;
    if (edge && this.col >= edge) { this.col = edge - 1; this.pending = true; }
  }

  // ESC[K: the cursor to the end of the line; ESC[1K: the start through the cursor; ESC[2K: the whole line.
  erase(mode) {
    const from = mode === 1 || mode === 2 ? 0 : this.col;
    const to = Math.min(mode === 1 ? this.col + 1 : Infinity, this.fixed || this.widest); // cells past widest are blank, so a far cursor never makes the walk long
    if (!this.over) for (let c = from; c < to; c++) this.setCell(c, ' '); // past the limits nothing is kept, so skip the walk
    this.wrote = true;
    this.maxRow = Math.max(this.maxRow, this.row);
    this.checkSize();
  }

  // Everything below the cursor's line goes; the height stays.
  clearBelow() {
    this.erase(0);
    if (this.maxRow > this.row) for (const r of this.lines.keys()) if (r > this.row) this.lines.delete(r);
  }

  clampCol(c) { return Math.max(0, this.fixed ? Math.min(this.fixed - 1, c) : c); }

  sgr(params) {
    this.pen = null;
    for (let k = 0; k < params.length; k++) {
      const p = params[k];
      if (p === 0) { this.bold = this.blink = this.inverse = false; this.fg = { i: 7 }; this.bg = { i: 0 }; }
      else if (p === 1) this.bold = true;
      else if (p === 22) this.bold = false;
      else if (p === 5 || p === 6) this.blink = this.blinked = true;
      else if (p === 25) this.blink = false;
      else if (p === 7) this.inverse = true;
      else if (p === 27) this.inverse = false;
      else if (p >= 30 && p <= 37) this.fg = { i: p - 30 };
      else if (p === 39) this.fg = { i: 7 };
      else if (p >= 40 && p <= 47) this.bg = { i: p - 40 };
      else if (p === 49) this.bg = { i: 0 };
      else if (p >= 90 && p <= 97) this.fg = { hex: CGA[p - 82], depth: 0 };
      else if (p >= 100 && p <= 107) this.bg = { hex: CGA[p - 92], depth: 0 };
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
        if (color) { if (p === 38) this.fg = color; else this.bg = color; }
      }
    }
  }

  csi(params, final) {
    const n = (params[0] || 1);
    switch (final) {
      case 'A': this.row = Math.max(0, this.row - n); this.pending = false; break;
      case 'B': this.row += n; this.pending = false; break;
      // DOS wrapped as the last column was written, so art that runs past the edge moves right from the next line's start.
      case 'C': if (this.pending) { this.col = 0; this.row++; } this.col = this.clampCol(this.col + n); this.pending = false; break;
      case 'D': this.col = this.clampCol(this.col - n); this.pending = false; break;
      case 'H': case 'f': this.row = (params[0] || 1) - 1; this.col = this.clampCol((params[1] || 1) - 1); this.pending = false; break;
      case 's': this.saved = [this.col, this.row]; break;
      case 'u': [this.col, this.row] = this.saved; this.pending = false; break;
      case 'J':
        if (params[0] === 2) {
          this.codesLeft.cleared += this.kept.length; this.kept.length = this.pipes.length = 0;
          this.lines.clear(); this.maxRow = -1; this.widest = 0; this.wrote = this.over = false; this.depth = 0; this.col = this.row = 0; this.pending = false;
        }
        break;
      case 'K': this.erase(params[0]); break;
      case 'm': this.sgr(params.length ? params : [0]); break;
    }
  }

  // Where a code read now is remembered: the cursor's place, or the next row's start at a pending wrap.
  here() { return this.pending ? { col: 0, row: this.row + 1 } : { col: this.col, row: this.row }; }
  cursor() { return `${this.col},${this.row},${this.pending}`; }

  // A code a format kept, as its bytes (keepText). One caretOf can't write, or longer than MOST_CODE_TEXT, is left out
  // and counted.
  keep(bytes) {
    const text = caretOf(bytes);
    if (text === null || text.length > MOST_CODE_TEXT) this.codesLeft.over++;
    else this.keepText(text);
  }

  // A code kept in a run: the codes read with nothing put between them, one record at the place the run began. It goes
  // on while the cursor is where its last code left it (a color code doesn't move it; a character, a line break or a
  // move does). An @-code's own cells, width spaces in the current colors, are put as a character is, those that fit on
  // its row: the rest aren't written, and what comes after it starts the next row, as the layout covers no more.
  keepText(text, width = 0) {
    if (!this.run || this.runEnd !== this.cursor()) this.run = this.here();
    this.kept.push({ place: this.run, text });
    const fits = this.lineWidth ? Math.min(width, this.lineWidth - this.here().col) : width;
    for (let k = 0; k < fits; k++) this.put(' ', 1);
    this.runEnd = this.cursor();
  }

  // A line's first @-code met, the line ahead measured from there as is (full) and with every bare code printing nothing
  // (bare): a line that fits in the width that way is kept whole, not wrapped, as long as it is (up to the most columns a
  // drawing has). A wrap pending there is undone, the line going on past it.
  settle(full, bare) {
    this.settled = true;
    if (full.moved || bare.moved || full.end <= this.fixed || full.end > MAX_COLS || bare.end > this.fixed) return;
    this.lineWidth = full.end;
    if (this.pending) { this.col = this.fixed; this.pending = false; }
  }

  // @CENTER@ (text) as a board's center(): the cursor moved to col, writing nothing in the cells it passes, and the code
  // kept there, with the codes of its run when they took no cells.
  center(col, text) {
    const quiet = this.run && this.runEnd === this.cursor() && this.run.col === this.col && this.run.row === this.row;
    this.col = col;
    this.pending = false;
    if (quiet) { Object.assign(this.run, this.here()); this.runEnd = this.cursor(); } else this.run = null;
    this.keepText(text);
  }

  // A pipe color read as one (text: a | and two digits, 0 to 99 in DOS order), remembered at the cursor's place; it takes
  // no room. 0 to 15 are a foreground, 16 to 23 a background, 24 to 31 a bright background (kept as blink, as SGR 5 is),
  // the rest nothing.
  pipe(text) {
    const n = Number(text.slice(1));
    this.pen = null;
    if (n < 16) { this.fg = { i: ANSI_OF_DOS[n & 7] }; this.bold = n > 7; }
    else if (n < 24) { this.bg = { i: ANSI_OF_DOS[n - 16] }; this.blink = false; }
    else if (n < 32) { this.bg = { i: ANSI_OF_DOS[n - 24] }; this.blink = this.blinked = true; }
    this.pipes.push({ ...this.here(), text });
  }

  // The kept codes as a drawing holds them, a record a place: one past the last column is the next row's start, and
  // past the art is the end of the screen. Codes at one place join in the file's order, but for a back-quote, which goes
  // last, before the character it needs after it, so the record reads back as itself. A second back-quote at a place,
  // and a code that would take its record past MOST_CODE_TEXT, are left out; then whole records past MOST_CODES_JSON.
  // Each code left out is counted.
  codes(cols, rows) {
    const records = new Map(); // key -> { text, quote, count }: the codes in order, the back-quote, how many
    for (const { place: { col, row }, text } of this.kept) {
      const key = placeOf(col, row, cols, rows);
      const record = records.get(key) ?? { text: '', quote: '', count: 0 }, quote = text === BACK_QUOTE;
      if ((quote && record.quote) || record.text.length + record.quote.length + text.length > MOST_CODE_TEXT) { this.codesLeft.over++; continue; }
      if (quote) record.quote = text;
      else record.text += text;
      record.count++;
      records.set(key, record);
    }
    const codes = {};
    let size = codesSize(codes); // the map's JSON, as it grows
    for (const [key, { text, quote, count }] of records) {
      const entry = codeEntrySize(key, text + quote);
      if (size + entry <= MOST_CODES_JSON) { size += entry; codes[key] = Object.freeze({ text: text + quote }); }
      else this.codesLeft.over += count;
    }
    return codes;
  }

  // The pipe colors read as colors, as a drawing's color list (src/lib/colorCodes.js): at their places by the rule the
  // kept codes go by, joining in the file's order where they share one. Past MOST_COLOR_CODES they're counted (colorsOver).
  colorCodes(cols, rows) {
    const records = {};
    let colorsOver = 0, remembered = 0;
    for (const { col, row, text } of this.pipes) {
      if (remembered === MOST_COLOR_CODES) { colorsOver++; continue; }
      const key = placeOf(col, row, cols, rows);
      records[key] = { text: (records[key]?.text ?? '') + text };
      remembered++;
    }
    return { colorCodes: colorText(records), colorsOver };
  }

  back() { this.col = Math.max(0, this.col - 1); this.pending = false; } // a backspace
  lineStarts() { this.lineWidth = this.fixed; this.settled = false; }
  newline() { this.col = 0; this.row++; this.pending = false; this.lineStarts(); }
  carriageReturn() { this.col = 0; this.pending = false; }
  tab() { this.col = this.clampCol((this.col & ~7) + 8); this.pending = false; }

  // The size the cells came to, the cells (a row at a time, blank where nothing was written), the codes kept and the color
  // list.
  finish() {
    const cols = this.colsNow(), rows = this.maxRow + 1;
    if (!this.wrote || !cols) fail(t('document.artEmpty'));
    if (this.tooBig()) this.failTooBig();
    const cells = new Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const line = this.lines.get(r);
      for (let c = 0; c < cols; c++) cells[r * cols + c] = line?.[c] ?? { char: ' ', fg: DEFAULT_FG, bg: DEFAULT_BG };
    }
    return { cols, rows, cells, depth: this.depth, codes: this.codes(cols, rows), ...this.colorCodes(cols, rows) };
  }

  // The public terminal a format is handed: frozen, its arguments checked, each call the escape code it mirrors. At
  // level 4 it has keep(from, to), the reader's codeBytes giving the bytes of characters from to to of the code being
  // read, or null for anything else; below it there's no keep.
  face(codeBytes = null) {
    const term = this;
    // A snapshot is a public view: bold, blink, inverse, and each color as its basic number (0 to 7, what bold and blink
    // brighten) or null. What setColors puts back, the colors whole, stays here, keyed by the snapshot it handed out.
    const kept = new WeakMap();
    const basic = (color) => (color.i === undefined ? null : color.i);
    const move = (final) => (n = 1) => { need(whole(n, 1)); term.csi([n], final); };
    const face = {
      get col() { return term.col; },
      get row() { return term.row; },
      get width() { return term.fixed; },
      get wrapping() { return term.pending; },
      put(char) {
        need(typeof char === 'string' && graphemes(char).length === 1 && !/\p{Cc}/u.test(char));
        const width = cellWidth(char);
        need(!term.cp437 || width <= 1); // a CP437 file's cells are one column each: a wide character has no place in one
        if (term.cp437) term.put(char, 1);
        else if (width) term.put(char, width);
      },
      sgr(...numbers) {
        need(numbers.every((n) => whole(n, 0)));
        term.csi(numbers, 'm');
      },
      colors() {
        const now = term.colorsNow();
        const snapshot = Object.freeze({ bold: now.bold, blink: now.blink, inverse: now.inverse, fg: basic(now.fg), bg: basic(now.bg) });
        kept.set(snapshot, { ...now, fg: { ...now.fg }, bg: { ...now.bg } });
        return snapshot;
      },
      setColors(snapshot) {
        need(kept.has(snapshot));
        const colors = kept.get(snapshot);
        term.setColorsNow({ ...colors, fg: { ...colors.fg }, bg: { ...colors.bg } });
      },
      right: move('C'),
      left: move('D'),
      up: move('A'),
      down: move('B'),
      to(col, row) {
        need(whole(col, 0) && whole(row, 0));
        term.csi([row + 1, col + 1], 'H');
      },
      home() { term.csi([], 'H'); },
      newline() { term.newline(); },
      carriageReturn() { term.carriageReturn(); },
      clearScreen() { term.csi([2], 'J'); },
      clearLine(mode = 0) {
        need(mode === 0 || mode === 1 || mode === 2);
        term.erase(mode);
      },
      clearBelow() { term.clearBelow(); },
    };
    if (codeBytes) {
      face.keep = (from, to) => {
        const bytes = codeBytes(from, to);
        need(bytes);
        term.keep(bytes);
      };
    }
    return Object.freeze(face);
  }
}
