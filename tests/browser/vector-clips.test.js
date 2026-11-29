// Vector clips (#271): a group's members marked clip cut what else is in the group as it's drawn, on the canvas, in the
// cells it converts to, and in a built frame. Each test asserts red inside the clip and the base's own pixel outside.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import { makeShape, rectShape, withShape } from '@/document/shapes.js';
import { font8 } from '../support/blockFonts.js';
import { makeArt } from '@/document/artLayers.js';
import { cellIndex } from '@/lib/Cells.js';
import { ctx2d } from '@/lib/Canvas.js';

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
  project.updateShapes([[outer, withShape(project.shapes.get(outer), { clip: true })]]);
  const up = project.groupShapes([group, outer]);
  expect(up).not.toBeNull();
  project.commitEdit();
  await settle(project);
  expect(isRed(at(project, 20, 20))).toBe(true);
  expect(at(project, 8, 8)).toEqual(outside[0]);
  expect(at(project, 28, 28)).toEqual(outside[1]);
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

test('Merge down of a shape in the group, Bake and Flatten press a clipped group in with the cells unchanged', async () => {
  for (const press of [(p, keys) => p.mergeShapes([keys[0]]), (p) => p.bake(), (p) => p.flattenDrawing({ layer: 'edit' })]) {
    const { project } = await drawing({ cols: 30, rows: 30 });
    const [outside] = await bareAt([[25, 25]]);
    const { keys } = await clipped(project, [rectShape(0, 0, 30, 30, RED)], [rectShape(6, 6, 20, 16)]);
    expect(isRed(at(project, 10, 10))).toBe(true);
    expect(at(project, 25, 25)).toEqual(outside);
    const cells = cellsKey(project);
    await press(project, keys);
    await settle(project);
    expect(project.shapes.size).toBe(0);
    expect(cellsKey(project)).toEqual(cells);
  }
});

test('an art layer in a clipped group draws whole, partly or wholly outside the clip', async () => {
  const block = makeArt({ z: 0, m: [1, 0, 0, 1, 5, 6], art: { cols: 5, rows: 1, cells: [[0, 'A', '#0000ff', '#ffff00'], [4, 'C', '#ff00ff', '#00ffff']] } });
  for (const clip of [rectShape(0, 0, 7, 20), rectShape(20, 20, 28, 28)]) {
    const { project } = await drawing({ cols: 30, rows: 30 });
    await clipped(project, [block], [clip]);
    const shown = (col) => project.cells[cellIndex(col, 3, project.cols)].char;
    expect([shown(5), shown(9)]).toEqual(['A', 'C']);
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
