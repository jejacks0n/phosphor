// Vector clips (#271): a group's members marked clip cut what else is in the group as it's drawn, on the canvas, in the
// cells it converts to, and in a built frame. Each test asserts red inside the clip and the base's own pixel outside.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import { makeShape, rectShape, withShape } from '@/document/shapes.js';
import { font8 } from '../support/blockFonts.js';
import { makeArt } from '@/document/artLayers.js';
import { keptCells, shownBounds } from '@/document/clips.js';
import { placedShapes } from '@/document/followers.js';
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
  project.updateShapes([[outer, withShape(project.shapes.get(outer), { clip: true })]]);
  expect(project.groupShapes([group, outer])).not.toBeNull();
  project.commitEdit();
  await settle(project);
  expect(given(project, 10, 5, 8, 2)).toEqual(['AB...F..', 'IJKLMN..']);
});

test('R18: a two-column character is kept or dropped by the middle of the two together', async () => {
  // 漢 at grid column 10: its middle at x 11, its first column's at 10.5, the second's (an entry of its own) at 11.5.
  const wide = makeArt({ z: 0, m: [1, 0, 0, 1, 10, 10], art: { cols: 2, rows: 1, cells: [[0, '漢', BLUE, YELLOW], [1, null, BLUE, YELLOW]] } });
  const inside = box(10.7, 8, 11.2, 14); // the middle alone
  const halves = [box(10, 8, 10.7, 14), box(11.3, 8, 14, 14)]; // two clips, a union: both columns' own middles, not the two's
  for (const [clips, kept] of [[[inside], true], [halves, false]]) {
    const { project } = await drawing();
    const { keys } = await clipped(project, [wide], clips);
    const leaf = placed(project, keys[0]), k = project._shapeLayer.scale;
    expect(keptCells(leaf).map(([i]) => i)).toEqual(kept ? [0, 1] : []);
    expect(project._shapeLayer.charAt(10, 5)).toBe(kept ? '漢' : undefined);
    expect([...project._shapeLayer.artCells()]).toEqual(kept ? ['10,5'] : []);
    expect([10, 11].map((col) => [shownAt(project, col, 5).char, shownAt(project, col, 5).wide].join() === `漢,${col === 10 ? 'lead' : 'trail'}`)).toEqual([kept, kept]);
    for (const col of [10, 11]) expect(pixel(project, col * k, 10 * k).join() === '0,0,255,255').toBe(kept);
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
