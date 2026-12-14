import { isMac, MAC_NAMES, OTHER_NAMES } from './keyLabels.js';

// A key string is modifiers then one part, joined by +: Mod (Cmd on a Mac, Ctrl elsewhere), Ctrl, Alt, Shift.
// The part is a KeyboardEvent.code when it looks like one (KeyN, Digit1, BracketLeft, ArrowUp) and is matched
// against e.code, so Alt+N still finds the N key when the Mac's Option makes it a different character. Any other
// part is a key value (K, ?, [, Escape) matched against e.key, letters in either case.
const CODE = /^(Key[A-Z]|Digit\d|Bracket(Left|Right)|Comma|Period|Slash|Minus|Equal|Semicolon|Quote|Backquote|Backslash|Arrow(Up|Down|Left|Right))$/;
// A punctuation code's character (a US layout's), as Settings > Keyboard and Electron write it.
const CHARS = { BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\' };
const SHOWN = { ...CHARS, ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const ELECTRON = { ...CHARS, ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
// The keys named by their key value that a key may end in, besides a code or a single character.
const NAMED = /^(F([1-9]|1\d|2[0-4])|Escape|Enter|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown)$/;
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn', 'OS']);

export function parseKey(str) {
  const [, mods, part] = str.match(/^((?:(?:Mod|Ctrl|Alt|Shift)\+)*)(.+)$/);
  const has = (name) => mods.includes(`${name}+`);
  const parsed = { mod: has('Mod'), ctrl: has('Ctrl'), alt: has('Alt'), shift: has('Shift') };
  return CODE.test(part) ? { ...parsed, code: part } : { ...parsed, key: part };
}

// A chord: a key with Mod, Ctrl or Alt (a bare key or a Shift-only one types).
export const isChord = (str) => { const k = parseKey(str); return k.mod || k.ctrl || k.alt; };

export function matches(e, str, { mac = isMac } = {}) {
  const k = parseKey(str);
  if (!!e.altKey !== k.alt) return false;
  // On a Mac Cmd and Control are different keys; elsewhere Mod is Control.
  if (mac ? !!e.metaKey !== k.mod || !!e.ctrlKey !== k.ctrl : !!e.metaKey || !!e.ctrlKey !== (k.mod || k.ctrl)) return false;
  if (k.code) return e.code === k.code && !!e.shiftKey === k.shift;
  const isSymbol = k.key.length === 1 && k.key.toLowerCase() === k.key.toUpperCase();
  // A symbol's e.key already carries Shift ('?' is Shift+/), so only the others compare it.
  if (!isSymbol && !!e.shiftKey !== k.shift) return false;
  return k.key.length === 1 ? e.key?.toLowerCase() === k.key.toLowerCase() : e.key === k.key;
}

// keys is a string, an array, or { mac: [...], other: [...] }.
export function keysFor(keys, { mac = isMac } = {}) {
  if (typeof keys === 'string') return [keys];
  if (Array.isArray(keys)) return keys;
  return keys[mac ? 'mac' : 'other'] ?? [];
}

export function keyLabel(str, { mac = isMac } = {}) {
  const k = parseKey(str);
  const names = mac ? MAC_NAMES : OTHER_NAMES;
  const part = k.code ? SHOWN[k.code] ?? k.code.replace(/^(Key|Digit)/, '') : k.key;
  // A Mac writes ⌃⌥⇧⌘ run together; elsewhere Shift, Ctrl, then Alt, with Mod and Ctrl one name.
  const mods = mac
    ? [k.ctrl && 'ctrl', k.alt && 'alt', k.shift && 'shift', k.mod && 'mod']
    : [k.shift && 'shift', (k.mod || k.ctrl) && 'ctrl', k.alt && 'alt'];
  return [...mods.filter(Boolean).map((m) => names[m]), part].join(mac ? '' : '+');
}

// Electron's menu accelerator form.
export function accelerator(str) {
  const k = parseKey(str);
  const part = k.code ? ELECTRON[k.code] ?? k.code.replace(/^(Key|Digit)/, '') : k.key;
  return [k.shift && 'Shift', k.ctrl && 'Ctrl', k.mod && 'CmdOrCtrl', k.alt && 'Alt'].filter(Boolean).concat(part).join('+');
}

// Whether str is a key in this grammar: modifiers, then a code, a single character or a named key.
export function isKey(str) {
  if (typeof str !== 'string') return false;
  const [, , part] = str.match(/^((?:(?:Mod|Ctrl|Alt|Shift)\+)*)(.+)$/) ?? [];
  return !!part && (CODE.test(part) || [...part].length === 1 || NAMED.test(part));
}

// A key as what it is: its modifiers, and its part lower-cased with a code read as its character ('Alt+KeyF' is 'Alt+F',
// 'Mod+Comma' is 'Mod+,'). loose counts Ctrl and Mod as one, as takeKey takes Cmd or Ctrl for a row's Mod.
const normal = (str, loose) => {
  const k = parseKey(str);
  const part = k.code ? CHARS[k.code] ?? k.code.replace(/^(Key|Digit)/, '') : k.key;
  return [loose ? (k.mod || k.ctrl) && 'mod' : [k.mod && 'mod', k.ctrl && 'ctrl'].filter(Boolean).join('+'), k.alt && 'alt', k.shift && 'shift', part.toLowerCase()]
    .filter(Boolean).join('+');
};
export const sameKey = (a, b, { loose = false } = {}) => normal(a, loose) === normal(b, loose);

// A key pressed, in this grammar, or null while only modifiers are down (or the Windows key, which the browser keeps
// for itself elsewhere). Mod is the platform's own (Cmd on a Mac, Ctrl elsewhere), Ctrl the Control key on a Mac. The
// part is the physical key where the grammar has a code for it, so Option's characters don't matter; else the key's value.
export function keyFromEvent(e, { mac = isMac } = {}) {
  if (MODIFIER_KEYS.has(e.key) || (!mac && e.metaKey)) return null;
  const mods = [e.shiftKey && 'Shift', mac && e.ctrlKey && 'Ctrl', (mac ? e.metaKey : e.ctrlKey) && 'Mod', e.altKey && 'Alt'];
  let part = CODE.test(e.code ?? '') ? e.code : e.key;
  if (!part) return null;
  if (!CODE.test(part) && [...part].length === 1) {
    part = part.toUpperCase();
    if (part.toLowerCase() === part) mods[0] = false; // a symbol's value carries its Shift ('?' is Shift+/)
  }
  const key = [...mods.filter(Boolean), part].join('+');
  return isKey(key) ? key : null;
}
