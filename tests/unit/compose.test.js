// Composition of edit cells: glyph coverage, half-cell colors, edit-cell attributes over the
// generated cell, paint over an edit cell, and effective (adjusted + snapped) colors.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { coverageOf, setGlyphRasterizer } from '../../src/lib/GlyphCoverage.js';
import { halfColors, composeCell, coverCell, cellsOfPixels, bakedEntry, pinnedCell } from '../../src/lib/Cells.js';
import { effectiveColor, getEffectiveColor } from '../../src/lib/PixelTransforms.js';
import { rgb2hex, hex2rgb, PALETTES, sharedIndex, recentIndex } from '../../src/lib/ColorUtils.js';

test('Composition of edit cells: glyph coverage, half-cell colors, edit-cell attributes over the generated cell, paint over an edit cell, and effective (adjusted + snapped) colors', async () => {
  const C = (r, g, b, c) => ({ r, g, b, hex: rgb2hex({ r, g, b }), c: c ?? [r, g, b] });
  const hexToColor = (hex) => ({ ...hex2rgb(hex), hex });
  const NEUTRAL = { brightness: 100, contrast: 100, saturation: 100, hue: 0, invert: 0, colorize: '#ff00ff', colorizeStrength: 0 };
  const white = C(255, 255, 255), black = C(0, 0, 0), red = C(255, 0, 0), blue = C(0, 0, 255);

  assert.deepEqual(coverageOf('▀'), [1, 0]);
  assert.deepEqual(coverageOf('A'), [0.5, 0.5]);                      // no rasterizer in node
  setGlyphRasterizer(() => [0.2, 0.4]);
  assert.deepEqual(coverageOf('A'), [0.2, 0.4]);
  assert.deepEqual(coverageOf('▄'), [0, 1]);                          // exact table wins over the rasterizer
  setGlyphRasterizer(null);
  assert.deepEqual(coverageOf('A'), [0.5, 0.5]);                      // clearing the rasterizer clears its cache
  assert.deepEqual(halfColors({ char: '▀', fg: red, bg: blue }), [{ r: 255, g: 0, b: 0 }, { r: 0, g: 0, b: 255 }]);
  assert.deepEqual(halfColors({ char: '░', fg: white, bg: black }), [{ r: 64, g: 64, b: 64 }, { r: 64, g: 64, b: 64 }]);

  const under = { char: '▄', fg: blue, bg: black };
  const eff = (hex) => ({ ...hexToColor(hex), c: 'E' });              // stub marks effective colors
  const a = composeCell(under, { char: 'A', fg: '#ffff55' }, 'ansi', eff);
  assert.equal(a.char, 'A'); assert.equal(a.fg.c, 'E'); assert.equal(a.bg, black);
  assert.equal(composeCell(under, { fg: '#ffff55' }, 'ascii', eff).fg, blue);   // ascii ignores edit-cell colors
  assert.equal(composeCell(under, { bg: '#ff0000' }, 'colorAscii', eff).bg.c, 'E');
  assert.equal(composeCell(under, {}, 'ansi', eff).char, '▄');

  const full = { char: '█', fg: white, bg: black };
  // Paint over a cell shows through its character, the way image cells are built: paint on the top
  // half tints the background, on the bottom half the foreground.
  assert.equal(coverCell(full, null, { r: 1, g: 2, b: 3, a: 0 }, { renderStyle: 'ansi', palette: null }), full);
  const letter = { char: 'A', fg: white, bg: black };
  const covered = coverCell(letter, { r: 255, g: 0, b: 0, a: 1 }, null, { renderStyle: 'ansi', palette: null });
  assert.equal(covered.char, 'A');                                    // the character stays
  assert.equal(covered.bg.hex, '#ff0000');                           // painted top: the background
  assert.equal(covered.fg.hex, '#ffffff');                           // unpainted bottom: the foreground as it was
  assert.equal(coverCell(letter, null, { r: 0, g: 255, b: 0, a: 1 }, { renderStyle: 'ansi', palette: null }).fg.hex, '#00ff00'); // painted bottom: the foreground
  const cga = coverCell(full, { r: 250, g: 90, b: 80, a: 1 }, null, { renderStyle: 'ansi', palette: PALETTES.cga });
  assert.equal(cga.bg.c, 9);                                         // snapped to #ff5555: carries a palette index for CGA export
  const half = coverCell(letter, { r: 255, g: 0, b: 0, a: 0.5 }, null, { renderStyle: 'ansi', palette: null });
  assert.equal(half.bg.hex, rgb2hex({ r: 128, g: 0, b: 0 }));        // partial paint blends over the background
  assert.equal(coverCell(letter, { r: 0, g: 0, b: 0, a: 1 }, null, { renderStyle: 'ascii', palette: null }).char, 'A'); // every style keeps the character
  // Solid and empty characters have no texture to show paint through: they become a real half-block,
  // each half the glyph's own color with the paint over it.
  const solidTop = coverCell(full, { r: 255, g: 0, b: 0, a: 1 }, null, { renderStyle: 'ansi', palette: null });
  assert.deepEqual([solidTop.char, solidTop.bg.hex, solidTop.fg.hex], ['▄', '#ff0000', '#ffffff']);
  const spaceBottom = coverCell({ char: ' ', fg: white, bg: blue }, null, { r: 255, g: 0, b: 0, a: 1 }, { renderStyle: 'ansi', palette: null });
  assert.deepEqual([spaceBottom.char, spaceBottom.bg.hex, spaceBottom.fg.hex], ['▄', '#0000ff', '#ff0000']);
  const upper = coverCell({ char: '▀', fg: red, bg: blue }, { r: 0, g: 255, b: 0, a: 1 }, null, { renderStyle: 'ansi', palette: null });
  assert.deepEqual([upper.char, upper.bg.hex, upper.fg.hex], ['▄', '#00ff00', '#0000ff']); // the paint stays on the top half
  // A character in its own background color (black converted from a black picture) doesn't show: the
  // cell is plain, so paint over it is a half-block too, not the hidden character brought out.
  const hidden = coverCell({ char: '%', fg: black, bg: black }, { r: 255, g: 255, b: 255, a: 1 }, null, { renderStyle: 'ansi', palette: null });
  assert.deepEqual([hidden.char, hidden.bg.hex, hidden.fg.hex], ['▄', '#ffffff', '#000000']);

  assert.equal(effectiveColor('#ff5555', NEUTRAL, PALETTES.cga).c, 9);
  assert.equal(effectiveColor('#fe0101', NEUTRAL, PALETTES.cga).c, 1);   // nearest is #aa0000, not #ff5555
  // A file's index for a color a lower one shares (xterm's 16 and 231 are 0's and 15's colors) stays while it's the color shown.
  assert.equal(effectiveColor('#000000', NEUTRAL, PALETTES.vga).c, 0);
  assert.equal(effectiveColor('#000000', NEUTRAL, PALETTES.vga, 16).c, 16);
  assert.equal(effectiveColor('#ffffff', NEUTRAL, PALETTES.vga, 231).c, 231);
  assert.equal(effectiveColor('#000000', NEUTRAL, PALETTES.cga, 16).c, 0);                          // CGA has no 16
  assert.equal(effectiveColor('#000000', { ...NEUTRAL, invert: 100 }, PALETTES.vga, 16).c, 15);     // shown as white now
  // The index kept as fgIndex or bgIndex: only one a lower index shares the color of.
  assert.deepEqual([16, 231, 0, 15, 196, 300, [0, 0, 0], undefined].map((c) => sharedIndex(c, PALETTES.vga)), [16, 231, undefined, undefined, undefined, undefined, undefined, undefined]);
  assert.equal(sharedIndex(0, PALETTES.cga), undefined);
  assert.deepEqual(effectiveColor('#123456', NEUTRAL), { r: 0x12, g: 0x34, b: 0x56, hex: '#123456', c: [0x12, 0x34, 0x56] });

  assert.equal(getEffectiveColor('#123456', NEUTRAL), '#123456');
  assert.deepEqual(cellsOfPixels([{ x: 1.5, y: 0 }, { x: 1.2, y: 1 }, { x: -1, y: 0 }, { x: 0, y: 4 }], 4, 4), [{ col: 1, row: 0 }]);
  // Baking/copying an image cell stores what that style shows: ANSI both halves; Color ASCII the
  // averaged foreground on no background; ASCII only the character.
  const imageCell = { char: '▄', bg: '#ff0000', fg: '#0000ff' };
  assert.deepEqual(bakedEntry('ansi', imageCell), { char: '▄', fg: '#0000ff', bg: '#ff0000' });
  assert.deepEqual(bakedEntry('colorAscii', imageCell), { char: '▄', fg: '#800080' });
  assert.deepEqual(bakedEntry('ascii', imageCell), { char: '▄' });
});

// docs/model.md R8: how a pinned cell shows its two pixels. In Color ASCII a pin keeps a background where its pixels
// differ, or where it's marked backed; one color unmarked is ink on black, as a converted cell and as pins merged before
// this were written.
test('R8: pinnedCell shows a pin\'s two pixels as ANSI does, and in Color ASCII as background and ink where they differ, else ink on black', () => {
  const px = (r, g, b) => ({ r, g, b }), gray = px(150, 150, 150), black = px(0, 0, 0);
  const typed = pinnedCell(gray, black, 'A', 'colorAscii');
  assert.deepEqual([typed.char, typed.bg.hex, typed.fg.hex], ['A', '#969696', '#000000']);
  const old = pinnedCell(gray, gray, 'A', 'colorAscii');
  assert.deepEqual([old.char, old.bg.hex, old.fg.hex], ['A', '#000000', '#969696']);
  const ansi = pinnedCell(gray, black, 'A', 'ansi');
  assert.deepEqual([ansi.bg.hex, ansi.fg.hex], ['#969696', '#000000']);
  assert.deepEqual([pinnedCell(gray, black, 'A', 'ascii').bg.hex, pinnedCell(gray, black, 'A', 'ascii').fg.hex], ['#000000', '#FFFFFF']);
  const box = pinnedCell(gray, gray, ' ', 'colorAscii', undefined, null, true); // backed: a space on a background of its own color
  assert.deepEqual([box.char, box.bg.hex, box.fg.hex], [' ', '#969696', '#969696']);
  const boxAnsi = pinnedCell(gray, gray, ' ', 'ansi', undefined, null, true);
  assert.deepEqual([boxAnsi.bg.hex, boxAnsi.fg.hex], ['#969696', '#969696']);
});

test('a recent color stands for its palette index: its own kept index, else the first with its color, else the nearest', () => {
  assert.deepEqual([
    { hex: '#000000', index: 16 }, { hex: '#000000' }, { hex: '#5F5FFF' }, { hex: '#5f5fff', index: 16 }, { hex: '#5c5cfc' },
  ].map((c) => recentIndex(c, PALETTES.vga)), [16, 0, 63, 63, 63]);
  assert.equal(recentIndex({ hex: '#5050ff' }, PALETTES.cga), 12);
});

// docs/model.md R2: in Color ASCII a letter's ink on black is the letter's one color, so paint over either half tints that
// ink, a faint touch a little and more as it grows; the black isn't a half of it to mix in. A letter with a background of
// its own keeps it: paint tints the background (top) and the ink (bottom), as in ANSI.
test('R2: in Color ASCII paint tints an ink-on-black letter\'s ink by as much as the paint, and a letter with a background keeps it', () => {
  const C = (hex) => ({ ...hex2rgb(hex), hex });
  const letter = { char: 'A', fg: C('#aaaaaa'), bg: C('#000000') };
  const white = (a) => ({ r: 255, g: 255, b: 255, a });
  const inkOf = (top, bottom) => coverCell(letter, top && white(top), bottom && white(bottom), { renderStyle: 'colorAscii', palette: null });
  assert.deepEqual([inkOf(0.05, 0).fg.hex, inkOf(0, 0.05).fg.hex, inkOf(0.05, 0.05).fg.hex], ['#acacac', '#acacac', '#aeaeae']); // a touch: a touch lighter
  const steps = [0.05, 0.3, 0.6, 1].map((a) => parseInt(inkOf(a, a).fg.hex.slice(1, 3), 16));
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b)); // lighter as the white grows, never darker than unpainted
  assert.ok(steps[0] >= 0xaa);
  assert.equal(inkOf(1, 1).fg.hex, '#ffffff');
  assert.equal(inkOf(1, 1).bg.hex, '#000000');
  const backed = coverCell({ char: 'A', fg: C('#ffff55'), bg: C('#0000aa') }, white(0.05), null, { renderStyle: 'colorAscii', palette: null });
  assert.deepEqual([backed.char, backed.bg.hex, backed.fg.hex], ['A', '#0d0dae', '#ffff55']);
  const snapped = coverCell({ char: 'A', fg: C('#ffff55'), bg: C('#0000aa') }, white(0.05), white(0.05), { renderStyle: 'colorAscii', palette: PALETTES.cga });
  assert.deepEqual([snapped.bg.hex, snapped.fg.hex], ['#0000aa', '#ffff55']); // on CGA, still its two colors
});
