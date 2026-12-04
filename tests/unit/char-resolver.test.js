import { test } from 'vitest';
import assert from 'node:assert/strict';
import { charModeOf, snapsLate, carriesError, mixChannel, bestMatcher, resolveGrid, walkCells, SAMPLES, shapeMatcher, resolveShapes } from '../../src/lib/CharResolver.js';
import { PALETTES, rgb2hex, nearestIndex } from '../../src/lib/ColorUtils.js';

const CGA = PALETTES.cga;
const INK = { '░': [0.25, 0.25], '▒': [0.5, 0.5], '▓': [0.75, 0.75], '▄': [0, 1], '▀': [1, 0], '█': [1, 1] };
const g = (...chars) => chars.map((char) => ({ char, ink: INK[char] }));
const hex = (c) => rgb2hex(c).toLowerCase();
const pick = (r) => [r.char, hex(r.fg), hex(r.bg)];
// cols x rows RGBA of noise, the same every run.
const noise = (cols, rows) => {
  let seed = 7;
  return Uint8ClampedArray.from({ length: cols * rows * 4 }, (_, i) => (i % 4 === 3 ? 255 : (seed = (seed * 1103515245 + 12345) % 2147483648) % 256));
};
const halves = (raw, cols, col, line) => {
  const t = (2 * line * cols + col) * 4, u = ((2 * line + 1) * cols + col) * 4;
  return [[raw[t], raw[t + 1], raw[t + 2]], [raw[u], raw[u + 1], raw[u + 2]]];
};
const same = (a, b) => assert.deepEqual(pick(a), pick(b));

test('charModeOf: each style\'s choices, and anything unknown falls back to today\'s way', () => {
  assert.equal(charModeOf('ansi', 'random', 'weight'), 'random');
  assert.equal(charModeOf('ansi', 'best', 'weight'), 'best');
  assert.equal(charModeOf('ansi', 'shape', 'weight'), 'shape');
  assert.equal(charModeOf('ansi', 'bogus', 'weight'), 'random');
  assert.equal(charModeOf('colorAscii', 'best', 'weight'), 'intensity');
  assert.equal(charModeOf('colorAscii', 'random', 'shape'), 'shape');
  assert.equal(charModeOf('ascii', 'shape', 'weight'), 'brightness');
  assert.equal(charModeOf('ascii', 'random', 'bogus'), 'brightness');
  assert.equal(charModeOf('ascii', 'random', 'best'), 'brightness'); // Best match is ANSI's only
});

test('snapsLate and carriesError', () => {
  assert.equal(snapsLate({ charMode: 'random', dither: 0 }), false);
  assert.equal(snapsLate({ charMode: 'best', dither: 0 }), true);
  assert.equal(snapsLate({ charMode: 'random', dither: 10 }), true);
  assert.equal(carriesError({ charMode: 'shape', dither: 50, ditherStyle: 'floyd' }), true);
  assert.equal(carriesError({ charMode: 'shape', dither: 50, ditherStyle: 'bayer' }), false);
  assert.equal(carriesError({ charMode: 'random', dither: 50, ditherStyle: 'floyd' }), false);
  // Full color has no palette to dither to: a Dither value left from CGA (its slider hidden) carries nothing.
  assert.equal(carriesError({ charMode: 'best', dither: 60, ditherStyle: 'floyd', quantize: 'none' }), false);
  assert.equal(carriesError({ charMode: 'best', dither: 60, ditherStyle: 'floyd', quantize: 'cga' }), true);
});

test('mixChannel: a plain average at 0, linear light at 1', () => {
  assert.equal(mixChannel(0, 255, 0.5, 0), 127.5);
  assert.ok(Math.abs(mixChannel(0, 255, 0.5, 1) - 187.5) < 1);
  assert.equal(mixChannel(40, 200, 0, 1), 40);
  assert.equal(mixChannel(40, 200, 1, 0.5), 200);
});

test('a palette color is a solid; black over white is ▄', () => {
  const m = bestMatcher({ palette: CGA, glyphs: g('▄', '░', '▒', '▓', '█'), solids: 0, light: 0 });
  assert.deepEqual(pick(m.match([85, 85, 85], [85, 85, 85])), ['█', '#555555', '#555555']);
  assert.deepEqual(pick(m.match([0, 0, 0], [255, 255, 255])), ['▄', '#ffffff', '#000000']); // [char, fg, bg]
});

test('between palette colors, a shade of two', () => {
  const m = bestMatcher({ palette: CGA, glyphs: g('▓', '█'), solids: 0, light: 0 });
  assert.deepEqual(pick(m.match([64, 64, 64], [64, 64, 64])), ['▓', '#555555', '#000000']);
});

test('Solids: a solid within the tolerance wins', () => {
  const at = (solids) => pick(bestMatcher({ palette: CGA, glyphs: g('▓', '█'), solids, light: 0 }).match([70, 70, 70], [70, 70, 70]))[0];
  assert.equal(at(0), '▓');
  assert.equal(at(0.25), '█');
});

test('a Solids step keeps the mix table (a slider step stays live); Pattern light makes it again', () => {
  const glyphs = g('░', '▒', '▓', '█');
  const at = (solids, light = 0) => bestMatcher({ palette: CGA, glyphs, solids, light });
  const table = at(0).table;
  assert.ok(table);
  assert.equal(at(0.5).table, table);
  assert.equal(at(0).table, table);
  assert.notEqual(at(0, 1).table, table);
});

test('Pattern light: in linear light a lighter shade reads as the same gray', () => {
  const bw = [CGA[0], CGA[15]];
  const at = (light) => pick(bestMatcher({ palette: bw, glyphs: g('░', '▒', '█'), solids: 0, light }).match([128, 128, 128], [128, 128, 128]))[0];
  assert.equal(at(0), '▒');
  assert.equal(at(1), '░');
});

test('without a palette, ▄ is exact', () => {
  assert.deepEqual(pick(bestMatcher({ palette: null, glyphs: g('▄', '█'), solids: 0, light: 0 }).match([10, 20, 30], [200, 100, 50])), ['▄', '#c86432', '#0a141e']);
});

test('a two-ink glyph without a palette is fitted exactly', () => {
  const r = bestMatcher({ palette: null, glyphs: [{ char: '▘', ink: [0.5, 0] }], solids: 0, light: 0 }).match([100, 100, 100], [40, 40, 40]);
  assert.deepEqual(pick(r), ['▘', '#a0a0a0', '#282828']);
  assert.deepEqual([...r.top], [100, 100, 100]);
});

test('a solid is the palette color nearestIndex picks, the first of a tie (VGA has two blacks)', () => {
  const vga = PALETTES.vga;
  const m = bestMatcher({ palette: vga, glyphs: g('█'), solids: 0, light: 0 });
  const raw = noise(64, 64);
  for (let i = 0; i < raw.length; i += 4) {
    const c = [raw[i], raw[i + 1], raw[i + 2]];
    assert.equal(m.match(c, c).fg, vga[nearestIndex(...c, vga)]);
  }
  assert.equal(m.match([1, 1, 1], [1, 1, 1]).fg, vga[0]);
});

test('resolveGrid: no dither matches each cell alone; Bayer keeps a change to its own cell', () => {
  const m = bestMatcher({ palette: CGA, glyphs: g('▄', '░', '▒', '▓', '█'), solids: 0, light: 0 });
  const raw = noise(8, 9); // an odd last row, dropped
  const { cells, carried } = resolveGrid(raw, 8, 9, m);
  assert.equal(cells.length, 8 * 4);
  assert.equal(carried, null);
  for (let line = 0; line < 4; line++) {
    for (let col = 0; col < 8; col++) same(cells[line * 8 + col], m.match(...halves(raw, 8, col, line)));
  }
  const before = resolveGrid(raw, 8, 9, m, { strength: 1, style: 'bayer' }).cells;
  const changed = raw.slice();
  changed.set([255, 255, 0], ((2 * 2) * 8 + 3) * 4); // the top half of the cell at col 3, line 2
  const after = resolveGrid(changed, 8, 9, m, { strength: 1, style: 'bayer' }).cells;
  for (let i = 0; i < cells.length; i++) if (i !== 2 * 8 + 3) same(after[i], before[i]);
  assert.notDeepEqual(pick(after[2 * 8 + 3]), pick(before[2 * 8 + 3]));
});

test('resolveGrid Floyd–Steinberg: a flat gray between black and white averages out to it', () => {
  const m = bestMatcher({ palette: [CGA[0], CGA[15]], glyphs: g('▄', '█'), solids: 0, light: 0 });
  const raw = Uint8ClampedArray.from({ length: 16 * 16 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 64));
  const { cells, carried } = resolveGrid(raw, 16, 16, m, { strength: 1, style: 'floyd' });
  assert.equal(carried.length, 16 * 16 * 3);
  let sum = 0;
  for (const c of cells) sum += (c.char === '▄' ? c.bg.r : c.fg.r) + c.fg.r;
  assert.ok(Math.abs(sum / (2 * cells.length) - 64) < 8, `mean ${sum / (2 * cells.length)}`);
  assert.equal(new Set(cells.map((c) => c.fg.hex + c.bg.hex)).size > 1, true);
});

test('resolveGrid with area and carried: the same raw gives the same cells', () => {
  const m = bestMatcher({ palette: CGA, glyphs: g('▄', '░', '▒', '▓', '█'), solids: 0.1, light: 0.5 });
  const raw = noise(12, 10);
  const full = resolveGrid(raw, 12, 10, m, { strength: 0.8, style: 'floyd' });
  const area = { x: 3, y: 3, w: 4, h: 4 }; // lines 1 to 3
  const again = resolveGrid(raw, 12, 10, m, { strength: 0.8, style: 'floyd', area, carried: full.carried });
  let count = 0;
  for (let line = 0; line < 5; line++) {
    for (let col = 0; col < 12; col++) {
      const i = line * 12 + col;
      if (line >= 1 && line <= 3 && col >= 3 && col <= 6) {
        same(again.cells[i], full.cells[i]);
        count++;
      } else assert.equal(again.cells[i], undefined);
    }
  }
  assert.equal(count, 12);
});

// By shape: glyph masks at SAMPLES (4 x 8 a cell, row-major), made here from exact geometry, so no font is needed.
const RECTS = { '▀': [0, 0, 4, 4], '▄': [0, 4, 4, 8], '█': [0, 0, 4, 8], '▌': [0, 0, 2, 8], '|': [1, 0, 3, 8], '-': [0, 3, 4, 5] };
const maskOf = ([x0, y0, x1, y1]) => Float32Array.from({ length: 32 }, (_, i) => (i % 4 >= x0 && i % 4 < x1 && i >> 2 >= y0 && i >> 2 < y1 ? 1 : 0));
const masks = (...chars) => chars.map((char) => ({ char, mask: maskOf(RECTS[char]) }));
// A cell's 32 samples (RGB each), color where the rect is, else black.
const samplesOf = (rect, color) => {
  const s = new Float32Array(96), m = maskOf(rect);
  for (let i = 0; i < 32; i++) if (m[i]) s.set(color, i * 3);
  return s;
};

test('SAMPLES is a 4 x 8 grid a cell', () => {
  assert.deepEqual(SAMPLES, { w: 4, h: 8 });
});

test('By shape: a cell whose top half is white and bottom black is ▀ white on black', () => {
  const s = new Float32Array(96); for (let i = 0; i < 16; i++) s.set([255, 255, 255], i * 3);
  const m = shapeMatcher({ palette: CGA, glyphs: masks('▀', '▄', '█', '▌'), solids: 0, light: 0, renderStyle: 'ansi' });
  const r = m.match(s);
  assert.deepEqual(pick(r), ['▀', '#ffffff', '#000000']); // ▄ black on white shows the same: ▀ is first
  assert.deepEqual([...r.shown], [...s]);
});

test('By shape: a left half picks ▌ over ▄', () => {
  const m = shapeMatcher({ palette: CGA, glyphs: masks('▄', '▌'), solids: 0, light: 0, renderStyle: 'ansi' });
  assert.deepEqual(pick(m.match(samplesOf([0, 0, 2, 8], [255, 255, 255]))), ['▌', '#ffffff', '#000000']);
});

test('By shape: a palette color is a solid, and Solids takes one within the tolerance', () => {
  const at = (solids, s) => pick(shapeMatcher({ palette: CGA, glyphs: masks('▄', '▌', '█'), solids, light: 0, renderStyle: 'ansi' }).match(s));
  assert.deepEqual(at(0, samplesOf([0, 0, 4, 8], [85, 85, 85])), ['█', '#555555', '#555555']);
  const bar = samplesOf([0, 0, 2, 8], [100, 100, 100]); // ▌ gray on black, or a solid gray
  assert.deepEqual(at(0, bar), ['▌', '#555555', '#000000']);
  assert.deepEqual(at(1, bar), ['█', '#555555', '#555555']);
});

// Under Pattern light a mix goes to linear light and back, which rounding leaves a hair off: a glyph whose two colors
// are one palette color would show not quite that color, and so beat the solid, or lose to it, by the hair.
test('By shape: a color mixed with itself is itself, so an area of one color is a solid, never a character in one color', () => {
  for (const light of [0.5, 1]) for (const ink of [0.1, 0.3, 0.6, 0.9]) for (let v = 0; v < 256; v++) assert.equal(mixChannel(v, v, ink, light), v);
  const part = { char: 'o', mask: Float32Array.from({ length: 32 }, (_, i) => [0, 0.3, 0.6, 0.9][i % 4]) };
  for (const light of [0.5, 1]) {
    const m = shapeMatcher({ palette: CGA, glyphs: [part, ...masks('█')], solids: 0, light, renderStyle: 'ansi' });
    for (const v of [168, 169, 171, 172]) assert.deepEqual(pick(m.match(new Float32Array(96).fill(v))), ['█', '#aaaaaa', '#aaaaaa'], `light ${light}, ${v}`);
  }
});

// A thin line's mask has ink in between and no sample of full ink (─ at 4 x 8: two rows, part inked), so the mean of the
// samples under its ink is a blend of both colors: light gray on black read as dark gray. The two colors that fit the
// samples through the mask come back as they went in.
const THIN = { char: '─', mask: Float32Array.from({ length: 32 }, (_, i) => [0, 0, 0, 0.3, 0.6, 0, 0, 0][i >> 2]) };
const LETTER = { char: 'o', mask: Float32Array.from({ length: 32 }, (_, i) => [0, 0, 0, 0.5, 0.8, 0.8, 0.5, 0][i >> 2] * [0.4, 1, 0.9, 0.2][i % 4]) };
test('By shape: a character with ink in between comes back in the colors it was drawn in, at any Pattern light', () => {
  const pairs = [['#aaaaaa', '#000000'], ['#ffffff', '#000000'], ['#55ffff', '#000000'], ['#ff55ff', '#0000aa'], ['#000000', '#aaaaaa'], ['#ffff55', '#0000aa']];
  for (const light of [0, 0.5, 1]) {
    const m = shapeMatcher({ palette: CGA, glyphs: [...masks('▄', '▌', '█'), THIN, LETTER], solids: 0, light, renderStyle: 'ansi' });
    for (const glyph of [THIN, LETTER]) {
      for (const [f, b] of pairs) {
        const fg = CGA.find((c) => hex(c) === f), bg = CGA.find((c) => hex(c) === b), s = new Float32Array(96);
        for (let i = 0; i < 32; i++) for (const [k, ch] of ['r', 'g', 'b'].entries()) s[i * 3 + k] = Math.round(mixChannel(bg[ch], fg[ch], glyph.mask[i], light));
        assert.deepEqual(pick(m.match(s)), [glyph.char, f, b], `light ${light}`);
      }
    }
  }
});

// ░ ▒ ▓ have a flat mask: the same ink at every sample. Fitting fg and bg as the masked means gives both the cell's mean,
// one color, so a shade could only ever show as a solid. With a palette, a flat glyph's two colors are the pair whose mix
// comes nearest the cell's mean, as Best match's flat mixes are.
const flats = () => [['░', 0.25], ['▒', 0.5], ['▓', 0.75]].map(([char, ink]) => ({ char, mask: new Float32Array(32).fill(ink) }));
const flatSamples = (bg, fg, ink, light) => {
  const s = new Float32Array(96);
  for (let i = 0; i < 32; i++) for (let k = 0; k < 3; k++) s[i * 3 + k] = Math.round(mixChannel(bg[k], fg[k], ink, light));
  return s;
};
test('By shape: a flat mix of two palette colors picks a shade, at any Pattern light and Solids', () => {
  const red = [170, 0, 0], blue = [0, 0, 170], black = [0, 0, 0];
  for (const light of [0, 1]) {
    for (const solids of [0, 0.25]) {
      const m = shapeMatcher({ palette: CGA, glyphs: [...masks('▄', '▌', '█'), ...flats()], solids, light, renderStyle: 'ansi' });
      const at = `light ${light}, solids ${solids}`;
      assert.deepEqual(pick(m.match(flatSamples(black, red, 0.5, light))), ['▒', '#aa0000', '#000000'], at);
      assert.deepEqual(pick(m.match(flatSamples(black, blue, 0.25, light))), ['░', '#0000aa', '#000000'], at);
      const r = m.match(flatSamples(red, blue, 0.75, light)); // ▓ blue on red, or ░ red on blue: the same mix
      assert.ok(['▓ #0000aa #aa0000', '░ #aa0000 #0000aa'].includes(pick(r).join(' ')), `${at}: ${pick(r)}`);
      assert.deepEqual(pick(m.match(flatSamples(black, red, 1, light))), ['█', '#aa0000', '#aa0000'], at); // a palette color stays a solid
    }
  }
  // Without a palette a mix is just a color: the solid's as close.
  const free = shapeMatcher({ palette: null, glyphs: [...masks('▄', '█'), ...flats()], solids: 0, light: 1, renderStyle: 'ansi' });
  assert.equal(free.match(flatSamples(black, red, 0.5, 1)).char, '█');
});

test('Monochrome ASCII By shape: a vertical bar of ink picks | over -', () => {
  const m = shapeMatcher({ palette: null, glyphs: masks('-', '|'), solids: 0, light: 0, renderStyle: 'ascii' });
  const r = m.match(samplesOf([1, 0, 3, 8], [200, 200, 200]));
  assert.deepEqual(pick(r), ['|', '#ffffff', '#000000']);
  assert.deepEqual(pick(m.match(samplesOf([0, 3, 4, 5], [90, 255, 90]))), ['-', '#ffffff', '#000000']);
});

test('Color ASCII By shape: the ink color is the inked samples\' color', () => {
  const m = shapeMatcher({ palette: CGA, glyphs: masks('-', '|'), solids: 0, light: 0, renderStyle: 'colorAscii' });
  const r = m.match(samplesOf([1, 0, 3, 8], [170, 0, 0]));
  assert.deepEqual(pick(r), ['|', '#aa0000', '#000000']);
  assert.equal(r.fg, CGA[1]); // a palette entry, for .ans export
});

// cols x lines cells of samples (RGBA, cols*4 wide), noise.
const sampleNoise = (cols, lines) => noise(cols * SAMPLES.w, lines * SAMPLES.h);
const cellSamples = (raw, cols, col, line) => {
  const s = new Float32Array(96), width = cols * SAMPLES.w;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 4; x++) {
      const o = ((line * 8 + y) * width + col * 4 + x) * 4;
      s.set([raw[o], raw[o + 1], raw[o + 2]], (y * 4 + x) * 3);
    }
  }
  return s;
};

test('resolveShapes: no dither matches each cell alone; Bayer keeps a change to its own cell', () => {
  const m = shapeMatcher({ palette: CGA, glyphs: masks('▀', '▄', '▌', '█'), solids: 0.1, light: 0.5, renderStyle: 'ansi' });
  const raw = sampleNoise(6, 4);
  const { cells, carried } = resolveShapes(raw, 6, 4, m, { palette: CGA });
  assert.equal(cells.length, 24);
  assert.equal(carried, null);
  for (let line = 0; line < 4; line++) {
    for (let col = 0; col < 6; col++) same(cells[line * 6 + col], m.match(cellSamples(raw, 6, col, line)));
  }
  const before = resolveShapes(raw, 6, 4, m, { strength: 1, style: 'bayer', palette: CGA }).cells;
  const changed = raw.slice();
  for (let y = 0; y < 8; y++) changed.fill(255, ((8 + y) * 24 + 12) * 4, ((8 + y) * 24 + 16) * 4); // the cell at col 3, line 1, white
  const after = resolveShapes(changed, 6, 4, m, { strength: 1, style: 'bayer', palette: CGA }).cells;
  for (let i = 0; i < cells.length; i++) if (i !== 6 + 3) same(after[i], before[i]);
  assert.deepEqual(pick(after[6 + 3]), ['█', '#ffffff', '#ffffff']);
});

test('resolveShapes Floyd–Steinberg carries each sample\'s error on, keeping only two lines of it; an area takes no error in', () => {
  const m = shapeMatcher({ palette: CGA, glyphs: masks('▀', '▄', '▌', '█'), solids: 0, light: 0, renderStyle: 'ansi' });
  const raw = sampleNoise(8, 5);
  const plain = resolveShapes(raw, 8, 5, m, { palette: CGA }).cells;
  const full = resolveShapes(raw, 8, 5, m, { strength: 0.8, style: 'floyd', palette: CGA });
  assert.equal(full.carried, null); // nothing kept: an open edit's area is resolved without it
  assert.notDeepEqual(full.cells.map(pick), plain.map(pick));
  // The same walk keeping every sample's error (as Best match does) gives the same cells.
  const kept = [];
  walkCells(raw, 8, 5, { sw: 4, sh: 8, strength: 0.8, style: 'floyd', spread: 0 }, (i, col, line, s) => {
    const r = m.match(s);
    kept[i] = pick(r);
    return r.shown;
  });
  assert.deepEqual(full.cells.map(pick), kept);
  const area = { x: 2, y: 2, w: 3, h: 4 }; // lines 1 and 2
  const again = resolveShapes(raw, 8, 5, m, { strength: 0.8, style: 'floyd', area, palette: CGA });
  for (let i = 0; i < 40; i++) {
    const col = i % 8, line = (i - col) / 8;
    if (line >= 1 && line <= 2 && col >= 2 && col <= 4) same(again.cells[i], plain[i]);
    else assert.equal(again.cells[i], undefined);
  }
});

test('a plugin solver\'s choice is a By shape kind of mode', () => {
  assert.equal(charModeOf('ansi', 'plugin:phosphor.outlines/outlines', 'weight'), 'shape');
  assert.equal(charModeOf('colorAscii', 'random', 'plugin:phosphor.outlines/outlines'), 'shape');
  assert.equal(charModeOf('ascii', 'random', 'plugin:phosphor.outlines/outlines'), 'shape');
  assert.equal(charModeOf('ansi', 'random', 'plugin:phosphor.outlines/outlines'), 'random'); // the other style's choice doesn't count
});
