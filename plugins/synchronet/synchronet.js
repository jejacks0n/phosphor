// Synchronet, an official Phosphor plugin: the Ctrl-A files of a Synchronet board's own screens, opened and exported
// (docs/plugins.md, "Writing a format"). In a Ctrl-A file byte 1 starts a code, and the character after it says what it
// does: ^AH is bright, ^AR red, ^A/ a new line. Phosphor reads the text, the escape codes and the SAUCE record, and
// writes the cells; this says what each code does, which codes the drawing keeps, and how colors and line ends are
// written.

// The words it shows, in English and French. A count's words are [one, more].
const WORDS = {
  en: {
    mail: (name) => `${name} is a mail message, not a Synchronet file.`,
    leftOut: (list, one) => `Left out ${list}, which a drawing can't keep. An export won't have ${one ? 'it' : 'them'}.`,
    atCodes: (n, one) => (one ? `${n} @-code is shown as text.` : `${n} @-codes are shown as text.`),
    kinds: {
      pause: ['pause', 'pauses'], delay: ['delay', 'delays'], dateTime: ['date or time', 'dates or times'],
      access: ['access code', 'access codes'], hotSpot: ['hot spot', 'hot spots'], include: ['included file', 'included files'],
      boardColors: ['color of the board\'s own', 'colors of the board\'s own'], other: ['other code', 'other codes'],
    },
    bright: 'An older Synchronet board ignores the bright-background code, so this drawing\'s bright backgrounds show as plain ones there.',
  },
  fr: {
    mail: (name) => `${name} est un message e-mail, pas un fichier Synchronet.`,
    leftOut: (list, one) => `Le dessin ne garde pas : ${list}. Un export ne ${one ? 'l\'aura' : 'les aura'} pas.`,
    atCodes: (n, one) => (one ? `${n} code @ est affiché comme du texte.` : `${n} codes @ sont affichés comme du texte.`),
    kinds: {
      pause: ['pause', 'pauses'], delay: ['délai', 'délais'], dateTime: ['date ou heure', 'dates ou heures'],
      access: ['code d\'accès', 'codes d\'accès'], hotSpot: ['zone cliquable', 'zones cliquables'], include: ['fichier inclus', 'fichiers inclus'],
      boardColors: ['couleur propre au BBS', 'couleurs propres au BBS'], other: ['autre code', 'autres codes'],
    },
    bright: 'Un ancien BBS Synchronet ignore le code de fond clair : les fonds clairs de ce dessin y apparaissent comme des fonds ordinaires.',
  },
};
const wordsFor = (language) => WORDS[language] ?? WORDS[language.split('-')[0]] ?? WORDS.en;
const isOne = (language, n) => new Intl.PluralRules(language).select(n) === 'one';

// The Ctrl-A codes a drawing can't keep, by kind, in the order the note names them. A control byte after byte 1 is an
// access code too, " an included file, and any code not named anywhere is other.
const LEFT_OUT = { pause: 'PQ', delay: ',;.', dateTime: 'DT', access: '!@#$%^&*()', hotSpot: '~', include: '"', boardColors: 'UVX', other: 'S' };
const COLOR_CODES = 'KRGYBMCWHIEN01234567';
const NAMED_CODES = COLOR_CODES + '-_+F<[]/?\\LJ>\'`AZ' + Object.values(LEFT_OUT).join(''); // letters either case

// Where the art stops, before any SAUCE record: the first 0x1A before the record's comment block or the record, else
// where they start, else the end. (A 0x1A inside the record, a width of 26 say, is not the end of the art.)
const isText = (bytes, at, text) => [...text].every((char, i) => bytes[at + i] === char.charCodeAt(0));
function artEndOf(bytes) {
  const record = bytes.length >= 128 && isText(bytes, bytes.length - 128, 'SAUCE00') ? bytes.length - 128 : -1;
  const count = record < 0 ? 0 : bytes[record + 104], comments = record - 5 - count * 64;
  const limit = count && comments >= 0 && isText(bytes, comments, 'COMNT') ? comments : record >= 0 ? record : bytes.length;
  const eof = bytes.subarray(0, limit).indexOf(0x1a);
  return eof >= 0 ? eof : limit;
}

// A Synchronet Ctrl-A file. A .msg always is one; an .asc is when, before any SAUCE record, a byte 1 comes before a color
// or attribute code, or there are two or more and every one comes before a printable code Synchronet names (a file of
// access gates alone). A control or high byte after byte 1 doesn't count for that: plain art puts a ☺ before a line end,
// another ☺ or a block. Else Phosphor reads the .asc as it always has, its byte 1 a ☺.
function isCtrlA(bytes, extension) {
  if (extension !== 'asc') return extension === 'msg';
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

// A mail program's .msg (Outlook's) starts with these bytes: it's refused, in words.
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
function claims({ bytes, name, extension, language }) {
  if (extension === 'msg' && OLE.every((byte, k) => bytes[k] === byte)) return wordsFor(language).mail(name);
  return isCtrlA(bytes, extension);
}

function begin(file) {
  file.own.stack = []; // the colors a + kept, for its - to bring back
  file.own.left = Object.fromEntries(Object.keys(LEFT_OUT).map((kind) => [kind, 0]));
  file.own.spans = []; // each code's own characters, [first, last]
  file.own.usedE = false; // whether an E came: a bright background that's always bright
  file.own.waited = false; // whether a delay came
}

// A Ctrl-A code, its byte 1 at `at`. The colors and attributes change the state the escape codes do, and the cursor and
// screen codes move and clear as theirs do. The codes a drawing can't hold as cells are kept where the cursor is, and
// counted by kind, the text after them reading on. Returns the last character the code took, or -1 where the art ends:
// at Z, or a byte 1 with nothing after it.
function code(file, at) {
  const { terminal: term, bytes, own } = file;
  let k = at + 1;
  const byte = bytes[k];
  if (byte === undefined || byte === 0x5a) return -1;
  const c = String.fromCharCode(byte), up = c.toUpperCase();
  let kind = null; // a kept code's, in LEFT_OUT
  if (byte >= 128) term.right(byte - 127); // cursor right, as a board sends ESC[nC
  else if (byte >= 1 && byte <= 26) kind = 'access'; // an access gate; the text it gates shows
  else if ('KRGYBMCW'.includes(up)) term.sgr(30 + 'KRGYBMCW'.indexOf(up));
  else if (c >= '0' && c <= '7') term.sgr(40 + +c);
  else if (up === 'H' || c === 'F') term.sgr(1);
  else if (up === 'I') term.sgr(5);
  else if (up === 'E') { term.sgr(5); own.usedE = true; }
  else if (up === 'N') term.sgr(0);
  else if (c === '+') own.stack.push(term.colors());
  else if (c === '-' && own.stack.length) term.setColors(own.stack.pop());
  // Only with something to turn off: blink, a background but the basic black (one of 90 to 107, 38 or 48 is null), or for -, bold.
  else if (c === '-' || c === '_') { const now = term.colors(); if (now.blink || now.bg !== 0 || (c === '-' && now.bold)) term.sgr(0); }
  else if (c === '<') term.left();
  else if (c === '[') term.carriageReturn(); // a carriage return, never a new line as a lone CR can be
  else if (c === ']') term.down(); // down a line, keeping the column
  // A newline when the column is past 0. At a pending wrap the column is the last, so the wrap is taken and nothing more.
  else if (c === '/' || c === '?') { if (term.wrapping || term.col > 0) term.newline(); if (c === '?') term.newline(); }
  else if (up === 'L') term.clearScreen();
  else if (up === 'J') term.clearBelow(); // the height stays
  else if (c === '>') term.clearLine();
  else if (c === '\'' || (c === '`' && !(bytes[k + 1] >= 0x20))) term.home(); // ` is home before a control or the end
  else if (c === '`') kind = 'hotSpot'; // a hot spot; the character after it shows
  else if (up === 'A') term.put('☺');
  else if (c === '"') { // an included file, its name up to \, / or a control
    kind = 'include';
    while (bytes[k + 1] >= 0x20 && bytes[k + 1] <= 0x7e && bytes[k + 1] !== 0x5c && bytes[k + 1] !== 0x2f) k++;
  } else if (!'\\zf'.includes(c)) kind = Object.keys(LEFT_OUT).find((one) => LEFT_OUT[one].includes(up)) ?? 'other'; // \ (it only acts under 80 columns), z and f do nothing
  if (kind) {
    own.left[kind]++;
    term.keep(at, k);
    if (kind === 'delay') own.waited = true;
  }
  own.spans.push([at, k]);
  return k;
}

// An @-code: a board puts text in its place (the caller's name, a count, a column to move to). It stays typed text. A
// board's own rule is @, anything but white space up to the next @; a letter first keeps ASCII shading out.
const AT_CODE = /@[A-Za-z][^\s@]{0,126}@/g;

// The note on opening: what was left out, by kind, and the @-codes shown as text. '' when there's nothing to say.
function note(language, leftOut, atCodes) {
  const words = wordsFor(language);
  const total = Object.values(leftOut).reduce((sum, n) => sum + n, 0);
  const kinds = Object.keys(LEFT_OUT).filter((kind) => leftOut[kind]).map((kind) => `${leftOut[kind]} ${words.kinds[kind][isOne(language, leftOut[kind]) ? 0 : 1]}`);
  return [
    total && words.leftOut(new Intl.ListFormat(language, { type: 'conjunction' }).format(kinds), isOne(language, total)),
    atCodes && words.atCodes(atCodes, isOne(language, atCodes)),
  ].filter(Boolean).join(' ');
}

// Where reading stopped, at `at`: the @-codes shown as text (not a code's own characters), what was left out, and
// whether the file waits (a delay), so Phosphor can tell whether its screen animates.
function end(file, at) {
  const { own, chars } = file;
  const shown = chars.slice(0, at);
  for (const [first, last] of own.spans) for (let k = first; k <= last; k++) shown[k] = '\x01';
  const atCodes = (shown.join('').match(AT_CODE) ?? []).length;
  return { ...(own.usedE && { iceColors: true }), ...(own.waited && { waits: true }), note: note(file.language, own.left, atCodes) };
}

// Writing: byte 1 and a letter for each SGR number, N reset, H bright, E bright background (I, blinking, without iCE
// colors), K R G Y B M C W the foregrounds, 0-7 the backgrounds.
const letterOf = (code, iceColors) => code === 0 ? 'N' : code === 1 ? 'H' : code === 5 ? (iceColors ? 'E' : 'I') : code < 40 ? 'KRGYBMCW'[code - 30] : String(code - 40);
// Every row, the last too, ends in a reset and a line end: CR LF, or ^A/ where a board would wrap on its own.
function lineEnd(out, info) {
  out.bytes(1, 0x4e);
  if (info.cols < 80) out.bytes(13, 10);
  else out.bytes(1, 0x2f);
}

export default {
  formats: [{
    id: 'ctrl-a',
    name: { en: 'Synchronet Ctrl-A', fr: 'Synchronet Ctrl-A' },
    extensions: ['msg', 'asc'],
    claims,
    read: { text: 'cp437', width: 80, starts: [1], begin, code, end },
    write: {
      colors: 'cga', text: 'cp437', blink: true, sauce: 'ascii',
      chars: { '☺': [1, 0x41] }, // a byte 1 would take the next character as its code
      cannot: '♀', // a board clears the screen on 12
      start: (out) => out.bytes(1, 0x4e),
      color: (out, codes, info) => { for (const one of codes) out.bytes(1, letterOf(one, info.iceColors).charCodeAt(0)); },
      lineEnd,
      // ^AZ ends the art before the record, so a board that doesn't know SAUCE doesn't show it.
      end(out, info) {
        lineEnd(out, info);
        if (info.sauce) out.bytes(1, 0x5a);
      },
      // An older board ignores the bright-background code, so with iCE colors on a bright background (8 to 15) shows
      // plain there.
      notes: ({ cells, iceColors, language }) => (iceColors && cells.some((row) => row.some((cell) => cell.bg >= 8)) ? [wordsFor(language).bright] : []),
    },
  }],
};
