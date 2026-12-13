// Settings > Keyboard's rules: which commands' keys a person can change, the keys refused (and why), a key another
// command already has (a clash, settled by a swap), and the change itself, written through keyChanges.js.
import { isMac } from '@/lib/keyLabels';
import { isChord, keysFor, parseKey, sameKey } from '@/lib/keymap';
import { keysOf, setKeys } from '@/lib/keyChanges';
import { COMMANDS, toolCommands } from '@/lib/commands';
import { getTool } from '@/tools';

const DESKTOP = import.meta.env.VITE_DESKTOP === '1';

// The digits a tool's amount takes (0–9) stay: they're ten keys read as one.
const LOCKED = new Set(['tool.amount']);
// A command with no key on this platform stays as it is: its where may have been written for no key at all (Preferences'
// Ctrl+, off a Mac is the character set's).
export const remappableRows = (project, { mac = isMac } = {}) => [
  ...COMMANDS.filter((c) => c.run && keysFor(c.keys ?? [], { mac }).length && !c.fixed && !c.hidden && !LOCKED.has(c.id)),
  ...new Map(['output', 'vector'].flatMap((view) => toolCommands(view, project)).map((c) => [c.id, c])).values(),
];
// Shown in the list, never changed.
export const lockedRows = () => COMMANDS.filter((c) => (c.fixed && (c.keys || c.shown)) || LOCKED.has(c.id));

// A command whose own keys are all chords takes only a chord: its where was written for one (no field or typing guard).
export const needsChord = (command, { mac = isMac } = {}) => {
  const keys = keysFor(command.keys ?? [], { mac });
  return keys.length > 0 && keys.every(isChord);
};

const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const F_KEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);
// The keys their handlers hold: the fixed rows' (but their bare letters, which they share with the tools by context, as
// E does with the Eraser), the arrows bare, with Shift and with Alt, the named keys, the F-keys and their grabs, Space,
// the clipboard's, and on a Mac Cmd+↑ and Cmd+↓.
const fixedKeys = (mac) => [
  ...COMMANDS.filter((c) => c.fixed).flatMap((c) => keysFor(c.keys ?? [], { mac })).filter((key) => !/^[A-Z]$/.test(key)),
  ...ARROWS.flatMap((arrow) => [arrow, `Shift+${arrow}`, `Alt+${arrow}`]),
  'Escape', 'Enter', 'Alt+Enter', 'Tab', ' ', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace', 'Delete', 'Insert',
  ...F_KEYS, ...F_KEYS.map((f) => `Ctrl+Shift+${f}`),
  'Mod+KeyA', 'Mod+KeyC', 'Mod+KeyX', 'Mod+KeyV',
  ...(mac ? ['Mod+ArrowUp', 'Mod+ArrowDown'] : []),
];
// The browser's own (the web build), and the desktop menu's that aren't the table's (New Window, Close, Quit, Hide,
// Minimize, Reload, the developer tools, full screen).
const BROWSER = ['Mod+KeyW', 'Mod+KeyT', 'Mod+KeyN', 'Shift+Mod+KeyN', 'Shift+Mod+KeyT', 'Mod+KeyQ', 'Mod+KeyL', 'Mod+KeyR',
  'Shift+Mod+KeyR', 'Ctrl+Tab', 'F5', 'F11', 'F12'];
const MENU = ['Mod+KeyN', 'Shift+Mod+KeyN', 'Mod+KeyW', 'Mod+KeyQ', 'Mod+KeyH', 'Alt+Mod+KeyH', 'Mod+KeyM', 'Mod+KeyR',
  'Alt+Mod+KeyI', 'Ctrl+Mod+KeyF', 'F11'];

// Off a Mac, Ctrl is Mod; on one they're two keys.
const among = (key, list, mac) => list.some((each) => sameKey(each, key, { loose: !mac }));

// Why key can't be command's, as { path } (its words), or null. A command's own default is never refused as fixed: it
// shares that key by context (What's this?'s F1, which Edit Mode's typing has), so it can always be given back.
// Off a Mac, Ctrl+Alt is AltGr, which types a character on many keyboards.
const altGr = (key, mac) => { const k = parseKey(key); return !mac && k.alt && (k.mod || k.ctrl); };
export function refusal(command, key, { mac = isMac, desktop = DESKTOP } = {}) {
  const own = among(key, keysFor(command.keys ?? [], { mac }), mac);
  const why = !own && among(key, fixedKeys(mac), mac) ? 'fixed' : among(key, desktop ? MENU : BROWSER, mac) ? (desktop ? 'menu' : 'browser')
    : altGr(key, mac) ? 'altGr'
      : needsChord(command, { mac }) && !isChord(key) ? 'needsChord' : null;
  return why && { path: `preferences.keys.refused.${why}` };
}

// The commands that could take key where command would: matched as takeKey matches (Cmd or Ctrl for a Mod, unless
// either is strictMod); tools only with tools offered in a view they share (P is the Pencil and, on VECTOR, the Pen).
const shareView = (a, b) => getTool(a.tool).views.some((view) => getTool(b.tool).views.includes(view));
export const sameSpot = (a, b) => !a.tool || !b.tool || shareView(a, b);
export const takesKey = (a, b, key, mac) => keysOf(b, { mac }).some((each) => sameKey(each, key, { loose: !mac || (!a.strictMod && !b.strictMod) }));
export const clashesOf = (command, key, { mac = isMac, project } = {}) => remappableRows(project, { mac })
  .filter((other) => other.id !== command.id && sameSpot(command, other) && takesKey(command, other, key, mac));

// command's keys with key in replacing's place, or added.
const withKey = (command, key, replacing, mac) => {
  const keys = keysOf(command, { mac });
  if (keys.some((each) => sameKey(each, key))) return keys;
  return replacing ? keys.map((each) => (each === replacing ? key : each)) : [...keys, key];
};

// key given to command (in replacing's place, or added): { refused } and { clashes: rows } change nothing.
export function trySetKey(command, key, { replacing = null, mac = isMac, project } = {}) {
  const refused = refusal(command, key, { mac });
  if (refused) return { refused };
  const clashes = clashesOf(command, key, { mac, project });
  if (clashes.length) return { clashes };
  setKeys(command, withKey(command, key, replacing, mac), { mac });
  return { done: true };
}

// A clash swapped: each of others gives up key, and command takes it. replacing (the key command gave up, none for an
// Add) goes to each that could have it: not one that would refuse it, nor one sharing a spot with another given it.
export function swapKey(command, key, others, { replacing = null, mac = isMac } = {}) {
  const given = [];
  for (const other of others) {
    const gets = replacing && !refusal(other, replacing, { mac }) && !given.some((each) => sameSpot(each, other));
    if (gets) given.push(other);
    setKeys(other, keysOf(other, { mac }).flatMap((each) => (sameKey(each, key, { loose: true }) ? (gets ? [replacing] : []) : [each])), { mac });
  }
  setKeys(command, withKey(command, key, replacing, mac), { mac });
}
