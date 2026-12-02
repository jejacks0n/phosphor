/**
 * Synchronet Ctrl-A, as a format: byte 1, then a character saying what it does. Written the way a plugin's format is,
 * working only through the `file` it's handed (file.terminal, file.bytes, file.chars, file.own).
 */
import { artEndOf } from './Sauce.js';
import { t } from '@/i18n';
import { formatList } from '@/i18n/format';

// The Ctrl-A codes a drawing can't keep, by kind, in the order the note names them. A control byte after byte 1 is an
// access code too, " an included file, and any code not named anywhere is other.
const LEFT_OUT = { pause: 'PQ', delay: ',;.', dateTime: 'DT', access: '!@#$%^&*()', hotSpot: '~', include: '"', boardColors: 'UVX', other: 'S' };
// A Synchronet Ctrl-A file: byte 1, then a character saying what it does. A .msg always is one; an .asc is when, before
// any SAUCE record, a byte 1 comes before a color or attribute code, or there are two or more and every one comes before
// a printable code Synchronet names (a file of access gates alone). A control or high byte after byte 1 doesn't count
// for that: plain art puts a ☺ before a line end, another ☺ or a block. Else its byte 1 is a ☺, as it always was.
const COLOR_CODES = 'KRGYBMCWHIEN01234567';
const NAMED_CODES = COLOR_CODES + '-_+F<[]/?\\LJ>\'`AZ' + Object.values(LEFT_OUT).join(''); // letters either case
const extensionOf = (name) => /\.([^./\\]+)$/.exec(name ?? '')?.[1].toLowerCase() ?? '';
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

function claims({ bytes, name, extension }) {
  if (extension === 'msg' && OLE.every((byte, k) => bytes[k] === byte)) return t('document.notCtrlA', { name });
  return isCtrlA(bytes, name);
}

function begin(file) {
  file.own.stack = []; // the colors a + kept, for its - to bring back
  file.own.left = Object.fromEntries(Object.keys(LEFT_OUT).map((kind) => [kind, 0]));
  file.own.spans = []; // each code's own characters, [first, last]
  file.own.usedE = false; // whether an E came: a bright background that's always bright
}

// A Ctrl-A code, its byte 1 at `at`. The colors and attributes change the state the escape codes do, and the cursor and
// screen codes move and clear as theirs do. The codes a drawing can't keep are counted by kind, the text after them
// reading on. Returns the last character the code took, or -1 where the art ends: at Z, or a byte 1 with nothing after it.
function code(file, at) {
  const { terminal: term, bytes, own } = file;
  let k = at + 1;
  const byte = bytes[k];
  if (byte === undefined || byte === 0x5a) return -1;
  const c = String.fromCharCode(byte), up = c.toUpperCase();
  if (byte >= 128) term.right(byte - 127); // cursor right, as a board sends ESC[nC
  else if (byte >= 1 && byte <= 26) own.left.access++; // an access gate; the text it gates shows
  else if ('KRGYBMCW'.includes(up)) term.sgr(30 + 'KRGYBMCW'.indexOf(up));
  else if (c >= '0' && c <= '7') term.sgr(40 + +c);
  else if (up === 'H' || c === 'F') term.sgr(1);
  else if (up === 'I') term.sgr(5);
  else if (up === 'E') { term.sgr(5); own.usedE = true; }
  else if (up === 'N') term.sgr(0);
  else if (c === '+') own.stack.push(term.colors());
  else if (c === '-' && own.stack.length) term.setColors(own.stack.pop());
  else if (c === '-' || c === '_') { const now = term.colors(); if (now.blink || now.bg !== 0 || (c === '-' && now.bold)) term.sgr(0); } // only with something to turn off (a background not set as black, 40 or 0, is one)
  else if (c === '<') term.left();
  else if (c === '[') term.carriageReturn(); // a carriage return, never a new line as a lone CR can be
  else if (c === ']') term.down(); // down a line, keeping the column
  // A newline when the column is past 0. At a pending wrap the column is the last, so the wrap is taken and nothing more.
  else if (c === '/' || c === '?') { if (term.wrapping || term.col > 0) term.newline(); if (c === '?') term.newline(); }
  else if (up === 'L') term.clearScreen();
  else if (up === 'J') term.clearBelow(); // the height stays
  else if (c === '>') term.clearLine();
  else if (c === '\'' || (c === '`' && !(bytes[k + 1] >= 0x20))) term.home(); // ` is home before a control or the end
  else if (c === '`') own.left.hotSpot++; // a hot spot; the character after it shows
  else if (up === 'A') term.put('☺');
  else if (c === '"') { // an included file, its name up to \, / or a control
    own.left.include++;
    while (bytes[k + 1] >= 0x20 && bytes[k + 1] <= 0x7e && bytes[k + 1] !== 0x5c && bytes[k + 1] !== 0x2f) k++;
  } else if (!'\\zf'.includes(c)) own.left[Object.keys(LEFT_OUT).find((kind) => LEFT_OUT[kind].includes(up)) ?? 'other']++; // \ (it only acts under 80 columns), z and f do nothing
  own.spans.push([at, k]);
  return k;
}

// Where reading stopped, at `at`: the @-codes shown as text (not a code's own characters), and what was left out.
function end(file, at) {
  const { own, chars } = file;
  const shown = chars.slice(0, at);
  for (const [first, last] of own.spans) for (let k = first; k <= last; k++) shown[k] = '\x01';
  const atCodes = (shown.join('').match(AT_CODE) ?? []).length;
  const leftOut = Object.fromEntries(Object.entries(own.left).filter(([, n]) => n));
  return { ...(own.usedE && { iceColors: true }), note: ctrlANote({ leftOut, atCodes }) };
}

// Writing: byte 1 and a letter for each SGR number, N reset, H bright, E bright background (I, blinking, without iCE
// colors), K R G Y B M C W the foregrounds, 0-7 the backgrounds. Only `out` and `info` are used.
const letterOf = (code, iceColors) => code === 0 ? 'N' : code === 1 ? 'H' : code === 5 ? (iceColors ? 'E' : 'I') : code < 40 ? 'KRGYBMCW'[code - 30] : String(code - 40);
// Every row, the last too, ends in a reset and a line end: CR LF, or ^A/ where a board would wrap on its own.
function lineEnd(out, info) {
  out.bytes(1, 0x4e);
  if (info.cols < 80) out.bytes(13, 10);
  else out.bytes(1, 0x2f);
}

const write = {
  colors: 'cga', text: 'cp437', blink: true, sauce: 'ascii',
  chars: { '☺': [1, 0x41] }, // a byte 1 would take the next character as its code
  cannot: '♀', // a board clears the screen on 12
  start: (out) => out.bytes(1, 0x4e),
  color: (out, codes, info) => { for (const code of codes) out.bytes(1, letterOf(code, info.iceColors).charCodeAt(0)); },
  lineEnd,
  // ^AZ ends the art before the record, so a board that doesn't know SAUCE doesn't show it.
  end(out, info) {
    lineEnd(out, info);
    if (info.sauce) out.bytes(1, 0x5a);
  },
};

export const CTRL_A = {
  id: 'ctrl-a',
  name: 'Synchronet Ctrl-A',
  extensions: ['msg', 'asc'],
  claims,
  read: { text: 'cp437', width: 80, starts: [1], begin, code, end },
  write,
};
