// One Synchronet @-code as a board prints it: its shape, its format, the width it takes and the text it prints. The
// layout of a row of them is built on this (see docs/layers.md, Codes).

export const SCREEN = 80;

// An @-code as a board reads one: a letter then up to 126 characters that are neither white space nor @, or a hot spot
// (~text~cmd or `text`cmd) or a lightbar ([text]cmd), text and cmd at least one character each. @!x@ and a digit first
// are not codes.
// A board reads at most 128 characters as one code.
export const MOST_AT_TEXT = 128;
export const AT_TOKEN = /@(?:[A-Za-z][^\s@]{0,126}|~[^\s@~]+~[^\s@]+|`[^\s@`]+`[^\s@]+|\[[^\s@\]]+\][^\s@]+)@/g;

// What prints nothing, written by hand from what the board does with each name (the design's lists). A name missing
// from it only shows at its typed width; one wrongly on it would hide text, so nothing is added unread. Names ending
// in : or = are prefixes (a number or a value follows).
const NOTHING = new Set([
  'EOF', 'BARATTR', 'BARATTR:', 'BARDEFAULT:', 'BAR:', 'BAR', 'CLEAR', '80COLS', 'CENTER', 'SYSONLY', 'IFSEC=', 'IFSEC:',
  'ELSE', 'ENDIF', 'WRAP', 'WORDWRAP', 'WRAPOFF', 'TRUNCATE', 'TRUNCOFF', 'QON', 'STOP', 'QOFF', 'NOSTOP', 'NOCODE',
  'XON', 'XOFF', 'LINEDELAY', 'LINEDELAY:',
  'SHOW', 'SHOW:', 'HOT', 'HOT:', 'CLEAR_HOT', 'MNE:', 'RAINBOW', 'RAINBOW:', 'PETGRFX', 'SOUND:', 'MUSIC:',
  'CACHE_AUDIO:', 'MUSICVOL:', 'MUSICOFF', 'MUSICOFF:', 'SOUNDOFF', 'CLS', 'GETDIM', 'GETKEY', 'CONTINUE', 'WAIT:',
  'PAUSE', 'MORE', 'ENTER', 'RESETPAUSE', 'NOPAUSE', 'POFF', 'PON', 'AUTOMORE', 'DELAY:', 'BPS:', 'HANGUP', 'LOGOFF',
  'SETSTR:', 'PUSHXY', 'POPXY', 'HOME', 'CLRLINE', 'CLR2EOL', 'CLREOL', 'CLR2EOS', 'UP:', 'DOWN:', 'LEFT:', 'RIGHT:',
  'GOTOXY:', 'BELL', 'BEEP', 'CRLF',
]);
const PREFIXES = [...NOTHING].filter((n) => /[:=]$/.test(n));

export const printsNothing = (name) => NOTHING.has(name) || PREFIXES.some((p) => name.startsWith(p));

// The format's marks after the name, tried in a board's order; the first one found is the format.
const MARKS = ['-L', '-R', '-C', '-W', '-Z', '-T', '-U', '-D', '->'];
const ALIGN = { L: 'left', R: 'right', C: 'center' };

export function parseAtCode(text) {
  const inner = text.slice(1, -1);
  const code = {
    text, name: inner, align: null, width: null, atMost: false, own: true, zero: false, doubled: false, upper: false,
    lower: false, never: false, typed: text.length, shows: null,
  };
  const hot = { '~': /^~([^~]*)~/, '`': /^`([^`]*)`/, '[': /^\[([^\]]*)\]/ }[inner[0]]?.exec(inner);
  if (hot) {
    code.shows = inner[0] === '[' ? hot[1].replaceAll('_', ' ') : hot[1];
    return code;
  }
  let at = inner.indexOf('|');
  if (at >= 0) {
    const f = inner.slice(at);
    code.upper = f.includes('U');
    code.lower = f.includes('D');
    const letter = ['L', 'R', 'C'].find((l) => f.includes(l));
    if (letter) code.align = ALIGN[letter];
    else if (f.includes('W')) code.doubled = true;
    else if (f.includes('Z')) code.zero = true;
    else if (f.includes('>')) code.never = true;
  } else if (inner.includes(':')) at = -1;
  else {
    const mark = MARKS.find((m) => inner.includes(m));
    at = mark ? inner.indexOf(mark) : -1;
    if (mark) {
      const l = mark[1];
      if (ALIGN[l]) code.align = ALIGN[l];
      else if (l === 'W') code.doubled = true;
      else if (l === 'Z') code.zero = true;
      else if (l === 'U') code.upper = true;
      else if (l === 'D') code.lower = true;
      else if (l === '>') code.never = true;
    }
  }
  if (at < 0) return code;
  code.name = inner.slice(0, at);
  const rest = inner.slice(at + 1).replace(/^[>A-Za-z]*/, '');
  const digits = /\d+/.exec(rest);
  const specified = rest !== '';
  code.own = code.never || (!specified && !code.align);
  if (code.own) return code;
  if ((code.upper || code.lower) && !code.align) code.align = 'left';
  if (digits) code.width = parseInt(digits[0], 10);
  else if (specified || code.align) code.width = code.typed;
  if (code.width !== null && !code.align && !code.zero && !code.doubled) code.atMost = true;
  if (code.doubled) code.width = null;
  return code;
}

// A word code, like FileNoun or Quit, starts from its own name with a final Noun or Verb taken off.
export function wordStart(name) {
  if (!/^[A-Z][a-z]+[A-Za-z]*$/.test(name)) return null;
  return name.replace(/(?<=.)(Noun|Verb)$/, '');
}

export function valueOf(code, values) {
  if (Object.hasOwn(values, code.name)) return values[code.name];
  const word = wordStart(code.name);
  if (word !== null) return word;
  return code.width !== null && !code.atMost && !code.doubled ? code.name : null;
}

// The cells the code takes at column col with that value: its length is the width.
export function printed(code, value, col) {
  if (code.shows !== null) return code.shows;
  if (printsNothing(code.name)) return '';
  if (value === null) return code.text;
  let v = value;
  if (code.upper) v = v.toUpperCase();
  if (code.lower) v = v.toLowerCase();
  if (code.doubled) return Array.from(v, (c) => `${c} `).join('');
  let w = code.width === null ? v.length : code.atMost ? Math.min(code.width, v.length) : code.width;
  if (!code.never && col + w > SCREEN - 1) w = col >= SCREEN - 1 ? 0 : SCREEN - 1 - col;
  if (code.align === 'right') return v.slice(0, w).padStart(w);
  if (code.align === 'center') {
    if (v.length >= w) return v.slice(0, w);
    const left = (w - v.length) >> 1;
    return ' '.repeat(left) + v.padEnd(w - left);
  }
  if (code.align === 'left') return v.slice(0, w).padEnd(w);
  if (code.zero && v.length < w) return '0000000000'.slice(0, w - v.length) + v;
  return v.slice(0, w);
}
