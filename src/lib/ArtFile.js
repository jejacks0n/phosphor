/**
 * Reads a text-art file (.ans, .utf8ans, .asc, .txt, .nfo, .diz; an XBin or BinaryText goes to XBinFile.js) into cells,
 * the way a terminal would show it: a cursor, wrapping at the file's width, and the escape sequences art files use
 * (cursor moves, clear, erase and colors), a plugin format's codes through the format it's given (plugins/formats.js),
 * when asked pipe colors (a | and two digits), and Synchronet's @-codes laid out as a board prints them (on by default
 * for a file a format with `measure` reads, but for one of Phosphor's own extensions). Nothing here touches the store;
 * the caller decides what to do with the cells.
 */
import { MOST_AT_TEXT, parseAtCode } from './atCodes.js';
import { AT, CENTER, TAKES_UP, centerPlace, partSpan, partWidth } from './codeLayout.js';
import { CP437 } from './Cp437.js';
import { cellWidth, graphemes } from './CharWidth.js';
import { scanKinds } from './codes.js';
import { artEndOf, readSauce } from './Sauce.js';
import { FormatError, Terminal, isAppError } from './Terminal.js';
import { isXBin, readBinaryText, readXBin } from './XBinFile.js';
import { locale, t } from '@/i18n';
import { CODES_LEVEL, plainText } from '@/plugins/manifest.js';

export const ART_EXTENSIONS = ['ans', 'utf8ans', 'asc', 'txt', 'nfo', 'diz', 'xb', 'bin'];

export const extensionOf = (name) => /\.([^./\\]+)$/.exec(name ?? '')?.[1].toLowerCase() ?? '';
export const isArtFile = (name) => ART_EXTENSIONS.includes(extensionOf(name));

// The note on opening a file a format kept codes of: how many codes the screen has, what was left out and why, and that
// it animates. choice: how it opens ('edit', 'base', 'picture' or 'add'). '' when there's nothing to say.
export function codesNote({ kept, typed, cleared, over, animates }, choice) {
  const key = (name, count) => count > 0 && t(`document.codes.${name}`, { count }, count);
  const parts = choice === 'picture' ? [key('image', kept + cleared + over)]
    : choice === 'add' ? [key('added', kept + cleared + over)]
      : [key('has', kept + typed), key('cleared', cleared), key('over', over), animates && t('document.codes.animates')];
  return parts.filter(Boolean).join(' ');
}

// The @-codes laid out as a board prints them. A file has no placeholders, so each code takes its typed or starting
// value's room. A bare code is one whose width is its value's own (no format, T, U, D or Z with no number, or >), so a
// placeholder can make it shorter.
const NO_VALUES = Object.freeze({});
const isBare = (token) => {
  const code = parseAtCode(token);
  return code.own && !code.doubled && code.shows === null && !TAKES_UP.test(token);
};
const BREAKS = ['\r', '\n', '\r\n'];

// Bytes below 0x20 that are controls; every other byte shows as its CP437 glyph.
const CONTROLS = new Set([7, 8, 9, 10, 13, 26, 27]);

// The text as one string per character: UTF-8 when the file is (another kind when it's valid UTF-8 with a multi-byte
// sequence), else CP437 a byte at a time. A .utf8ans is UTF-8 even with a stray bad byte (a �), at most one for every
// 20 good characters past ASCII. More, and it's no UTF-8 at all (an .ans renamed, say, where a block and a shade can
// pass for a UTF-8 pair), so it reads as an .ans does, saying so (notUtf8). A format's `text` settles it: 'cp437' is
// always bytes, 'utf8' always UTF-8 (a stray bad byte a �).
export function decode(bytes, name, text = 'either') {
  const utf8 = extensionOf(name) === 'utf8ans';
  let decoded = null, notUtf8 = false;
  if (text === 'utf8') decoded = new TextDecoder().decode(bytes);
  else if (text === 'either') try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!utf8 && !bytes.some((byte) => byte >= 0x80)) decoded = null; // valid UTF-8 with a high byte has a multi-byte sequence (a BOM is one)
  } catch {
    if (utf8) {
      const loose = new TextDecoder().decode(bytes), count = (re) => (loose.match(re) ?? []).length;
      if (count(/\uFFFD/g) * 20 <= count(/[^\p{ASCII}\uFFFD]/gu)) decoded = loose;
      else notUtf8 = true;
    }
  }
  if (decoded !== null) return { items: graphemes(decoded), cp437: false, notUtf8 };
  return { items: Array.from(bytes, (byte) => (CONTROLS.has(byte) ? String.fromCharCode(byte) : CP437[byte])), cp437: true, notUtf8 };
}

const MOST_NOTE = 300;
// What `end` may answer: nothing, or an object of only iceColors (a boolean), note (plain text, 300 characters at most)
// and, at level 4 (the format's level), waits (a boolean).
function checkedEnd(answer, level) {
  if (answer === undefined) return {};
  const keys = level >= CODES_LEVEL ? ['iceColors', 'note', 'waits'] : ['iceColors', 'note'];
  const ok = answer !== null && typeof answer === 'object' && !Array.isArray(answer) && Object.keys(answer).every((key) => keys.includes(key))
    && (answer.iceColors === undefined || typeof answer.iceColors === 'boolean')
    && (answer.waits === undefined || typeof answer.waits === 'boolean')
    && (answer.note === undefined || (plainText(answer.note) && answer.note.length <= MOST_NOTE));
  if (!ok) throw new FormatError('end');
  return answer;
}

// What `measure` may answer about the code at `at` (level 4): null, where the art ends, or { last, moves, keeps } alone,
// last an index into the file's characters (length of them) from at on, moves and keeps booleans.
export function checkedMeasure(answer, at, length) {
  if (answer === null) return null;
  const { last, moves, keeps } = answer ?? {};
  const ok = typeof answer === 'object' && Object.keys(answer).length === 3 && Number.isInteger(last) && last >= at && last < length
    && typeof moves === 'boolean' && typeof keeps === 'boolean';
  if (!ok) throw new FormatError('measure');
  return { last, moves, keeps };
}

// format: a plugin's format that claimed the file (plugins/formats.js), read through its codes; none for Phosphor's own way.
// options: pipeColors reads |00 to |99 as colors and remembers them in the color list, else they're the characters they
// are (found counts them either way); atCodes reads each @-code as a record taking the cells a board prints it in, else
// the characters it is (found counts them either way), on by default for a file a format with `measure` reads but for
// one of Phosphor's own extensions (a Synchronet .msg, not an .asc); plain is the format choice's (readArt), said back
// here. Besides the cells, the
// answer has the codes a format kept (codes, a record a place), codesLeft (codes a clear took, and codes past the limits
// or with no caret text), animates (the format said the file waits, and a character landed on a cell one was put on),
// the color list (colorCodes) and the pipe colors past its most (colorsOver), what the file holds of each kind found in
// text (found: { count, samples } a kind), and how it was read (reads: { pipeColors, plain, atCodes }). A file too big as it is
// that fits with its pipe colors read as colors (they take no room then) says so on its refusal: pipeColored, the art
// read that way, for the size note to give its size (workspace.askArt). Only Phosphor's own size refusal is read again
// (isAppError): whatever a format's code throws is its failure, and the file is read once. And only when a pipe color
// was met before the refusal (pipes): with none it would be refused at the same place. That second read is Phosphor's
// idea, not the person's, so whatever it meets, a format's failure among it, leaves the refusal as it was.
export function readArtFile(bytes, name, knownBlocks, format, options = {}) {
  try {
    return readOnce(bytes, name, knownBlocks, format, options);
  } catch (error) {
    if (!isAppError(error) || !error.tooBig || !error.pipes || options.pipeColors) throw error;
    try {
      error.pipeColored = readOnce(bytes, name, knownBlocks, format, { ...options, pipeColors: true });
    } catch {
      // refused either way, or the format failed at what no one asked for: the refusal stands as it was
    }
    throw error;
  }
}

function readOnce(bytes, name, knownBlocks, format, options = {}) {
  const { pipeColors = false, plain = false } = options;
  const atCodes = options.atCodes ?? (!!format?.read?.measure && !ART_EXTENSIONS.includes(extensionOf(name)));
  const none = { // what an XBin or BinaryText says and keeps: nothing
    note: '', codes: {}, codesLeft: { cleared: 0, over: 0 }, animates: false,
    colorCodes: '', colorsOver: 0, found: {}, reads: { pipeColors: false, plain: false, atCodes: false },
  };
  if (isXBin(bytes) || extensionOf(name) === 'xb') return { ...readXBin(bytes, name, knownBlocks), ...none }; // by its bytes, whatever the name; a .xb without them is broken
  if (extensionOf(name) === 'bin') return { ...readBinaryText(bytes, name), ...none };
  const read = format?.read;
  const { begin, code: readCode, end: readEnd, measure } = read ?? {}; // called as plain functions: `this` is undefined
  const sauce = readSauce(bytes);
  const art = bytes.subarray(0, artEndOf(bytes)); // a CP437 file's items are its bytes, one for one
  const { items, cp437, notUtf8 } = decode(art, name, read?.text);
  const fixed = sauce && sauce.dataType === 1 && sauce.width > 0 ? sauce.width : read ? read.width : extensionOf(name) === 'ans' || notUtf8 ? 80 : 0; // 0: no wrapping

  const end = items.indexOf('\x1a');
  const crOnly = !items.slice(0, end < 0 ? items.length : end).some((item) => item === '\n' || item === '\r\n'); // no LF in the art: a CR ends the line

  const pipesFound = { count: 0, samples: [] }; // every pipe color met, read as one or not
  const term = new Terminal({ width: fixed, cp437, met: pipesFound });
  let iceCode = null; // the last ESC[?33h (true) or ESC[?33l (false)
  // keep's characters (level 4): from to to, whole numbers in order, inside the code being read, as bytes: a CP437
  // file's own, else each character's code point, which has to be one byte's. null for anything else, which the
  // terminal refuses.
  let reading = -1, furthest = -1; // where the code being read began (-1: none is), and the last character it kept
  const codeBytes = (from, to) => {
    if (reading < 0 || !Number.isInteger(from) || !Number.isInteger(to) || from < reading || to < from || to >= items.length) return null;
    const chars = items.slice(from, to + 1);
    if (!cp437 && !chars.every((char) => char.length === 1 && char.charCodeAt(0) < 256)) return null;
    furthest = Math.max(furthest, to);
    return cp437 ? art.subarray(from, to + 1) : chars.map((char) => char.charCodeAt(0));
  };
  let file = null, measureFile = null;
  if (read) {
    file = Object.freeze({
      bytes: art.slice(), chars: Object.freeze(items), name, sauce: sauce && Object.freeze({ ...sauce }), language: locale.value, own: {},
      terminal: term.face(format.level >= CODES_LEVEL ? codeBytes : null),
    });
    measureFile = measure && Object.freeze({ ...file, bytes: art.slice(), own: {}, terminal: null }); // measure does nothing, as typedCodeOk's
    begin?.(file);
  }
  const starts = new Set(read?.starts ?? []);
  // Bytes when the file was decoded as CP437 (one item a byte), whatever the format's text; characters when as UTF-8.
  const startsHere = (i) => (cp437 ? starts.has(art[i]) : starts.has(items[i]?.length === 1 ? items[i].charCodeAt(0) : -1));

  const single = (item) => (item.length === 1 ? item.charCodeAt(0) : -1);
  const digit = (item) => item?.length === 1 && item >= '0' && item <= '9';
  const atFound = { count: 0, samples: [] }; // every @-code met, laid out or not
  let atSeen = 0; // past the last @-code met, so its closing @ opens no other
  const met = (found, text) => {
    found.count++;
    if (found.samples.length < 3 && !found.samples.includes(text)) found.samples.push(text);
  };

  // The @-code a board reads at item k: printable characters from an @ to the next, at most MOST_AT_TEXT, none of them a
  // format's code; null when none.
  const atToken = (k) => {
    let s = '';
    for (let j = k; j < items.length && s.length < MOST_AT_TEXT; j++) {
      const c = single(items[j]);
      if (c <= 0x20 || c > 0x7e || (j > k && startsHere(j))) break;
      s += items[j];
      if (j > k && c === 0x40) break;
    }
    AT.lastIndex = 0;
    return AT.exec(s)?.[0] ?? null;
  };

  // The line ahead from item k and column x to its line break: where it ends, each @-code taking its width (a bare one
  // none when bare is set), and where its shown text ends by partSpan's rule (a character that isn't a space, a code's
  // text without its trailing spaces, a kept code's place; a color counts for nothing, the writer trimming the spaces
  // before it). A format's code is stepped over by its measure: one that moves the cursor or puts a character stops the
  // look (moved), and so does every code of a format with no measure. ponytail: a tab, a backspace or a cursor move
  // stops it too, so such a line wraps as before and centers on what came before it; follow them here if a board's
  // menus use them on these lines.
  const ahead = (k, x, bare = false) => {
    let shown = 0, moved = false;
    for (; k < items.length; k++) {
      const item = items[k], c = single(item);
      if (c === 10 || c === 13 || c === 26 || item === '\r\n') break;
      if (read && startsHere(k)) {
        if (!measure) { moved = true; break; }
        const step = checkedMeasure(measure(measureFile, k), k, items.length);
        if (!step) break; // the art ends
        if (step.moves) { moved = true; break; }
        if (step.keeps) shown = x;
        k = step.last;
        continue;
      }
      if (c === 27) {
        if (items[k + 1] !== '[') { k++; continue; } // ESC x
        let j = k + 2;
        while (j < items.length && single(items[j]) >= 0x20 && single(items[j]) <= 0x3f) j++;
        if (items[j] !== 'm') { moved = true; break; } // colors alone take no room
        k = j;
        continue;
      }
      if (pipeColors && item === '|' && digit(items[k + 1]) && digit(items[k + 2])) { k += 2; continue; }
      const token = item === '@' ? atToken(k) : null;
      if (token) {
        const { width, end } = bare && isBare(token) ? { width: 0, end: null } : partSpan({ kind: 'at', text: token }, x, NO_VALUES);
        shown = end ?? shown;
        x += width;
        k += token.length - 1;
        if (token === '@CRLF@') break; // a line break
        continue;
      }
      if (c === 8 || c === 9) { moved = true; break; }
      const width = c === 7 ? 0 : cp437 ? 1 : cellWidth(item);
      if (width && item !== ' ') shown = x + width;
      x += width;
    }
    return { end: x, shown, moved };
  };

  // @CENTER@ as a board's center(): a carriage return, then the rest of the line, up to its CR or LF, centered on 80
  // columns, its length measured as the layout measures it. The line's trailing spaces aren't written (a format's code
  // before them is read whole, wherever it ends), and after it comes a new line, taking one CR and then one LF (centered:
  // the first trailing space and the line's end, for the loop).
  let centered = null;
  const center = (k) => {
    let end = k;
    while (end < items.length && !BREAKS.includes(items[end]) && items[end] !== '\x1a') end++;
    let from = end;
    while (from > k && items[from - 1] === ' ') from--;
    centered = { from, end };
    term.center(centerPlace(ahead(k, 0).shown), CENTER);
  };

  // An @-code read as a board prints it, at item i. A line's first decides its width (settle). @CLEAR@ and @CLS@ clear
  // the screen after the start, as a clear code does, and @CLEAR@ takes every CR and LF after it (the line after them
  // starting there); @CRLF@ is a line break after its record. A @CENTER@ in the line another centers prints nothing, as
  // a board prints the codes in the line it centers. Returns its last item.
  const readAt = (token, i) => {
    let k = i + token.length;
    if (fixed && !term.settled) {
      const from = term.pending ? fixed : term.col;
      term.settle(ahead(i, from), ahead(i, from, true));
    }
    if (token === CENTER && !centered) { center(k); return k - 1; }
    if ((token === '@CLEAR@' || token === '@CLS@') && term.wrote) term.csi([2], 'J');
    term.keepText(token, partWidth({ kind: 'at', text: token }, term.here().col, NO_VALUES));
    if (token === '@CRLF@') term.newline();
    if (token === '@CLEAR@' && BREAKS.includes(items[k])) {
      while (BREAKS.includes(items[k])) k++;
      term.lineStarts();
    }
    return k - 1;
  };

  let i = 0;
  for (; i < items.length; i++) {
    if (centered && i >= centered.from) { // a centered line's end
      i = centered.end;
      centered = null;
      term.newline();
      if (items[i] === '\r\n') i++;
      else { if (items[i] === '\r') i++; if (items[i] === '\n') i++; }
      i--;
      continue;
    }
    const item = items[i];
    const code = single(item);
    if (read && startsHere(i)) {
      reading = i;
      furthest = -1;
      const last = readCode(file, i);
      reading = -1;
      if (last !== -1 && (!Number.isInteger(last) || last < i || last >= items.length)) throw new FormatError('code');
      if (furthest > last) throw new FormatError('terminal'); // it kept what the code didn't take (anything, answering -1)
      if (last === -1) break;
      i = last;
      continue;
    }
    if (code === 27) {
      if (items[i + 1] !== '[') { i++; continue; } // ESC x
      let j = i + 2, text = '';
      while (j < items.length && single(items[j]) >= 0x20 && single(items[j]) <= 0x3f) text += items[j++];
      const final = single(items[j] ?? '');
      if (final < 0x40 || final > 0x7e) { i = j - 1; continue; } // not a sequence after all
      if (!/^[?=<>]/.test(text)) term.csi(text === '' ? [] : text.split(';').map((s) => parseInt(s, 10) || 0), items[j]);
      else if (text === '?33' && (items[j] === 'h' || items[j] === 'l')) iceCode = items[j] === 'h';
      i = j;
    } else if (code === 26) break;
    else if (code === 10 || (code === 13 && crOnly)) term.newline();
    else if (code === 13 || item === '\r\n') { if (item === '\r\n') term.newline(); else term.carriageReturn(); }
    else if (code === 9) term.tab();
    else if (code === 8) term.back();
    else if (code === 7) continue;
    else {
      if (item === '|' && digit(items[i + 1]) && digit(items[i + 2])) {
        const text = item + items[i + 1] + items[i + 2];
        met(pipesFound, text);
        if (pipeColors) { term.pipe(text); i += 2; continue; } // it takes no room
      }
      const token = item === '@' && i >= atSeen ? atToken(i) : null;
      if (token) {
        met(atFound, token);
        atSeen = i + token.length;
        if (atCodes) { i = readAt(token, i); continue; }
      }
      const width = cp437 ? 1 : cellWidth(item);
      if (width) term.put(item, width);
    }
  }

  const answer = checkedEnd(readEnd?.(file, i), format?.level);
  const { cols, rows, cells, depth, codes, colorCodes, colorsOver } = term.finish();
  // What the file holds of each kind found in text: the text kinds in the rows as read, pipe colors and @-codes as the
  // reader met them (so one an 80-column wrap split is counted, and one laid out too).
  const found = { ...scanKinds(cells, cols), pipeColors: pipesFound, at: atFound };
  // iCE colors: whether a bright background (blink, SGR 5, kept as bright) shows bright or blinks. A format can say
  // (Ctrl-A's E, in the Synchronet plugin, is always a bright background on a board). Else the record says (its flag,
  // bit 0), so an export writes it back as it came. With none, a UTF-8 file is on (its bright backgrounds are colors of their own), and a
  // CP437 one is on with ESC[?33h, else off when it blinks, as on DOS, and on when it never does (nothing in it blinks
  // either way).
  const iceColors = answer.iceColors ?? (sauce ? sauce.iceColors : !cp437 || (iceCode ?? !term.blinked));
  return {
    cols, rows, cells, sauce, palette: ['cga', 'vga', 'none'][depth], notUtf8, iceColors,
    text: !cp437, // read as UTF-8, so its characters are text (BitmapFont.fromText), not bytes
    note: answer.note ?? '', codes, codesLeft: { ...term.codesLeft }, animates: answer.waits === true && term.wroteOver,
    colorCodes, colorsOver, found, reads: { pipeColors, plain, atCodes },
  };
}
