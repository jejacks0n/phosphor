// Fills and the Magic Wand read the grid as it looks (pixelsAsSeen, docs/model.md R11): a character of someone's own
// as it looks at half-cell scale, not its two stored pixels, and with All layers on the characters typed on the layers
// above as their cells (R6). What a fill writes is still paint.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { ctx2d } from '@/lib/Canvas.js';
import { font8Text } from '../support/blockFonts.js';
import { useBitmapCoverage } from '@/lib/GlyphCoverage.js';
import bucket from '@/tools/bucket';
import wand from '@/tools/wand';

// A block of one character over columns 4–11, lines 3–8 of the base: grid pixels x 4–11, y 6–17, 96 pixels.
async function block(char, fg, bg) {
  const { project, workspace } = await createTestApp();
  await project.setDrawingFont(font8Text);
  useBitmapCoverage(font8Text); // a character's look is measured in the drawing's font, as App.vue has it
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 24 });
  const cells = [];
  for (let row = 3; row <= 8; row++) for (let col = 4; col <= 11; col++) cells.push({ col, row, char, fg, bg });
  project.writeBaseCells(cells);
  project.commitEdit();
  await settle(project);
  workspace.pickLayer('edit');
  Object.assign(workspace, { editFgColor: '#00ffff', editFillTolerance: 0, editFillContiguous: true, editFillAllLayers: true });
  return { project, workspace };
}

const ev = { stopPropagation() {} };
async function fill(app, x = 7.5, y = 10.5) {
  bucket.begin({ project: app.project, workspace: app.workspace, view: 'output' }, { x, y }, ev);
  await settle(app.project);
}
const painted = (project) => {
  let n = 0;
  for (let y = 0; y < project.rows; y++) for (let x = 0; x < project.cols; x++) if (project.paintLayer?.colorAt(x, y)) n++;
  return n;
};
const insideBlock = (x, y) => x >= 4 && x < 12 && y >= 6 && y < 18;

test('R11: spaces whose foreground isn\'t their background (022.xb) fill whole', async () => {
  const app = await block(' ', '#000000', '#ff0000');
  await fill(app);
  expect(painted(app.project)).toBe(96);
});

test('R11: a ░, a letter and a █ fill whole and never leak onto the canvas under them', async () => {
  const counts = {};
  for (const [char, fg, bg] of [['░', '#ff0000', '#000000'], ['A', '#ffffff', '#0000ff'], ['█', '#00ff00', '#000000']]) {
    const app = await block(char, fg, bg);
    await fill(app);
    counts[char] = painted(app.project);
  }
  expect(counts).toEqual({ '░': 96, A: 96, '█': 96 });
});

test('R11: a ▀ fills its top halves, as it looks (Contiguous off)', async () => {
  const app = await block('▀', '#ffff00', '#0000ff');
  app.workspace.editFillContiguous = false;
  await fill(app);
  const at = [];
  for (let y = 0; y < 24; y++) for (let x = 0; x < 20; x++) if (app.project.paintLayer?.colorAt(x, y)) at.push([x, y]);
  expect(at).toHaveLength(48);
  expect(at.every(([x, y]) => insideBlock(x, y) && y % 2 === 0)).toBe(true);
});

test('R11: on the base with All layers off, a fill reads the base\'s own look', async () => {
  const app = await block('░', '#ff0000', '#000000');
  Object.assign(app.workspace, { editFillAllLayers: false });
  app.workspace.pickLayer('base');
  await fill(app);
  let cyan = 0;
  for (let y = 0; y < 24; y++) for (let x = 0; x < 20; x++) {
    const p = app.project.baseLayer.pixelAt(x, y);
    if (p && p.r === 0 && p.g === 255 && p.b === 255) cyan++;
  }
  expect(cyan).toBe(96);
});

// #355: a layer's own █ and spaces aren't walls (their colors are what's read), so with All layers off they have to be
// in what the fill reads, or a box of them is clear and the fill runs out of it.
test('R11: on a layer with All layers off, a fill reads the layer\'s own characters as they look: a box of █, ▓ or colored spaces holds it', async () => {
  const counts = {};
  for (const [char, fg, bg] of [['█', '#0000ff', '#000000'], ['▓', '#0000ff', '#000000'], [' ', '#000000', '#0000ff']]) {
    const { project, workspace } = await block(' ', '#000000', '#000000'); // nothing to see on the base
    for (let row = 3; row <= 8; row++) for (let col = 4; col <= 11; col++) {
      if (row === 3 || row === 8 || col === 4 || col === 11) project.typeAt(col, row, char, { fg, bg }); // on Layer 1
    }
    project.commitEdit();
    await settle(project);
    workspace.editFillAllLayers = false;
    await fill({ project, workspace });
    counts[char] = painted(project);
  }
  expect(counts).toEqual({ '█': 48, '▓': 48, ' ': 48 }); // the box's inside: 6 columns by 4 lines
});

test('R11: with All layers on a fill on the base stops at characters typed on a layer above: off, it runs under them', async () => {
  for (const [all, under] of [[true, null], [false, [0, 255, 255]]]) { // null: the base has nothing of its own there
    const { project, workspace } = await block(' ', '#000000', '#000000'); // a black block on the black canvas
    for (let col = 4; col < 8; col++) project.typeAt(col, 1, '▓', { fg: '#ffffff', bg: '#000000' }); // on Layer 1: grid pixels y 2 and 3
    project.commitEdit();
    await settle(project);
    Object.assign(workspace, { editFillAllLayers: all });
    workspace.pickLayer('base');
    await fill({ project, workspace }, 1.5, 0.5);
    const rgb = (x, y) => { const p = project.baseLayer.pixelAt(x, y); return p && [p.r, p.g, p.b]; };
    expect(rgb(1, 0), String(all)).toEqual([0, 255, 255]);
    expect([rgb(5, 2), rgb(5, 3)], String(all)).toEqual([under, under]);
  }
});

test('R11: the Magic Wand on Grid\'s Pixel selects what the fill fills', async () => {
  const { project, workspace } = await block(' ', '#000000', '#ff0000');
  Object.assign(workspace, { wandTolerance: 0, wandContiguous: true, wandGrid: { cell: false, pixel: true } });
  wand.begin({ project, workspace, view: 'output' }, { x: 7.5, y: 10.5 }, {});
  expect(workspace.selection.mask.mask.reduce((n, v) => n + (v ? 1 : 0), 0)).toBe(96);
});

// A layer not in use waits outside what Vue follows, so a change heard on it (a room's) must still reach the read.
test('R11: a character that lands on a layer not in use (a room\'s change, heard) is in what a fill reads', async () => {
  const { project, workspace } = await block(' ', '#000000', '#000000');
  workspace.pickLayer(project.addLayer('cells', 'edit'));
  await settle(project);
  const at = (seen) => [...seen.data.slice(4 * (20 * 20 + 15), 4 * (20 * 20 + 15) + 3)]; // grid pixel (15, 20): cell 15, 10
  expect(at(project.pixelsAsSeen())).toEqual([0, 0, 0]);
  project.applyChange({ cells: [['15,10', { char: '█', fg: '#ff0000', bg: '#ff0000' }]], runs: [] }); // on Layer 1
  await settle(project);
  expect(project.cells[10 * 20 + 15].char).toBe('█');
  expect(at(project.pixelsAsSeen())).toEqual([255, 0, 0]);
});

// The report (projects/layer-blending-ascii.phosphor): in Color ASCII Colors only made each blank cell it painted a ▄ with
// no colors (a paint block), which only ANSI shows, and it was read as the layer's own cell: the ASCII character the
// paint converts to, on black, over the paint's own pixels. A frozen cell (Merge down's pinned conversion of the paint
// under it) is its paint too.
test('R6: a paint block in Color ASCII and a frozen cell read as their paint; a typed cell as its cell', async () => {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  workspace.pickLayer(project.addLayer('cells', 'base'));
  project.renderStyle = 'colorAscii';
  project.writeEditCells([{ col: 8, row: 4, attrs: { char: '▄' } }]); // as Colors only leaves a blank cell it paints
  project.paintEditPixels([{ x: 8, y: 8, r: 255, g: 255, b: 255, alpha: 0.5 }, { x: 10, y: 8, r: 255, g: 255, b: 255, alpha: 1 }, { x: 10, y: 9, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.setEditCells(new Map([...project.editCells, ['10,4', Object.freeze({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true })]]), ['10,4']);
  project.commitEdit();
  project.typeAt(12, 4, 'A', { fg: '#ff0000', bg: '#ff0000' });
  project.commitEdit();
  await settle(project);
  expect(project.editCellAt(8, 4)).toEqual({ char: '▄' });
  const { cols, rows } = project, seen = project.pixelsAsSeen().data;
  const pixels = ctx2d(project.renderer.shownCanvas()).getImageData(0, 0, cols, rows).data;
  const at = (data, x, y) => [...data.slice(4 * (y * cols + x), 4 * (y * cols + x) + 3)];
  for (const [x, y] of [[8, 8], [8, 9], [10, 8], [10, 9]]) expect(at(seen, x, y), `${x},${y}`).toEqual(at(pixels, x, y));
  expect([at(seen, 12, 8), at(seen, 12, 9)]).toEqual([[255, 0, 0], [255, 0, 0]]);
  expect(at(pixels, 12, 8)).not.toEqual([255, 0, 0]); // the typed cell is drawn over the pixels
});
