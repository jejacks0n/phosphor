/**
 * The output model: one cell per character, built from a pair of vertically adjacent pixels
 * (top -> background, bottom -> foreground) of the cols x rows pipeline canvas.
 *
 * Color = { r, g, b, hex, c }   c: palette index (number) when quantized, else [r, g, b]
 * Cell  = { char, fg: Color, bg: Color }
 */
import { rgb2hex, hex2rgb, rgb2gray, nearestColor } from './ColorUtils.js';
import { coverageOf } from './GlyphCoverage.js';
import { graphemes, cellWidth } from './CharWidth.js';

export const ASCII_BG = { r: 0, g: 0, b: 0, hex: '#000000', c: 0 }; // never changed in place: copy it to change it

// An odd final pixel row has no partner and is dropped from display and export.
export const charRowsOf = (rows) => Math.floor(rows / 2);
export const cellIndex = (col, row, cols) => row * cols + col;
export const cellOfPixel = (x, y) => ({ col: x, row: Math.floor(y / 2) });

// The largest grid: MAX_COLS wide, MAX_LINES lines tall (two pixel rows a line), MAX_CELLS in all, so
// a narrow piece can run long. The budget keeps whole-grid work (a render, a slider step) to tens of
// milliseconds, and a document well within a browser tab's memory (docs/investigations/viewport-rendering.md).
export const MAX_COLS = 300, MAX_LINES = 5000, MAX_CELLS = 500_000;
// An animation is smaller: each frame is built whole, and kept, for playing. Set from what that costs (tests/performance/).
// An animation's limits, from tests/performance/large-documents.bench.js, every cell changed on every frame, on software WebGL:
// at 40,000 cells a 24-frame rebuild takes 0.9s (80,000: 2.1s) and playing with the pixel overlay up held 57 fps. A
// frame like that takes about 20MB, its changes, what it shows and what's built, so MAX_FRAME_CELLS keeps the
// worst of them to about 2GB: 100 frames at 40,000 cells, the whole 1,000 up to 4,000.
export const MAX_ANIMATION_CELLS = 40_000, MAX_FRAMES = 1000, MAX_FRAME_CELLS = 4_000_000;
export const maxFramesFor = (cells) => Math.min(MAX_FRAMES, Math.floor(MAX_FRAME_CELLS / Math.max(1, cells)));
export const gridFits = (cols, rows) => cols <= MAX_COLS && rows <= 2 * MAX_LINES && cols * charRowsOf(rows) <= MAX_CELLS;
// The most columns there's room for beside rows, and the most rows beside cols.
export const maxColsBeside = (rows) => Math.min(MAX_COLS, Math.floor(MAX_CELLS / Math.max(1, charRowsOf(rows))));
export const maxRowsBeside = (cols) => Math.min(2 * MAX_LINES, 2 * Math.floor(MAX_CELLS / Math.max(1, cols)));

// The widest grid, at most cols wide, that keeps a picture's ratio (width / height) and fits.
export function lockedGrid(cols, ratio) {
  for (let c = Math.min(cols, MAX_COLS); c > 1; c--) {
    const rows = Math.max(1, Math.ceil(c / ratio));
    if (gridFits(c, rows)) return { cols: c, rows };
  }
  return { cols: 1, rows: Math.min(2 * MAX_LINES, Math.max(1, Math.ceil(1 / ratio))) };
}

// The grid in a font of another height (from and to: the fonts' heights in pixels, 16 for none): the same columns, and
// the rows that keep the picture's shape in the new cells. Past the limits, the largest grid of that shape that fits.
export function fontGrid(cols, rows, from, to) {
  const tall = Math.ceil(rows * from / to);
  return gridFits(cols, tall) ? { cols, rows: tall } : lockedGrid(cols, cols / tall);
}

// The character cell under a (fractional) grid pixel position, or null when it's off the grid.
export function cellAt(x, y, cols, rows) {
  const col = Math.floor(x), row = Math.floor(y / 2);
  return col >= 0 && row >= 0 && col < cols && row < charRowsOf(rows) ? { col, row } : null;
}

export const colorOf = (p) => ({ r: p.r, g: p.g, b: p.b, hex: rgb2hex(p), c: p.c !== undefined ? p.c : [p.r, p.g, p.b] });

// The characters a charset generates from: whole characters (an astral one isn't two UTF-16
// halves), one column wide only so generated cells never overlap, ▄ when nothing's left. Cached for
// the last few charsets (each layer can have its own): it's asked once per cell.
const MOST_KEPT_CHARSETS = 16;
const keptGlyphs = new Map();
let lastCharset = null, lastGlyphs = null;
export function glyphsOf(charset) {
  if (charset === lastCharset) return lastGlyphs;
  let glyphs = keptGlyphs.get(charset);
  if (!glyphs) {
    if (keptGlyphs.size >= MOST_KEPT_CHARSETS) keptGlyphs.clear();
    glyphs = graphemes(charset || '').filter(c => cellWidth(c) === 1);
    if (!glyphs.length) glyphs = ['▄'];
    keptGlyphs.set(charset, glyphs);
  }
  lastCharset = charset;
  return lastGlyphs = glyphs;
}

// How heavy a pixel's character is, 0 to 1, in the ASCII styles: by brightness in Monochrome (white
// heaviest, pure red fairly light), and in Color ASCII by intensity, its strongest channel, so any
// pure color is as heavy as white.
const weightOf = (p, charMode) => (charMode === 'intensity' ? Math.max(p.r, p.g, p.b) / 255 : rgb2gray(p));

// Whether a cell's character comes from the seed: Random, and Best match and By shape where the
// Renderer hasn't resolved the cell (a pinned one shows its pin).
export const keepsSeed = (charMode) => charMode === 'random' || charMode === 'best' || charMode === 'shape';

// The character for a cell's two pixels by their weight (charMode 'brightness' or 'intensity'),
// lightest first in the set.
export function weightedChar(top, bottom, charset, charMode) {
  const glyphs = glyphsOf(charset);
  const weight = (weightOf(top, charMode) + weightOf(bottom, charMode)) / 2;
  return glyphs[Math.max(0, Math.min(glyphs.length - 1, Math.round(weight * (glyphs.length - 1))))];
}

// color: makes a Color from a pixel (buildCells passes one that shares a Color between the cells of
// that color). palette: the drawing's, when its colors are snapped to one; Color ASCII's ink, the pair's average, is
// snapped to it too, rounded first as a mixed color is (mix) and a tie going to the first, so the cell shows a palette
// color and its index (c) is the one an export writes.
export function buildCell(top, bottom, char, renderStyle, color = colorOf, palette = null) {
  if (renderStyle !== 'colorAscii' && renderStyle !== 'ascii') {
    return { char, bg: color(top), fg: color(bottom) };
  }

  // ASCII styles: characters on black; the foreground is the pair's average (or white when monochrome)
  const mono = renderStyle === 'ascii';
  if (!mono && palette?.length) return { char, bg: { ...ASCII_BG }, fg: color(nearestColor(mix(top, bottom, 0.5), palette)) };
  const r = mono ? 255 : (top.r + bottom.r) / 2;
  const g = mono ? 255 : (top.g + bottom.g) / 2;
  const b = mono ? 255 : (top.b + bottom.b) / 2;
  const fg = { r, g, b, hex: mono ? '#FFFFFF' : rgb2hex({ r, g, b }), c: typeof bottom.c === 'number' ? bottom.c : [r, g, b] };
  return { char, bg: { ...ASCII_BG }, fg };
}

// A cell's random character comes from the seed and the cell's own position (not its place in
// reading order), so every cell keeps its character whatever the grid's width or height.
const fmix = (h) => {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const seedHash = (seed) => {
  let h = 2166136261;
  for (const ch of String(seed ?? '')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
};
const cellRandom = (h, col, row) => fmix(h ^ Math.imul(col + 1, 0x9e3779b1) ^ Math.imul(row + 1, 0x85ebca77));

// The seed's character for the cell at col, row: the one buildCells gives it from charset under Random.
export function seededChar(charset, seed, col, row) {
  const chars = glyphsOf(charset);
  return chars[cellRandom(seedHash(seed), col, row) % chars.length];
}

// opts.palette: the one the pixels are snapped to, if any (buildCell's).
export function buildCells(pixels, cols, rows, opts) {
  return buildCellsWith((i) => pixels[i], cols, rows, opts);
}

// The same from a cols x rows canvas's RGBA bytes, without an object per pixel. quantized:
// { indexes, palette } when the bytes are snapped to a palette (indexes: each pixel's entry).
export function buildCellsFromBytes(data, cols, rows, opts, quantized = null) {
  const scratch = [{}, {}]; // the top and bottom pixels being read (Colors copy them)
  return buildCellsWith((i, slot) => {
    const o = i * 4;
    if (o >= data.length) return undefined;
    const p = scratch[slot];
    p.r = data[o]; p.g = data[o + 1]; p.b = data[o + 2];
    p.c = quantized ? quantized.palette[quantized.indexes[i]].c : undefined;
    return p;
  }, cols, rows, { ...opts, palette: quantized?.palette });
}

// pixelAt(index, slot): the pixel at index (slot 0 for a cell's top, 1 its bottom), or undefined.
// One Color per color, shared by every cell showing it: a grid has far fewer colors than cells,
// and a Color is never changed in place.
function buildCellsWith(pixelAt, cols, rows, { charset, charMode, renderStyle, seed, palette = null }) {
  const chars = glyphsOf(charset);
  const h = seedHash(seed);
  const cells = new Array(cols * charRowsOf(rows));
  const colors = new Map();
  let lastKey = -1, last = null; // a pixel the color of the one before it (most are) skips the lookup
  const color = (p) => {
    const key = (p.r << 16 | p.g << 8 | p.b) + (typeof p.c === 'number' ? (p.c + 1) * 16777216 : 0);
    if (key === lastKey) return last;
    let found = colors.get(key);
    if (!found) colors.set(key, found = colorOf(p));
    lastKey = key;
    return last = found;
  };

  for (let row = 0; row < charRowsOf(rows); row++) {
    for (let col = 0; col < cols; col++) {
      const top = pixelAt(2 * row * cols + col, 0);
      const bottom = pixelAt((2 * row + 1) * cols + col, 1) || top;
      const char = keepsSeed(charMode) ? chars[cellRandom(h, col, row) % chars.length] : weightedChar(top, bottom, charset, charMode);
      cells[cellIndex(col, row, cols)] = buildCell(top, bottom, char, renderStyle, color, palette);
    }
  }
  return cells;
}

// The composed cells laid out the way a terminal shows them: along each row, left to right, a
// two-column character marks its cell the lead and covers the next as its trail (the lead's
// character and colors: a terminal paints both columns with them), so a covered cell never starts
// one of its own; in the last column it has no room (a terminal would wrap it) and shows as a
// space. The same array when nothing is wide.
export function layoutWide(cells, cols) {
  if (!cells.some(isWide)) return cells;
  return layoutWideRows(cells, cols, cells, Array.from({ length: Math.ceil(cells.length / cols) }, (_, row) => row));
}

// The same for some rows only (an edit's): laid is the layout from before only those rows changed,
// so every other row keeps its own.
export function layoutWideRows(cells, cols, laid, rows) {
  const out = laid.slice();
  for (const row of rows) {
    const end = Math.min((row + 1) * cols, cells.length);
    for (let i = row * cols; i < end; i++) out[i] = cells[i];
    for (let i = row * cols; i < end; i++) {
      const cell = cells[i];
      if (!isWide(cell)) continue;
      if (i === end - 1) {
        out[i] = { ...cell, char: ' ' };
        continue;
      }
      out[i] = { ...cell, wide: 'lead' };
      out[i + 1] = { ...cell, wide: 'trail' };
      i++; // covered
    }
  }
  return out;
}

// Nothing in one UTF-16 unit below U+1100 (where the wide scripts start) is two columns wide, so
// most cells skip the width lookup: this runs over every cell of the grid.
export const isWideChar = (char) => !(char.length === 1 && char.charCodeAt(0) < 0x1100) && cellWidth(char) === 2;
const isWide = (cell) => !!cell && isWideChar(cell.char);

// A cell rect as text (for the system clipboard): the characters as they show, a line per row. A
// wide character is written once (its trail adds nothing), so the text lines up in a terminal; a
// cell that shows nothing (its colors match: showsChar) or isn't there (cells from before a grid
// change) is a space, as an export writes it.
export function selectionText(cells, cols, { c0, r0, c1, r1 }) {
  const lines = [];
  for (let row = r0; row <= r1; row++) {
    let line = '';
    for (let col = c0; col <= c1; col++) {
      const cell = cells[cellIndex(col, row, cols)];
      if (cell?.wide !== 'trail') line += cell && showsChar(cell) ? cell.char : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

// The unique character cells under grid pixels, in order of first touch (off-grid pixels skipped).
export function cellsOfPixels(pixels, cols, rows) {
  const seen = new Set();
  const cells = [];
  for (const { x, y } of pixels) {
    const cell = cellAt(x, y, cols, rows);
    if (!cell || seen.has(cellIndex(cell.col, cell.row, cols))) continue;
    seen.add(cellIndex(cell.col, cell.row, cols));
    cells.push(cell);
  }
  return cells;
}

export const mix = (a, b, t) => ({
  r: Math.round(a.r + (b.r - a.r) * t),
  g: Math.round(a.g + (b.g - a.g) * t),
  b: Math.round(a.b + (b.b - a.b) * t),
});

// What a cell looks like at pixel scale: per half, the background blended toward the foreground by
// how much of that half the glyph inks.
export function halfColors(cell, coverage = coverageOf) {
  const [top, bottom] = coverage(cell.char);
  return [mix(cell.bg, cell.fg, top), mix(cell.bg, cell.fg, bottom)];
}

// An edit cell's entry over the generated cell under it. effective(hex, index) turns a stored color (and
// the palette index it was read as, if any) into the Color it displays as. ASCII saves white on black, so
// edit-cell colors are kept but not shown.
export function composeCell(under, entry, renderStyle, effective) {
  const char = entry.char ?? under.char;
  if (renderStyle === 'ascii') return { char, fg: under.fg, bg: under.bg };
  return {
    char,
    fg: entry.fg ? effective(entry.fg, entry.fgIndex) : under.fg,
    bg: entry.bg ? effective(entry.bg, entry.bgIndex) : under.bg,
  };
}

// What a paint block (a bare ▄, paint's) over a character of someone's own shows of it, before the block's paint: a solid
// or empty glyph's halves are its own colors and stay; a textured character's ink can't be split in halves, so the block
// takes its place and both halves are its background (docs/model.md R5). A Half-block box across a line is half-blocks,
// not whole cells in the line's color. It only picks colors, so it takes a cell's or a look's (stored hexes, indexes).
export function blockOver(cell) {
  const [top, bottom] = isSolidGlyph(cell.char ?? ' ') ? coverageOf(cell.char ?? ' ') : [0, 0];
  const pick = (ink, attr) => (ink ? cell[`fg${attr}`] : cell[`bg${attr}`]);
  return { ...cell, char: '▄', fg: pick(bottom, ''), bg: pick(top, ''), fgIndex: pick(bottom, 'Index'), bgIndex: pick(top, 'Index') };
}

// Draw with: Shade's ramp (docs/model.md R16), the character a cell takes from one pass: on, ░ ▒ ▓ █ in the foreground;
// back, █ ▓ ▒ ░ and a space. char: what the cell shows; ink: it shows in the foreground color (a shade in it, or the cell
// all that color); solid: it shows one color in both halves (█, a space on a color, a ▄ of one color). On, a shade in
// the foreground steps on and a cell all in it stays (null); anything else, a shade in another color among them, starts
// at ░ (fresh: over the background it shows, which the caller writes). Back, any shade steps back in its own colors,
// whatever they are, and anything else stays.
const RAMP = ' ░▒▓█';
export function shadeStep(char, { ink, solid, back }) {
  const at = '░▒▓█'.includes(char) ? RAMP.indexOf(char) : 0;
  if (back) return at ? { char: RAMP[at - 1], fresh: false } : null;
  if (ink && solid) return null;
  return ink && at ? { char: RAMP[at + 1], fresh: false } : { char: '░', fresh: true };
}

// Whether a cell's character shows at all: one drawn in its own background color (a line under
// paint of one color) shows nothing, so Connect doesn't join to it and the Paint Bucket doesn't stop
// at it.
export const showsChar = (cell) => cell.fg.hex !== cell.bg.hex;

// Characters that are solid or empty in each half (space, █, ▀, ▄) have no texture to show paint
// through: under paint they become a real half-block instead.
export const isSolidGlyph = (char) => coverageOf(char).every(c => c === 0 || c === 1);

// Whether paint over a cell shows as paint, not as the cell's character tinted: the character has no ink to tint
// (docs/model.md, R2). One in its own background color in any style; in ANSI a solid or empty glyph too (coverCell makes
// a ▄ of it, each half its color under the paint); in the ASCII styles, which draw no half-blocks, one with no ink at
// all (a space), which the paint is converted over as it is over a cell with no character of anyone's.
export const opensToPaint = (cell, renderStyle) => !showsChar(cell) || (renderStyle === 'ansi' ? isSolidGlyph(cell.char) : coverageOf(cell.char).every((c) => c === 0));

// The same for paint on a layer above a cell coverCell tinted (TINTED): a letter paint below tinted into its own
// background color still has its ink to tint, as it has under the same paint on its own layer (R2).
export const opensToPaintAbove = (cell, renderStyle) => (cell[TINTED] ? coverageOf(cell.char).every((c) => c === 0) : opensToPaint(cell, renderStyle));

// What coverCell tinted, kept on the cell it made (not enumerable, so a copy or a comparison of cells leaves it out):
// { halves: the two, tinted and not yet snapped, backed: whether the letter keeps a background }. Paint on a layer above
// tints them in turn, not the cell's snapped colors (whose black, in Color ASCII, would be taken for a half; which in ANSI
// a palette snaps twice, and a letter brought to one color by the snap opened to it). So paint shows the same on any
// layer (docs/model.md R2): two layers' paint over a letter is one's with both strokes in it. Not on ANSI's ▄ of a solid
// or empty cell: that's the layer's paint, which paint above converts over.
const TINTED = Symbol('tinted halves');

// Paint over a cell: a textured character stays, the paint tinting the background (top half) and
// foreground (bottom half), the way image cells are built (buildCell); a solid or empty one, or one
// that doesn't show (drawn in its own background color), becomes ▄, each half the glyph's own color
// under the paint. Unpainted cells are returned as is. In Color ASCII a letter's ink on black is its one color: both
// halves are the ink, so paint on either tints it, a faint touch a little (the black mixed in made it half as bright at
// once); a letter with a background of its own (backed) keeps it, the paint tinting it and the ink as in ANSI, while the
// two differ: brought to one color, it's that color's ink on black, as a pin of one color shows (pinnedCell, R8).
// A layer's own letter its own paint hid (it shows nothing) carries no halves up: a stroke on its layer would make it
// that layer's paint (R2), so paint on a layer above converts over it as well, as it would there. A copy drops them.
export const ownCovered = (cell) => (cell?.[TINTED] && !showsChar(cell) ? { ...cell } : cell);

export function coverCell(cell, paintTop, paintBottom, { renderStyle, palette }) {
  const aTop = paintTop?.a ?? 0, aBottom = paintBottom?.a ?? 0;
  if (!aTop && !aBottom) return cell;
  const carried = cell[TINTED], solid = isSolidGlyph(cell.char) || (!carried && !showsChar(cell)), color = renderStyle === 'colorAscii';
  const backed = carried ? carried.backed : color && !solid && cell.bg.hex.toLowerCase() !== ASCII_BG.hex;
  const [ht, hb] = carried?.halves ?? (solid ? halfColors(cell) : color && !backed ? [cell.fg, cell.fg] : [cell.bg, cell.fg]);
  const snap = (p) => (palette && palette.length ? nearestColor(p, palette) : p);
  const t = aTop ? mix(ht, paintTop, aTop) : ht, b = aBottom ? mix(hb, paintBottom, aBottom) : hb;
  const covered = backed ? pinnedCell(snap(t), snap(b), cell.char, renderStyle, colorOf, palette)
    : buildCell(snap(t), snap(b), solid && renderStyle === 'ansi' ? '▄' : cell.char, renderStyle, colorOf, palette);
  return renderStyle === 'ansi' && solid ? covered : Object.defineProperty(covered, TINTED, { value: { halves: [t, b], backed } });
}

// One cell's two half-colors (top, bottom) into an RGBA buffer of grid pixels cols wide, at alpha 255, or nothing
// there (cell null).
export function putCellPixels(data, cols, i, cell) {
  const col = i % cols, row = (i - col) / cols;
  const halves = cell && halfColors(cell);
  for (const half of [0, 1]) {
    const o = ((2 * row + half) * cols + col) * 4;
    if (!halves) {
      data.fill(0, o, o + 4);
      continue;
    }
    const { r, g, b } = halves[half];
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
}

// A pinned cell on the base from its two pixels (top, bottom) and its pin (docs/model.md R8): as buildCell makes a
// converted cell of them (ANSI: the top its background, the bottom its ink; Monochrome ASCII: white on black), but in
// Color ASCII, where a converted cell is the pair's average on black, a pin keeps a background: two pixels that differ
// show as the top on the bottom, as ANSI shows them (a typed cell's background and ink merged onto the base keep
// showing), and two that are one color as that color's ink on black (what Merge down wrote before pins kept a
// background there, and still writes for a cell with none), unless the pin is backed (baseRecords.js): a character on a
// background of its own color, a box of it.
export function pinnedCell(top, bottom, char, renderStyle, color = colorOf, palette = null, backed = false) {
  if (renderStyle === 'colorAscii' && (backed || top.r !== bottom.r || top.g !== bottom.g || top.b !== bottom.b)) return { char, bg: color(top), fg: color(bottom) };
  return buildCell(top, bottom, char, renderStyle, color, palette);
}

// A base cell as an entry (the base's look in stored colors, a ▄ written on the base), from its underlying colors
// ({ char, bg: top half, fg: bottom half, fgIndex?, bgIndex? }), so it looks as the render style builds it: ANSI keeps
// both halves, with their 256-color indexes; Color ASCII shows their average on no background; ASCII shows only the
// character.
export function bakedEntry(renderStyle, { char, fg, bg, fgIndex, bgIndex }) {
  if (renderStyle === 'ascii') return { char };
  if (renderStyle === 'colorAscii') return { char, fg: rgb2hex(mix(hex2rgb(bg), hex2rgb(fg), 0.5)) };
  return { char, fg, bg, ...(fgIndex !== undefined && { fgIndex }), ...(bgIndex !== undefined && { bgIndex }) };
}
