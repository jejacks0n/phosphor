// An 8xN bitmap font as data: 256 glyphs of `height` bytes each, one bit per pixel, the leftmost
// pixel in the high bit. Each slot is held in a cell as one character (SLOT_CHARS).
import { CP437, cp437Substitute } from './Cp437.js';
import { graphemes } from './CharWidth.js';
import { blockCharsOf } from './charSetup.js';
import { t } from '@/i18n';
import { BLOCKS, CP437_BLOCKS, NARROW_WIDTHS, SAMPLE_CHARS, findBlocks, fontId, glyphRows, guessCharset, lit, litDrawn, maskOf, narrowWidthOf, ownWidthOf } from './BitmapGlyphs.js';

export { BLOCKS, CP437_BLOCKS, NARROW_WIDTHS, findBlocks, fontId, glyphRows, maskOf, narrowWidthOf, ownWidthOf };

// The width a font is drawn at: `width` when it's the font's own narrow width (4-7), else 9 when `nine`, else 8.
export function drawnWidthOf(font, width, nine) {
  const narrow = narrowWidthOf(font);
  return narrow !== null && narrow === Number(width) ? narrow : nine ? 9 : 8;
}

export const MAX_FONT_HEIGHT = 32;

// A half cell's height over its width (the font's drawn cellWidth, 8 without): 1 with no bitmap font or an 8x16 one, 0.5 in 8x8.
export const pixelAspectOf = (font) => (font?.height ?? 16) / (2 * (font?.cellWidth ?? 8));

// CP437[i], except slot 0 (CP437 shows it as a space, which slot 32 already is).
export const SLOT_CHARS = Object.freeze([...CP437].map((c, i) => (i === 0 ? '␀' : c)));
const SLOTS = new Map(SLOT_CHARS.map((c, i) => [c, i]));

const BLOCK_CHARS = new Set(BLOCKS.map((b) => b.char));

const memo = (make) => {
  const cache = new WeakMap();
  return (font) => {
    if (!cache.has(font)) cache.set(font, make(font));
    return cache.get(font);
  };
};

// The blocks a font's pixels put where (findBlocks), but in a Latin-1 font none at its CP437 home: those slots are
// Latin-1's ° ± ² Û Ü Ý Þ ß, which a shade's or a block's test can take for one. Set on the Fonts page, a block goes anywhere.
export const foundBlocks = (font) => {
  const found = findBlocks(font);
  return charsetOf(font) === 'latin1' ? found.map((s, i) => (s === BLOCKS[i].slot ? null : s)) : found;
};
export const blocksOf = memo((font) => font.blocks ?? foundBlocks(font));

// The character each slot is held as: the block characters at their font's slots, and the characters
// those slots displaced in the slots left over. A slot several blocks share is held as the block whose
// CP437 home it is, else the first of them in BLOCKS order.
export const slotChars = (font) => (font && !font.outline ? fontSlotChars(font) : SLOT_CHARS); // an outline font (charSetup.js) has CP437's
// A Latin-1 font's slots go by their bytes, every one: a block it draws (found, or set on the Blocks tab) is another name
// for its slot (slotsOf), and CP437's block slots, Latin-1's ° ± ² Û Ü Ý Þ ß, are held by number. So no block moves a
// byte, and a file reads and saves as it is whatever blocks the font keeps where.
const fontSlotChars = memo((font) => {
  if (charsetOf(font) === 'latin1') return SLOT_CHARS.map((c, i) => (BLOCK_CHARS.has(c) ? String.fromCodePoint(0xE000 + i) : c));
  const chars = new Array(256);
  const displaced = [];
  blocksOf(font).forEach((s, i) => {
    if (s === null || (chars[s] && BLOCKS[i].slot !== s)) return;
    if (!chars[s] && !BLOCK_CHARS.has(SLOT_CHARS[s])) displaced.push(SLOT_CHARS[s]);
    chars[s] = BLOCKS[i].char;
  });
  displaced.sort((a, b) => SLOT_CHARS.indexOf(a) - SLOT_CHARS.indexOf(b));
  for (let i = 0; i < 256; i++) if (!chars[i] && !BLOCK_CHARS.has(SLOT_CHARS[i])) chars[i] = SLOT_CHARS[i];
  for (let i = 0; i < 256; i++) if (!chars[i]) chars[i] = displaced.shift() ?? String.fromCodePoint(0xE000 + i);
  return chars;
});

// A font's sample as the library's index draws it: the glyphs in the slots CP437 puts SAMPLE_CHARS in, as the characters
// the font's face holds there. A font with no blocks draws blank (or its own glyph) where CP437 has one, never a block
// the page falls back to another font for.
export const sampleOf = memo((font) => [...SAMPLE_CHARS].map((c) => fontSlotChars(font)[SLOTS.get(c)]).join(''));

// Each slot's own character, and every block character at its slot (a shared slot's others too).
export const slotsOf = memo((font) => {
  const slots = new Map(slotChars(font).map((c, i) => [c, i]));
  blocksOf(font).forEach((s, i) => s !== null && slots.set(BLOCKS[i].char, s));
  return slots;
});

export const slotOf = (char, font = null) => (font && !font.outline ? slotsOf(font) : SLOTS).get(char.normalize('NFC')) ?? null;
// Whether the font has a slot for each of the ten quadrant characters (no font, a display font, does).
export const hasQuadrants = (font = null) => !font || font.outline || [...'▘▝▖▗▚▞▛▜▙▟'].every((c) => slotOf(c, font) !== null);
// A slot as a character by its number, U+E000 + slot: what a cell holds for a slot no character is left for (fontSlotChars),
// and, as text, a slot of a Latin-1 font that Latin-1 gives no character (toText).
const PRIVATE = 0xE000;
const slotByNumber = (char) => {
  const code = char.length === 1 ? char.charCodeAt(0) - PRIVATE : -1;
  return code >= 0 && code < 256 ? code : null;
};
const HOMES = new Map(BLOCKS.map((b) => [b.char, b.slot]));

// What a cell's character shows as in font: itself when the font has a slot for it. Another font's slot by number goes
// to the same slot here, and in a Latin-1 font a block it doesn't draw to its CP437 home, so a cell keeps its byte from
// font to font (Ü, Ý and ß sit where CP437 has ▄, ▌ and ▀). Else the nearest CP437 character it has, or a space
// (cp437Substitute's "?" is an export's mark for a character it can't write, no lookalike of it).
export const fitFont = (char, font = null) => {
  const held = slotIn(char, font);
  if (held !== null) return held;
  const near = lookalike(char);
  return near && slotOf(near, font) !== null ? near : ' ';
};
// fitFont's first half: char as the font names the slot it's drawn from (itself, another font's slot by number, a
// Latin-1 font's block), or null when the font has no slot for it. Typing keeps a character with none as typed.
export const slotIn = (char, font = null) => {
  if (slotOf(char, font) !== null) return char;
  const slot = slotByNumber(char) ?? (charsetOf(font) === 'latin1' ? HOMES.get(char) : undefined);
  return slot !== undefined && slot !== null ? slotChars(font)[slot] : null;
};
// The CP437 character cp437Substitute gives char, or null for its "?".
const lookalike = (char) => { const near = cp437Substitute(char); return near === '?' && char !== '?' ? null : near; };

// A bitmap font's character set: 'latin1' (ISO 8859-1, as the Amiga's fonts are) or 'cp437'. Its own when it has one
// (the Fonts page's switch), else guessed from its name (guessCharset, in BitmapGlyphs.js for the library's script). No
// font, a display font: CP437.
export { guessCharset };
export const CHARSETS = Object.freeze(['cp437', 'latin1']);
export const charsetOf = (font) => (!font || font.outline ? 'cp437' : CHARSETS.includes(font.charset) ? font.charset : guessCharset(font.name));

// The bytes Latin-1 gives a character: printable ASCII, and A0 to FF.
const latinSlot = (slot) => (slot >= 0x20 && slot < 0x7F) || slot >= 0xA0;

// Text from outside the drawing (typed, pasted, read from a UTF-8 file, a Characters field) as a cell holds it in font.
// A CP437 font holds it as it is. A Latin-1 font holds a Latin-1 character at its byte (é at E9, which a cell holds as
// CP437 names that slot, Θ), a slot by number (toText's) at that slot, a block at the slot the font draws it from, and
// anything else as its ASCII stand-in or a space: never at the slot CP437 would put it (é at 82), which in Latin-1 is
// another character's or none.
export function fromText(char, font = null) {
  if (charsetOf(font) !== 'latin1') return char;
  const c = char.normalize('NFC'), code = [...c].length === 1 ? c.codePointAt(0) : -1;
  const slot = slotByNumber(c) ?? (code >= 0 && code < 256 && latinSlot(code) ? code : null);
  if (slot !== null) return slotChars(font)[slot];
  if (HOMES.has(c) && slotOf(c, font) !== null) return c;
  const near = lookalike(c), n = near?.charCodeAt(0);
  return near?.length === 1 && n >= 0x20 && n < 0x7F ? near : ' ';
}

// Cells a CP437 file or a Moebius block was read into (each byte as CP437's character), as a Latin-1 font holds those
// bytes: each its slot's own character (slotChars), so the byte where CP437 keeps █ stays Û, wherever the font draws a
// solid. A CP437 font's cells as they are.
export function bytesAsCells(cells, font) {
  if (charsetOf(font) !== 'latin1') return cells;
  const names = slotChars(font);
  return cells.map((cell) => {
    const byte = cell && !cell.wide ? SLOTS.get(cell.char) : undefined;
    return byte === undefined || names[byte] === cell.char ? cell : { ...cell, char: names[byte] };
  });
}

// A field that holds characters as cells do, drawn in the font's face (the Characters field, a font's set): its
// beforeinput. Text typed or pasted in a Latin-1 font goes in at the bytes fromText gives it, in place of what the
// browser would put; whether it did. setRangeText fires no input, so the field commits on blur too.
const INSERTS = new Set(['insertText', 'insertFromPaste', 'insertReplacementText']);
export function typeIntoCells(event, font) {
  if (!event.data || charsetOf(font) !== 'latin1' || !INSERTS.has(event.inputType)) return false;
  event.preventDefault();
  const field = event.target;
  field.setRangeText(graphemes(event.data).map((g) => fromText(g, font)).join(''), field.selectionStart, field.selectionEnd, 'end');
  return true;
}
// Its compositionend: what a dead key or an input method put in (a composition isn't one beforeinput can stop), taken
// out again from before the caret and put in at its bytes.
export function composedIntoCells(event, font) {
  const field = event.target, end = field.selectionEnd, start = end - (event.data?.length ?? 0);
  if (!event.data || charsetOf(font) !== 'latin1' || field.value.slice(start, end) !== event.data) return false;
  field.setRangeText(graphemes(event.data).map((g) => fromText(g, font)).join(''), start, end, 'end');
  return true;
}

// A cell's character as text, the other way: itself in a CP437 font; in a Latin-1 one the Latin-1 character of its slot,
// a block as itself, and a slot Latin-1 gives no character as that slot by number, so the text comes back to the same
// slots (fromText) and no character stands for two.
export function toText(char, font = null) {
  if (charsetOf(font) !== 'latin1') return char;
  const c = fitFont(char, font), slot = slotOf(c, font);
  if (slot === null || HOMES.has(c)) return c;
  return String.fromCodePoint(latinSlot(slot) ? slot : PRIVATE + slot);
}

// Cells as a file or a copy in font's set holds them. 'text' (a UTF-8 file, plain text, a copy): toText's characters.
// 'bytes' (.ans, .bin): the character CP437 gives each cell's slot, so the file holds the bytes the cells show. A CP437
// font's (and no font's) cells as they are. A wide character's two cells stay as they are: no bitmap font draws one. An
// outline font's (charSetup.js) text has the characters it was given for the blocks; its bytes are the cells as they are.
export function cellsAs(cells, font, kind) {
  if (font?.outline) {
    const shown = kind === 'text' ? blockCharsOf(font) : {};
    return Object.keys(shown).length ? cells.map((cell) => (cell && shown[cell.char] ? { ...cell, char: shown[cell.char] } : cell)) : cells;
  }
  if (charsetOf(font) !== 'latin1') return cells;
  const seen = new Map();
  const as = (char) => {
    if (!seen.has(char)) seen.set(char, kind === 'text' ? toText(char, font) : SLOT_CHARS[slotOf(fitFont(char, font), font) ?? 32]);
    return seen.get(char);
  };
  return cells.map((cell) => (cell && !cell.wide ? { ...cell, char: as(cell.char) } : cell));
}

export function fontChars(chars, font = null) {
  const seen = new Set();
  for (const g of graphemes(chars)) seen.add(fitFont(g, font));
  return [...seen].join('');
}

export function fitCells(cells, font = null) {
  let out = cells;
  cells.forEach((cell, i) => {
    if (!cell) return; // a hole in the grid, as layoutWide allows
    const char = fitFont(cell.char, font);
    if (char === cell.char) return;
    if (out === cells) out = cells.slice();
    out[i] = { ...cell, char };
  });
  return out;
}

const notBitmap = (name) => {
  const userMessage = t('font.errors.notBitmap', { name });
  return Object.assign(new Error(userMessage), { userMessage });
};

const heightOk = (h) => Number.isInteger(h) && h >= 1 && h <= MAX_FONT_HEIGHT;

// A font's name from the file it came in: less a .F##, .png or .xb at its end (once: 'a.F16.png' is 'a.F16').
export const fontName = (fileName) => fileName.replace(/\.(f\d\d|png|xb)$/i, '');

export function parseRawFont(bytes, name) {
  const height = bytes.length / 256;
  if (!heightOk(height)) throw notBitmap(name);
  return { name, height, bytes: Uint8Array.from(bytes) };
}

// How a slot is drawn: the font's drawn width (8 without one), and whether its ninth column repeats the eighth.
const drawnAs = (font, slot) => {
  const width = font.cellWidth ?? 8;
  return [width, width === 9 && ninthSlots(font).has(slot)];
};

// The fraction of the top and the bottom half lit, over the width the font is drawn at; an odd height's middle row
// counts half to each.
export function inkOf(font, slot) {
  const rows = glyphRows(font, slot), [width, ninth] = drawnAs(font, slot);
  const half = font.height / 2;
  let top = 0;
  let bottom = 0;
  for (let y = 0; y < font.height; y++) {
    let n = 0;
    for (let x = 0; x < width; x++) n += litDrawn(rows, x, y, ninth);
    n /= width;
    const inTop = Math.max(0, Math.min(y + 1, half) - y);
    top += n * inTop;
    bottom += n * (1 - inTop);
  }
  return [top / half, bottom / half];
}

// maskOf over the width the font is drawn at, as Best match and By shape see a glyph (findBlocks measures at 8).
export const drawnMaskOf = (font, slot, sw, sh) => maskOf(font, slot, sw, sh, ...drawnAs(font, slot));

// The slots whose ninth column (at a drawn width of 9) repeats the eighth, as VGA's does: 0xC0-0xDF, the font's solid and
// half blocks (█▄▀▌▐) wherever they are, and its own line styles'. Never a shade's (░▒▓): VGA leaves those blank there.
const SHADES = new Set(['░', '▒', '▓']);
export const ninthSlots = memo((font) => {
  const slots = new Set(Array.from({ length: 32 }, (_, i) => 0xc0 + i));
  blocksOf(font).forEach((s, i) => s !== null && !SHADES.has(BLOCKS[i].char) && slots.add(s));
  (font.lines?.styles ?? []).forEach((style) => style.slots.forEach((s) => s !== null && slots.add(s)));
  return slots;
});

// A font's id, its blocks too once they aren't where CP437 puts them, Latin-1 when it's in that set, and its drawn width once that isn't 8 (at 9 the
// ninth column follows the blocks and the line styles, so the key holds the slots it repeats).
export function fontKey(font) {
  const blocks = blocksOf(font), w = font.cellWidth ?? 8;
  const set = blocks.every((s, i) => s === CP437_BLOCKS[i]) ? fontId(font) : `${fontId(font)}-${blocks.map((s) => s ?? 'x').join('.')}`;
  const key = charsetOf(font) === 'latin1' ? `${set}-latin1` : set; // its slots go by byte: another face's characters (fontSlotChars)
  if (w === 8) return key;
  return w === 9 ? `${key}-w9-${[...ninthSlots(font)].sort((a, b) => a - b).join('.')}` : `${key}-w${w}`;
}

export const encodeBlocks = (blocks) => blocks.map((s) => s ?? 'x').join('.');

export function decodeBlocks(text) {
  if (typeof text !== 'string') return undefined;
  const parts = text.split('.');
  if (parts.length !== BLOCKS.length) return undefined;
  const blocks = parts.map((p) => (p === 'x' ? null : /^\d{1,3}$/.test(p) && +p < 256 ? +p : undefined));
  return blocks.includes(undefined) ? undefined : blocks;
}

// A copy of blocks with this block at slot (or none); another block there shares it.
// A sheet slot dragged onto a block's or a line piece's tile: its number, under this type.
export const SLOT_DRAG = 'application/x-phosphor-slot';
export const droppedSlot = (event) => {
  const n = event.dataTransfer?.getData(SLOT_DRAG);
  return n ? Number(n) : null;
};

export function withBlock(blocks, key, slot) {
  const at = BLOCKS.findIndex((b) => b.key === key);
  return blocks.map((s, i) => (i === at ? slot : s));
}

export const encodeFont = (font) => btoa(String.fromCharCode(...font.bytes));

export function decodeFont(text, name) {
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return heightOk(bytes.length / 256) ? { name, height: bytes.length / 256, bytes } : null;
  } catch {
    return null;
  }
}

export function parseFontSheet(image, name) {
  const { width, height, data } = image;
  const gh = height / 16;
  if (width !== 128 || !heightOk(gh)) throw notBitmap(name);
  const bytes = new Uint8Array(256 * gh);
  for (let slot = 0; slot < 256; slot++) {
    for (let r = 0; r < gh; r++) {
      let byte = 0;
      for (let x = 0; x < 8; x++) {
        const i = ((Math.floor(slot / 16) * gh + r) * 128 + (slot % 16) * 8 + x) * 4;
        const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        if (data[i + 3] > 127 && luma > 127) byte |= 0x80 >> x;
      }
      bytes[slot * gh + r] = byte;
    }
  }
  return { name, height: gh, bytes };
}

export function fontSheet(font) {
  const height = 16 * font.height;
  const data = new Uint8ClampedArray(128 * height * 4);
  for (let slot = 0; slot < 256; slot++) {
    const rows = glyphRows(font, slot);
    for (let r = 0; r < font.height; r++) {
      for (let x = 0; x < 8; x++) {
        const i = ((Math.floor(slot / 16) * font.height + r) * 128 + (slot % 16) * 8 + x) * 4;
        data.fill(lit(rows, x, r) ? 255 : 0, i, i + 3);
        data[i + 3] = 255;
      }
    }
  }
  return { width: 128, height, data };
}
