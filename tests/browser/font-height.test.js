// A font of another height: with nothing drawn, the columns stay and the rows change so the picture keeps its shape
// (fontGrid), the rescale's step; with something drawn (or frames) nothing moves: the grid, the fit, characters, pins,
// paint, vector shapes and art layers keep their cells (docs/model.md R1), a settings step as a width change is.
import { test, expect } from 'vitest';
import { toRaw } from 'vue';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { cp437Font, font8, font11 } from '../support/blockFonts.js';
import { fitRect } from '@/lib/Canvas.js';
import { rectShape, worldPoints } from '@/document/shapes.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { toastMessage } from '@/composables/useToast';
import { isArt } from '@/document/artLayers.js';
import { baseParams } from '@/store/settings.js';
import { ctx2d, canvasPng } from '@/lib/Canvas.js';
import { CP437_BLOCKS } from '@/lib/BitmapFont.js';
import { fontGrid } from '@/lib/Cells.js';

const PHOTO = '/tests/fixtures/images/photo.jpg'; // 96 x 64: 80 columns are 54 rows with square half cells
const RED = { r: 255, g: 0, b: 0 };

async function photo() {
  const app = await createTestApp();
  await loadImage(app.project, PHOTO);
  return app;
}
async function blank(cols, rows) {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ cols, rows, withLayer: true });
  await settle(app.project);
  return app;
}
const dab = (project, x, y) => {
  project.paintEditPixels([{ x, y, ...RED, alpha: 1 }]);
  project.commitEdit();
};
const grid = (project) => ({ cols: project.cols, rows: project.rows });
const maxY = (shape) => Math.max(...worldPoints(shape).map((p) => p.y));

test('a font of the same height is the settings step it was: the grid, fit and layers stay', async () => {
  const { project } = await photo();
  const fit = { ...toRaw(project.fit) }, paint = project.paintLayer, base = project.baseLayer;
  await project.setDrawingFont(cp437Font);
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(toRaw(project.fit)).toEqual(fit);
  expect(project.history.last.settingsOnly).toBe(true);
  expect(project.paintLayer).toBe(paint);
  expect(project.baseLayer).toBe(base);
});

test('8×16 to 8×8 keeps the columns, doubles the rows and fits the picture to the same shape', async () => {
  const { project } = await photo();
  await project.setDrawingFont(font8);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows: 108 });
  expect(toRaw(project.fit)).toEqual(fitRect(96, 64, 80, 108, 0.5));
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: 80, dh: 107 });
  expect(project.paintLayer.rows).toBe(108);
  expect(project.baseLayer.rows).toBe(108);
  expect(project.renderer.pipelineCanvas.height).toBe(108); // processed again for the new grid
  // The lock keeps the picture's own shape in 8×8 cells, 80 x 106.67: lockedGrid(80, 0.75) is 80 x 107, a line fewer
  // than the 108 fontGrid gives (it keeps the lines: 54 doubled). A known one-line difference.
  expect(project.lockRatio).toBe(0.75);
  expect(project.aspectRatio).toBe(0);
  project.updateCols(80); // the lock looks again: 80 x 108 isn't 0.75's grid, so it keeps the grid's own shape
  expect(grid(project)).toEqual({ cols: 80, rows: 108 });
  expect(project.aspectRatio).toBe(80 / 108);
});

test('with nothing drawn a switch is the rescale\'s step: a Columns change after it refits the picture, and both undo', async () => {
  const { project } = await photo();
  await project.setDrawingFont(font8);
  await settle(project);
  expect(project.history.last.gridOp).toBe(true); // one step, the font in the rescale's
  project.updateCols(40);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 40, rows: 54 });
  expect(project.resizesCanvas).toBe(false);
  expect(toRaw(project.fit)).toEqual(project.fitFor(40, 54));
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: 40, dh: 54 });
  project.undo(); // the Columns change
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows: 108 });
  expect(project.drawingFont.name).toBe('Eight');
  project.undo(); // and the switch, kept before it
  await settle(project);
  expect(project.drawingFont).toBeNull();
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: 80, dh: 54 });
  expect(project.paintLayer.rows).toBe(54);
});

test('R1: with something drawn nothing moves: the grid, the fit, characters, pins, paint and the base\'s pixels keep their cells', async () => {
  const { project, workspace } = await photo();
  project.typeAt(3, 2, 'A');
  project.commitEdit();
  dab(project, 10, 10);
  workspace.pickLayer('base');
  project.writeBaseCells([{ col: 6, row: 3, char: 'P', fg: '#ffffff', bg: '#0000aa' }]);
  project.paintBasePixels([{ x: 12, y: 4, ...RED, alpha: 1 }]);
  project.commitEdit();
  workspace.pickLayer('edit');
  await settle(project);
  const fit = { ...toRaw(project.fit) }, paint = project.paintLayer, base = project.baseLayer;
  await project.setDrawingFont(font8);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(toRaw(project.fit)).toEqual(fit); // the picture stays under the cells, squashed with them
  expect(project.paintLayer).toBe(paint);
  expect(project.baseLayer).toBe(base);
  expect(project.editCellAt(3, 2).char).toBe('A');
  expect([...project.baseRecords.pins.keys()]).toEqual(['6,3']);
  const pinned = () => { const { fg, bg } = project.cells[3 * 80 + 6]; return [fg.hex, bg.hex]; };
  expect(pinned()).toEqual(['#ffffff', '#0000aa']);
  expect(project.paintLayer.pixelAt(10, 10)).toMatchObject({ ...RED });
  expect(project.baseLayer.pixelAt(12, 4)).toMatchObject(RED);
  await project.setDrawingFont(null); // and back: the stroke still beside the character, as in 8×32 to the VGA's 8×16
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(project.editCellAt(3, 2).char).toBe('A');
  expect(project.paintLayer.pixelAt(10, 10)).toMatchObject({ ...RED });
  project.undo();
  await settle(project);
  expect(project.drawingFont.name).toBe('Eight');
  project.undo();
  await settle(project);
  expect(project.drawingFont).toBeNull();
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(project.paintLayer.pixelAt(10, 10)).toMatchObject({ ...RED });
});

test('with something drawn vector shapes and an art layer keep their places', async () => {
  const { project, workspace } = await blank(40, 40);
  project.typeAt(2, 1, 'H');
  project.commitEdit();
  workspace.selection = { c0: 1, r0: 0, c1: 4, r1: 2 };
  const art = project.makeArtLayer();
  const m = [...project.shapes.get(art).m];
  const key = project.addShape(rectShape(0, 0, 10, 10, { fill: '#0000ff' }));
  expect(maxY(project.shapes.get(key))).toBe(10);
  await project.setDrawingFont(font8);
  await settle(project);
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: 40, dh: 40 });
  expect(maxY(project.shapes.get(key))).toBe(10);
  expect(isArt(project.shapes.get(art))).toBe(true);
  expect(project.shapes.get(art).m).toEqual(m);
});

test('16 to 11 and back is undone to the grid it was, not a rounded one; on a drawing of only its base too', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ cols: 80, rows: 60 }); // no layer: the base is the one in use
  await settle(project);
  expect(project.editId).toBe('base');
  await project.setDrawingFont(font11);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows: 88 });
  expect([project.paintLayer.rows, project.baseLayer.rows]).toEqual([88, 88]);
  project.undo();
  expect(grid(project)).toEqual({ cols: 80, rows: 60 }); // fontGrid(80, 88, 11, 16) would say 61
  await settle(project);
  expect([project.paintLayer.rows, project.baseLayer.rows]).toEqual([60, 60]);
});

test('a one-color picture still fills the grid after a switch, and after a Columns change', async () => {
  // A one-color picture fills any grid whatever its fit, so the output is what's checked, not the fit. A red one shows it.
  const { project } = await createTestApp();
  const red = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }), ctx = ctx2d(red);
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, 40, 40);
  await project.setImageFromFile(new File([await canvasPng(red)], 'red.png', { type: 'image/png' }));
  project.updateCols(40);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 40, rows: 40 });
  await project.setDrawingFont(font8);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 40, rows: 80 });
  project.updateCols(60); // the lock on: it keeps the grid's 0.5, which isn't the one-color picture's 1
  await settle(project);
  expect(grid(project)).toEqual({ cols: 60, rows: 120 });
  const out = project.renderer.pipelineCanvas, px = (x, y) => [...ctx2d(out).getImageData(x, y, 1, 1).data.slice(0, 3)];
  expect([out.width, out.height]).toEqual([60, 120]);
  for (const [x, y] of [[0, 0], [59, 0], [0, 119], [59, 119], [30, 60]]) expect(px(x, y)).toEqual([255, 0, 0]);
});

test('with frames a font of another height is one settings step: the grid and every cell stay', async () => {
  const { project } = await photo();
  project.typeAt(3, 2, 'A');
  project.commitEdit();
  project.addFrame('duplicate');
  const version = project.history.version;
  toastMessage.value = null;
  await project.setDrawingFont(font8);
  await settle(project);
  expect(toastMessage.value).toBeNull();
  expect(project.drawingFont.name).toBe('Eight');
  expect(grid(project)).toEqual({ cols: 80, rows: 54 });
  expect(project.history.version).toBe(version + 1);
  project.showFrame(0);
  await settle(project);
  expect(project.editCellAt(3, 2).char).toBe('A');
  project.undo();
  expect(project.drawingFont).toBeNull();
});
test('past the limits the columns give way, the picture keeps its shape and a toast says the size', async () => {
  const { project } = await blank(80, 9000);
  toastMessage.value = null;
  await project.setDrawingFont(font8);
  expect(grid(project)).toEqual({ cols: 44, rows: 9900 });
  expect(toastMessage.value).toBe('Eight\'s cells are another shape: to keep the picture\'s, the grid is now 44 × 9900, the largest that fits.');
});

test('saved after a switch, the drawing reopens at its grid and fit, not refitted', async () => {
  const { project } = await photo();
  project.typeAt(3, 2, 'A');
  project.commitEdit();
  await project.setDrawingFont(font8);
  await settle(project);
  const file = new File([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })], 'a.phosphor');
  const { project: other } = await createTestApp();
  await other.openParts(await readProject(file), { filename: 'a' });
  other.render();
  await settle(other);
  expect(grid(other)).toEqual({ cols: 80, rows: 54 });
  expect(toRaw(other.fit)).toEqual(toRaw(project.fit));
  expect(other.cells.map((c) => c.char)).toEqual(project.cells.map((c) => c.char));
});

test('the picture is processed again when only the cell\'s shape changes (the renderer\'s stored colors follow fitAspect)', async () => {
  const { project } = await photo();
  const params = { ...project.processParams, fit: null }, at = (fitAspect) => project.renderer.render(project.image, { ...params, fitAspect }, null, baseParams({ ...params, fitAspect }));
  await at(1);
  expect(project.renderer.imageAt(0, 27, 80, 54)).not.toEqual({ r: 0, g: 0, b: 0 }); // the photo fills the grid
  await at(0.5);
  expect(project.renderer.imageAt(0, 27, 80, 54)).toEqual({ r: 0, g: 0, b: 0 }); // 40 columns wide: letterboxed
});

test('a reopened Bake keeps its grid and picture: its pixels are grid pixels, so nothing moves', async () => {
  const { project } = await photo();
  project.invert = 100;
  await settle(project);
  await project.bake();
  await settle(project);
  const file = new File([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })], 'baked.phosphor');
  const { project: other } = await createTestApp();
  await other.openParts(await readProject(file), { filename: 'baked' });
  other.render();
  await settle(other);
  expect(other.imageIsWorkingCopy).toBe(true);
  expect(other.canUndo).toBe(false);
  const height = other.image.naturalHeight;
  await other.setDrawingFont(font8);
  await settle(other);
  expect(grid(other)).toEqual({ cols: 80, rows: 54 });
  expect(other.image.naturalHeight).toBe(height);
  expect(toRaw(other.fit)).toEqual({ dx: 0, dy: 0, dw: 80, dh: 54 });
});

test('a library font of another height sets its SAUCE font name in the same step, nothing drawn or something drawn', async () => {
  for (const drawn of [false, true]) {
    const { project } = await photo();
    if (drawn) dab(project, 10, 10);
    await project.setDrawingFont(font8, { sauceFontName: 'IBM VGA50' });
    await settle(project);
    expect(!!project.history.last.gridOp).toBe(!drawn); // the rescale's step, or a settings step
    expect([grid(project), project.drawingFont.name, project.sauceFontName]).toEqual([{ cols: 80, rows: drawn ? 54 : 108 }, 'Eight', 'IBM VGA50']);
    project.undo();
    await settle(project);
    expect([grid(project), project.drawingFont, project.sauceFontName]).toEqual([{ cols: 80, rows: 54 }, null, 'IBM VGA']);
    project.redo();
    await settle(project);
    expect([grid(project), project.drawingFont.name, project.sauceFontName]).toEqual([{ cols: 80, rows: drawn ? 54 : 108 }, 'Eight', 'IBM VGA50']);
  }
});

// Widths: a cell of another width changes how the cells look, never which cells hold what.
const slim = { ...cp437Font, name: 'Slim', bytes: cp437Font.bytes.map((b) => b & 0xfe), blocks: [...CP437_BLOCKS] }; // 7 wide, 16 tall
const slim7 = { name: 'Slim 7', height: 7, bytes: Uint8Array.from({ length: 256 * 7 }, (_, i) => (i % 251) & 0xfe), blocks: [...CP437_BLOCKS] };

test('R1: 7 → 8 → 7 with art keeps every cell, and one undo per toggle walks the width back', async () => {
  const { project, workspace } = await photo();
  await project.setDrawingFont({ ...slim, width: 7 });
  await settle(project);
  project.typeAt(3, 2, 'A');
  project.commitEdit();
  dab(project, 10, 10);
  workspace.pickLayer('base');
  project.writeBaseCells([{ col: 6, row: 3, char: 'P', fg: '#ffffff', bg: '#0000aa' }]);
  project.paintBasePixels([{ x: 12, y: 4, ...RED, alpha: 1 }]);
  project.commitEdit();
  workspace.pickLayer('edit');
  await settle(project);
  const base = project.baseLayer, scale = project.baseScale, at = grid(project), spacing = project.sauceLetterSpacing;
  const snap = () => ({
    grid: grid(project), cells: [...project.editCells], pins: [...project.baseRecords.pins],
    paint: project.paintLayer.gridPixels().data, basePixels: project.baseLayer.gridPixels().data,
    typed: project.cells[2 * project.cols + 3].char, pinned: [project.cells[3 * project.cols + 6].fg.hex, project.cells[3 * project.cols + 6].bg.hex],
  });
  const was = snap();
  expect(was.typed).toBe('A');
  expect(was.pinned).toEqual(['#ffffff', '#0000aa']);
  await project.setDrawingFontWidth(8);
  await settle(project);
  expect(project.drawingFont.cellWidth).toBe(8);
  expect(snap()).toEqual(was);
  await project.setDrawingFontWidth(7);
  await settle(project);
  expect(project.drawingFont.cellWidth).toBe(7);
  expect(snap()).toEqual(was);
  project.undo();
  await settle(project);
  expect([project.fontWidth, project.sauceLetterSpacing]).toEqual(['', '8']);
  expect(snap()).toEqual(was);
  project.undo();
  await settle(project);
  expect([project.fontWidth, project.drawingFont.cellWidth, project.sauceLetterSpacing]).toEqual(['7', 7, spacing]);
  expect(snap()).toEqual(was);
  expect(grid(project)).toEqual(at);
  expect(project.baseLayer).toBe(base);
  expect(project.baseScale).toBe(scale);
});

test('with nothing drawn, a width change refits the lines', async () => {
  const { project } = await blank(80, 40);
  await project.setDrawingFont({ ...slim7, width: 8 }); // 8 × 7
  await settle(project);
  const rows = project.rows;
  await project.setDrawingFontWidth(7); // the cell 7 × 7: taller for its width, so fewer lines keep the picture's shape
  await settle(project);
  expect(grid(project)).toEqual(fontGrid(80, rows, 7, 8));
  expect(grid(project)).toEqual({ cols: 80, rows: Math.ceil(rows * 7 / 8) });
  expect(project.history.last.gridOp).toBe(true); // the rescale's step, the width in it
  project.undo();
  await settle(project);
  expect(grid(project)).toEqual({ cols: 80, rows });
  expect(project.drawingFont.cellWidth).toBe(8);
});

// #297: a blank canvas made in one font, switched to another, letterboxed its one-color picture at the old grid's shape.
// The view drew it over the whole grid (one color is never letterboxed), but Into the image merged the cells past the
// fit exactly, as a letterbox's, so Blur never reached them.
test('a blank canvas switched to a font of another height fills the new grid, so Into the image takes every cell into the picture', async () => {
  const { project } = await blank(40, 30);
  await project.setDrawingFont(font8);
  await settle(project);
  expect(grid(project)).toEqual({ cols: 40, rows: 60 });
  expect(toRaw(project.fit)).toEqual({ dx: 0, dy: 0, dw: 40, dh: 60 });
  dab(project, 0, 0); // the top corner: in the old fit's letterbox
  dab(project, 39, 59); // and the bottom one
  await project.mergeIntoPicture();
  await settle(project);
  expect(project.baseRecords.pins.size).toBe(0); // into the picture, not merged exactly
  expect(project.baseLayer.pixelAt(0, 0)).toBeNull();
  expect(project.baseLayer.pixelAt(39, 59)).toBeNull();
  const { width, height } = project.image;
  expect(width / height).toBe(40 / 60);
});

test('with frames, a width change keeps the grid and every frame takes it', async () => {
  const { project } = await photo();
  await project.setDrawingFont(cp437Font);
  await settle(project);
  project.typeAt(3, 2, 'A');
  project.commitEdit();
  project.addFrame('duplicate');
  project.typeAt(4, 2, 'B');
  project.commitEdit();
  const at = grid(project), version = project.history.version, builtBefore = await project.builtFrame(0);
  toastMessage.value = null;
  await project.setDrawingFont({ ...slim, width: 7 }); // the same height at another width: never refused
  expect(toastMessage.value).toBeNull();
  expect(project.drawingFont.cellWidth).toBe(7);
  await project.setDrawingFontWidth(9);
  expect(project.drawingFont.cellWidth).toBe(9);
  expect(project.history.version).toBe(version + 2);
  expect(grid(project)).toEqual(at);
  const built = await project.builtFrame(0); // the frame not showing, built again for the new width
  expect(built).not.toBe(builtBefore);
  project.showFrame(0);
  await settle(project);
  expect(grid(project)).toEqual(at);
  const key = (cells) => cells.map((c) => `${c.char}${c.fg.hex}${c.bg.hex}`).join();
  expect(key(built.cells)).toBe(key(project.cells)); // as the still draws it at 9
  expect(project.editCellAt(3, 2).char).toBe('A');
  expect(project.editCellAt(4, 2)).toBeFalsy();
  project.undo(); // from the other frame
  await settle(project);
  expect(project.drawingFont.cellWidth).toBe(7);
  expect(grid(project)).toEqual(at);
  project.showFrame(1);
  await settle(project);
  expect(project.drawingFont.cellWidth).toBe(7);
  expect(project.editCellAt(4, 2).char).toBe('B');
});

