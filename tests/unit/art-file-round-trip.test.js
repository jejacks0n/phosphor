// What Phosphor exports as .ans, .utf8ans or .bin, and the Synchronet plugin as Ctrl-A, opens back the way it was exported: every cell's character
// and colors (a cell whose colors match is written as a space, so it reads back as one), in each color
// mode, at a narrow and a wide width, and an animated export as its last frame.
import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnsiFile } from '../../src/lib/AnsiFile.js';
import { readArtFile } from '../../src/lib/ArtFile.js';
import { readScript } from '../../src/plugins/script.js';
import { writeBinaryText } from '../../src/lib/XBinFile.js';
import { buildCell, composeCell, layoutWide } from '../../src/lib/Cells.js';
import { effectiveColor } from '../../src/lib/PixelTransforms.js';
import { PALETTES, rgb2hex } from '../../src/lib/ColorUtils.js';

// Synchronet Ctrl-A is the official Synchronet plugin's format (plugins/synchronet), read as an install reads it.
const CTRL_A = readScript({ default: (await import('../../plugins/synchronet/synchronet.js')).default }, 4).formats[0];
const SAUCE = { title: 'Round trip', author: 'Test Author', group: '', date: '20261102', fontName: 'IBM VGA', use9pxFont: false, comments: [] };

const plain = (hex) => { const n = parseInt(hex.slice(1), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255; return { r, g, b, hex: rgb2hex({ r, g, b }), c: [r, g, b] }; };
// Colors that are not in any palette (24-bit), and CGA entries; the last two are the same color, so some cells match.
const COLORS = {
  none: ['#ffee00', '#0044aa', '#aa0044', '#101010', '#12ab34', '#0044aa'].map(plain),
  cga: [14, 1, 4, 0, 10, 1].map((i) => PALETTES.cga[i]),
};
const PLAIN = ['a', 'Z', '7', '█', '▀', 'é', '░', '╬', ' ', '~'];
// An .ans also gets characters CP437 lacks: lookalikes (a control byte's glyph, a block) and one with none.
const STAND_INS = { '•': '∙', '▅': '▄', '→': '>', '漢': '?' }; // written literally, not through the writer's own table
const CHARS = { ans: [...PLAIN, ...Object.keys(STAND_INS)], utf8ans: [...PLAIN, '漢', 'ж'] };

// A cols x rows grid; shift moves which character and colors each cell gets (for a second frame).
const build = (cols, rows, mode, chars, shift = 0) => layoutWide(Array.from({ length: cols * rows }, (_, i) => {
  const n = i + shift;
  return buildCell(COLORS[mode][(n * 3 + (n >> 3)) % 6], COLORS[mode][(n * 5 + 1) % 6], chars[(n * 7 + (n >> 2)) % chars.length], 'ansi');
}), cols);

// The cell a reader should give for an exported one: a hidden cell (matching colors) or a wide trail is a space.
const shows = (cell, utf8) => ({
  char: cell.fg.hex === cell.bg.hex || cell.wide === 'trail' ? ' ' : utf8 ? cell.char : STAND_INS[cell.char] ?? cell.char,
  fg: cell.fg.hex.toLowerCase(),
  bg: cell.bg.hex.toLowerCase(),
});

const expectCells = (art, cells, cols, rows, utf8) => {
  assert.equal(art.cols, cols);
  assert.equal(art.rows, rows);
  assert.equal(art.cells.length, cols * rows);
  cells.forEach((cell, i) => assert.deepEqual(art.cells[i], shows(cell, utf8), `cell ${i} (${JSON.stringify(cell.char)})`));
};

describe('an export reads back as it was exported', () => {
  for (const kind of ['ans', 'utf8ans']) {
    for (const mode of ['cga', 'none']) {
      for (const cols of [8, 80]) {
        test(`.${kind}, ${mode} colors, ${cols} columns`, async () => {
          const rows = 5;
          const cells = build(cols, rows, mode, CHARS[kind]);
          if (kind === 'utf8ans') assert.ok(cells.some((c) => c.wide === 'lead'), 'the grid has wide characters');
          else for (const char of Object.keys(STAND_INS)) assert.ok(cells.some((c) => c.char === char && c.fg.hex !== c.bg.hex), `the grid shows ${char}`);
          assert.ok(cells.some((c) => c.fg.hex === c.bg.hex), 'the grid has cells whose colors match');
          const blob = new AnsiFile(cols, rows, cells).toBlob({ colorMode: mode, utf8: kind === 'utf8ans', sauce: SAUCE });
          const art = readArtFile(new Uint8Array(await blob.arrayBuffer()), `drawing.${kind}`);
          expectCells(art, cells, cols, rows, kind === 'utf8ans');
          assert.equal(art.palette, mode);
        });
      }
    }
  }

  for (const cols of [8, 80]) {
    test(`Synchronet Ctrl-A, ${cols} columns`, async () => {
      const rows = 5, cells = build(cols, rows, 'cga', CHARS.ans);
      const blob = new AnsiFile(cols, rows, cells).toBlob({ format: CTRL_A.write, sauce: SAUCE });
      const art = readArtFile(new Uint8Array(await blob.arrayBuffer()), 'drawing.msg', undefined, CTRL_A);
      expectCells(art, cells, cols, rows, false);
      assert.deepEqual([art.palette, art.iceColors, art.codes], ['cga', true, {}]);
    });
  }

  // A kept code goes before its cell's character, the one at the end of the screen after the last row, and each
  // reads back at its place, the cells as they were.
  for (const cols of [8, 80]) {
    test(`Synchronet Ctrl-A with kept codes, ${cols} columns`, async () => {
      const rows = 5, cells = build(cols, rows, 'cga', CHARS.ans);
      const codes = { '3,0': { text: '^A,' }, '0,2': { text: '^A"tide.msg' }, [`0,${rows}`]: { text: '^AP' } };
      const blob = new AnsiFile(cols, rows, cells).toBlob({ format: CTRL_A.write, sauce: SAUCE, codes });
      const art = readArtFile(new Uint8Array(await blob.arrayBuffer()), 'drawing.msg', undefined, CTRL_A);
      expectCells(art, cells, cols, rows, false);
      assert.deepEqual(art.codes, codes);
    });
  }

  // Without iCE colors a bright background is written as blink (I), and reads back bright, the drawing's iCE colors off.
  test('Synchronet Ctrl-A without iCE colors', async () => {
    const cols = 8, rows = 5, cells = build(cols, rows, 'cga', CHARS.ans);
    const blob = new AnsiFile(cols, rows, cells).toBlob({ format: CTRL_A.write, iceColors: false, sauce: { ...SAUCE, flags: 2 } });
    const art = readArtFile(new Uint8Array(await blob.arrayBuffer()), 'drawing.msg', undefined, CTRL_A);
    expectCells(art, cells, cols, rows, false);
    assert.deepEqual([art.iceColors, art.codes], [false, {}]);
  });

  // With no record the width is 80, as a board's, and each row's ^A/ is taken at the wrap, adding no blank row.
  test('Synchronet Ctrl-A, 80 columns, no SAUCE', async () => {
    const cols = 80, rows = 5, cells = build(cols, rows, 'cga', CHARS.ans);
    const blob = new AnsiFile(cols, rows, cells).toBlob({ format: CTRL_A.write, sauce: false });
    const art = readArtFile(new Uint8Array(await blob.arrayBuffer()), 'drawing.msg', undefined, CTRL_A);
    expectCells(art, cells, cols, rows, false);
    assert.deepEqual([art.sauce, art.iceColors, art.codes], [null, true, {}]);
  });

  test('an animated export reads as its last frame', () => {
    const cols = 8, rows = 3;
    const frames = [build(cols, rows, 'none', CHARS.ans, 0), build(cols, rows, 'none', CHARS.ans, 11)];
    const bytes = AnsiFile.animationBytes(cols, rows, frames, { colorMode: 'none', sauce: SAUCE });
    const art = readArtFile(bytes, 'movie.ans');
    expectCells(art, frames[1], cols, rows, false);
    assert.equal(art.palette, 'none');
  });

  test('an animated .utf8ans reads as its last frame', () => {
    const cols = 8, rows = 3;
    const frames = [build(cols, rows, 'cga', CHARS.utf8ans, 0), build(cols, rows, 'cga', CHARS.utf8ans, 11)];
    const bytes = AnsiFile.animationBytes(cols, rows, frames, { utf8: true, colorMode: 'cga', sauce: SAUCE });
    const art = readArtFile(bytes, 'movie.utf8ans');
    expectCells(art, frames[1], cols, rows, true);
    assert.equal(art.palette, 'cga');
  });

  // A .bin has no control bytes, so the glyphs CP437 puts on them come back as themselves; what CP437 lacks comes back
  // as .ans writes it. An odd width comes back a column wider, the column blank.
  for (const cols of [8, 7]) {
    test(`.bin, ${cols} columns`, () => {
      const rows = 5, cells = build(cols, rows, 'cga', CHARS.ans);
      const bytes = writeBinaryText({ cols, rows, cells, sauce: { ...SAUCE, flags: 1 } });
      const art = readArtFile(bytes, 'drawing.bin');
      const width = cols + (cols % 2);
      assert.deepEqual([art.cols, art.rows, art.iceColors, art.binNoSauce], [width, rows, true, false]);
      cells.forEach((cell, i) => {
        const back = art.cells[Math.floor(i / cols) * width + (i % cols)];
        const char = cell.fg.hex === cell.bg.hex || cell.wide === 'trail' ? ' ' : ['•', '→'].includes(cell.char) ? cell.char : STAND_INS[cell.char] ?? cell.char;
        assert.deepEqual({ char: back.char, fg: back.fg, bg: back.bg }, { char, fg: cell.fg.hex.toLowerCase(), bg: cell.bg.hex.toLowerCase() }, `cell ${i} (${JSON.stringify(cell.char)})`);
      });
      if (width > cols) for (let y = 0; y < rows; y++) assert.equal(art.cells[y * width + cols].char, ' ');
    });
  }

  // xterm's 16 and 231 are fixed black and white, 0 and 15 a terminal's own: the same colors in Phosphor, different ones
  // in a themed terminal. A file using both, edit cells as opened, comes back byte for byte (a QA report: every 16 came
  // back 0 and every 231 15), a character on 16 over 0 included.
  test('a 256-color file\'s 16 and 231 come back as 16 and 231, not 0 and 15', async () => {
    const file = new Uint8Array(readFileSync(new URL('../fixtures/ansi/fixed-black-white.ans', import.meta.url)));
    const art = readArtFile(file, 'fixed-black-white.ans');
    assert.equal(art.palette, 'vga');
    const NEUTRAL = { brightness: 100, contrast: 100, saturation: 100, hue: 0, invert: 0, colorize: '#ff00ff', colorizeStrength: 0 };
    const effective = (hex, index) => effectiveColor(hex, NEUTRAL, PALETTES.vga, index);
    const cells = art.cells.map((entry) => composeCell({ char: ' ' }, entry, 'ansi', effective));
    const blob = new AnsiFile(art.cols, art.rows, cells).toBlob({ colorMode: 'vga', sauce: SAUCE });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const artOf = (b) => [...b.subarray(0, b.indexOf(0x1a))];
    assert.deepEqual(new TextDecoder('latin1').decode(new Uint8Array(artOf(bytes))), new TextDecoder('latin1').decode(new Uint8Array(artOf(file))));
  });
});
