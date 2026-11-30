// Vector clips (#271): a group's members marked clip cut what else is in the group as it's drawn, on the canvas, in the
// cells it converts to, and in a built frame: one clip, a union of several, nested ones, and an art layer by whole cells
// (R18). A drawing test asserts red inside the clips and the base's own pixel outside. Then what a clip does to hits,
// boxes, merges, restacking and copies, Make clip and Release clip, what every other edit does with a clip, and the
// overlay's outlines and traces.
import { test, expect, vi, onTestFinished } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { getActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import { ellipseShape, makeShape, pathData, rectShape, rotation, withShape } from '@/document/shapes.js';
import { font8 } from '../support/blockFonts.js';
import { makeArt } from '@/document/artLayers.js';
import { clipGroupOf, clipsOf, insideClips, keptCells, shownBounds } from '@/document/clips.js';
import vselect, { pathAt, rightPick, selectionBox } from '@/tools/vselect.js';
import vnode from '@/tools/vnode.js';
import { shapeAt, shapesTouching } from '@/lib/shapeHits.js';
import { newFromClipboard } from '@/composables/clipboard';
import { placedShapes } from '@/document/followers.js';
import { cellIndex, isWideChar } from '@/lib/Cells.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { ctx2d } from '@/lib/Canvas.js';
import { copyShapes, duplicateShapes, pasteShapes } from '@/composables/vectorClipboard.js';
import { useVectorStyle } from '@/composables/useVectorStyle.js';
import { toastMessage } from '@/composables/useToast';
import { clipGroupsAt, combineOff, groupOff, makeClipOff, releaseClipOff } from '@/lib/offReasons.js';
import { loadBooleans } from '@/lib/shapeBooleans.js';
import vshape from '@/tools/vshape.js';
import EditToolbar from '@/components/EditToolbar.vue';
import KeysPanel from '@/components/KeysPanel.vue';
import VectorOptions from '@/components/VectorOptions.vue';
import VectorOverlay from '@/components/VectorOverlay.vue';
import { commandById, commandContext, listedCommands, runCommand } from '@/lib/commands';

const RED = { fill: '#ff0000' };

async function drawing({ cols = 40, rows = 40, font = null } = {}) {
  const app = await createTestApp();
  if (font) await app.project.setDrawingFont(font);
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols, rows });
  // A marker in the corner, so the shape layer draws (and holds the base) before the test's shapes come.
  app.project.addShape(rectShape(0, 0, 1, 1, { fill: '#00ff00' }));
  await settle(app.project);
  return app;
}

// The shape layer's pixel at the middle of a grid pixel, as [r, g, b, a].
function at(project, x, y) {
  const layer = project._shapeLayer, k = layer.scale;
  return [...ctx2d(layer.canvas).getImageData(Math.floor((x + 0.5) * k), Math.floor((y + 0.5) * k), 1, 1).data];
}
const isRed = (pixel) => pixel[0] === 255 && pixel[1] === 0 && pixel[2] === 0;
const bytes = (project) => { const { canvas } = project._shapeLayer; return [...ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height).data]; };

// A group of the shapes, the ones at clips marked as its clip: its key.
async function clipped(project, shapes, clips) {
  const keys = [...shapes, ...clips].map((shape) => project.addShape(shape));
  const group = project.groupShapes(keys);
  project.updateShapes(keys.slice(shapes.length).map((key) => [key, withShape(project.shapes.get(key), { clip: true })]));
  project.commitEdit();
  await settle(project);
  return { group, keys };
}

// What each of these points reads before anything is clipped: the base's own pixels (and the corner's marker).
async function bareAt(points) {
  const { project } = await drawing();
  return points.map(([x, y]) => at(project, x, y));
}

test('a clip cuts what is in its group to its outline, and draws nothing itself', async () => {
  const outside = await bareAt([[5, 5], [30, 30]]);
  const { project } = await drawing();
  await clipped(project, [rectShape(0, 0, 40, 40, RED)], [rectShape(10, 10, 20, 20, { fill: '#0000ff' })]);
  expect(isRed(at(project, 15, 15))).toBe(true); // inside: the red, not the clip's blue
  expect(at(project, 5, 5)).toEqual(outside[0]);
  expect(at(project, 30, 30)).toEqual(outside[1]);
});

test('an evenodd clip with a hole leaves the hole outside', async () => {
  const outside = await bareAt([[15, 15]]);
  const { project } = await drawing();
  const ring = makeShape({ ...rectShape(5, 5, 30, 30, { rule: 'evenodd' }), more: [[true, rectShape(12, 12, 22, 22).points]] });
  await clipped(project, [rectShape(0, 0, 40, 40, RED)], [ring]);
  expect(isRed(at(project, 8, 8))).toBe(true);
  expect(at(project, 15, 15)).toEqual(outside[0]);
});

test('nested clips show only where they overlap', async () => {
  const outside = await bareAt([[8, 8], [28, 28], [20, 8]]);
  const { project } = await drawing();
  const { group } = await clipped(project, [rectShape(0, 0, 40, 40, RED)], [rectShape(5, 5, 25, 25)]);
  const outer = project.addShape(rectShape(15, 15, 35, 35));
  expect(project.groupShapes([group, outer], { clip: true })).not.toBeNull(); // outer is on top
  project.commitEdit();
  await settle(project);
  expect(isRed(at(project, 20, 20))).toBe(true);
  expect(at(project, 8, 8)).toEqual(outside[0]);
  expect(at(project, 28, 28)).toEqual(outside[1]);
  expect(at(project, 20, 8)).toEqual(outside[2]); // inside the inner clip, outside the outer
});

test('two clips in one group are a union, their overlap too, wound opposite ways', async () => {
  const outside = await bareAt([[20, 30]]);
  const { project } = await drawing();
  const reversed = rectShape(8, 8, 22, 22);
  const backwards = makeShape({ ...reversed, points: [...reversed.points].reverse() });
  await clipped(project, [rectShape(0, 0, 40, 40, RED)], [rectShape(5, 5, 15, 15), backwards]);
  expect(isRed(at(project, 6, 6))).toBe(true);
  expect(isRed(at(project, 12, 12))).toBe(true); // in both
  expect(isRed(at(project, 20, 20))).toBe(true);
  expect(at(project, 20, 30)).toEqual(outside[0]);
});

test('a union of an evenodd clip with a hole and a nonzero one shows where either lets it, the hole only where the other is', async () => {
  const outside = await bareAt([[14, 14], [33, 33]]);
  const { project } = await drawing();
  const ring = makeShape({ ...rectShape(5, 5, 30, 30, { rule: 'evenodd' }), more: [[true, rectShape(12, 12, 22, 22).points]] });
  await clipped(project, [rectShape(0, 0, 40, 40, RED)], [ring, rectShape(16, 16, 26, 26)]);
  expect([[8, 8], [18, 18], [27, 27]].map(([x, y]) => isRed(at(project, x, y)))).toEqual([true, true, true]); // the ring, the hole under the other, both
  expect([at(project, 14, 14), at(project, 33, 33)]).toEqual(outside); // the hole alone, and past both
});

test('where two clips of a union abut off whole pixels their shares add up, and two that overlap edge on edge cut as before', async () => {
  const { project } = await drawing();
  project.setLayerHidden('base', true); // what shows is the shapes alone: a pixel's alpha is the mask's
  await settle(project);
  const k = project._shapeLayer.scale, alpha = (x, y) => pixel(project, Math.floor(x * k), Math.floor(y * k))[3];
  // Where they meet, the mask is what each covers of the pixel, added (each read with the other moved off): the
  // rasterizer's own shares, which needn't come to a whole pixel (254 down, as low as 230 across). Beside it, all of it.
  const abut = async (red, a, b, [x, y], [dx, dy]) => {
    const { keys } = await clipped(project, [red], [a, b]);
    const seam = alpha(x, y), apart = [alpha(x - dx, y - dy), alpha(x + dx, y + dy)], alone = [];
    for (const key of keys.slice(1)) {
      const record = project.shapes.get(key);
      await move(project, key, 200, 200);
      alone.push(alpha(x, y));
      project.updateShapes([[key, record]]);
      project.commitEdit();
      await settle(project);
    }
    expect(alone.every((v) => v > 0 && v < 255), `${x}, ${y}: ${alone}`).toBe(true);
    expect([seam, ...apart], `${x}, ${y}`).toEqual([Math.min(255, alone[0] + alone[1]), 255, 255]);
  };
  for (const [i, x] of [5.3, 5.6, 5.95].entries()) { // a seam down, .2, .4 and .8 of the way across a canvas pixel
    const y0 = 2 + 6 * i;
    await abut(rectShape(1, y0, 9, y0 + 5, RED), rectShape(2, y0, x, y0 + 5), rectShape(x, y0, 8, y0 + 5), [x, y0 + 2], [1, 0]);
  }
  // One placed by its transform, its edge's x worked out as 2.2 + 1.1, a hair past the other's 3.3: still apart.
  const nudged = withShape(rectShape(0.9, 20, 2.2, 25), { m: [1, 0, 0, 1, 1.1, 0] });
  await abut(rectShape(1, 20, 9, 25, RED), nudged, rectShape(3.3, 20, 8, 25), [3.3, 22], [1, 0]);
  for (const [i, y] of [24.7, 30.4].entries()) { // and across, .8 and .6 of the way down one
    const x0 = 12 + 10 * i;
    await abut(rectShape(x0, 20, x0 + 8, 36, RED), rectShape(x0, 21, x0 + 8, y), rectShape(x0, y, x0 + 8, 35), [x0 + 4, y], [0, 1]);
  }
  // Overlapping with their bottoms on one line, off whole pixels: under both, the edge is each one's, unioned as two
  // layers of it (1 − (1 − a)²), as it was; under one, its own; inside both, all of it.
  await clipped(project, [rectShape(10, 2, 38, 16, RED)], [rectShape(11, 3, 24, 12.3), rectShape(18, 3, 34, 12.3)]);
  const one = alpha(30, 12.3), both = alpha(21, 12.3);
  expect(one).toBeGreaterThan(40);
  expect(one).toBeLessThan(110);
  expect(Math.abs(both - (one + one * (255 - one) / 255))).toBeLessThanOrEqual(1);
  expect([alpha(21, 8), alpha(13, 12.3)]).toEqual([255, one]);
});

// Two clips marked in a group of the given keys: its key.
async function clippedBy(project, keys, clips) {
  const marks = clips.map((shape) => project.addShape(shape));
  const group = project.groupShapes([...keys, ...marks]);
  project.updateShapes(marks.map((key) => [key, withShape(project.shapes.get(key), { clip: true })]));
  project.commitEdit();
  await settle(project);
  return { group, marks };
}

test('a union inside a union shows only where both let it', async () => {
  const points = [[11, 6], [20, 11], [12, 20], [6, 6], [20, 20], [30, 6]];
  const outside = await bareAt(points.slice(3));
  const { project } = await drawing();
  const { group } = await clipped(project, [rectShape(0, 0, 40, 40, RED)], [rectShape(4, 4, 14, 14), rectShape(10, 10, 24, 24)]);
  await clippedBy(project, [group], [rectShape(8, 0, 40, 12), rectShape(0, 18, 16, 40)]);
  expect(points.slice(0, 3).map(([x, y]) => isRed(at(project, x, y)))).toEqual([true, true, true]);
  expect(points.slice(3).map(([x, y]) => at(project, x, y))).toEqual(outside); // in the inner union only, in both but neither's overlap, in the outer only
});

test('a shape under a union shows nothing of one drawn under another union before it', async () => {
  const [outside] = await bareAt([[21, 21]]);
  const { project } = await drawing();
  await clipped(project, [rectShape(0, 0, 40, 40, { fill: '#0000ff' })], [rectShape(0, 0, 8, 8), rectShape(8, 0, 16, 8)]);
  await clipped(project, [ellipseShape(20, 20, 36, 36, RED)], [rectShape(18, 18, 28, 38), rectShape(28, 18, 38, 38)]);
  project._shapeLayer.reset(); // both drawn, the blue first
  project._shapeLayer.sync();
  expect(isRed(at(project, 28, 28))).toBe(true);
  expect(at(project, 21, 21)).toEqual(outside); // in the ellipse's box, not in it; in the blue, not in its clips
});

test('under a union of a curve and a box, off whole pixels, every change draws as everything drawn again', async () => {
  const { project } = await drawing();
  const shape = ellipseShape(3.3, 4.7, 33.6, 31.2, { ...RED, stroke: '#00ffff', width: 1.5 });
  const { keys } = await clipped(project, [shape], [ellipseShape(6.2, 7.9, 21.7, 23.3), rectShape(17.45, 12.15, 29.35, 27.85)]);
  expect(isRed(at(project, 14, 15))).toBe(true);
  await asDrawnWhole(project);
  const nudge = async (key, x, y) => {
    project.updateShapes([[key, withShape(project.shapes.get(key), { m: [1, 0, 0, 1, x, y] })]]);
    project.commitEdit();
    await settle(project);
    await asDrawnWhole(project);
  };
  await nudge(keys[1], 1.37, -0.61); // one clip
  await nudge(keys[2], -2.13, 1.29); // the other
  await nudge(keys[0], 0.71, 0.43); // the shape under them
});

test('moving only the clip draws again, and the canvas equals everything drawn again', async () => {
  const { project } = await drawing();
  const { keys } = await clipped(project, [rectShape(0, 0, 40, 40, RED)], [rectShape(5, 5, 15, 15)]);
  const clip = keys[1];
  expect(isRed(at(project, 8, 8))).toBe(true);
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { m: [1, 0, 0, 1, 12, 9] })]]);
  project.commitEdit();
  await settle(project);
  expect(isRed(at(project, 8, 8))).toBe(false);
  expect(isRed(at(project, 20, 16))).toBe(true);
  const moved = bytes(project);
  project._shapeLayer.reset(); // everything drawn again from the shapes alone
  project._shapeLayer.sync();
  expect(bytes(project)).toEqual(moved);
});

test('in a 9px font, a clip cuts where the outline shows, with an inside stroke and a gradient fill', async () => {
  const { project } = await drawing({ font: font8 });
  project.setDrawingFontWidth(9);
  await settle(project);
  expect(project.pixelAspect).not.toBe(1);
  const fill = { type: 'linear', stops: [[0, '#ff0000'], [1, '#ffff00']], m: [40, 0, 0, 40, 0, 0] };
  await clipped(project, [rectShape(6, 6, 30, 30, { fill, stroke: '#00ffff', width: 4, align: 'inside' })], [rectShape(8, 8, 25, 25)]);
  const layer = project._shapeLayer, k = layer.scale;
  const { data, width } = ctx2d(layer.canvas).getImageData(0, 0, layer.canvas.width, layer.canvas.height);
  // Nothing of the shape's outline (its fill's red end) shows past the clip's box.
  const painted = (x, y) => data[(y * width + x) * 4] === 255 && data[(y * width + x) * 4 + 2] === 0;
  const cyan = (x, y) => data[(y * width + x) * 4] === 0 && data[(y * width + x) * 4 + 1] === 255 && data[(y * width + x) * 4 + 2] === 255;
  const x0 = Math.floor(8 * k), x1 = Math.ceil(25 * k), y0 = Math.floor(8 * k), y1 = Math.ceil(25 * k);
  for (const [x, y] of [[x0 - 4, y0 + 20], [x1 + 4, y0 + 20], [x0 + 20, y0 - 4], [x0 + 20, y1 + 4]]) expect([painted(x, y), cyan(x, y)], `${x},${y}`).toEqual([false, false]);
  expect(painted(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2))).toBe(true);
  expect(cyan(Math.floor(x0 + k), Math.floor((y0 + y1) / 2))).toBe(true); // the inside stroke along the clip's left edge, cut by it
});

test('By shape converts the cells outside a clip as they are without the group', async () => {
  const { project } = await drawing({ cols: 30, rows: 30 });
  Object.assign(project, { renderStyle: 'colorAscii', charChoiceAscii: 'shape' });
  await settle(project);
  const before = cellsKey(project);
  await clipped(project, [rectShape(0, 0, 30, 30, RED)], [rectShape(8, 8, 18, 18)]);
  const after = cellsKey(project);
  const cols = project.cols;
  let outside = 0;
  for (let row = 0; row < project.rows; row++) for (let col = 0; col < cols; col++) {
    if (col >= 7 && col <= 19 && row >= 3 && row <= 10) continue; // the clip's cells and one around them
    if (col === 0 && row === 0) continue; // the corner's marker
    expect(after[row * cols + col], `${col},${row}`).toBe(before[row * cols + col]);
    outside++;
  }
  expect(outside).toBeGreaterThan(300);
  expect(after).not.toEqual(before);
});

test('Merge down of a shape in the group, Bake and Flatten press a clipped group in with the cells unchanged, under one clip or a union', async () => {
  // Merge down leaves the corner's marker a shape: it's only under a part of the red that the clip hides.
  const one = [rectShape(6, 6, 20, 16)], union = [rectShape(6, 6, 14.3, 16), rectShape(14.3, 6, 20, 16), ellipseShape(9.6, 3.2, 17.7, 9.1)];
  for (const clips of [one, union]) {
    for (const [press, left] of [[(p, keys) => p.mergeShapes([keys[0]]), 1], [(p) => p.bake(), 0], [(p) => p.flattenDrawing({ layer: 'edit' }), 0]]) {
      const { project } = await drawing({ cols: 30, rows: 30 });
      const [outside] = await bareAt([[25, 25]]);
      const { keys } = await clipped(project, [rectShape(0, 0, 30, 30, RED)], clips);
      expect(isRed(at(project, 10, 10))).toBe(true);
      expect(at(project, 25, 25)).toEqual(outside);
      const cells = cellsKey(project);
      await press(project, keys);
      await settle(project);
      expect(project.shapes.size, `${clips.length} clips`).toBe(left);
      expect(cellsKey(project), `${clips.length} clips`).toEqual(cells);
    }
  }
});

test('a frame built for playing equals the still, with the clip moved on the second frame', async () => {
  const { project } = await drawing({ cols: 30, rows: 30 });
  const { keys } = await clipped(project, [rectShape(0, 0, 30, 30, RED)], [rectShape(6, 6, 20, 16)]);
  project.addFrame('duplicate'); // the clip is marked on both
  project.updateShapes([[keys[1], withShape(project.shapes.get(keys[1]), { m: [1, 0, 0, 1, 10, 10] })]]);
  project.commitEdit();
  await settle(project);
  const seen = [];
  for (const [i, inside, outside] of [[0, [10, 10], [25, 20]], [1, [25, 20], [10, 10]]]) {
    project.showFrame(i);
    await settle(project);
    expect(isRed(at(project, ...inside)), `frame ${i} inside`).toBe(true);
    expect(isRed(at(project, ...outside)), `frame ${i} outside`).toBe(false);
    seen.push(cellsKey(project));
    const built = (await project.builtFrame(i)).cells.map(({ char, fg, bg }) => `${char}${fg.hex}${bg.hex}`);
    expect(built).toEqual(cellsKey(project));
  }
  expect(seen[0]).not.toEqual(seen[1]);
});

// R18 (docs/model.md): an art layer under a clip shows by whole cells, by each cell's middle.

const BLUE = '#0000ff', YELLOW = '#ffff00';
// An art layer of these rows of letters, blue over yellow, with its first cell at grid pixel (x, y).
const letters = (x, y, ...rows) => makeArt({
  z: 0, m: [1, 0, 0, 1, x, y], art: { cols: rows[0].length, rows: rows.length, cells: [...rows.join('')].map((char, i) => [i, char, BLUE, YELLOW]) },
});
const box = (x0, y0, x1, y1) => rectShape(x0, y0, x1, y1);
// The art's cells as the shape layer gives them, a string a row, '.' where it gives none.
const given = (project, col, row, w, h) => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => project._shapeLayer.charAt(col + c, row + r) || '.').join(''));
const shownAt = (project, col, row) => project.cells[cellIndex(col, row, project.cols)];
const placed = (project, key) => placedShapes(project).get(key);
const pixel = (project, px, py) => [...ctx2d(project._shapeLayer.canvas).getImageData(px, py, 1, 1).data];
const move = async (project, key, x, y = 0) => {
  project.updateShapes([[key, withShape(project.shapes.get(key), { m: [1, 0, 0, 1, x, y] })]]);
  project.commitEdit();
  await settle(project);
};
// What's shown equals everything drawn again: the shape layers' pixels and characters, and the cells.
async function asDrawnWhole(project) {
  const layers = () => [project._shapeLayer, ...project.renderer.upper.map((u) => u.layer)].filter((layer) => layer?.drawsShapes);
  const read = () => ({
    cells: cellsKey(project), wide: project.cells.map((cell) => cell.wide ?? ''),
    layers: layers().map((layer) => ({
      bytes: [...ctx2d(layer.canvas).getImageData(0, 0, layer.canvas.width, layer.canvas.height).data],
      chars: Array.from({ length: project.cols * project.rows / 2 }, (_, i) => layer.charAt(i % project.cols, Math.floor(i / project.cols))),
    })),
  });
  const now = read();
  for (const layer of layers()) layer.reset();
  project.render();
  await settle(project);
  expect(read()).toEqual(now);
}

test('R18: a cell shows when its middle is inside the clip, whole, past the clip\'s edge too', async () => {
  const bare = (await drawing()).project, outside = pixel(bare, 2 * bare._shapeLayer.scale, 4 * bare._shapeLayer.scale);
  for (const [edge, rows] of [[2.4, ['AB..', 'EF..']], [2.6, ['ABC.', 'EFG.']]]) {
    const { project } = await drawing();
    const { keys } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, edge, 40)]);
    expect(given(project, 0, 2, 4, 2), `${edge}`).toEqual(rows);
    expect([...project._shapeLayer.artCells()].sort()).toEqual([2, 3].flatMap((row) => [...Array(rows[0].indexOf('.')).keys()].map((col) => `${col},${row}`)).sort());
    expect(project._shapeLayer.charAt(3, 2)).toBeUndefined();
    expect(shownBounds(placed(project, keys[0]))).toEqual({ x: 0, y: 4, w: rows[0].indexOf('.'), h: 4 });
    const k = project._shapeLayer.scale;
    expect(k).toBeGreaterThan(2);
    if (edge === 2.4) expect(pixel(project, 2 * k, 4 * k)).toEqual(outside); // column 2's left part is inside the clip, and not painted
    else expect([pixel(project, 3 * k - 1, 4 * k), pixel(project, 3 * k - 1, 5 * k)]).toEqual([[0, 0, 255, 255], [255, 255, 0, 255]]);
  }
});

test('R18: a middle on any edge or corner of the clip is inside, and an art layer with no middle inside has no box', async () => {
  for (const rule of ['nonzero', 'evenodd']) {
    // Middles at x .5, 1.5, 2.5 and y 5, 7, 9: each on an edge or a corner of this two by four rectangle, or inside it.
    const { project } = await drawing();
    await clipped(project, [letters(0, 4, 'ABCD', 'EFGH', 'IJKL', 'MNOP')], [rectShape(0.5, 5, 2.5, 9, { rule })]);
    expect(given(project, 0, 2, 4, 4), rule).toEqual(['ABC.', 'EFG.', 'IJK.', '....']);
  }
  const { project } = await drawing();
  const { keys } = await clipped(project, [letters(0, 4, 'AB', 'CD')], [box(0, 0, 2, 5)]);
  expect(given(project, 0, 2, 2, 2)).toEqual(['AB', '..']);
  await move(project, keys[1], 20);
  expect(given(project, 0, 2, 2, 2)).toEqual(['..', '..']);
  expect([...project._shapeLayer.artCells()]).toEqual([]);
  expect(keptCells(placed(project, keys[0]))).toEqual([]);
  expect(shownBounds(placed(project, keys[0]))).toMatchObject({ w: 0, h: 0 });
  await asDrawnWhole(project);
});

test('R18: an evenodd clip\'s hole and nested clips drop the cells whose middles are outside', async () => {
  const { project } = await drawing();
  const hole = box(12.4, 10, 14.6, 12).points; // round the middles of the first row's third to fifth cells
  const ring = makeShape({ ...rectShape(10, 8, 18, 16, { rule: 'evenodd' }), more: [[true, hole]] });
  const { group } = await clipped(project, [letters(10, 10, 'ABCDEFGH', 'IJKLMNOP')], [ring]);
  expect(given(project, 10, 5, 8, 2)).toEqual(['AB...FGH', 'IJKLMNOP']);
  const outer = project.addShape(box(0, 0, 16.4, 40));
  expect(project.groupShapes([group, outer], { clip: true })).not.toBeNull(); // outer is on top
  project.commitEdit();
  await settle(project);
  expect(given(project, 10, 5, 8, 2)).toEqual(['AB...F..', 'IJKLMN..']);
});

test('R18: a two-column character is kept or dropped by the middle of the two together', async () => {
  // 漢 at grid column 10: its middle at x 11, its first column's at 10.5, the second's (an entry of its own) at 11.5.
  const wide = makeArt({ z: 0, m: [1, 0, 0, 1, 10, 10], art: { cols: 2, rows: 1, cells: [[0, '漢', BLUE, YELLOW], [1, null, BLUE, YELLOW]] } });
  const inside = box(10.7, 8, 11.2, 14); // the middle alone
  const halves = [box(10, 8, 10.7, 14), box(11.3, 8, 14, 14)]; // two clips, a union: both columns' own middles, not the two's
  const bare = (await drawing()).project, k = bare._shapeLayer.scale, under = [10, 11].map((col) => pixel(bare, col * k, 10 * k));
  for (const [clips, kept] of [[[inside], true], [halves, false]]) {
    const { project } = await drawing();
    const { keys } = await clipped(project, [wide], clips);
    const leaf = placed(project, keys[0]);
    expect(keptCells(leaf).map(([i]) => i)).toEqual(kept ? [0, 1] : []);
    expect(project._shapeLayer.charAt(10, 5)).toBe(kept ? '漢' : undefined);
    expect([...project._shapeLayer.artCells()]).toEqual(kept ? ['10,5'] : []);
    expect([10, 11].map((col) => [shownAt(project, col, 5).char === '漢', shownAt(project, col, 5).wide])).toEqual(kept ? [[true, 'lead'], [true, 'trail']] : [[false, undefined], [false, undefined]]);
    expect([10, 11].map((col) => pixel(project, col * k, 10 * k))).toEqual(kept ? [[0, 0, 255, 255], [0, 0, 255, 255]] : under);
    expect(shownBounds(leaf)).toMatchObject(kept ? { x: 10, y: 10, w: 2, h: 2 } : { w: 0, h: 0 });
  }
});

// A blank drawing with text typed at (2, 1) made an art layer, under a clip from x0 to x1: Make art layer's own record.
async function typedArt(text, x0, x1) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  await settle(project);
  [...text].forEach((char, i) => project.typeAt(2 + i, 1, char, { fg: '#ff0000', bg: BLUE }));
  project.commitEdit();
  workspace.selection = { c0: 0, r0: 0, c1: 9, r1: 4 };
  const art = project.makeArtLayer();
  const clip = project.addShape(rectShape(x0, 0, x1, 10));
  const group = project.groupShapes([art, clip]);
  expect(group).not.toBeNull();
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { clip: true })]]);
  project.commitEdit();
  await settle(project);
  return { project, art, clip };
}

test('R18: a typed 日 made an art layer shows or goes as one cell twice as wide, and a moved clip leaves nothing of it', async () => {
  // At column 2 its middle is x 3 and its first column's 2.5. Make art layer holds nothing at column 3.
  const { project, art, clip } = await typedArt('日', 2.7, 3.2);
  expect(project.shapes.get(art).art).toMatchObject({ cols: 1, cells: [[0, '日', BLUE, '#ff0000']] });
  const look = () => [2, 3].map((col) => [shownAt(project, col, 1).char, shownAt(project, col, 1).wide]);
  const whole = [['日', 'lead'], ['日', 'trail']];
  expect(look()).toEqual(whole);
  expect(shownBounds(placed(project, art))).toEqual({ x: 2, y: 2, w: 2, h: 2 });
  await move(project, clip, -0.5); // 2.2 to 2.7: the first column's middle, not the two's
  expect(look().map(([char, wide]) => [char === '日', wide])).toEqual([[false, undefined], [false, undefined]]);
  await asDrawnWhole(project);
  await move(project, clip, 0);
  expect(look()).toEqual(whole);
  await asDrawnWhole(project);
});

test('R18: moving the clip draws the art again as everything drawn again would, and back over it shows every cell', async () => {
  const { project } = await drawing();
  const { keys } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, 2.4, 40)]);
  await move(project, keys[1], 1.3, 6); // 1.3 to 3.7, from y 6: the second row's middle columns
  expect(given(project, 0, 2, 4, 2)).toEqual(['....', '.FGH']);
  await asDrawnWhole(project);
  project.updateShapes([[keys[1], withShape(project.shapes.get(keys[1]), { m: [3, 0, 0, 1, 0, 0] })]]);
  project.commitEdit();
  await settle(project);
  expect(given(project, 0, 2, 4, 2)).toEqual(['ABCD', 'EFGH']);
  await asDrawnWhole(project);
  await move(project, keys[1], 0); // the clip back at 0 to 2.4, and the art moved under it instead
  await move(project, keys[0], 1, 4);
  expect(given(project, 0, 2, 4, 2)).toEqual(['.A..', '.E..']);
  await asDrawnWhole(project);
});

test('R18: Merge down, Bake and Flatten pin only the characters that show', async () => {
  for (const press of [(p, keys) => p.mergeShapes([keys[0]]), (p) => p.bake(), (p) => p.flattenDrawing({ layer: 'edit' })]) {
    const { project } = await drawing();
    const { keys } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, 2.4, 40)]);
    const cells = cellsKey(project);
    await press(project, keys);
    await settle(project);
    expect(project.shapes.has(keys[0])).toBe(false);
    expect(cellsKey(project)).toEqual(cells);
    const pinned = [...project.baseRecords.pins.values(), ...[...project.editCells.values()].map(({ char }) => char)];
    expect(pinned.filter((char) => /^[A-H]$/.test(char)).sort()).toEqual(['A', 'B', 'E', 'F']);
  }
});

test('R18: Merge down onto a cells layer writes only the characters that show', async () => {
  const { project, art } = await typedArt('ABCD', 0, 4.4); // columns 2 to 5
  await project.mergeDown(project.shapes.get(art).layer ?? 'vector');
  await settle(project);
  expect(project.shapes.size).toBe(0);
  expect([...project.editCells.values()].map(({ char }) => char).filter((char) => /^[A-D]$/.test(char))).toEqual(['A', 'B']);
  expect([2, 3, 4, 5].map((col) => /^[A-D]$/.test(shownAt(project, col, 1).char))).toEqual([true, true, false, false]);
});

test('R18: stepped into an art layer under a clip every cell shows as drawn, and stepping out clips it again', async () => {
  const { project, workspace } = await drawing();
  const { keys } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, 2.4, 40)]);
  const outside = () => { const { char, fg, bg } = shownAt(project, 3, 2); return [char, fg.hex, bg.hex]; };
  expect(outside()[0]).not.toBe('D');
  workspace.editorTab = 'output';
  expect(project.enterArt(keys[0])).toBe(true);
  await settle(project);
  expect(outside()).toEqual(['D', YELLOW, BLUE]);
  project.typeAt(3, 2, 'Z', { fg: YELLOW, bg: BLUE }); // and can be drawn on there
  project.commitEdit();
  expect(outside()[0]).toBe('Z');
  project.leaveArt();
  await settle(project);
  expect(outside()[0]).not.toBe('Z');
  expect(project.shapes.get(keys[0]).art.cells.map(([, char]) => char).join('')).toBe('ABCZEFGH');
});

// Picking, hits and bounds follow what shows.

// under (2..8) at the bottom, and over it a group clipped to 10..20 of a (4..30) and b (12..36, above a).
async function picking() {
  const app = await drawing();
  const { project, workspace } = app;
  const under = project.addShape(rectShape(2, 2, 8, 8, RED));
  const { group, keys: [a, b, clip] } = await clipped(project, [rectShape(4, 4, 30, 30, RED), rectShape(12, 12, 36, 36, RED)], [rectShape(10, 10, 20, 20, { fill: '#0000ff' })]);
  workspace.setActiveTool('vselect');
  project.selectShapes([]);
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } };
  return { project, workspace, ctx, under, group, a, b, clip };
}
function press(tool, ctx, from, to = from) {
  tool.begin(ctx, from, {});
  if (to !== from) tool.move(ctx, from, to);
  tool.end(ctx);
}
// What a click at (x, y) selects, from nothing selected.
const clickAt = ({ project, workspace, ctx }, x, y) => {
  project.selectShapes([]);
  press(vselect, ctx, { x, y });
  return [...workspace.vectorSelected];
};
const cornersOf = (project, keys) => {
  const [a, , c] = selectionBox(placedShapes(project), keys, project.shapes, project.pixelAspect).corners;
  return [a.x, a.y, c.x, c.y];
};

test('from outside, a click on a hidden part takes what is under it or nothing, and on a shown part the group', async () => {
  const app = await picking(), { under, group, project } = app;
  expect(clickAt(app, 5, 5)).toEqual([under]);
  expect(clickAt(app, 25, 25)).toEqual([]);
  expect(clickAt(app, 15, 15)).toEqual([group]);
  const a = 9 / 16; // in a 9px font too: the point's in grid pixels
  expect(shapeAt(placedShapes(project), 15, 15, 0, true, null, a)).not.toBeNull();
  expect(shapeAt(placedShapes(project), 25, 25, 0, true, null, a)).toBeNull();
});

test('stepped in, a click on a hidden part takes that shape, and on the clip\'s outline the clip', async () => {
  const app = await picking(), { project, group, b, clip } = app;
  project.stepIntoGroup(group);
  expect(clickAt(app, 25, 25)).toEqual([b]);
  expect(clickAt(app, 15, 15)).toEqual([b]); // inside the clip, which is on top but hit on its outline alone
  expect(clickAt(app, 10, 15)).toEqual([clip]);
  expect(clickAt(app, 6, 6)).not.toEqual([clip]);
});

test('stepped in two levels below a clipped group, hidden parts are still hit, and outside the inner group they are not', async () => {
  const app = await drawing(), { project, workspace } = app;
  const a = project.addShape(rectShape(4, 4, 30, 30, RED)), b = project.addShape(rectShape(12, 12, 36, 36, RED));
  const c = project.addShape(rectShape(30, 2, 38, 8, RED)), d = project.addShape(rectShape(32, 2, 34, 4, RED));
  const inner = project.groupShapes([c, d]);
  const { group: middle } = await clipped(project, [rectShape(2, 32, 8, 38, RED)], [box(0, 30, 10, 40)]);
  const clip = project.addShape(box(10, 10, 20, 20));
  const deep = project.groupShapes([a, b]), outer = project.groupShapes([deep, inner, middle, clip]);
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { clip: true })]]);
  project.commitEdit();
  await settle(project);
  workspace.setActiveTool('vselect');
  project.stepIntoGroup(outer);
  project.stepIntoGroup(deep);
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } };
  expect(clickAt({ project, workspace, ctx }, 25, 25)).toEqual([b]);
  // Out of the group you're in, on a part the clip above hides: to the top, and nothing there (by a click and a right-click).
  project.selectShapes([]);
  press(vselect, ctx, { x: 33, y: 3 });
  expect([workspace.vectorSelected, workspace.groupPath]).toEqual([[], []]);
  project.stepIntoGroup(outer);
  project.stepIntoGroup(deep);
  rightPick(ctx, { x: 33, y: 3 });
  expect([workspace.vectorSelected, workspace.groupPath]).toEqual([[], [outer, deep]]);
});

test('a box round only hidden parts takes nothing from outside, and a box on a shown part the group', async () => {
  const { ctx, workspace, project, group, under } = await picking();
  press(vselect, ctx, { x: 24, y: 24 }, { x: 38, y: 38 });
  expect(workspace.vectorSelected).toEqual([]);
  press(vselect, ctx, { x: 22, y: 9 }, { x: 9, y: 22 }); // the whole clip
  expect(workspace.vectorSelected).toEqual([group]);
  project.selectShapes([]);
  press(vselect, ctx, { x: 39, y: 11 }, { x: 19, y: 13 }); // a corner of what shows
  expect(workspace.vectorSelected).toEqual([group]);
  // The clip's outline is no box's from outside, and every shape's own box is inside this one.
  const at = (keys) => shapesTouching(new Map([...placedShapes(project)].filter(([key]) => keys.includes(key))), { x0: 0, y0: 0, x1: 40, y1: 40 });
  expect(at([...placedShapes(project).keys()].filter((key) => clipGroupOf(placedShapes(project).get(key))))).toEqual([]);
  expect(at([under])).toEqual([under]);
});

test('the right-click follows the same rules', async () => {
  const { ctx, workspace, project, under, group } = await picking();
  rightPick(ctx, { x: 5, y: 5 });
  expect(workspace.vectorSelected).toEqual([under]);
  rightPick(ctx, { x: 25, y: 25 });
  expect(workspace.vectorSelected).toEqual([under]);
  rightPick(ctx, { x: 15, y: 15 });
  expect(workspace.vectorSelected).toEqual([group]);
  expect(project.shapes.has(group)).toBe(true);
});

// A clipped group of a (4..16), b in a group of its own (20..36) and a clip over them, in a picking setup.
async function hiddenBy(clipShape, ...more) {
  const app = await drawing(), { project, workspace } = app;
  const a = project.addShape(rectShape(4, 4, 16, 16, RED)), inner = project.groupShapes([project.addShape(rectShape(20, 20, 36, 36, RED))]);
  const others = more.map((shape) => project.addShape(shape)), clip = project.addShape(clipShape);
  const group = project.groupShapes([a, inner, ...others, clip], { clip: true });
  await settle(project);
  workspace.setActiveTool('vselect');
  project.selectShapes([]);
  return { project, workspace, ctx: { project, workspace, view: 'vector', unit: { x: 8, y: 8 } }, a, group, clip };
}
const slanted = () => makeShape({ points: [[6, 6, 0, 0, 0, 0, 0], [34, 30, 0, 0, 0, 0, 0]], closed: false, stroke: '#0000ff', width: 1 }); // y = 18 at x = 20

test('a group a straight line clips shows nothing, and from outside the line is clicked, boxed and right-clicked for the group, at the level you\'re in', async () => {
  const app = await hiddenBy(slanted()), { project, workspace, ctx, group } = app;
  expect([[10, 10], [28, 28], [20, 18]].map(([x, y]) => isRed(at(project, x, y)))).toEqual([false, false, false]);
  expect(clickAt(app, 20, 18)).toEqual([group]); // on the line
  expect(clickAt(app, 10, 12)).toEqual([]); // off it, on a part it hides
  project.selectShapes([]);
  press(vselect, ctx, { x: 25, y: 2 }, { x: 30, y: 26 }); // a box over a piece of the line
  expect(workspace.vectorSelected).toEqual([group]);
  project.selectShapes([]);
  press(vselect, ctx, { x: 30, y: 2 }, { x: 38, y: 12 }); // one off it
  expect(workspace.vectorSelected).toEqual([]);
  rightPick(ctx, { x: 20, y: 18 });
  expect(workspace.vectorSelected).toEqual([group]);
  const outer = project.groupShapes([group]);
  expect(clickAt(app, 20, 18)).toEqual([outer]);
  project.stepIntoGroup(outer);
  expect(clickAt(app, 20, 18)).toEqual([group]);
});

test('a group its clip hides but for a guide is found by the guide, not the clip\'s outline', async () => {
  const app = await hiddenBy(slanted(), { ...rectShape(30, 2, 38, 6), guide: true }), { group } = app;
  expect(clickAt(app, 20, 18)).toEqual([]);
  expect(clickAt(app, 34, 2)).toEqual([group]);
});

test('a clip dragged off what it clips is found from outside by its outline, and dragged back over it, isn\'t', async () => {
  const app = await hiddenBy(rectShape(30, 30, 40, 40)), { project, group, clip } = app; // over b's corner
  expect(clickAt(app, 38, 30)).toEqual([]); // on the outline, nothing of the group there
  await move(project, clip, 0, -28); // to 30..40 by 2..12: off a and b
  expect(clickAt(app, 38, 12)).toEqual([group]);
  expect(clickAt(app, 35, 7)).toEqual([]); // inside it: nothing there
  await move(project, clip, -20, -20); // to 10..20: over a's corner
  expect(clickAt(app, 18, 20)).toEqual([]); // on the outline, off a
  expect(clickAt(app, 12, 12)).toEqual([group]);
});

test('R18: an art layer\'s cell whose middle is on a straight line clip\'s end shows, so its group isn\'t one nothing of shows', async () => {
  const app = await drawing(), { project, workspace } = app;
  const line = makeShape({ points: [[4.5, 5, 0, 0, 0, 0, 0], [30, 30, 0, 0, 0, 0, 0]], closed: false, stroke: '#0000ff', width: 1 });
  const { group, keys: [art] } = await clipped(project, [letters(4, 4, 'A')], [line]); // the cell's middle: (4.5, 5)
  expect(keptCells(placed(project, art)).map(([i]) => i)).toEqual([0]);
  workspace.setActiveTool('vselect');
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } }, host = await overlayOf();
  expect(drawn(host, 'path.outline.clipping')).toEqual([]);
  expect(clickAt({ project, workspace, ctx }, 17, 17)).toEqual([]); // on the line, off the cell
  expect(clickAt({ project, workspace, ctx }, 4.5, 5)).toEqual([group]);
});

test('a clipped group nothing of shows inside a clipped group that shows is found only stepped into the outer one', async () => {
  const app = await drawing(), { project, workspace } = app;
  const s = project.addShape(rectShape(4, 4, 10, 10, RED));
  const m = project.addShape(rectShape(12, 12, 18, 18, RED)), inner = project.addShape(box(24, 2, 34, 12)); // off m, outside the outer clip
  const group = project.groupShapes([m, inner], { clip: true });
  const outer = project.groupShapes([s, group, project.addShape(box(0, 0, 20, 20))], { clip: true });
  await settle(project);
  workspace.setActiveTool('vselect');
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } }, host = await overlayOf();
  const dotted = () => drawn(host, 'path.outline.clipping').map((el) => el.getAttribute('d'));
  expect(dotted()).toEqual([]);
  expect(clickAt({ project, workspace, ctx }, 34, 7)).toEqual([]); // on the inner clip's outline, outside the outer clip
  expect(clickAt({ project, workspace, ctx }, 6, 6)).toEqual([outer]);
  project.stepIntoGroup(outer);
  await nextTick();
  expect(dotted()).toContain(dOf(placed(project, inner)));
  expect(clickAt({ project, workspace, ctx }, 34, 7)).toEqual([group]);
});

test('the Node tool, outside: a selected group\'s clip outline is one click from its points, and with none selected a shown part is', async () => {
  for (const [selected, at, want] of [[true, { x: 20, y: 15 }, 'clip'], [true, { x: 15, y: 15 }, 'b'], [false, { x: 15, y: 15 }, 'b'], [false, { x: 10, y: 11 }, 'a'], [false, { x: 25, y: 25 }, null]]) {
    const app = await picking(), { project, workspace, ctx, group } = app;
    workspace.setActiveTool('vnode');
    if (selected) project.selectShapes([group]);
    press(vnode, ctx, at);
    expect([workspace.vectorPoints, workspace.groupPath], `${at.x},${at.y}`).toEqual([want && app[want], want ? [group] : []]);
  }
});

test('the Node tool\'s box takes no hidden points from outside', async () => {
  const { workspace, ctx } = await picking();
  workspace.setActiveTool('vnode');
  press(vnode, ctx, { x: 34, y: 34 }, { x: 38, y: 38 }); // b's corner, hidden
  expect(workspace.vectorPoints).toBeNull();
});

test('Follow a path… picks no hidden part from outside the group', async () => {
  const { project, under, group, b } = await picking();
  expect(pathAt(placedShapes(project), under, { x: 25, y: 25 }, 0.5)).toBeNull();
  expect(pathAt(placedShapes(project), under, { x: 25, y: 25 }, 0.5, 1, [group])).toBe(b);
});

test('a group\'s selection box is what shows: the clip\'s, and with a second shape the union of the two', async () => {
  const { project, under, group, clip } = await picking();
  expect(cornersOf(project, [group])).toEqual([10, 10, 20, 20]);
  expect(cornersOf(project, [group, under])).toEqual([2, 2, 20, 20]);
  project.stepIntoGroup(group);
  expect(cornersOf(project, [clip])).toEqual([10, 10, 20, 20]);
});

test('a turned group with no clip, selected with another shape, boxes round its shapes\' curves, square to the grid', async () => {
  const { project } = await drawing();
  const a = project.addShape(rectShape(0, 0, 10, 10, RED)), other = project.addShape(rectShape(20, 20, 22, 22, RED));
  const group = project.groupShapes([a]);
  project.updateShapes([[group, withShape(project.shapes.get(group), { m: rotation(Math.PI / 4, 5, 5) })]]);
  project.commitEdit();
  const reach = 5 * Math.SQRT2; // the square's half diagonal, turned upright
  cornersOf(project, [group, other]).forEach((v, i) => expect(v, `${i}`).toBeCloseTo([5 - reach, 5 - reach, 22, 22][i], 3));
});

test('an open outline as a clip closes, and a point on it is inside', async () => {
  const outside = await bareAt([[3, 14]]);
  const { project } = await drawing();
  const open = makeShape({ points: [[2, 2, 0, 0, 0, 0, 0], [20, 2, 0, 0, 0, 0, 0], [20, 20, 0, 0, 0, 0, 0]], closed: false });
  const { keys: [a] } = await clipped(project, [rectShape(0, 0, 40, 40, RED)], [open]);
  const entries = clipsOf(placed(project, a));
  expect([[16, 6], [11, 11], [10, 2], [20, 10], [6, 14]].map(([x, y]) => insideClips(x, y, entries))).toEqual([true, true, true, true, false]);
  expect(isRed(at(project, 16, 6))).toBe(true); // inside the line that closes it
  expect(at(project, 3, 14)).toEqual(outside[0]); // past that line
});

test('Forward and Back move a member past the next shape, not just the clip, and a clip can still move', async () => {
  const { project } = await drawing();
  const a = project.addShape(rectShape(4, 4, 30, 30, RED)), clip = project.addShape(box(10, 10, 20, 20)), b = project.addShape(rectShape(12, 12, 36, 36, RED));
  project.groupShapes([a, clip, b]);
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { clip: true })]]);
  project.commitEdit();
  const order = () => [a, clip, b].sort((x, y) => project.shapes.get(x).z - project.shapes.get(y).z);
  expect(order()).toEqual([a, clip, b]);
  project.restackShapes([a], 'forward');
  expect(order()).toEqual([clip, b, a]);
  project.restackShapes([a], 'back');
  expect(order()).toEqual([clip, a, b]);
  project.restackShapes([clip], 'forward');
  expect(order()).toEqual([a, clip, b]);
});

test('Forward and Back pass a group only where it shows', async () => {
  const { project, under, group } = await picking();
  const over = project.addShape(rectShape(24, 24, 28, 28, RED)); // over hidden parts only
  const z = (key) => project.shapes.get(key).z;
  project.restackShapes([over], 'back');
  expect(z(over)).toBeGreaterThan(z(group));
  project.restackShapes([under], 'forward'); // under (2..8) meets no shown part of the group
  expect(z(under)).toBeLessThan(z(group));
});

test('Forward and Back: a shape the clip hides whole passes another hidden one, measured whole, and never the clip', async () => {
  const { project } = await drawing();
  const shown = rectShape(12, 12, 16, 16, RED), a = rectShape(30, 30, 36, 36, RED), b = rectShape(32, 32, 38, 38, RED);
  const { keys: [s, ka, kb, clip] } = await clipped(project, [shown, a, b], [box(10, 10, 20, 20)]);
  const order = () => [s, ka, kb, clip].sort((x, y) => project.shapes.get(x).z - project.shapes.get(y).z);
  project.restackShapes([ka], 'forward');
  expect(order()).toEqual([s, kb, ka, clip]);
  project.restackShapes([ka], 'forward'); // the clip, over it, is passed by: a's as high as it goes
  expect(order()).toEqual([s, kb, ka, clip]);
  project.restackShapes([ka], 'back');
  expect(order()).toEqual([s, ka, kb, clip]);
  project.restackShapes([ka], 'back'); // s, shown, doesn't meet a's box
  expect(order()).toEqual([s, ka, kb, clip]);
});

test('Merge down takes no group by a hidden part of it: of a shape over one, or of a selected area', async () => {
  const { project, a, b } = await picking();
  const over = project.addShape(rectShape(24, 24, 28, 28, RED));
  expect([...project.pressedKeys([over])]).toEqual([over]);
  expect(await project.mergeDown('vector', { c0: 32, r0: 16, c1: 35, r1: 17 })).toBe(false); // b's hidden corner
  await project.mergeShapes([over]);
  expect(project.shapes.has(over)).toBe(false);
  expect([a, b].every((key) => project.shapes.has(key))).toBe(true);
});

test('a selected clip brings its group to a merge, and a clip overlaps nothing', async () => {
  const { project, group, a, b, clip } = await picking();
  expect([...project.pressedKeys([clip])].sort()).toEqual([a, b, clip].sort());
  // A clip far bigger than what it clips: the shape beneath its own box alone stays.
  const beneath = project.addShape(rectShape(24, 2, 28, 6, RED));
  project.updateShapes([[beneath, withShape(project.shapes.get(beneath), { z: -1 })], [clip, withShape(project.shapes.get(clip), { m: [4, 0, 0, 4, -40, -40] })],
    [a, withShape(project.shapes.get(a), { m: [0.2, 0, 0, 0.2, 0, 0] })], [b, withShape(project.shapes.get(b), { m: [0.2, 0, 0, 0.2, 0, 0] })]]);
  project.commitEdit();
  expect(project.pressedKeys([group]).has(beneath)).toBe(false);
});

test('a clip alone in its group is a shape again: a click on its fill selects the group', async () => {
  const app = await picking(), { project, group, a, b } = app;
  project.deleteShapes([a, b]);
  expect(clickAt(app, 15, 15)).toEqual([group]);
});

// What New from Clipboard makes of a copy of keys: its size in cells.
async function opened(project, workspace, keys) {
  project.selectShapes(keys);
  expect(copyShapes(project, workspace)).toBe(true);
  project.markSaved();
  vi.spyOn(navigator.clipboard, 'read').mockRejectedValue(new DOMException('no', 'NotAllowedError'));
  onTestFinished(() => vi.restoreAllMocks());
  expect(await newFromClipboard(project, workspace)).toBe(true);
  await settle(project);
  return [project.cols, project.rows];
}

test('New from Clipboard of a clipped group makes a canvas the size of what shows', async () => {
  const { project, workspace, group } = await picking();
  expect(await opened(project, workspace, [group])).toEqual([10, 10]);
});

test('New from Clipboard of a group its clip hides whole makes a canvas of the size it is', async () => {
  const { project, workspace } = await drawing();
  const { group } = await clipped(project, [rectShape(30, 30, 36, 36, RED)], [box(10, 10, 20, 20)]);
  expect(await opened(project, workspace, [group])).toEqual([26, 26]);
});

// A clip to 2.6 keeps columns 0 to 2 of the art (the third past its edge); to 2.4, columns 0 and 1.
test('R18: an art layer is hit and boxed by the cells it keeps, past the clip\'s edge too', async () => {
  for (const [edge, kept] of [[2.6, true], [2.4, false]]) {
    const { project, workspace } = await drawing();
    const { group, keys: [art] } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, edge, 40)]);
    const shapes = placedShapes(project), x = kept ? 2.9 : 2.2; // past the edge 2.6; inside the edge 2.4
    expect(shapeAt(shapes, x, 5, 0), `${edge}`).toBe(kept ? art : null);
    expect(shapeAt(shapes, 3.5, 5, 0)).toBeNull();
    expect(shapeAt(shapes, 3.5, 5, 0, true, null, 1, [group])).toBe(art); // stepped in, its whole box
    expect(shapesTouching(shapes, { x0: x, y0: 5, x1: x + 0.05, y1: 7 })).toEqual(kept ? [art] : []);
    expect(cornersOf(project, [group])).toEqual([0, 4, kept ? 3 : 2, 8]);
    expect(await opened(project, workspace, [group])).toEqual([kept ? 3 : 2, 4]);
  }
});

test('R18: a box over only a blank cell that shows takes the art layer, and over only one cut away takes nothing', async () => {
  const { project } = await drawing();
  const art = makeArt({ z: 0, m: [1, 0, 0, 1, 0, 4], art: { cols: 4, rows: 1, cells: [[0, 'A', BLUE, YELLOW]] } }); // columns 1 to 3 blank
  const { keys: [key] } = await clipped(project, [art], [box(0, 0, 2.6, 40)]); // keeps columns 0 to 2
  const over = (x) => shapesTouching(placedShapes(project), { x0: x, y0: 5, x1: x + 0.05, y1: 6 });
  expect([over(2.1), over(3.5)]).toEqual([[key], []]);
});

test('R18: a box over only the second column of a two-column character whose middle is on the clip\'s right edge takes it', async () => {
  const { project } = await drawing();
  const wide = makeArt({ z: 0, m: [1, 0, 0, 1, 0, 4], art: { cols: 2, rows: 1, cells: [[0, '漢', BLUE, YELLOW], [1, null, BLUE, YELLOW]] } });
  const { keys: [key] } = await clipped(project, [wide], [box(0, 0, 1, 40)]); // its middle, x 1, on the right edge
  expect(keptCells(placed(project, key)).map(([i]) => i)).toEqual([0, 1]);
  expect(shapesTouching(placedShapes(project), { x0: 1.5, y0: 5, x1: 1.9, y1: 6 })).toEqual([key]); // the second column only
});

// As an art layer under no clip has its whole box, drawn on or not.
test('R18: an art layer under a clip has the box of the cells that show, drawn on or not: the group\'s, a merge\'s and a copy\'s', async () => {
  const blank = (cells) => makeArt({ z: 0, m: [1, 0, 0, 1, 0, 4], art: { cols: 4, rows: 2, cells } }); // the second row blank
  for (const [name, cells] of [['one A', [[0, 'A', BLUE, YELLOW]]], ['nothing drawn', []]]) {
    const { project, workspace } = await drawing();
    const { group, keys: [key] } = await clipped(project, [blank(cells)], [box(0, 0, 2.6, 40)]); // keeps columns 0 to 2
    expect(shownBounds(placed(project, key)), name).toEqual({ x: 0, y: 4, w: 3, h: 4 });
    expect(cornersOf(project, [group]), name).toEqual([0, 4, 3, 8]);
    expect(shapeAt(placedShapes(project), 2.2, 7, 0), name).toBe(key); // a blank cell inside the group's box
    expect(await opened(project, workspace, [group]), name).toEqual([3, 4]);
  }
  const { project } = await drawing();
  await clipped(project, [blank([[0, 'A', BLUE, YELLOW]])], [box(0, 0, 2.6, 40)]);
  expect(await project.mergeDown('vector', { c0: 2, r0: 3, c1: 2, r1: 3 })).toBe(true); // a blank cell that shows
});

// Whether a box meets a cell of an art layer whose middle is inside its clips (R18), every cell asked: the plain loop.
function touchesByLoop(leaf, { x0, y0, x1, y1 }) {
  const { m, art: { cols, rows, cells } } = leaf, leads = new Set();
  for (const [i, char] of cells) if (char && !(i % cols && leads.has(i - 1)) && isWideChar(char)) leads.add(i);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = m[4] + col, y = m[5] + 2 * row, i = row * cols + col, second = col > 0 && leads.has(i - 1);
      if (x > x1 || x + 1 <= x0 || y > y1 || y + 2 <= y0) continue;
      if (insideClips(x + (second ? 0 : leads.has(i) ? 1 : 0.5), y + 1, clipsOf(leaf))) return true;
    }
  }
  return false;
}

test('R18: a box takes an art layer under a round clip, or a square one, as the plain loop over its cells does, asked again too', async () => {
  // Blank cells, and two-column characters (one at the end of a row, its second column past the layer's box).
  const cells = [[0, 'A', BLUE, YELLOW], [3, '漢', BLUE, YELLOW], [4, null, BLUE, YELLOW], [11, '日', BLUE, YELLOW], [17, 'B', BLUE, YELLOW],
    [26, '漢', BLUE, YELLOW], [27, null, BLUE, YELLOW], [40, 'C', BLUE, YELLOW], [58, '日', BLUE, YELLOW], [70, 'D', BLUE, YELLOW]];
  // The square's edges run through middles: the first 漢's two columns' at x 7, the tenth column's at 12.5, the first
  // row's at y 5 and the third's at 9.
  for (const clip of [ellipseShape(4.3, 5.2, 13.7, 14.6), box(7, 5, 12.5, 9)]) {
    const { project } = await drawing();
    const { keys: [key] } = await clipped(project, [makeArt({ z: 0, m: [1, 0, 0, 1, 3, 4], art: { cols: 12, rows: 6, cells } })], [clip]);
    const leaf = placed(project, key), shapes = placedShapes(project);
    let taken = 0, boxes = 0;
    for (let x0 = 0; x0 < 18; x0 += 0.7) {
      for (let y0 = 0; y0 < 18; y0 += 0.9) {
        for (const [w, h] of [[0.05, 0.05], [1.3, 2.5], [4, 0.05], [0.05, 6]]) {
          const area = { x0, y0, x1: x0 + w, y1: y0 + h }, want = touchesByLoop(leaf, area);
          for (const ask of [1, 2]) expect(shapesTouching(shapes, area).includes(key), `${JSON.stringify(area)}, asked ${ask}`).toBe(want);
          taken += want;
          boxes++;
        }
      }
    }
    expect(taken).toBeGreaterThan(boxes / 10); // both answers are asked about
    expect(taken).toBeLessThan(boxes * 0.9);
  }
});

test('R18: Merge down takes an art layer under a clip by the cells it keeps: of a shape beneath, or of a selected area', async () => {
  for (const [edge, kept] of [[2.6, true], [2.4, false]]) {
    const { project } = await drawing();
    const { keys: [art] } = await clipped(project, [letters(0, 4, 'ABCD', 'EFGH')], [box(0, 0, edge, 40)]);
    const beneath = project.addShape(rectShape(2.2, 4.2, 2.8, 5, RED)); // under the third column
    project.updateShapes([[beneath, withShape(project.shapes.get(beneath), { z: -1 })]]);
    project.commitEdit();
    await settle(project);
    expect(project.pressedKeys([art]).has(beneath), `${edge}`).toBe(kept);
    project.deleteShapes([beneath]);
    expect(await project.mergeDown('vector', { c0: 2, r0: 2, c1: 2, r1: 2 }), `${edge}`).toBe(kept); // the third column alone
    expect(project.shapes.has(art)).toBe(!kept);
  }
});

// The leaves a marquee over (x0, y0) to (x1, y1) touches, from outside every group.
const touched = (project, x0, y0, x1, y1) => shapesTouching(placedShapes(project), { x0, y0, x1, y1 }, null, project.pixelAspect);

test('a member that only abuts its clip\'s edge shows nothing: no part of the group\'s box, and no box takes it', async () => {
  for (const abutting of [rectShape(20, 10, 30, 20, RED), rectShape(12, 20, 18, 30, RED)]) {
    const { project } = await drawing();
    const { group, keys: [a] } = await clipped(project, [abutting], [box(10, 10, 20, 20)]);
    expect(cornersOf(project, [group]), 'alone: the clip\'s own box').toEqual([10, 10, 20, 20]);
    expect(touched(project, 2, 2, 38, 38)).not.toContain(a); // wholly inside the box
    expect(touched(project, 18, 18, 22, 22)).not.toContain(a); // across the shared edge
    const shown = project.addShape(rectShape(12, 12, 16, 16, RED));
    project.updateShapes([[shown, withShape(project.shapes.get(shown), { in: group })]]);
    project.commitEdit();
    expect(cornersOf(project, [group]), 'beside what shows').toEqual([12, 12, 16, 16]);
  }
});

test('Merge down presses nothing of a member that only abuts its clip\'s edge, as the screen shows nothing, on whole pixels or off them', async () => {
  // Off whole pixels the edge's canvas pixel is partly the clip's and partly the member's: a canvas clip, or a union's
  // mask, lets a sliver of the member through there (alpha 40 at x 20.3, a scale of 4) that the screen never draws.
  for (const edge of [20, 20.3]) {
    for (const clips of [[box(10, 10, edge, 20)], [box(10, 10, 15, 20), box(15, 10, edge, 20)]]) {
      const { project } = await drawing();
      await clipped(project, [rectShape(12, 12, 14, 18, RED), rectShape(edge, 10, edge + 10, 20, RED)], clips);
      const layer = project._shapeLayer, { width, height } = layer.canvas, name = `${edge}, ${clips.length} clips`;
      const { canvas, covered } = layer.pressed(project.pressedKeys([...project.shapes.keys()])); // everything, as shown
      expect([...ctx2d(canvas).getImageData(0, 0, width, height).data], name).toEqual(bytes(project));
      const reached = layer.reachedCells().filter((i) => layer.charAt(i % project.cols, Math.floor(i / project.cols)) === null);
      expect(covered.map(({ col, row }) => row * project.cols + col).sort((a, b) => a - b), name).toEqual(reached);
    }
  }
});

test('a straight line under a clip, flat itself, still has its place in the group\'s box', async () => {
  const { project } = await drawing();
  const line = makeShape({ points: [[12, 15, 0, 0, 0, 0, 0], [30, 15, 0, 0, 0, 0, 0]], closed: false, stroke: '#ff0000', width: 1 });
  const { group, keys: [key] } = await clipped(project, [line], [box(10, 10, 20, 20)]);
  expect(cornersOf(project, [group])).toEqual([12, 15, 20, 15]);
  expect(touched(project, 2, 2, 38, 38)).toContain(key);
});

test('a box round a shape the hole or the corner of its clip hides takes nothing', async () => {
  const ring = makeShape({ ...rectShape(5, 5, 35, 35, { rule: 'evenodd' }), more: [[true, box(12, 12, 28, 28).points]] });
  for (const [name, clip, hidden, shown] of [
    ['in a ring\'s hole', ring, [16, 16, 24, 24], [6, 6, 10, 10]],
    ['in a round clip\'s corner', ellipseShape(10, 10, 30, 30), [10, 10, 12, 12], [18, 18, 22, 22]],
  ]) {
    const { project, workspace } = await drawing();
    const { group, keys: [a, b] } = await clipped(project, [rectShape(...hidden, RED), rectShape(...shown, RED)], [clip]);
    const [x0, y0, x1, y1] = hidden;
    expect(touched(project, x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5), name).not.toContain(a);
    const [s0, t0, s1, t1] = shown;
    expect(touched(project, s0 - 0.5, t0 - 0.5, s1 + 0.5, t1 + 0.5), name).toContain(b);
    workspace.setActiveTool('vselect');
    project.deleteShapes([b]);
    project.selectShapes([]);
    press(vselect, { project, workspace, view: 'vector', unit: { x: 8, y: 8 } }, { x: x0 - 0.9, y: y0 - 0.9 }, { x: x1 + 0.5, y: y1 + 0.5 });
    expect(workspace.vectorSelected, name).not.toContain(group);
  }
});

test('a clip doesn\'t limit a guide: it\'s hit, boxed and followed where its outline shows', async () => {
  const { project, workspace } = await drawing();
  const guide = makeShape({ points: [[4, 30, 0, 0, 0, 0, 0], [36, 30, 0, 0, 0, 0, 0]], closed: false, guide: true });
  const { group, keys: [, key] } = await clipped(project, [rectShape(0, 0, 40, 24, RED), guide], [box(10, 10, 20, 20)]);
  expect(project.shapes.get(key).guide).toBe(true);
  expect(shapeAt(placedShapes(project), 32, 30, 0.5)).toBe(key);
  expect(pathAt(placedShapes(project), 'v:none', { x: 32, y: 30 }, 0.5)).toBe(key);
  expect(touched(project, 30, 28, 34, 32)).toEqual([key]);
  workspace.setActiveTool('vselect');
  expect(clickAt({ project, workspace, ctx: { project, workspace, view: 'vector', unit: { x: 8, y: 8 } } }, 32, 30)).toEqual([group]);
});

test('a guide under a clip is measured whole: in the group\'s box, beside another shape, and in a copy\'s canvas', async () => {
  const { project, workspace } = await drawing();
  const guide = makeShape({ points: [[4, 30, 0, 0, 0, 0, 0], [36, 30, 0, 0, 0, 0, 0]], closed: false, guide: true });
  const { group } = await clipped(project, [rectShape(0, 0, 40, 24, RED), guide], [box(10, 10, 20, 20)]);
  const beside = project.addShape(rectShape(36, 36, 38, 38, RED));
  expect(cornersOf(project, [group])).toEqual([4, 10, 36, 30]); // what the clip shows of the red, and the guide's line
  expect(cornersOf(project, [group, beside])).toEqual([4, 10, 38, 38]);
  expect(await opened(project, workspace, [group])).toEqual([32, 20]);
});

test('Merge down of an area over a guide outside its group\'s clip presses its follower, as with no clip', async () => {
  for (const clip of [false, true]) {
    const { project } = await drawing();
    const guide = makeShape({ points: [[4, 31, 0, 0, 0, 0, 0], [36, 31, 0, 0, 0, 0, 0]], closed: false, guide: true });
    const shapes = [rectShape(0, 0, 40, 24, RED), guide];
    let g;
    if (clip) [, g] = (await clipped(project, shapes, [box(10, 10, 20, 20)])).keys;
    else project.groupShapes([project.addShape(shapes[0]), g = project.addShape(shapes[1])]);
    const f = project.addShape(rectShape(4, 33, 8, 37, RED));
    expect(project.followPath(f, g)).toBe(true); // it shows at (6, 31), away from the area
    await settle(project);
    expect(await project.mergeDown('vector', { c0: 30, r0: 15, c1: 31, r1: 15 }), `clip ${clip}`).toBe(true); // the guide's line alone
    expect(project.shapes.has(f), `clip ${clip}`).toBe(false);
    expect(project.shapes.has(g), `clip ${clip}`).toBe(true);
  }
});

test('a group whose clip hides all but a guide boxes as the guide, and its copy\'s canvas is the guide\'s', async () => {
  const { project, workspace } = await drawing();
  const guide = makeShape({ points: [[4, 30, 0, 0, 0, 0, 0], [36, 30, 0, 0, 0, 0, 0]], closed: false, guide: true });
  const { group } = await clipped(project, [rectShape(30, 0, 40, 8, RED), guide], [box(10, 10, 20, 20)]);
  expect(cornersOf(project, [group])).toEqual([4, 30, 36, 30]);
  expect(await opened(project, workspace, [group])).toEqual([32, 2]);
});

// Make clip, Release clip, and every writer.

const CLIP_STAYS = 'A clip stays with its group: release it first.';
const onEveryFrame = (project, key) => project.frames.map((_, i) => project.resolvedOf(i).get(key)?.cell);
const marks = (records) => records.map((record) => [record.clip, record.in]);

// A red square and a smaller one over it, made a clip by Make clip, and the group stepped into.
async function steppedIn() {
  const app = await drawing(), { project, workspace } = app;
  const red = project.addShape(rectShape(4, 4, 30, 30, RED)), clip = project.addShape(rectShape(10, 10, 20, 20, { fill: '#608040' }));
  const group = project.groupShapes([red, clip], { clip: true });
  await settle(project);
  workspace.editorTab = 'vector';
  workspace.setActiveTool('vselect');
  project.stepIntoGroup(group);
  project.selectShapes([]);
  return { project, workspace, red, clip, group, ctx: { project, workspace, view: 'vector', unit: { x: 8, y: 8 } } };
}
// That the clip's own record was changed by what was done, and is still the group's clip.
function stillTheClip({ project, clip, group }, before) {
  expect(project.shapes.get(clip)).not.toBe(before);
  expect(project.shapes.get(clip)).toMatchObject({ clip: true, in: group });
}

async function mounted(component, props) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(component, props) }).use(getActivePinia()).use(i18n);
  app.mount(host);
  onTestFinished(() => { app.unmount(); host.remove(); });
  await nextTick();
  return host;
}

test('Make clip groups the shapes and marks the top one, in one step, named Clip n apart from Group n', async () => {
  const { project, workspace } = await drawing();
  const [a, b, c, d, e, f] = [0, 1, 2, 3, 4, 5].map((i) => project.addShape(box(4 * i, 4, 4 * i + 3, 8)));
  const before = project.shapes, version = project.history.version;
  const g = project.groupShapes([b, a], { clip: true }); // b is on top, whatever order they're given in
  expect(project.history.version).toBe(version + 1);
  expect(project.shapes.get(g).name).toBe('Clip 1');
  expect(project.shapes.get(b)).toMatchObject({ clip: true, in: g });
  expect(project.shapes.get(a).in).toBe(g);
  expect('clip' in project.shapes.get(a)).toBe(false);
  expect(workspace.vectorSelected).toEqual([g]);
  project.undo();
  expect(project.shapes).toEqual(before);
  project.redo();
  const named = (key) => project.shapes.get(key).name;
  const second = project.groupShapes([c, d], { clip: true });
  expect(named(second)).toBe('Clip 2');
  const plain = project.groupShapes([e, f]);
  expect(named(plain)).toBe('Group 1');
});

test('in an animation the shape on top on the frame showing is marked on every frame, and Release clip clears every frame', async () => {
  const { project, workspace } = await drawing();
  const a = project.addShape(box(4, 4, 30, 30)), b = project.addShape(box(10, 10, 20, 20));
  project.addFrame('duplicate');
  project.restackShapes([a], 'toFront'); // a is on top on the second frame, b on the first
  expect(project.frame).toBe(1);
  const g = project.groupShapes([a, b], { clip: true });
  expect(marks(onEveryFrame(project, a))).toEqual([[true, g], [true, g]]);
  expect(marks(onEveryFrame(project, b))).toEqual([[undefined, g], [undefined, g]]);
  project.showFrame(0);
  project.selectShapes([g]);
  const version = project.history.version;
  expect(project.releaseClip([g])).toBe(true);
  expect(project.history.version).toBe(version + 1);
  expect(marks(onEveryFrame(project, a))).toEqual([[undefined, g], [undefined, g]]);
  expect(workspace.vectorSelected).toEqual([g]);
  expect(project.releaseClip([g])).toBe(false);
  project.undo();
  expect(marks(onEveryFrame(project, a))).toEqual([[true, g], [true, g]]);
});

test('Release clip makes a still\'s clips ordinary shapes, in one step', async () => {
  const { project, clip, group } = await steppedIn();
  const version = project.history.version;
  expect(project.releaseClip([group])).toBe(true);
  expect(project.history.version).toBe(version + 1);
  expect('clip' in project.shapes.get(clip)).toBe(false);
  expect(project.shapes.get(clip).in).toBe(group);
});

test('Release clip gives a clip with no paint the next shape\'s style', async () => {
  const { project, workspace } = await drawing();
  workspace.vectorStyle = { ...workspace.vectorStyle, fill: '#123456', stroke: '#abcdef', width: 3 };
  // An imported clip has no paint of its own: released as it was, it would be an ordinary shape no one could see.
  const text = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><clipPath id="c"><rect width="10" height="20"/></clipPath><rect width="20" height="20" fill="#ff0000" clip-path="url(#c)"/></svg>';
  project.addSvg(text, 'Cut.svg');
  const [group] = workspace.vectorSelected, clip = [...project.shapes].find(([, record]) => record.clip)[0];
  expect(project.shapes.get(clip)).toMatchObject({ fill: null, stroke: null, in: group });
  const version = project.history.version;
  expect(project.releaseClip([group])).toBe(true);
  expect(project.history.version).toBe(version + 1);
  expect(project.shapes.get(clip)).toMatchObject({ fill: '#123456', stroke: '#abcdef', width: 3, in: group });
  expect('clip' in project.shapes.get(clip)).toBe(false);
  project.undo();
  expect(project.shapes.get(clip)).toMatchObject({ clip: true, fill: null, stroke: null });
  // One with paint keeps its own.
  const painted = await steppedIn();
  painted.project.releaseClip([painted.group]);
  expect(painted.project.shapes.get(painted.clip)).toMatchObject({ fill: '#608040', stroke: null });
});

test('a clip with no paint made an ordinary shape by Ungroup, or by a copy without its group, gets the next shape\'s style', async () => {
  const { project, workspace } = await drawing();
  workspace.vectorStyle = { ...workspace.vectorStyle, fill: '#123456', stroke: '#abcdef', width: 3 };
  const text = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><clipPath id="c"><rect width="10" height="20"/></clipPath><rect width="20" height="20" fill="#ff0000" clip-path="url(#c)"/></svg>';
  const styled = { fill: '#123456', stroke: '#abcdef', width: 3 };
  project.addSvg(text, 'Cut.svg');
  let [group] = workspace.vectorSelected, clip = [...project.shapes].find(([, record]) => record.clip)[0];
  project.ungroupShapes([group]);
  expect(project.shapes.get(clip)).toMatchObject(styled);
  expect('clip' in project.shapes.get(clip)).toBe(false);
  project.undo();
  expect(project.shapes.get(clip)).toMatchObject({ clip: true, fill: null, stroke: null });
  // Pasted alone, at the top, and duplicated alone into the group it's in.
  pasteShapes(project, workspace, [project.shapes.get(clip)], [clip]);
  const [pasted] = workspace.vectorSelected;
  expect(project.shapes.get(pasted)).toMatchObject(styled);
  expect('clip' in project.shapes.get(pasted)).toBe(false);
  [group] = [...project.shapes].filter(([, record]) => record.group).map(([key]) => key);
  project.stepIntoGroup(group);
  workspace.vectorSelected = [clip];
  duplicateShapes(project, workspace);
  const [copy] = workspace.vectorSelected;
  expect(project.shapes.get(copy)).toMatchObject({ ...styled, in: group });
  expect('clip' in project.shapes.get(copy)).toBe(false);
  // A painted clip keeps its own.
  const painted = await steppedIn();
  painted.project.ungroupShapes([painted.group]);
  expect(painted.project.shapes.get(painted.clip)).toMatchObject({ fill: '#608040', stroke: null });
});

test('a file\'s clip marks draw: a top-level one as an ordinary shape, a group\'s two clips as the union of them', async () => {
  const { project } = await drawing();
  const BLUE = { fill: '#0000ff' };
  const [member, one, two] = [rectShape(2, 2, 30, 30, RED), rectShape(4, 4, 10, 10, BLUE), rectShape(20, 20, 26, 26, BLUE)].map((shape) => project.addShape(shape));
  const group = project.groupShapes([member, one, two]);
  const lone = project.addShape(rectShape(32, 4, 38, 10, RED));
  const parts = await project.projectParts();
  const marked = new Map(parts.shapes); // what a stranger's file says: the marks are the file's own
  for (const key of [one, two, lone]) marked.set(key, { ...marked.get(key), clip: true });
  const file = new File([await writeProject({ imageBuffer: project.imageBuffer, ...parts, shapes: marked })], 'clips.phosphor');
  const { project: other } = await createTestApp();
  await other.openParts(await readProject(file), { filename: 'clips' });
  await settle(other);
  expect(other.shapes.get(lone)).toMatchObject({ clip: true });
  expect(other.shapes.get(two)).toMatchObject({ clip: true, in: group });
  expect([at(other, 35, 7), at(other, 33, 5)].every(isRed)).toBe(true); // the top-level mark is no clip
  expect([at(other, 6, 6), at(other, 22, 22)].every(isRed)).toBe(true); // inside either clip
  expect([at(other, 15, 15), at(other, 28, 28), at(other, 3, 3)].some(isRed)).toBe(false); // inside the member, outside both
  expect(at(other, 6, 6)).toEqual([255, 0, 0, 255]); // and the clips draw nothing of their own
});

test('Release clip is offered on a frame whose own clip was deleted, for the clips the other frames still hold', async () => {
  const { project } = await drawing();
  const [p, q, top] = [0, 1, 2].map((i) => project.addShape(box(4 * i, 4, 4 * i + 3, 8)));
  const g = project.groupShapes([p, q, top], { clip: true });
  project.addFrame('duplicate');
  project.stepIntoGroup(g);
  project.deleteShapes([top]); // the clip, on this frame only
  expect(project.shapes.get(g)).toBeDefined();
  expect(clipGroupsAt(project, [p], [g])).toEqual([g]);
  expect(releaseClipOff(project, [p], [g])).toBeNull();
  expect(project.releaseClip(clipGroupsAt(project, [p], [g]))).toBe(true);
  project.showFrame(0);
  expect(clipGroupsAt(project, [g])).toEqual([]);
});

test('the off reasons: Make clip and Release clip, and the store refuses what Make clip\'s button does', async () => {
  const { project } = await drawing();
  const [low, p, q, high] = [0, 1, 2, 3].map((i) => project.addShape(box(4 * i, 4, 4 * i + 3, 8)));
  const g = project.groupShapes([low, p, q, high], { clip: true }); // high is on top
  project.stepIntoGroup(g);
  expect([makeClipOff(project, [p, q]), releaseClipOff(project, [p, q], [g])]).toEqual([null, null]);
  expect([groupOff(project, [p, q]), releaseClipOff(project, [p, q], [])]).toEqual([null, 'shortcuts.reasons.noClip']);
  expect(clipGroupsAt(project, [p, q], [g])).toEqual([g]);
  expect([clipGroupsAt(project, [g]), clipGroupsAt(project, [high, g])]).toEqual([[g], [g]]);
  expect(clipGroupsAt(project, [p])).toEqual([]);
  expect([makeClipOff(project, []), makeClipOff(project, [p])]).toEqual(['vector.clipNothing', 'vector.clipNothing']);
  expect(makeClipOff(project, [p, high])).toBe('vector.groupClip');
  project.stepOutOfGroup();
  const top = project.addShape(box(30, 30, 34, 34));
  expect(makeClipOff(project, [p, top])).toBe('vector.groupApart');
  const under = project.addShape(box(30, 4, 34, 8));
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 30, 20], art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  const guide = project.addShape(makeShape({ points: [[4, 30, 0, 0, 0, 0, 0], [36, 30, 0, 0, 0, 0, 0]], closed: false, guide: true }));
  const inner = project.groupShapes([project.addShape(box(30, 30, 34, 34))]);
  for (const above of [art, guide, inner]) expect(makeClipOff(project, [under, above])).toBe('vector.clipTop');
  const over = project.addShape(box(30, 30, 34, 34));
  expect(makeClipOff(project, [guide, over])).toBe('vector.clipNothing'); // nothing but a guide to clip
  expect(makeClipOff(project, [under, guide, over])).toBeNull();
  const before = project.shapes;
  for (const [keys, words] of [
    [[under], 'Select the shapes to clip, with the clip shape on top.'],
    [[], 'Select the shapes to clip, with the clip shape on top.'],
    [[guide, over], 'Select the shapes to clip, with the clip shape on top.'],
    [[under, inner], "The shape on top makes the clip, so it can't be a group, an art layer, or a guide."],
  ]) {
    toastMessage.value = null;
    expect(project.groupShapes(keys, { clip: true })).toBeNull();
    expect(toastMessage.value).toBe(words);
  }
  expect(project.shapes).toBe(before);
});

// A file can hold a mark on a shape in no group, where it's ignored.
for (const animated of [false, true]) {
  test(`writer: neither Group nor Make clip wakes a stray mark${animated ? ', on any frame' : ''}`, async () => {
    const { project } = await drawing();
    const add = (x, clip) => project.addShape(withShape(box(x, 4, x + 3, 8), { clip }));
    const keys = [add(0, true), add(4, true), add(8), add(12, true), add(16)], [a, b, c, d, e] = keys;
    if (animated) {
      project.addFrame('duplicate'); // each frame with records of its own
      project.updateShapes(keys.map((key) => [key, withShape(project.shapes.get(key), { m: [1, 0, 0, 1, 0, 10] })]));
    }
    const records = (key) => (animated ? onEveryFrame(project, key) : [project.shapes.get(key)]);
    expect(records(a).map((record) => record.clip)).toEqual(animated ? [true, true] : [true]);
    const plain = project.groupShapes([a, b]);
    for (const key of [a, b]) expect(marks(records(key))).toEqual(records(key).map(() => [undefined, plain]));
    const clipped = project.groupShapes([c, d, e], { clip: true }); // e is on top
    for (const key of [c, d]) expect(marks(records(key))).toEqual(records(key).map(() => [undefined, clipped]));
    expect(marks(records(e))).toEqual(records(e).map(() => [true, clipped]));
  });
}

test('writer: Group and Make clip refuse a clip', async () => {
  const { project, red, clip } = await steppedIn();
  const before = project.shapes;
  expect(groupOff(project, [clip])).toBe('vector.groupClip');
  expect(groupOff(project, [red, clip])).toBe('vector.groupClip');
  for (const [keys, options] of [[[clip], {}], [[red, clip], {}], [[red, clip], { clip: true }]]) {
    toastMessage.value = null;
    expect(project.groupShapes(keys, options)).toBeNull();
    expect(toastMessage.value).toBe(CLIP_STAYS);
  }
  expect(project.shapes).toBe(before);
});

test('writer: Join, Add and Subtract refuse a clip', async () => {
  await loadBooleans();
  const { project, red, clip } = await steppedIn();
  const before = project.shapes;
  for (const [op, action] of [['join', 'Join'], ['add', 'Add'], ['subtract', 'Subtract']]) {
    expect(combineOff(project, [red, clip], op)).toEqual(['vector.combineClip', { action }]);
    expect(op === 'join' ? project.joinShapes([red, clip]) : project.combineShapes([red, clip], op)).toBeNull();
  }
  expect(project.shapes).toBe(before);
});

test('writer: Separate is off for a clip', async () => {
  const app = await steppedIn(), { project, workspace, red, clip } = app;
  const two = { more: [[true, box(12, 12, 18, 18).points]] };
  project.updateShapes([clip, red].map((key) => [key, withShape(project.shapes.get(key), two)]));
  const before = project.shapes;
  expect(project.separateShape(clip)).toBeNull();
  expect(project.shapes).toBe(before);
  workspace.vectorSelected = [red];
  const host = await mounted(EditToolbar);
  const separate = () => host.querySelector('button[aria-label="Separate"]');
  expect(separate().disabled).toBe(false);
  workspace.vectorSelected = [clip];
  await nextTick();
  expect(separate().disabled).toBe(true);
});

test('writer: setGuide leaves a clip alone, and the Keys panel offers it no Guide', async () => {
  const { project, workspace, red, clip, group } = await steppedIn();
  project.setAnimate(true);
  project.addFrame('blank');
  expect(project.followPath(red, clip)).toBe(true);
  const before = onEveryFrame(project, clip), version = project.history.version;
  project.setGuide([clip], true);
  expect(project.history.version).toBe(version);
  expect(onEveryFrame(project, clip)).toEqual(before);
  expect(marks(before)).toEqual([[true, group], [true, group]]);
  workspace.vectorSelected = [clip];
  const host = await mounted(KeysPanel);
  const guide = () => host.querySelector('.rest button.guide');
  expect(guide()).toBeNull();
  project.releaseClip([group]); // an ordinary path with a follower has one
  await nextTick();
  expect(guide()).not.toBeNull();
});

test('writer: Ungroup drops clip, a level up and at the top, on every frame', async () => {
  const { project, red, clip, group } = await steppedIn();
  project.stepOutOfGroup();
  const other = project.addShape(box(32, 32, 36, 36)), outer = project.groupShapes([group, other]);
  project.addFrame('duplicate');
  project.showFrame(0);
  project.stepIntoGroup(outer);
  expect(project.ungroupShapes([group])).toEqual([red, clip]);
  expect(marks(onEveryFrame(project, clip))).toEqual([[undefined, outer], [undefined, outer]]);

  const still = await steppedIn();
  still.project.stepOutOfGroup();
  still.project.ungroupShapes([still.group]);
  expect(still.project.shapes.get(still.clip)).not.toHaveProperty('clip');
  expect(still.project.shapes.get(still.clip).in).toBeUndefined();
});

test('writer: Ungroup drops clip on a frame its group has ended on', async () => {
  const { project, clip, group } = await steppedIn();
  project.stepOutOfGroup();
  project.addFrame('wipe');
  project.addShape(box(1, 1, 2, 2));
  project.noteFrame();
  // A record on a frame without its group, which only a damaged project holds.
  project.frames[1].changes.set(clip, { ...project.frames[0].changes.get(clip) });
  project.showFrame(0);
  project.ungroupShapes([group]);
  const record = project.frames[1].changes.get(clip).cell;
  expect(record).not.toHaveProperty('clip');
  expect(record.in).toBeUndefined();
});

test('writer: a copy keeps clip only when its group is copied with it', async () => {
  const { project, workspace, clip, group } = await steppedIn();
  const copies = () => workspace.vectorSelected.map((key) => project.shapes.get(key));
  workspace.vectorSelected = [clip];
  duplicateShapes(project, workspace); // alone, into the group it's in
  expect(marks(copies())).toEqual([[undefined, group]]);
  project.undo();
  project.stepOutOfGroup();
  workspace.vectorSelected = [group];
  duplicateShapes(project, workspace);
  const [copy] = workspace.vectorSelected;
  expect(copy).not.toBe(group);
  expect([...project.shapes.values()].filter((record) => record.in === copy && record.clip)).toHaveLength(1);
  pasteShapes(project, workspace, [project.shapes.get(clip)], [clip]); // its group not among them, at the top
  expect(marks(copies())).toEqual([[undefined, undefined]]);
});

test('writer: a vector layer duplicated keeps its groups\' clips, each in its group\'s copy, and draws as the original', async () => {
  const { project, clip, group } = await steppedIn();
  project.stepOutOfGroup();
  const id = project.duplicateLayer('vector');
  const copies = new Map([...project.shapes].filter(([, record]) => record.layer === id)), copy = [...copies].find(([, record]) => record.group)[0];
  expect(copy).not.toBe(group);
  expect([...copies.values()].filter((record) => record.clip).map((record) => record.in)).toEqual([copy]);
  expect(project.shapes.get(clip).clip).toBe(true);
  await settle(project);
  expect([[15, 15], [25, 25]].map(([x, y]) => isRed(at(project, x, y)))).toEqual([true, false]);
});

test('writer: New from Clipboard of a clip alone makes an ordinary shape', async () => {
  const { project, workspace, clip } = await steppedIn();
  await opened(project, workspace, [clip]);
  const records = [...project.shapes.values()];
  expect(records).toHaveLength(1);
  expect(records[0]).not.toHaveProperty('clip');
});

test('a clip stays one through a Vector select drag', async () => {
  const app = await steppedIn(), { project, ctx, clip } = app;
  const before = project.shapes.get(clip);
  press(vselect, ctx, { x: 10, y: 14 }, { x: 13, y: 14 });
  stillTheClip(app, before);
});

test('a clip stays one through a Node point move', async () => {
  const app = await steppedIn(), { project, workspace, ctx, clip } = app;
  workspace.setActiveTool('vnode');
  press(vnode, ctx, { x: 10, y: 14 }); // its points
  const before = project.shapes.get(clip);
  press(vnode, ctx, { x: 10, y: 10 }, { x: 8, y: 8 });
  stillTheClip(app, before);
});

test('a clip stays one through a Shape tool handle drag', async () => {
  const app = await steppedIn(), { project, workspace, ctx, clip } = app;
  workspace.setActiveTool('vshape');
  project.selectShapes([clip]);
  const before = project.shapes.get(clip), size = project.shapes.size;
  press(vshape, ctx, { x: 20, y: 20 }, { x: 25, y: 25 });
  expect(project.shapes.size).toBe(size);
  stillTheClip(app, before);
});

test('a clip stays one through a fill change', async () => {
  const app = await steppedIn(), { project, clip } = app;
  project.selectShapes([clip]);
  const before = project.shapes.get(clip);
  useVectorStyle().set('fill', '#123456');
  stillTheClip(app, before);
});

test('a clip stays one through Bake in an animation, on every frame', async () => {
  const { project, clip, group } = await steppedIn();
  project.addFrame('duplicate');
  project.showFrame(0);
  project.setSlider('contrast', 150);
  project.commitSliders();
  await project.bake();
  await settle(project);
  const records = onEveryFrame(project, clip);
  expect(records.map((record) => record.fill)).not.toContain('#608040');
  expect(marks(records)).toEqual([[true, group], [true, group]]);
});

test('a clip stays one through Merge down onto another vector layer', async () => {
  const { project, workspace } = await drawing();
  const upper = project.addLayer('vector', 'vector');
  workspace.pickLayer(upper);
  const red = project.addShape(box(4, 4, 30, 30)), clip = project.addShape(box(10, 10, 20, 20));
  const group = project.groupShapes([red, clip], { clip: true });
  expect(project.shapes.get(clip).layer).toBe(upper);
  expect(project.mergeDown(upper)).toBe(true);
  expect(project.shapes.get(clip).layer).toBeUndefined();
  expect(project.shapes.get(clip)).toMatchObject({ clip: true, in: group });
});

test('a clip stays one through a Transform tween', async () => {
  const { project, clip, group } = await steppedIn();
  project.addFrame('blank');
  project.addFrame('blank');
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { m: [1, 0, 0, 1, 10, 0] })]]);
  project.showFrame(0);
  project.setKeyEasing(clip, [{ part: 'transform', at: 0 }], 'linear');
  const between = project.resolvedOf(1).get(clip).cell;
  expect(between.m[4]).toBe(5);
  expect(between).toMatchObject({ clip: true, in: group });
  project.showFrame(1);
  project.updateShapes([[clip, withShape(project.shapes.get(clip), { fill: '#123456' })]]);
  expect(marks(onEveryFrame(project, clip))).toEqual([[true, group], [true, group], [true, group]]);
});

test('a style for a selected group leaves its clip\'s alone, and takes a shape whose mark is ignored', async () => {
  const { project, red, clip, group } = await steppedIn();
  project.stepOutOfGroup();
  project.selectShapes([group]);
  useVectorStyle().set('fill', '#00ff00');
  expect([project.shapes.get(red).fill, project.shapes.get(clip).fill]).toEqual(['#00ff00', '#608040']);
  project.deleteShapes([red]); // a group of nothing but its clip: an ordinary shape there
  project.selectShapes([group]);
  useVectorStyle().set('fill', '#0000ff');
  expect(project.shapes.get(clip)).toMatchObject({ fill: '#0000ff', clip: true });
});

// The button, the commands and the overlay.

test('the options row\'s button reads Make clip, Release clip with a clip selected, and is off with its reason', async () => {
  const { project, workspace } = await drawing();
  const a = project.addShape(box(4, 4, 30, 30)), b = project.addShape(box(10, 10, 20, 20));
  const art = project.addShape(letters(0, 4, 'AB'));
  workspace.editorTab = 'vector';
  workspace.setActiveTool('vselect');
  project.selectShapes([a, art]);
  const host = await mounted(VectorOptions);
  const button = (name) => host.querySelector(`button[aria-label="${name}"]`);
  const state = (name) => [button(name).disabled, button(name).title, 'offReason' in button(name).dataset];
  expect(state('Make clip')).toEqual([true, 'The shape on top makes the clip, so it can\'t be a group, an art layer, or a guide.', true]);
  expect(button('Release clip')).toBeNull();
  expect(button('Make clip').previousElementSibling.getAttribute('aria-label')).toBe('Ungroup');
  project.selectShapes([a, b]);
  await nextTick();
  expect(state('Make clip')).toEqual([false, 'Show the other selected shapes only inside the top one', false]);
  button('Make clip').click();
  await nextTick();
  const [g] = workspace.vectorSelected;
  expect(project.shapes.get(b)).toMatchObject({ clip: true, in: g });
  expect(button('Make clip')).toBeNull();
  expect(state('Release clip')).toEqual([false, 'Make the clip an ordinary shape again', false]);
  project.stepIntoGroup(g);
  project.selectShapes([b]); // the clip itself
  await nextTick();
  expect(button('Release clip')).not.toBeNull();
  project.selectShapes([a]);
  await nextTick();
  expect(button('Release clip')).toBeNull();
  project.selectShapes([b]);
  await nextTick();
  button('Release clip').click();
  await nextTick();
  expect('clip' in project.shapes.get(b)).toBe(false);
});

test('the options row\'s button is Make clip unless everything selected is a clip or a clipped group', async () => {
  const { project, workspace } = await drawing();
  const [a, b, c] = [0, 1, 2].map((i) => project.addShape(box(10 * i, 4, 10 * i + 8, 12)));
  const g = project.groupShapes([a, b], { clip: true });
  workspace.editorTab = 'vector';
  workspace.setActiveTool('vselect');
  const host = await mounted(VectorOptions);
  const button = (name) => host.querySelector(`button[aria-label="${name}"]`);
  project.selectShapes([g]);
  await nextTick();
  expect(button('Release clip')).not.toBeNull();
  project.selectShapes([g, c]);
  await nextTick();
  expect([button('Release clip'), button('Make clip') === null]).toEqual([null, false]);
});

test('the command list has Make clip and Release clip, and Release clip works stepped in with nothing selected', async () => {
  const { project, workspace } = await drawing();
  const a = project.addShape(box(4, 4, 30, 30)), b = project.addShape(box(10, 10, 20, 20));
  workspace.editorTab = 'vector';
  const ctx = () => commandContext(project, workspace);
  const listed = () => listedCommands(ctx()).filter(({ id }) => /\.(make|release)Clip$/.test(id)).map((c) => (c.title ?? c.label)());
  expect(listed()).toEqual(['Clip the selected shapes to the top one', 'Release the selected clip']);
  expect(commandById('vector.releaseClip').available(ctx())).toBe('shortcuts.reasons.noClip');
  project.selectShapes([a, b]);
  workspace.vectorPoints = a;
  runCommand('vector.makeClip', ctx());
  const [g] = workspace.vectorSelected;
  expect([project.shapes.get(b).clip, workspace.vectorPoints]).toEqual([true, null]);
  project.stepIntoGroup(g);
  expect(commandById('vector.releaseClip').available(ctx())).toBe(true);
  runCommand('vector.releaseClip', ctx());
  expect('clip' in project.shapes.get(b)).toBe(false);
});

// The overlay's own drawing (the color layer, not the halo), and what an attribute's url(#id) names.
const drawn = (host, selector) => [...host.querySelectorAll(`.vector-overlay ${selector}`)];
const named = (host, el, attribute) => host.querySelector(`[id="${el.getAttribute(attribute).match(/^url\(#(.+)\)$/)[1]}"]`);
const outlinesBy = (host) => Object.fromEntries(drawn(host, 'path.outline:not(.cut):not(.clipping)').map((el) => [el.getAttribute('d'), el]));
const dOf = (shape) => pathData(shape, 8, 8);
const overlayOf = () => mounted(VectorOverlay, { unit: { x: 8, y: 8 } });
// Whether the traces' mask lets one show at each grid pixel: the overlay's own defs over a red square, rasterized.
async function tracedAt(host, ...points) {
  const mask = named(host, drawn(host, 'path.outline.cut')[0].closest('[mask]'), 'mask');
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320">${
    new XMLSerializer().serializeToString(host.querySelector('defs'))}<rect width="320" height="320" fill="red" mask="url(#${mask.id})"/></svg>`)}`;
  await img.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 320 }), ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return points.map(([x, y]) => ctx.getImageData(x * 8, y * 8, 1, 1).data[3] > 0);
}

test('the overlay with no clips has no clip path, mask or new class', async () => {
  const { project, workspace } = await drawing();
  const g = project.groupShapes([project.addShape(box(4, 4, 30, 30)), project.addShape(box(10, 10, 20, 20))]);
  const host = await overlayOf();
  const extras = () => host.querySelector('defs, clipPath, mask, [clip-path], [mask], .clipping, .cut');
  project.selectShapes([g]);
  await nextTick();
  expect(drawn(host, 'path.outline').length).toBeGreaterThan(1);
  expect(extras()).toBeNull();
  workspace.stepInside([g]);
  await nextTick();
  expect(extras()).toBeNull();
});

test('a selected clipped group\'s outlines are cut to its clips, chained outward, but the clip and a guide whole', async () => {
  const { project } = await drawing();
  const red = project.addShape(box(4, 4, 30, 30)), guide = project.addShape({ ...box(2, 2, 6, 6), guide: true });
  const inner = project.addShape(box(10, 10, 25, 25)), outer = project.addShape(box(15, 15, 35, 35));
  const first = project.groupShapes([red, inner], { clip: true });
  const second = project.groupShapes([first, guide, outer], { clip: true });
  project.selectShapes([second]);
  const host = await overlayOf();
  const cut = outlinesBy(host);
  const clipped = (key) => cut[dOf(placed(project, key))].getAttribute('clip-path');
  expect([clipped(outer), clipped(guide)]).toEqual([null, null]);
  expect(clipped(inner)).toBeNull(); // a clip is outlined whole, an inner group's too
  const deepest = named(host, cut[dOf(placed(project, red))], 'clip-path'); // red: in both clips
  expect([...deepest.children].map((el) => [el.getAttribute('d'), el.getAttribute('clip-rule')])).toEqual([[dOf(placed(project, inner)), 'nonzero']]);
  const above = named(host, deepest, 'clip-path');
  expect([...above.children].map((el) => el.getAttribute('d'))).toEqual([dOf(placed(project, outer))]);
  expect(above.getAttribute('clip-path')).toBeNull();
  expect(host.querySelectorAll('clipPath')).toHaveLength(2); // one a chain, shared by the halo and the color
  expect(host.querySelector('.clipping, .cut, mask')).toBeNull(); // not stepped in
});

test('stepped in, the clip is dotted, and faint outlines trace what\'s cut away, behind a mask over the clip', async () => {
  const { project, workspace } = await drawing();
  const red = project.addShape(box(4, 4, 30, 30)), clip = project.addShape(box(10, 10, 20, 20));
  const g = project.groupShapes([red, clip], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([g]);
  await nextTick();
  const d = (els) => els.map((el) => el.getAttribute('d'));
  expect(d(drawn(host, 'path.outline.clipping'))).toEqual([dOf(placed(project, clip))]); // nothing selected
  const cut = drawn(host, 'path.outline.cut');
  expect(d(cut)).toEqual([dOf(placed(project, red))]);
  expect(named(host, cut[0].closest('[mask]'), 'mask').tagName).toBe('mask');
  expect(await tracedAt(host, [15, 15], [25, 25], [7, 7])).toEqual([false, true, true]);
  project.selectShapes([red]); // at the level stepped into, outlined whole
  await nextTick();
  expect(outlinesBy(host)[dOf(placed(project, red))].getAttribute('clip-path')).toBeNull();
  expect(drawn(host, 'path.outline.clipping')).toHaveLength(1);
});

test('a selected clip stays black and white: no accent outline under its dashes, and its box and handles show it selected', async () => {
  const { project, workspace } = await drawing();
  const red = project.addShape(box(4, 4, 30, 30)), clip = project.addShape(box(10, 10, 20, 20));
  const g = project.groupShapes([red, clip], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([g]);
  project.selectShapes([clip]);
  await nextTick();
  expect(outlinesBy(host)[dOf(placed(project, clip))]).toBeUndefined();
  expect(drawn(host, 'path.outline.clipping')).toHaveLength(1);
  expect(host.querySelectorAll('.vector-halo path.outline.clipping')).toHaveLength(1);
  expect(drawn(host, 'polygon.box, rect.handle').length).toBeGreaterThan(1);
  const style = getComputedStyle(drawn(host, 'path.outline.clipping')[0]);
  expect([style.stroke, style.strokeDasharray.replace(/px/g, '')]).toEqual(['rgb(255, 255, 255)', '2, 3']);
});

test('the traces of what a clip cuts away are thin, faint and gray, not the accent, solid', async () => {
  const { project, workspace } = await drawing();
  const g = project.groupShapes([project.addShape(box(4, 4, 30, 30)), project.addShape(box(10, 10, 20, 20))], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([g]);
  await nextTick();
  const [cut] = drawn(host, 'path.outline.cut');
  const colorOf = (value) => {
    const probe = Object.assign(document.createElement('span'), {}); // a theme color, as the browser resolves it
    probe.style.color = value;
    host.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  };
  const cs = getComputedStyle(cut);
  expect([cs.stroke, cs.opacity, cs.strokeWidth, cs.strokeDasharray]).toEqual([colorOf('var(--text-muted, #888)'), '0.4', '1px', 'none']);
  expect(cs.stroke).not.toBe(colorOf('var(--accent, #4aa3ff)'));
  const rim = getComputedStyle(host.querySelector('.vector-halo path.outline.cut'));
  expect([rim.display, rim.opacity]).toEqual(['inline', '0.25']); // a faint rim under it: the gray line alone is lost on mid-gray art
});

test('a Blank frame\'s carried outlines are cut to the clips over their shapes', async () => {
  const { project, workspace } = await drawing();
  project.setAnimate(true);
  const red = project.addShape(box(4, 4, 30, 30)), clip = project.addShape(box(10, 10, 20, 20));
  const g = project.groupShapes([red, clip], { clip: true });
  project.addFrame('blank');
  workspace.editorTab = 'vector';
  project.selectShapes([]); // a selected shape is outlined, not carried
  const host = await overlayOf();
  await nextTick();
  const carried = drawn(host, 'path.carried');
  expect(carried.map((el) => el.getAttribute('d'))).toContain(dOf(placed(project, red)));
  const mine = carried.find((el) => el.getAttribute('d') === dOf(placed(project, red)));
  expect([...named(host, mine, 'clip-path').children].map((el) => el.getAttribute('d'))).toEqual([dOf(placed(project, clip))]);
  expect(carried.map((el) => el.getAttribute('d'))).not.toContain(dOf(placed(project, clip))); // from outside a clip is never drawn
  workspace.stepInside([g]); // stepped into, the group's own clip no longer limits
  await nextTick();
  expect(drawn(host, 'path.carried').every((el) => !el.getAttribute('clip-path'))).toBe(true);
  // The clip, dotted, is black and white: no carried accent under its dashes.
  expect(drawn(host, 'path.outline.clipping').map((el) => el.getAttribute('d'))).toEqual([dOf(placed(project, clip))]);
  expect(drawn(host, 'path.carried').map((el) => el.getAttribute('d'))).not.toContain(dOf(placed(project, clip)));
});

test('stepped in, an art layer the clip hides is traced as its box', async () => {
  const { project, workspace } = await drawing();
  const art = project.addShape(letters(0, 4, 'ABCD', 'EFGH')), clip = project.addShape(box(20, 20, 30, 30));
  const g = project.groupShapes([art, clip], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([g]);
  await nextTick();
  expect(drawn(host, 'path.outline.cut').map((el) => el.getAttribute('d'))).toEqual([dOf(box(0, 4, 4, 8))]);
});

test('in an unclipped group inside a clipped one, what the outer clip cuts away is traced', async () => {
  const { project, workspace } = await drawing();
  const red = project.addShape(box(4, 4, 30, 30)), small = project.addShape(box(12, 12, 14, 14));
  const inner = project.groupShapes([red, small]);
  const clip = project.addShape(box(10, 10, 20, 20)), outer = project.groupShapes([inner, clip], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([outer, inner]);
  await nextTick();
  expect(drawn(host, 'path.outline.clipping').map((el) => el.getAttribute('d'))).toEqual([dOf(placed(project, clip))]);
  expect(drawn(host, 'path.outline.cut').map((el) => el.getAttribute('d'))).toEqual([red, small].map((key) => dOf(placed(project, key))));
  expect(await tracedAt(host, [15, 15], [25, 25], [7, 7])).toEqual([false, true, true]);
});

test('in nested clips, what either cuts away is traced: only where both let show is left untraced', async () => {
  const { project, workspace } = await drawing();
  const red = project.addShape(box(2, 2, 38, 38)), own = project.addShape(box(10, 10, 30, 30));
  const inner = project.groupShapes([red, own], { clip: true });
  const above = project.addShape(box(5, 5, 20, 20)), outer = project.groupShapes([inner, above], { clip: true });
  const host = await overlayOf();
  workspace.stepInside([outer, inner]);
  await nextTick();
  expect(drawn(host, 'path.outline.clipping')).toHaveLength(2);
  expect(drawn(host, 'path.outline.cut').map((el) => el.getAttribute('d'))).toEqual([dOf(placed(project, red))]);
  // inside both, inside the inner clip only, inside the outer only, inside neither
  expect(await tracedAt(host, [15, 15], [25, 25], [7, 7], [35, 35])).toEqual([false, true, true, true]);
});

test('from outside, the clip of a group nothing of shows is dotted, nothing selected, till something shows again', async () => {
  const { project, clip } = await hiddenBy(slanted()), host = await overlayOf();
  const dotted = () => drawn(host, 'path.outline.clipping').map((el) => el.getAttribute('d'));
  expect(dotted()).toEqual([dOf(placed(project, clip))]);
  expect(host.querySelector('.cut, mask')).toBeNull(); // nothing traced: not stepped in
  const square = await hiddenBy(rectShape(30, 2, 40, 12)), off = dOf(placed(square.project, square.clip)), second = await overlayOf();
  expect(drawn(second, 'path.outline.clipping').map((el) => el.getAttribute('d'))).toEqual([off]);
  await move(square.project, square.clip, -20, 8); // to 10..20: over a's corner
  await nextTick();
  expect(drawn(second, 'path.outline.clipping')).toEqual([]);
});
