// remapLayers (the render service's, rendering.js): each base or cells layer named moved cell by cell by its map, or
// scaled to its box, onto a new grid, the others left as drawn (cropped when the grid is smaller); no undo step, the
// history cleared, refused in a room.
import { test, expect } from 'vitest';
import { toRaw } from 'vue';
import { cellsKey, createTestApp, loadImage, settle } from '../support/app.js';
import { ellipseShape, rectShape } from '@/document/shapes.js';
import { makeArt } from '@/document/artLayers.js';
import { layerBox } from '@/store/project/shared.js';
import { withPins } from '@/document/baseRecords.js';

const INK = { fg: '#ffffff', bg: '#000000' };
const GREEN = '#00ff00';
const COLS = 8, LINES = 4; // drawn: 8 x 4 cells

async function scene({ cols = COLS, lines = LINES } = {}) {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols, rows: 2 * lines });
  workspace.editorTab = 'output';
  const type = (col, row, char) => { project.typeAt(col, row, char, INK); project.commitEdit(); };
  const paint = (col, row) => { project.paintStroke([{ x: col, y: 2 * row, alpha: 1 }, { x: col, y: 2 * row + 1, alpha: 1 }], GREEN); project.commitEdit(); };
  const own = (col, row, id = 'edit') => project.cellsOf(id).get(`${col},${row}`)?.char ?? null;
  return { project, workspace, type, paint, own };
}

// A map onto cols x lines: each target cell's drawn cell from at(col, row) ([col, row], or null for -1).
function mapOf(cols, lines, at) {
  const map = new Int32Array(cols * lines).fill(-1);
  for (let row = 0; row < lines; row++) for (let col = 0; col < cols; col++) {
    const from = at(col, row);
    if (from) map[row * cols + col] = from[1] * COLS + from[0];
  }
  return map;
}
const pairs = (list) => (col, row) => list.find(([c, r]) => c === col && r === row)?.[2] ?? null;

test('a cells layer: a character and a paint block go to every target that names them, a -1 is empty and the base shows there', async () => {
  const { project, type, paint, own } = await scene();
  type(1, 1, 'A');
  paint(2, 1);
  project.writeBaseCells([{ col: 0, row: 0, char: 'Q', fg: '#ff0000', bg: '#0000ff' }]);
  project.commitEdit();
  await settle(project);
  const maps = {
    edit: mapOf(10, 5, pairs([[0, 0, [1, 1]], [9, 4, [1, 1]], [3, 2, [2, 1]], [4, 2, [2, 1]]])), // the rest -1
    base: mapOf(10, 5, pairs([[5, 3, [0, 0]]])),
  };
  expect(project.remapLayers(10, 5, maps)).toBe(true);
  expect([project.cols, project.rows]).toEqual([10, 10]);
  expect([own(0, 0), own(9, 4), own(1, 1), project.editCells.size]).toEqual(['A', 'A', null, 2]);
  expect([project.paintLayer.pixelAt(3, 4)?.g, project.paintLayer.pixelAt(4, 5)?.g, project.paintLayer.pixelAt(2, 2)]).toEqual([255, 255, null]);
  project.render();
  await settle(project);
  expect(project.cells[3 * 10 + 5].char).toBe('Q'); // the edit layer's -1: the base's pin shows
});

test('a wide character\'s lead stays whole where its trail follows it, and is a space where another cell does or the row ends', async () => {
  const { project, type, own } = await scene();
  type(2, 1, '漢');
  const lead = [2, 1], trail = [3, 1];
  const maps = { edit: mapOf(10, 5, pairs([[0, 0, lead], [1, 0, trail], [4, 2, lead], [5, 2, [5, 1]], [9, 3, lead], [0, 4, trail]])) };
  project.remapLayers(10, 5, maps);
  expect([own(0, 0), own(4, 2), own(9, 3)]).toEqual(['漢', ' ', ' ']); // (9, 3): its trail starts the next row
  expect(project.editCells.get('4,2').fg).toBe(INK.fg);
});

test('a wide character pinned on the base is laid out as one on a cells layer is', async () => {
  const { project } = await scene();
  project.writeBaseCells([{ col: 2, row: 1, char: '漢', fg: '#ffffff', bg: '#000000' }]);
  project.commitEdit();
  const lead = [2, 1], trail = [3, 1];
  project.remapLayers(10, 5, { base: mapOf(10, 5, pairs([[0, 0, lead], [1, 0, trail], [4, 2, lead], [9, 3, lead], [0, 4, trail]])) });
  expect(['0,0', '4,2', '9,3'].map((key) => project.baseRecords.pins.get(key))).toEqual(['漢', ' ', ' ']);
});

test('the base: a picture cell\'s colors land where the map sends them, a pin goes with its cell, a -1 is black and unpinned', async () => {
  const { project } = await scene();
  project.writeBaseCells([{ col: 6, row: 2, char: 'Q', fg: '#ff0000', bg: '#0000ff', fgIndex: 196 }]);
  project.commitEdit();
  await settle(project);
  const colors = (col, row) => [project.baseColorAt(col, 2 * row), project.baseColorAt(col, 2 * row + 1)];
  const picture = colors(3, 1), pinned = colors(6, 2);
  const maps = { base: mapOf(10, 5, pairs([[0, 0, [3, 1]], [8, 4, [3, 1]], [1, 1, [6, 2]]])) };
  project.remapLayers(10, 5, maps);
  expect([...project.baseRecords.pins]).toEqual([['1,1', 'Q']]);
  expect(project.baseRecords.indexes.get('1,1')).toEqual({ fgIndex: 196 });
  expect(project.baseLayer.pixelAt(4, 4)?.a).toBe(1);
  project.render(); // the caller's: the stored colors are read at the grid rendered
  await settle(project);
  expect([colors(0, 0), colors(8, 4), colors(1, 1)]).toEqual([picture, picture, pinned]);
  expect(colors(2, 2)).toEqual(['#000000', '#000000']);
  expect(project.cells[1 * 10 + 1].char).toBe('Q');
});

test('a smaller grid: the maps fill it and nothing past it is kept', async () => {
  const { project, type, own } = await scene();
  type(5, 3, 'Z');
  project.remapLayers(4, 2, { edit: mapOf(4, 2, pairs([[3, 1, [5, 3]]])) });
  expect([project.cols, project.rows, own(3, 1), project.editCells.size, project.paintLayer.cols]).toEqual([4, 4, 'Z', 1, 4]);
});

test('layers without a map stay as drawn from the top left: a cells layer left out, a vector layer\'s shapes', async () => {
  const { project, type, own } = await scene();
  type(1, 1, 'A');
  const top = project.addLayer('cells');
  project.useLayer(top);
  type(6, 3, 'T');
  project.paintStroke([{ x: 7, y: 7, alpha: 1 }], GREEN);
  project.commitEdit();
  project.addShape(rectShape(2, 2, 4, 4, { fill: '#ff0000' }));
  const shapes = project.shapes;
  project.remapLayers(10, 5, { edit: mapOf(10, 5, pairs([[0, 0, [1, 1]]])) });
  expect([own(6, 3, top), own(0, 0)]).toEqual(['T', 'A']);
  expect(project.paintOf(top).pixelAt(7, 7)?.g).toBe(255);
  expect(project.shapes).toBe(shapes);
});

test('the records stay as they are, nothing is left to undo, and in a room it is refused', async () => {
  const { project, type } = await scene();
  type(1, 1, 'A');
  project.cellData = { 'jane.marks': { mark: { edit: { '1,1': { h: 3 } } } } };
  const cellData = project.cellData;
  project.remapLayers(10, 5, { edit: mapOf(10, 5, pairs([[0, 0, [1, 1]]])) });
  expect(project.cellData).toBe(cellData);
  expect([project.history.canUndo, project.history.canRedo]).toEqual([false, false]);

  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    expect(project.remapLayers(12, 6, { edit: mapOf(12, 6, () => null) })).toBe(false);
    expect([project.cols, project.rows]).toEqual([10, 10]);
  } finally {
    project.stopSharing();
  }
});

// A layer's box answer: { scale: { col, row, cols, rows } } in cells, rows in lines (formatLayout's, rounded).
const boxed = (col, row, cols, rows) => Object.freeze({ scale: Object.freeze({ col, row, cols, rows }) });

test('a base scaled to a box twice its size is its picture converted again there, as a drawing made at that size is', async () => {
  const large = (await scene({ cols: 2 * COLS, lines: 2 * LINES })).project;
  const want = { fit: { ...large.fit }, scale: large.baseScale, cells: cellsKey(large) };
  const { project } = await scene();
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: COLS, dh: 2 * LINES }); // the picture fills the grid as drawn
  expect(project.remapLayers(2 * COLS, 2 * LINES, { base: boxed(0, 0, 2 * COLS, 2 * LINES) })).toBe(true);
  expect([toRaw(project.fit), project.baseScale]).toEqual([want.fit, want.scale]);
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(want.cells);
});

test('a base scaled to a box far wider than the grid and far to its left shows the part of its picture over the grid', async () => {
  const { project } = await scene();
  project.remapLayers(COLS, LINES, { base: boxed(-7 * COLS, 0, 8 * COLS, 8 * COLS / 2) }); // 8 times as wide, its right end on the grid
  project.render();
  await settle(project);
  expect(project.cells.some(({ fg, bg }) => fg.hex !== '#000000' || bg.hex !== '#000000')).toBe(true);
});

test('a scaled base: its pins stay in their cells, its own pixels scale with the picture hard-edged, nothing refits it', async () => {
  const { project } = await scene();
  project.writeBaseCells([{ col: 1, row: 1, char: 'Q', fg: '#ff0000', bg: '#0000ff' }]);
  project.commitEdit();
  project.useLayer('base');
  project.paintStroke([{ x: 3, y: 1, alpha: 1 }], GREEN);
  project.commitEdit();
  await settle(project);
  project.remapLayers(12, 6, { base: boxed(2, 0.5, 2 * COLS, 2 * LINES) }); // from column 2, half a line down
  expect([...project.baseRecords.pins]).toEqual([['1,1', 'Q']]);
  const green = (x, y) => project.baseLayer.pixelAt(x, y)?.g === 255;
  expect([green(8, 3), green(9, 4), green(7, 3), green(8, 2), green(10, 3)]).toEqual([true, true, false, false, false]); // grid pixel (3, 1) is (8..9, 3..4)
  project.render();
  await settle(project);
  expect(toRaw(project.fit)).toEqual({ dx: 2, dy: 1, dw: 2 * COLS, dh: 4 * LINES });
  expect(project.cells[1 * 12 + 1].char).toBe('Q');
});

test('R15: a scaled base\'s ▄ pins that are its pixels go with them as Resize moves them; its characters stay in their cells', async () => {
  const { project } = await scene();
  // a merge's ▄ pins at (0, 0), with its 256-color index, and (1, 1); a ▄ that's a character at (2, 1); a Q at (3, 3)
  project.setBaseRecords(withPins(project.baseRecords, [
    { col: 0, row: 0, char: '▄', fgIndex: 16, glyph: false }, { col: 1, row: 1, char: '▄', glyph: false },
    { col: 2, row: 1, char: '▄', glyph: true }, { col: 3, row: 3, char: 'Q' },
  ]));
  project.remapLayers(2 * COLS, 2 * LINES, { base: boxed(0, 0, 2 * COLS, 2 * LINES) }); // twice the size, from the corner
  // (0, 0) goes to the cell over its middle at twice the size, (1, 1); (1, 1)'s lands on the Q, which stays
  const { pins, indexes, chars } = project.baseRecords;
  expect([...pins].sort()).toEqual([['1,1', '▄'], ['2,1', '▄'], ['3,3', 'Q']]);
  expect([[...indexes], [...chars.keys()]]).toEqual([[['1,1', { fgIndex: 16 }]], ['2,1']]);
});

test('a scaled cells layer: its paint resampled from its bounds into the box, its characters where they were drawn', async () => {
  const { project, type, paint, own } = await scene();
  type(1, 1, 'A');
  for (const col of [2, 3]) paint(col, 1);
  expect(project.paintLayer.paintBounds()).toEqual({ x: 2, y: 2, w: 2, h: 2 });
  project.remapLayers(10, 5, { edit: boxed(4, 2, 4, 2) });
  expect(project.paintLayer.paintBounds()).toEqual({ x: 4, y: 4, w: 4, h: 4 });
  expect([5, 6].map((x) => project.paintLayer.pixelAt(x, 5))).toEqual([expect.objectContaining({ g: 255, a: 1 }), expect.objectContaining({ g: 255, a: 1 })]);
  expect([own(1, 1), project.editCells.size]).toEqual(['A', 1]);
});

test('a box with smooth false scales a cells layer\'s paint hard-edged: two colors side by side stay unmixed', async () => {
  const { project, paint } = await scene();
  paint(2, 1);
  project.paintStroke([{ x: 3, y: 2, alpha: 1 }, { x: 3, y: 3, alpha: 1 }], '#ff0000');
  project.commitEdit();
  project.remapLayers(10, 5, { edit: { ...boxed(4, 2, 4, 2), smooth: false } });
  const colors = [4, 5, 6, 7].map((x) => project.paintLayer.pixelAt(x, 5)).map(({ r, g, a }) => [r, g, a]);
  expect(colors).toEqual([[0, 255, 1], [0, 255, 1], [255, 0, 1], [255, 0, 1]]);
});

test('R1: a scaled cells layer\'s paint blocks go with its paint into the box and a frozen cell\'s pin drops, as Resize\'s do; a character of someone\'s own stays', async () => {
  const { project, type, paint } = await scene();
  type(1, 1, 'A');
  for (const col of [2, 3]) paint(col, 1);
  project.editCells = new Map([...project.editCells, ['2,1', { char: '▄' }], ['3,1', { char: 'X', fg: '#ffffff', bg: '#000000', frozen: true }]]);
  project.remapLayers(10, 5, { edit: boxed(4, 2, 4, 2) });
  // each cell of the box takes the entry under its middle: columns 4 and 5 come from column 2, 6 and 7 from the frozen 3
  expect([...project.cellsOf('edit')].sort()).toEqual([['1,1', expect.objectContaining({ char: 'A' })], ...['4,2', '4,3', '5,2', '5,3'].map((key) => [key, { char: '▄' }])]);
});

test('a smaller grid: a scaled base refits it, a layer left as drawn is cut at its right and bottom, mapped records stay', async () => {
  const { project, type, paint, own } = await scene();
  project.writeBaseCells([{ col: 0, row: 1, char: 'P', fg: '#ffffff', bg: '#000000' }, { col: 6, row: 2, char: 'Q', fg: '#ffffff', bg: '#000000' }]);
  project.commitEdit();
  type(1, 0, 'A');
  type(6, 3, 'Z');
  paint(0, 0);
  paint(5, 3);
  const top = project.addLayer('cells');
  project.useLayer(top);
  type(7, 3, 'T');
  project.cellData = { 'jane.marks': { mark: { edit: { '1,0': { h: 1 }, '6,3': { h: 2 } }, [top]: { '7,3': { h: 3 } } } } };
  await settle(project);
  expect(project.remapLayers(4, 2, { base: boxed(0, 0, 4, 2), [top]: mapOf(4, 2, pairs([[3, 1, [7, 3]]])) })).toBe(true);
  expect([project.cols, project.rows, toRaw(project.fit)]).toEqual([4, 4, { dx: 0, dy: 0, dw: 4, dh: 4 }]);
  expect([...project.cellsOf('edit').keys(), ...project.cellsOf(top).keys()]).toEqual(['1,0', '3,1']);
  expect([own(1, 0), own(3, 1, top)]).toEqual(['A', 'T']);
  const edit = project.paintOf('edit');
  expect([edit.cols, edit.rows, edit.pixelAt(0, 0)?.g, edit.paintBounds()]).toEqual([4, 4, 255, { x: 0, y: 0, w: 1, h: 2 }]);
  expect([...project.baseRecords.pins.keys()]).toEqual(['0,1']);
  expect(project.cellData).toEqual({ 'jane.marks': { mark: { edit: { '1,0': { h: 1 } }, [top]: { '7,3': { h: 3 } } } } }); // the mapped layer's as drawn, which its map points into
});

// A vector layer of its own, picked, so new shapes go on it.
function vectorLayer(project) {
  const id = project.addLayer('vector');
  project.useLayer(id);
  return id;
}

test('a vector layer\'s box is what its shapes draw, out to whole grid pixels; a guide isn\'t in it, and with none it\'s null', async () => {
  const { project } = await scene();
  const v = vectorLayer(project);
  expect(layerBox(project, v)).toBe(null);
  project.addShape(rectShape(2.5, 2, 6, 3.2, { fill: '#ff0000' }));
  project.addShape(rectShape(0, 0, 8, 8, { stroke: '#00ff00', width: 1, guide: true }));
  expect(layerBox(project, v)).toEqual({ col: 2, row: 1, cols: 4, rows: 1 }); // grid pixels 2..6 across, 2..4 down
});

test('a vector layer scaled to a box: each shape in no group moved there, a follower too, a group\'s members with it; its own box moves nothing', async () => {
  const { project } = await scene();
  const v = vectorLayer(project);
  const rect = project.addShape(rectShape(2, 2, 6, 4, { fill: '#ff0000' }));
  const path = project.addShape(ellipseShape(2, 2, 6, 4, { stroke: '#00ff00', width: 1 }));
  const rider = project.addShape(rectShape(3, 3, 4, 4, { fill: '#0000ff' }));
  expect(project.followPath(rider, path)).toBe(true);
  const [a, b] = [rectShape(3, 2, 4, 3, { fill: '#ffffff' }), rectShape(5, 3, 6, 4, { fill: '#ffffff' })].map((shape) => project.addShape(shape));
  const group = project.groupShapes([a, b]);
  project.commitEdit();
  const drawn = project.shapes, box = layerBox(project, v);
  expect(box).toEqual({ col: 1, row: 0.5, cols: 6, rows: 2 }); // the follower's stroke reaches past the rest
  expect(project.remapLayers(COLS, LINES, { [v]: { scale: box } })).toBe(true);
  for (const key of [rect, path, rider, group, a, b]) expect(project.shapes.get(key).m).toEqual(drawn.get(key).m);
  project.remapLayers(16, 8, { [v]: { scale: { col: 2, row: 0, cols: 3, rows: 4 } } }); // half as wide, twice as tall, a column right
  const w = [0.5, 0, 0, 2, 1.5, -2]; // grid pixels: x 1..7 to 2..5, y 1..5 to 0..8
  expect([rect, path, group].map((key) => project.shapes.get(key).m)).toEqual([w, w, w]);
  expect(project.shapes.get(rider).m.slice(0, 4)).toEqual([0.5, 0, 0, 2]); // its size scaled; its place is its path's
  expect([a, b].map((key) => project.shapes.get(key).m)).toEqual([a, b].map((key) => drawn.get(key).m));
});

test('a vector layer with an art layer in it only moves, by whole cells, to its box\'s corner, as the Select tool moves one', async () => {
  const { project } = await scene();
  const v = vectorLayer(project);
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 4, 4], art: { cols: 2, rows: 1, cells: [[0, 'A', null, '#ff0000']] } }));
  const rect = project.addShape(rectShape(0, 0, 2, 2, { fill: '#ff0000', m: [1, 0, 0, 1, 4, 4] }));
  project.commitEdit();
  expect(layerBox(project, v)).toEqual({ col: 4, row: 2, cols: 2, rows: 1 });
  project.remapLayers(16, 8, { [v]: { scale: { col: 1, row: 1, cols: 6, rows: 3 } } }); // its size isn't taken
  expect([art, rect].map((key) => project.shapes.get(key).m)).toEqual([[1, 0, 0, 1, 1, 2], [1, 0, 0, 1, 1, 2]]); // 3 left, a cell up
});
