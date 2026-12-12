// An outline font's own Blocks, Lines and Sets (any font but a bitmap one: the built-in four, a loaded .ttf): what a
// bitmap font keeps as slots (BitmapFont, FontLines), kept as characters. It's this browser's, per font
// (WorkspaceStore.displayFontSetups), never the drawing's. A cell still holds ▄ and the other blocks; a block set here is
// the character the canvas and UTF-8 text show for it.
//
// A setup: { blocks?: (char|null)[8] in BLOCKS order, null the block's own character; lines?: { hide, styles: [{ id,
// name, chars: (char|null)[11] in PIECES order }] }; sets?: { hideStock, sets: [{ id, name, chars: char[] }] } }.
import { BLOCKS } from './BitmapGlyphs.js';
import { cellWidth, usableChar } from './CharWidth.js';

const NAME_MAX = 40;
const STOCK_IDS = ['single', 'double'];
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// One character a cell holds in one column, as CharField takes it.
export const oneCellChar = (s) => usableChar(s) && cellWidth(s) === 1;

const charOrNull = (c) => (oneCellChar(c) ? c : null);

// Entries with a string id and name and a list of chars, each id once and none of `taken`.
const entries = (list, read, taken = []) => {
  const seen = new Set(taken);
  return (Array.isArray(list) ? list : []).flatMap((e) => {
    if (!plain(e) || typeof e.id !== 'string' || typeof e.name !== 'string' || !Array.isArray(e.chars) || seen.has(e.id)) return [];
    const chars = read(e.chars);
    if (!chars) return [];
    seen.add(e.id);
    return [{ id: e.id, name: e.name.slice(0, NAME_MAX), chars }];
  });
};

// A setup as stored (localStorage, a settings file), cleaned: a part that doesn't read is left out.
export function readCharSetup(v) {
  if (!plain(v)) return {};
  const out = {};
  if (Array.isArray(v.blocks)) out.blocks = BLOCKS.map((_, i) => charOrNull(v.blocks[i]));
  if (plain(v.lines)) {
    out.lines = {
      hide: (Array.isArray(v.lines.hide) ? v.lines.hide : []).filter((h) => STOCK_IDS.includes(h)),
      styles: entries(v.lines.styles, (chars) => (chars.length === 11 ? chars.map(charOrNull) : null), STOCK_IDS),
    };
  }
  if (plain(v.sets)) {
    out.sets = { hideStock: v.sets.hideStock === true, sets: entries(v.sets.sets, (chars) => chars.filter(oneCellChar).slice(0, 1024)) };
  }
  return out;
}

// The font the helpers that read a font's lines and sets take (FontLines, charsetPresets, TurnChars, cellsAs).
export function outlineFontOf(id, setup, name = id) {
  const { blocks, lines, sets } = readCharSetup(setup);
  return { outline: true, id, name, blocks: blocks ?? BLOCKS.map(() => null), lines: lines ?? null, sets: sets ?? null };
}

// The characters an outline font shows for the stock blocks it's given others for: { '▄': '⣤' }.
export function blockCharsOf(font) {
  if (!font?.outline) return {};
  return Object.fromEntries(BLOCKS.flatMap(({ char }, i) => (font.blocks[i] && font.blocks[i] !== char ? [[char, font.blocks[i]]] : [])));
}
