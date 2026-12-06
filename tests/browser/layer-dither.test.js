// Each layer's own Dither and Dither style (CHAR_KEYS, setLayerChars, commitLayerChars): an old document gives every
// layer the document's, a layer's own changes only that layer as one undo step, an upper vector layer dithers its
// shapes as the lower group does (Ordered by place, Floyd–Steinberg held still through an edit and worked out whole at
// its end), and the left column (ControlPanel.vue) shows Dither in the picked layer's Characters section.
import { legacySlots } from '@/document/layerInfo.js';
import { test, expect, afterEach } from 'vitest';
import { createApp, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, cellsKey, halves } from '../support/app.js';
import { drawnDocument } from '../support/scenes.js';
import { rectShape, ellipseShape, transformed, translation } from '@/document/shapes.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import ControlPanel from '@/components/ControlPanel.vue';

let app = null, host = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
});

const GRADIENT = '/tests/fixtures/images/gradient.png';
const MAUVE = { fill: '#7a5a8a' }; // between CGA's colors: dithering mixes several
const magic = async (blob) => new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 8));
const saved = async (project) => writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() });
const dithers = (project, id) => { const { ditherStyle, dither } = project.charsOf(id); return { ditherStyle, dither }; };

test('an old document opens looking the same, every layer with the document\'s Dither', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 30, rows: 30, quantize: 'cga' });
  project.addShape(rectShape(2, 2, 12, 10, MAUVE));
  project.commitEdit();
  for (const id of ['base', 'vector', 'edit']) project.setLayerChars(id, { dither: 40, ditherStyle: 'bayer' }); // as a file has it
  project.commitLayerChars();
  await settle(project);
  const shown = cellsKey(project), want = { ditherStyle: 'bayer', dither: 40 };
  const blob = await saved(project);
  expect(await magic(blob)).toBe('PHOSPHOR');
  await project.openParts(await readProject(blob), { filename: 'old' });
  await settle(project);
  for (const id of ['base', 'vector', 'edit']) expect(dithers(project, id), id).toEqual(want);
  expect(project.lowerGroup.upper).toEqual([]);
  expect(cellsKey(project)).toEqual(shown);

  // A stack file from before layers had their own Dither: its layers take the document's.
  project.setLayerChars('edit', { chars: '#' });
  await settle(project);
  const again = cellsKey(project), stacked = await saved(project);
  expect(await magic(stacked)).toBe('PHOSPHR2');
  const parts = await readProject(stacked);
  parts.stack = parts.stack.map(({ chars, ...layer }) => (chars ? { ...layer, chars: { ...chars, dither: undefined, ditherStyle: undefined } } : layer))
    .map((layer) => (layer.chars ? { ...layer, chars: Object.fromEntries(Object.entries(layer.chars).filter(([, v]) => v !== undefined)) } : layer));
  expect('dither' in parts.stack[1].chars).toBe(false);
  await project.openParts(parts, { filename: 'stack' });
  await settle(project);
  for (const id of ['base', 'vector', 'edit']) expect(dithers(project, id), id).toEqual(want);
  expect(project.charsOf('edit').chars).toBe('#');
  expect(cellsKey(project)).toEqual(again);
});

// A gradient under CGA with a vector layer above Layer 1 holding a mauve square: { project, workspace, vector }.
async function squareAbove({ cols = 24, rows = 24 } = {}) {
  const { project, workspace } = await createTestApp();
  await loadImage(project, GRADIENT, { cols, rows });
  project.quantize = 'cga';
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  workspace.pickLayer(vector);
  project.addShape(rectShape(4, 4, 12, 12, MAUVE));
  project.commitEdit();
  await settle(project);
  return { project, workspace, vector };
}
const inSquare = (i, cols) => i % cols >= 4 && i % cols < 12 && Math.floor(i / cols) >= 2 && Math.floor(i / cols) < 6;

test('a layer\'s own Dither changes only that layer, and each change is one undo step', async () => {
  const { project, vector } = await squareAbove();
  expect(project.lowerGroup.upper).toEqual([vector]);
  const before = cellsKey(project), version = project.history.version;
  for (const dither of [30, 60, 100]) project.setLayerChars(vector, { dither }); // a slider's drag
  project.commitLayerChars();
  expect(project.history.version).toBe(version + 1);
  expect(dithers(project, vector)).toEqual({ ditherStyle: 'floyd', dither: 100 });
  for (const id of ['base', 'edit']) expect(project.charsOf(id).dither, id).toBe(0);
  expect(project.dither).toBe(0);
  await settle(project);
  const dithered = cellsKey(project);
  const changed = dithered.map((cell, i) => i).filter((i) => dithered[i] !== before[i]);
  expect(changed.length).toBeGreaterThan(0);
  expect(changed.every((i) => inSquare(i, 24))).toBe(true);

  project.setLayerChars(vector, { ditherStyle: 'bayer' }); // a style picked
  project.commitLayerChars();
  project.commitLayerChars(); // nothing more to make a step of
  expect(project.history.version).toBe(version + 2);
  await settle(project);
  expect(cellsKey(project)).not.toEqual(dithered);
  project.undo();
  await settle(project);
  expect(dithers(project, vector)).toEqual({ ditherStyle: 'floyd', dither: 100 });
  expect(cellsKey(project)).toEqual(dithered);
  project.undo();
  await settle(project);
  expect(dithers(project, vector).dither).toBe(0);
  expect(cellsKey(project)).toEqual(before);
  project.redo();
  await settle(project);
  expect(cellsKey(project)).toEqual(dithered);
});

// A mauve square on a vector layer on a blank CGA canvas, in the lower group (right on Base) or above Layer 1, every
// layer set to settings: how the cells inside the square look (their two halves: a cell of one color can be any
// character, and By shape's ties go either way on the GPU).
async function squareCells(where, settings) {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 24, quantize: 'cga' });
  await settle(project);
  const vector = project.addLayer('vector', where);
  for (const id of ['base', 'edit', vector]) project.setLayerChars(id, settings);
  workspace.pickLayer(vector);
  project.addShape(rectShape(4, 4, 20, 20, MAUVE));
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper.length).toBe(where === 'base' ? 0 : 1);
  const shows = (hex) => project.renderer.effective(hex, project.processParams).hex;
  for (const i of [2 * 24 + 4, 5 * 24 + 9, 9 * 24 + 19]) { // Copy takes the colors the cells show
    const look = project.storedLookAt(i % 24, Math.floor(i / 24)), cell = project.cells[i];
    expect([shows(look.fg), shows(look.bg)], `${where} ${i}`).toEqual([cell.fg.hex, cell.bg.hex]);
  }
  return halves(project).map((cell) => cell.join()).filter((cell, i) => i % 24 >= 4 && i % 24 < 20 && Math.floor(i / 24) >= 2 && Math.floor(i / 24) < 10);
}

for (const [name, settings] of [['Random', {}], ['Best match', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 }], ['By shape', { charChoice: 'shape', solids: 0 }]]) {
  test(`under ${name} Ordered Dither on an upper vector layer makes the pattern the lower group makes`, async () => {
    const ordered = { ...settings, dither: 100, ditherStyle: 'bayer' };
    const lower = await squareCells('base', ordered), upper = await squareCells('edit', ordered);
    expect(new Set(lower).size).toBeGreaterThan(1); // a pattern, not one flat color
    expect(upper).toEqual(lower);
    expect(new Set(await squareCells('edit', settings)).size).toBeLessThan(new Set(upper).size);
  });
}

// Best match and By shape included: their cells carry the error as the lower group's resolver does, which an upper
// layer's own Floyd–Steinberg once left out, so a vector layer given a Dither of its own dithered nothing there.
for (const [name, settings] of [['Random', {}], ['Best match', { charChoice: 'best', chars: '▄░▒▓█', solids: 0 }], ['By shape', { charChoice: 'shape', solids: 0 }]]) test(`under ${name} Floyd–Steinberg on an upper vector layer dithers, holds outside a drag and a moment after, then shows what a full render does`, async () => {
  const { project, workspace } = await createTestApp();
  await loadImage(project, GRADIENT, { cols: 40, rows: 40 });
  project.quantize = 'cga';
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  project.setLayerChars(vector, { ...settings, dither: 0, ditherStyle: 'floyd' });
  project.commitLayerChars();
  workspace.pickLayer(vector);
  project.addShape(ellipseShape(0.5, 0.5, 39.5, 39.5, MAUVE));
  const shape = project.addShape(rectShape(4, 4, 10, 10, { fill: '#ff0000' }));
  project.commitEdit();
  await settle(project);
  const flat = cellsKey(project);
  project.setLayerChars(vector, { dither: 100 });
  project.commitLayerChars();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([vector]);
  const before = cellsKey(project);
  expect(before.filter((c, i) => c !== flat[i]).length).toBeGreaterThan(20); // the mauve, between CGA's colors, dithered
  const inArea = (i) => i % 40 >= 3 && i % 40 <= 19 && Math.floor(i / 40) >= 1 && Math.floor(i / 40) <= 8;
  project.beginEdit();
  const start = project.shapes.get(shape);
  for (let k = 1; k <= 5; k++) {
    project.updateShapes([[shape, transformed(start, translation(1.5 * k, k))]]);
    expect(cellsKey(project).filter((c, i) => c !== before[i] && !inArea(i))).toEqual([]);
  }
  const held = cellsKey(project);
  project.commitEdit();
  expect(cellsKey(project).filter((c, i) => c !== held[i] && !inArea(i))).toEqual([]); // still held as the edit ends: it settles once edits pause
  expect(project._settling).toBe(true);
  await settle(project);
  const ended = cellsKey(project);
  expect(ended.filter((c, i) => c !== held[i] && !inArea(i)).length).toBeGreaterThan(0); // its error reaches past the area
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(ended);
});

// A gradient under CGA with a By shape vector layer above Layer 1, its own Floyd–Steinberg at 100, holding an ellipse over
// the grid and a small rect: { project, workspace, vector, rect }.
async function byShapeFloyd({ cols = 60, rows = 60 } = {}) {
  const { project, workspace } = await createTestApp();
  await loadImage(project, GRADIENT, { cols, rows });
  project.quantize = 'cga';
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  project.setLayerChars(vector, { charChoice: 'shape', solids: 0, dither: 100, ditherStyle: 'floyd' });
  project.commitLayerChars();
  workspace.pickLayer(vector);
  project.addShape(ellipseShape(0.5, 0.5, cols - 0.5, rows - 0.5, MAUVE));
  const rect = project.addShape(rectShape(4, 4, 10, 10, { fill: '#ff0000' }));
  project.commitEdit();
  await settle(project);
  return { project, workspace, vector, rect };
}
const nudged = (project, key) => project.updateShapes([[key, transformed(project.shapes.get(key), translation(1, 1))]]);

test('what reads the picture as done takes it settled, though an edit a moment ago still owes it: a merge, a save\'s cells', async () => {
  const late = await byShapeFloyd();
  nudged(late.project, late.rect);
  await settle(late.project);
  const settled = cellsKey(late.project);
  late.project.mergeDown(late.vector);
  await settle(late.project);

  const { project, vector, rect } = await byShapeFloyd();
  nudged(project, rect);
  expect(project._settling).toBe(true);
  expect(cellsKey(project)).not.toEqual(settled); // held: the pattern past the rect waits
  expect(project.artDrawingCells().map((c) => `${c.char}${c.fg.hex}${c.bg.hex}`)).toEqual(settled); // what Save writes
  nudged(project, rect);
  project.updateShapes([[rect, transformed(project.shapes.get(rect), translation(-1, -1))]]); // back where the first nudge left it
  project.mergeDown(vector); // at once
  await settle(project);
  expect(cellsKey(project)).toEqual(cellsKey(late.project));
});

// The base's own By shape and Floyd–Steinberg holds still through an edit the same way, and settles once edits pause, or
// as the next edit begins: it may keep what it reads of the picture. A gradient under CGA with paint on Layer 1, then a
// base edit just made: the project.
async function baseByShapeFloyd({ cols = 60, rows = 60 } = {}) {
  const { project } = await createTestApp();
  await loadImage(project, GRADIENT, { cols, rows });
  project.quantize = 'cga';
  project.setLayerChars('base', { charChoice: 'shape', solids: 0, dither: 100, ditherStyle: 'floyd' });
  project.commitLayerChars();
  project.paintStroke(Array.from({ length: 12 }, (_, k) => ({ x: 3 + k, y: 7 + (k % 3), alpha: 1 })), '#ff3300');
  project.commitEdit();
  await settle(project);
  project.beginEdit();
  project.eraseBase([{ col: 10, row: 5 }, { col: 30, row: 12 }]);
  project.commitEdit();
  return project;
}
const fullRender = async (project) => {
  project.renderer.reset();
  project.render();
  await settle(project);
  return cellsKey(project);
};

test('the base\'s By shape Floyd–Steinberg settles after an edit as a full render does; Save, a merge and the next edit take it settled at once', async () => {
  const late = await baseByShapeFloyd();
  await settle(late);
  const settled = cellsKey(late);
  expect(await fullRender(late)).toEqual(settled);
  late.mergeDown('edit');
  await settle(late);

  const project = await baseByShapeFloyd();
  expect(project._settling).toBe(true);
  expect(cellsKey(project)).not.toEqual(settled); // held: the pattern waits
  expect(project.artDrawingCells().map((c) => `${c.char}${c.fg.hex}${c.bg.hex}`)).toEqual(settled); // what Save writes
  expect(cellsKey(project)).toEqual(settled);

  const merged = await baseByShapeFloyd();
  merged.mergeDown('edit'); // at once
  await settle(merged);
  expect(cellsKey(merged)).toEqual(cellsKey(late));

  const next = await baseByShapeFloyd();
  next.beginEdit();
  expect(next.renderer.baseOwed).toBe(false);
  expect(cellsKey(next)).toEqual(settled); // what a stroke reads (a character painted over keeps it)
  next.commitEdit();
});

// The base's settling runs a slice at a time too; an edit between slices holds the grid again, and the walk begun on the
// one before is dropped and begun again, ending as a full render does.
test('an edit between the base\'s settling slices starts it again, and it ends as a full render does', async () => {
  const project = await baseByShapeFloyd({ cols: 160, rows: 160 });
  const settleBase = project.renderer.settleBase.bind(project.renderer);
  let steps = 0, began = 0;
  project.renderer.settleBase = () => {
    const walk = settleBase();
    if (walk) began++;
    return walk && { step: (ms) => { steps++; return walk.step(ms); } };
  };
  await expect.poll(() => steps, { timeout: 3000, interval: 1 }).toBeGreaterThan(0);
  expect(project._settling).toBe(true); // more slices to come
  project.beginEdit(); // settles it at once, then holds it again
  project.eraseBase([{ col: 100, row: 60 }]);
  project.commitEdit();
  expect(project.renderer.baseOwed).toBe(true);
  await settle(project);
  expect(began).toBeGreaterThan(2); // the sliced walk, the one the edit took at once, and one after it
  const ended = cellsKey(project);
  expect(await fullRender(project)).toEqual(ended);
});

// The settling runs a slice at a time; an edit between slices drops it and puts back what it owed, and it comes out as a
// full render's still. A By shape layer of its own settings under the Floyd–Steinberg one is laid in the same walk.
test('an edit between a settling\'s slices starts it again after the pause, and it ends as a full render does', async () => {
  const { project, workspace, vector, rect } = await byShapeFloyd({ cols: 160, rows: 160 });
  const under = project.addLayer('vector', 'edit');
  project.setLayerChars(under, { charChoice: 'shape', solids: 0, dither: 0 });
  project.commitLayerChars();
  workspace.pickLayer(under);
  const far = project.addShape(rectShape(120, 200, 150, 260, { fill: '#00aa00' }));
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([under, vector]);
  const settleOwed = project.renderer.settleOwed.bind(project.renderer);
  let steps = 0, began = 0;
  project.renderer.settleOwed = (...args) => {
    began++;
    const walk = settleOwed(...args);
    return walk && { ...walk, step: (ms) => { steps++; return walk.step(ms); } };
  };
  nudged(project, rect);
  await expect.poll(() => steps, { timeout: 3000, interval: 1 }).toBeGreaterThan(0);
  expect(project._settling).toBe(true); // more slices to come
  nudged(project, far); // a change the Floyd–Steinberg layer doesn't reach
  await settle(project);
  expect(began).toBeGreaterThan(1); // the first was dropped and begun again
  const ended = cellsKey(project);
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(ended);
});

test('two Floyd–Steinberg layers, one over the other: an edit that reaches only the higher one settles both', async () => {
  const { project, workspace } = await createTestApp();
  await loadImage(project, GRADIENT, { cols: 40, rows: 40 });
  project.quantize = 'cga';
  await settle(project);
  const lower = project.addLayer('vector', 'edit'), higher = project.addLayer('vector', lower);
  for (const id of [lower, higher]) project.setLayerChars(id, { dither: 100, ditherStyle: 'floyd' });
  project.commitLayerChars();
  workspace.pickLayer(lower);
  project.addShape(rectShape(0, 0, 24, 40, MAUVE));
  project.commitEdit();
  workspace.pickLayer(higher);
  project.addShape(rectShape(16, 0, 40, 1, { fill: '#aa3366' })); // a strip over the top of the lower one
  const far = project.addShape(rectShape(30, 30, 34, 34, { fill: '#ff0000' })); // and a rect away from it
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([lower, higher]);
  project.updateShapes([[far, transformed(project.shapes.get(far), translation(1, 1))]]);
  await settle(project);
  const moved = cellsKey(project);
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(moved);
});

test('a document whose layers all have the base\'s Dither saves in the old form; one with its own saves as a stack and comes back', async () => {
  const { project, workspace } = await createTestApp();
  await loadImage(project, GRADIENT, { cols: 24, rows: 24 });
  project.quantize = 'cga';
  await settle(project);
  const vector = project.addLayer('vector', 'base');
  workspace.pickLayer(vector);
  project.addShape(rectShape(4, 4, 12, 12, MAUVE));
  project.commitEdit();
  await settle(project);
  expect(await magic(await saved(project))).toBe('PHOSPHOR');
  project.setLayerChars(vector, { dither: 70, ditherStyle: 'bayer' });
  project.commitLayerChars();
  await settle(project);
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(false);
  const shown = cellsKey(project), blob = await saved(project);
  expect(await magic(blob)).toBe('PHOSPHR2');
  await project.openParts(await readProject(blob), { filename: 'own' });
  await settle(project);
  expect(dithers(project, vector)).toEqual({ ditherStyle: 'bayer', dither: 70 });
  expect(project.dither).toBe(0);
  expect(cellsKey(project)).toEqual(shown);
});

test('Base\'s Dither changed keeps a cells layer, which has nothing to dither, in the lower group and the old form', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10, quantize: 'cga' });
  await settle(project);
  project.setLayerChars('base', { dither: 30, ditherStyle: 'bayer' });
  project.commitLayerChars();
  await settle(project);
  expect(project.charsOf('edit').dither).toBe(30); // it holds none: the base's
  expect(project.lowerGroup.cells).toBe('edit');
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(true);
  expect(await magic(await saved(project))).toBe('PHOSPHOR');
});

test('a cells layer holds no Dither: it isn\'t saved, an old file\'s is dropped, and a layer made from it takes the base\'s', async () => {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10, quantize: 'cga' });
  await settle(project);
  project.setLayerChars('base', { dither: 50 });
  project.commitLayerChars();
  expect(project.setLayerChars('edit', { dither: 20 })).toBe(false);
  expect('dither' in project.layerById('edit').chars).toBe(false);
  expect(project.charsOf('edit').dither).toBe(50);
  workspace.pickLayer('edit');
  const vector = project.addLayer('vector', 'edit'); // Add vector layer with Layer 1 picked
  expect(dithers(project, vector)).toEqual({ ditherStyle: 'floyd', dither: 50 });
  project.setLayerChars('edit', { chars: '#' });
  const parts = await readProject(await saved(project));
  const edit = parts.stack.find((layer) => layer.id === 'edit');
  expect('dither' in edit.chars).toBe(false);
  parts.stack = parts.stack.map((layer) => (layer.id === 'edit' ? { ...layer, chars: { ...layer.chars, dither: 90 } } : layer)); // as a file from before
  await project.openParts(parts, { filename: 'old' });
  await settle(project);
  expect('dither' in project.layerById('edit').chars).toBe(false);
  expect(project.charsOf('edit').dither).toBe(50);
});

test('in a room the vector layer a host adds with Layer 1 picked takes Base\'s Dither, and the stack stays one set', async () => {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10, quantize: 'cga' });
  await settle(project);
  workspace.pickLayer('edit');
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    project.setLayerChars('base', { dither: 60 });
    project.commitLayerChars();
    project.addLayer('vector', 'base'); // the room's missing vector layer
    expect(!!legacySlots(project.layers, project.baseChars)).toBe(true);
    expect(project.lowerGroup.upper).toEqual([]);
  } finally {
    project.stopSharing();
  }
});

test('going live drops a layer\'s own Dither steps, so undo in the room never brings one back', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10, quantize: 'cga' });
  await settle(project);
  const vector = project.addLayer('vector', 'base');
  project.setLayerChars('base', { dither: 20 }); // the base's own stays a step
  project.commitLayerChars();
  project.setLayerChars(vector, { dither: 30 });
  project.commitLayerChars();
  project.setLayerChars(vector, { dither: 0 });
  project.commitLayerChars();
  project.setLayerChars(vector, { dither: 20 });
  project.commitLayerChars();
  await settle(project);
  expect(!!legacySlots(project.layers, project.baseChars)).toBe(true);
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    project.undo();
    expect(project.dither).toBe(0); // the base's step, undone: the layer keeps its own
    expect(dithers(project, vector).dither).toBe(20);
    for (let i = 0; i < 4; i++) project.undo();
    expect(dithers(project, vector).dither).toBe(20); // none of its own steps came back
  } finally {
    project.stopSharing();
  }
});

async function mountPanel(pinia) {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(ControlPanel).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
}
const sectionOf = (words) => [...host.querySelectorAll('aside > fieldset')].find((set) => set.querySelector('legend')?.textContent.includes(words)); // Drawing's has none

test('Dither shows in Characters for Base and a vector layer, not a cells layer, and only with a palette', async () => {
  const { project, workspace, pinia } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10, quantize: 'cga' });
  await settle(project);
  const vector = project.addLayer('vector', 'edit');
  workspace.pickLayer('base');
  await mountPanel(pinia);
  expect(host.querySelector('fieldset.drawing #dither')).toBeNull();
  expect(sectionOf('Layer Base').querySelector('#dither')).toBeTruthy();
  expect(sectionOf('Layer Base').querySelector('#ditherStyle')).toBeTruthy();
  workspace.pickLayer('edit');
  await nextTick();
  expect(host.querySelector('#dither')).toBeNull();
  expect(host.querySelector('#ditherStyle')).toBeNull();
  workspace.pickLayer(vector);
  await nextTick();
  const style = sectionOf('Layer Vector 1').querySelector('#ditherStyle');
  const version = project.history.version;
  style.value = 'bayer';
  style.dispatchEvent(new Event('change'));
  await nextTick();
  expect(project.charsOf(vector).ditherStyle).toBe('bayer');
  expect(project.ditherStyle).toBe('floyd');
  expect(project.history.version).toBe(version + 1);
  project.quantize = 'none';
  await nextTick();
  expect(host.querySelector('#dither')).toBeNull();
});
