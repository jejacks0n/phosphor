// remapLayers (the render service's, rendering.js): each base or cells layer named moved cell by cell by its map onto a
// new grid, the others left as drawn; no undo step, the history cleared, refused in a room.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { rectShape } from '@/document/shapes.js';

const INK = { fg: '#ffffff', bg: '#000000' };
const GREEN = '#00ff00';
const COLS = 8, LINES = 4; // drawn: 8 x 4 cells

async function scene() {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: COLS, rows: 2 * LINES });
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
