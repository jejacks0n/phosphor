// Outlines, the example plugin (plugins/outlines, docs/plugins.md): its JavaScript draws - | / and \
// along a picture's edges and By shape elsewhere, Clean up tidies the lines, Box drawing swaps them, and its shaders give
// the same cells. With VITE_SPEED=1, how long it takes on a large drawing against By shape (logged, not checked).
import { test, expect, describe, afterEach, vi } from 'vitest';
import outlines from '../../plugins/outlines/outlines.js';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { onSolver } from '../support/pluginSolvers.js';
import ShapeMatcher from '@/lib/ShapeMatcher.js';
import { pluginMatcher, resolvePlugin } from '@/lib/PluginSolve.js';
import { SAMPLES, resolveShapes, shapeMatcher } from '@/lib/CharResolver.js';
import { referenceMask, loadReferenceFont } from '@/lib/GlyphCoverage.js';
import { PALETTES } from '@/lib/ColorUtils.js';
import { ASCII_CHARSETS } from '@/lib/charsetPresets.js';
import { readScript } from '@/plugins/script';
import { solverRef, unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';

afterEach(() => {
  vi.restoreAllMocks();
  unregisterScript('phosphor.outlines');
});

const def = readScript({ default: outlines }).solvers[0];
const REF = solverRef('phosphor.outlines', 'outlines');
const DEFAULTS = Object.fromEntries(def.options.map((option) => [option.id, option.default]));
const SET = ' ░▒▓█▄▀';
const ASCII_LINES = '-|/\\', BOX_LINES = '─│╱╲';
// The ASCII presets that already hold some of Outlines' lines: Classic ramp (-) and Long ramp (- | / \\).
const RAMPS = ASCII_CHARSETS.filter((set) => set.id !== 'default').map((set) => set.chars);
const key = (cells) => cells.map((c) => c && `${c.char}|${c.fg.r},${c.fg.g},${c.fg.b}|${c.bg.r},${c.bg.g},${c.bg.b}`);

// The layer's set, then the solver's own characters, measured as the renderer measures them.
async function glyphsOf(set = SET) {
  await loadReferenceFont();
  const own = [...def.chars].filter((char) => !set.includes(char));
  return [...[...new Set(set)].map((char) => ({ char, own: false })), ...own.map((char) => ({ char, own: true }))]
    .map((g) => ({ ...g, mask: referenceMask(g.char, SAMPLES.w, SAMPLES.h) }));
}
const matcherOf = async (options = {}, { palette = null, renderStyle = 'ansi', set } = {}) =>
  pluginMatcher({ def, ref: REF, palette, glyphs: await glyphsOf(set), solids: 0.25, light: 1, renderStyle, options: { ...DEFAULTS, ...options } });

// Samples (By shape's: 4 x 8 a cell, RGBA) of a picture, shade(x, y) at each sample's middle, in cells: a gray, or
// [r, g, b].
function picture(cols, lines, shade) {
  const w = cols * SAMPLES.w, data = new Uint8ClampedArray(w * lines * SAMPLES.h * 4);
  for (let y = 0; y < lines * SAMPLES.h; y++) {
    for (let x = 0; x < w; x++) {
      const v = shade((x + 0.5) / SAMPLES.w, (y + 0.5) / SAMPLES.h);
      data.set(Array.isArray(v) ? [...v, 255] : [v, v, v, 255], (y * w + x) * 4);
    }
  }
  return data;
}
// A black square, columns 4 to 9 and lines 3 to 8, on white.
const square = (x, y) => (x >= 4 && x < 10 && y >= 3 && y < 9 ? 0 : 255);

// A picture file's samples at cols x lines, drawn into a canvas the size of the samples.
async function samplesOfImage(url, cols, lines) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: cols * SAMPLES.w, height: lines * SAMPLES.h });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

test('a black square on white gets one - along its top and bottom and one | down each side, in its own cells, which stay black, By shape elsewhere', async () => {
  const cols = 14, lines = 12, samples = picture(cols, lines, square);
  const { cells } = resolvePlugin(samples, cols, lines, await matcherOf());
  const at = (col, line) => cells[line * cols + col];
  for (let col = 5; col <= 8; col++) {
    for (const line of [3, 8]) { // the square's top and bottom lines: an edge on a cell's border is drawn on its darker side
      expect(at(col, line).char, `${col}, ${line}`).toBe('-');
      expect(at(col, line).bg, `${col}, ${line}`).toMatchObject({ r: 0, g: 0, b: 0 }); // the cell's own side: the square keeps its size
      expect(at(col, line).fg, `${col}, ${line}`).toMatchObject({ r: 255, g: 255, b: 255 }); // the other side's
    }
    for (const line of [2, 9]) expect(at(col, line).char, `${col}, ${line}`).not.toBe('-'); // not twice
  }
  for (let line = 4; line <= 7; line++) {
    for (const col of [4, 9]) expect(at(col, line).char, `${col}, ${line}`).toBe('|');
    for (const col of [3, 10]) expect(at(col, line).char, `${col}, ${line}`).not.toBe('|');
  }
  // Away from the square's edge: By shape's cells, from the layer's set alone.
  const shape = resolveShapes(samples, cols, lines, shapeMatcher({ palette: null, glyphs: (await glyphsOf()).filter((g) => !g.own), solids: 0.25, light: 1 }));
  const shapeKeys = key(shape.cells), keys = key(cells);
  let far = 0;
  keys.forEach((k, i) => {
    const col = i % cols, line = (i - col) / cols;
    const outside = col < 4 || col > 9 || line < 3 || line > 8, inside = col >= 5 && col <= 8 && line >= 4 && line <= 7;
    if (!outside && !inside) return;
    far++;
    expect(k, `${col}, ${line}`).toBe(shapeKeys[i]);
  });
  expect(far).toBeGreaterThan(100);
});

test('a thin dark line across two cells draws one line, and a line between two colors as bright as each other draws too', async () => {
  const cols = 10, lines = 8;
  // A dark band three samples tall, from the last sample of line 3 into line 4: one row of -, not two.
  const band = resolvePlugin(picture(cols, lines, (x, y) => (y >= 4 - 1 / 8 && y < 4 + 2 / 8 ? 20 : 230)), cols, lines, await matcherOf()).cells;
  const rows = [3, 4].map((line) => band.slice(line * cols + 1, line * cols + cols - 1).every((c) => c.char === '-'));
  expect(rows.filter(Boolean)).toHaveLength(1);
  expect(band.filter((c) => '-|/\\'.includes(c.char))).toHaveLength(cols);
  // Red beside green of the same brightness: a | down the edge.
  const w = cols * SAMPLES.w, data = new Uint8ClampedArray(w * lines * SAMPLES.h * 4);
  for (let i = 0; i < data.length; i += 4) data.set((i / 4) % w < w / 2 ? [255, 0, 0, 255] : [0, 76, 0, 255], i);
  const color = resolvePlugin(data, cols, lines, await matcherOf()).cells;
  for (let line = 1; line < lines - 1; line++) expect(color.slice(line * cols, line * cols + cols).filter((c) => c.char === '|'), `${line}`).toHaveLength(1);
});

test('a dark stroke one cell tall on white stays dark under its line', async () => {
  const cols = 10, lines = 8;
  const { cells } = resolvePlugin(picture(cols, lines, (x, y) => (y >= 4 && y < 5 ? 0 : 255)), cols, lines, await matcherOf());
  for (let col = 1; col < cols - 1; col++) expect(cells[4 * cols + col], `${col}`).toMatchObject({ char: '-', fg: { r: 255, g: 255, b: 255 }, bg: { r: 0, g: 0, b: 0 } });
});

// Paint is drawn in grid pixels (a cell's width square, two to a cell down), so a stroke's edge can come out ragged and
// a slope is a staircase: the line follows the edge they make, read from the picture blurred to a cell's size.
test('a stroke\'s ragged edge, every other grid pixel row one out, draws | down it, not -', async () => {
  const cols = 12, lines = 10;
  const comb = (x, y) => (y >= 2 && y < 8 && x < 10 && (x >= 5 || (x >= 4 && Math.floor(2 * y) % 2 === 1)) ? [48, 128, 255] : 0);
  const { cells } = resolvePlugin(picture(cols, lines, comb), cols, lines, await matcherOf());
  for (let line = 3; line <= 6; line++) expect(cells.slice(line * cols + 3, line * cols + 6).map((c) => c.char).filter((c) => '-|/\\'.includes(c)), `${line}`).toEqual(['|']);
});

test('a stroke drawn in grid pixels at a slope, a cell and a half across a line, draws \\ along it, never |', async () => {
  const cols = 30, lines = 20;
  // A stroke 4 grid pixels wide, as the Brush draws one, from cell (4, 4) to (22, 16), in grid pixels.
  const ax = 4.5, ay = 9, dx = 18, dy = 24;
  const stroke = (x, y) => {
    const px = Math.floor(x) + 0.5, py = Math.floor(2 * y) + 0.5, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy) <= 2 ? 255 : 0;
  };
  const { cells } = resolvePlugin(picture(cols, lines, stroke), cols, lines, await matcherOf());
  const drawn = cells.filter((c, i) => Math.floor(i / cols) >= 6 && Math.floor(i / cols) <= 14).map((c) => c.char).filter((c) => '-|/\\'.includes(c));
  expect(drawn.length).toBeGreaterThan(20);
  expect(new Set(drawn)).toEqual(new Set(['\\']));
});

test('in Color ASCII a line takes the more colorful side\'s color, else the lighter side\'s, as the background is black', async () => {
  const cols = 14, lines = 12, matcher = await matcherOf({}, { renderStyle: 'colorAscii' });
  const gray = resolvePlugin(picture(cols, lines, square), cols, lines, matcher).cells;
  expect(gray[3 * cols + 6]).toMatchObject({ char: '-', fg: { r: 255, g: 255, b: 255 } });
  const red = resolvePlugin(picture(cols, lines, (x, y) => (square(x, y) ? [238, 238, 238] : [200, 30, 30])), cols, lines, matcher).cells; // red on light gray
  expect(red[3 * cols + 6]).toMatchObject({ char: '-', fg: { r: 200, g: 30, b: 30 } });
});

test('a diagonal edge gets / or \\ by its direction', async () => {
  const n = 12, matcher = await matcherOf();
  const down = resolvePlugin(picture(n, n, (x, y) => (y > x ? 0 : 255)), n, n, matcher).cells; // dark below a line from the top left
  const up = resolvePlugin(picture(n, n, (x, y) => (x + y > n ? 0 : 255)), n, n, matcher).cells; // dark below one from the bottom left
  for (let c = 1; c < n - 1; c++) {
    expect(down[c * n + c].char, `${c}`).toBe('\\');
    expect(up[(n - 1 - c) * n + c].char, `${c}`).toBe('/');
  }
});

test('Clean up removes a speck, a line whose edge stays inside its cell', async () => {
  const cols = 8, lines = 6;
  const speck = (x, y) => (x >= 4.25 && x < 4.75 && y >= 3.25 && y < 3.75 ? 0 : 255); // a dot inside cell 4, 3
  const at = async (options) => resolvePlugin(picture(cols, lines, speck), cols, lines, await matcherOf({ elsewhere: 1, ...options })).cells[3 * cols + 4];
  expect('-|/\\').not.toContain((await at({})).char);
  expect('-|/\\').toContain((await at({ clean_up: false })).char);
});

test('Box drawing uses ─ │ ╱ ╲', async () => {
  const matcher = await matcherOf({ lines: 1 });
  const squared = resolvePlugin(picture(14, 12, square), 14, 12, matcher).cells.map((c) => c.char);
  const diagonal = resolvePlugin(picture(12, 12, (x, y) => (y > x ? 0 : 255)), 12, 12, matcher).cells.map((c) => c.char);
  const mirrored = resolvePlugin(picture(12, 12, (x, y) => (x + y > 12 ? 0 : 255)), 12, 12, matcher).cells.map((c) => c.char);
  expect(squared[3 * 14 + 6]).toBe('─');
  expect(squared[5 * 14 + 4]).toBe('│');
  expect(diagonal[5 * 12 + 5]).toBe('╲');
  expect(mirrored[6 * 12 + 5]).toBe('╱');
  for (const char of [...squared, ...diagonal, ...mirrored]) expect(ASCII_LINES).not.toContain(char);
});

describe.skipIf(!ShapeMatcher.available())('with WebGL2', () => {
  test('the shaders agree with the JavaScript on a photo-like picture', async () => {
    const cols = 24, lines = 16, gpu = ShapeMatcher.shared();
    const pictures = {
      gradient: await samplesOfImage('/tests/fixtures/images/gradient.png', cols, lines),
      photo: await samplesOfImage('/tests/fixtures/images/photo.jpg', cols, lines),
      square: picture(cols, lines, square),
    };
    let differ = 0, total = 0;
    for (const [name, samples] of Object.entries(pictures)) {
      const lined = new Set();
      for (const [renderStyle, palette] of [['ansi', PALETTES.cga], ['ansi', null], ['colorAscii', PALETTES.vga], ['ascii', null]]) {
        for (const options of [{}, { threshold: 4, lines: 1, elsewhere: 1 }, { threshold: 10, clean_up: false }, { threshold: 4, elsewhere: 1, clean_up: false }]) {
          for (const dither of [{}, { strength: 0.7, style: 'bayer' }]) {
            const matcher = await matcherOf(options, { palette, renderStyle });
            const shader = gpu.resolve(samples, cols, lines, matcher, dither), js = resolvePlugin(samples, cols, lines, matcher, dither);
            const what = `${name} ${renderStyle} ${!!palette} ${JSON.stringify(options)} ${!!dither.style}`;
            expect(shader, what).not.toBe(null);
            const a = key(shader.cells), b = key(js.cells), n = a.filter((cell, i) => cell !== b[i]).length;
            expect(n, what).toBeLessThanOrEqual(cols * lines / 16); // By shape's own near-ties, as the load check allows
            differ += n;
            total += a.length;
            for (const cell of js.cells) if ((ASCII_LINES + BOX_LINES).includes(cell.char)) lined.add(cell.char);
          }
        }
      }
      expect([...lined].length, name).toBeGreaterThanOrEqual(4); // lines were drawn, so the check isn't empty
    }
    expect(differ).toBeLessThanOrEqual(total / 100);
  }, 60_000); // 96 resolves on the GPU, each read back: 2 s alone, but the GPU is one for every file running at once, and in a full run they wait their turn (16 to 22 s)

  test('the renderer\'s own check keeps the shaders on, and they draw the drawing', async () => {
    const { project, pinia } = await createTestApp();
    await loadImage(project, '/tests/fixtures/images/photo.jpg', { cols: 24, rows: 32 });
    Object.assign(project, { quantize: 'cga', chars: SET });
    const spy = vi.spyOn(ShapeMatcher.prototype, 'resolve');
    project.charChoice = await onSolver(def, { pinia });
    project.setLayerChars('base', { solverOptions: { [REF]: { ...DEFAULTS, threshold: 10 } } });
    await settle(project);
    expect(usePluginStore(pinia).problems['phosphor.outlines']).toBeUndefined();
    expect(spy.mock.results.some((r, i) => r.value && spy.mock.calls[i][3].kind === 'plugin')).toBe(true);
    expect(project.cells.some((c) => ASCII_LINES.includes(c.char))).toBe(true);
  });

  test('with the Classic ramp and the Long ramp, which hold some of its lines, the shaders draw the lines the JavaScript does', async () => {
    const cols = 24, lines = 16, gpu = ShapeMatcher.shared();
    expect(RAMPS).toHaveLength(2);
    const pictures = { square: picture(cols, lines, square), photo: await samplesOfImage('/tests/fixtures/images/photo.jpg', cols, lines) };
    for (const set of RAMPS) {
      for (const [name, samples] of Object.entries(pictures)) {
        for (const [renderStyle, palette] of [['colorAscii', null], ['colorAscii', PALETTES.vga], ['ascii', null]]) {
          for (const options of [{}, { threshold: 4 }, { threshold: 4, lines: 1, elsewhere: 1 }]) {
            const matcher = await matcherOf(options, { palette, renderStyle, set });
            const shader = key(gpu.resolve(samples, cols, lines, matcher, {}).cells), js = resolvePlugin(samples, cols, lines, matcher, {}).cells;
            const what = `${set.slice(0, 6)} ${name} ${renderStyle} ${!!palette} ${JSON.stringify(options)}`;
            expect(shader.filter((cell, i) => cell !== key(js)[i]).length, what).toBe(0);
            if (name === 'square') expect(js.some((cell) => (ASCII_LINES + BOX_LINES).includes(cell.char)), what).toBe(true);
          }
        }
      }
    }
  });

  test('switching presets in one visit draws the right lines on the graphics card', async () => {
    const { project, pinia } = await createTestApp();
    await loadImage(project, '/tests/fixtures/images/square.png', { cols: 24, rows: 32 });
    project.renderStyle = 'colorAscii';
    await settle(project);
    const ref = await onSolver(def, { pinia });
    for (const set of [ASCII_CHARSETS[0].chars, ...RAMPS]) {
      const spy = vi.spyOn(ShapeMatcher.prototype, 'resolve');
      project.setLayerChars('base', { charsAscii: set, charChoiceAscii: ref });
      await settle(project);
      expect(spy.mock.results.some((r, i) => r.value && spy.mock.calls[i][3].kind === 'plugin'), set).toBe(true);
      expect(usePluginStore(pinia).problems['phosphor.outlines'], set).toBeUndefined();
      const shown = key(project.cells);
      expect(project.cells.some((c) => c.char === '-'), set).toBe(true);
      spy.mockReturnValue(null); // the JavaScript's cells
      project.renderer.reset();
      project.render();
      await settle(project);
      expect(shown, set).toEqual(key(project.cells));
      spy.mockRestore();
    }
  });

  test.runIf(import.meta.env.VITE_SPEED === '1')('speed: 300 x 1000, shader and JavaScript, a whole resolve and a dab, against By shape', async () => {
    const cols = 300, lines = 1000, gpu = ShapeMatcher.shared();
    const samples = await samplesOfImage('/tests/fixtures/images/photo.jpg', cols, lines);
    const matcher = await matcherOf(), shape = shapeMatcher({ palette: null, glyphs: (await glyphsOf()).filter((g) => !g.own), solids: 0.25, light: 1 });
    const dab = { x: 150, y: 1000, w: 3, h: 6 }; // three cells by three, in grid pixels
    const time = (label, run) => {
      const start = performance.now();
      const out = run();
      console.info(`Outlines speed: ${label}: ${(performance.now() - start).toFixed(1)} ms`);
      return out;
    };
    gpu.resolve(samples.subarray(0, 4 * 4 * 8 * 4), 4, 1, matcher, {}); // the programs built first
    gpu.resolve(samples.subarray(0, 4 * 4 * 8 * 4), 4, 1, shape, {});
    const js = time('JavaScript, whole', () => resolvePlugin(samples, cols, lines, matcher));
    const shader = time('shader, whole', () => gpu.resolve(samples, cols, lines, matcher, {}));
    time('JavaScript, a dab', () => resolvePlugin(samples, cols, lines, matcher, { area: dab, cells: js.cells, first: js.first }));
    time('shader, a dab', () => gpu.resolve(samples, cols, lines, matcher, { area: dab, cells: shader.cells, first: shader.first }));
    const byShape = time('By shape (shader), whole', () => gpu.resolve(samples, cols, lines, shape, {}));
    time('By shape (shader), a dab', () => gpu.resolve(samples, cols, lines, shape, { area: dab, cells: byShape.cells }));
  }, 600_000);
});
