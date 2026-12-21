// Cell data in the drawing (the cellData setting, src/store/project/cellData.js): records a plugin keeps on grid cells,
// each on a layer and going with it (copied, deleted, merged), each change an undo step, kept through a canvas resize,
// moved by a crop, saved with the drawing whether or not the plugin is there, and left alone by every edit of the art.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { writeProject } from '@/document/projectIO.js';
import { cellDataLayer } from '@/tools/cellData.js';
import { rectShape } from '@/document/shapes.js';
import { usePluginStore } from '@/store/PluginStore';
import { toastMessage } from '@/composables/useToast';
import { t } from '@/i18n';
import cellMarks from '../fixtures/plugins/cell-marks/cell-marks.js';

const PLUGIN = 'jane.marks', MARK = `plugin:${PLUGIN}/mark`;
const [KIND] = readScript({ default: { cellData: [{
  id: 'mark', name: 'Mark', draw() {},
  fields: [
    { id: 'h', kind: 'slider', name: 'H', min: 0, max: 100, step: 1, default: 1 },
    { id: 'note', kind: 'text', name: 'Note', default: '', most: 200 },
  ],
}] } }, 5).cellData;

afterEach(() => unregisterScript(PLUGIN));

async function drawing() {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  await settle(app.project);
  await onPlugin({ cellData: [KIND] }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 5 } });
  return app;
}

const marks = (project, layer = 'edit') => project.cellData[PLUGIN]?.mark?.[layer] ?? {};

test('a record set, changed and removed is one undo step each', async () => {
  const { project } = await drawing();
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 5 } })).toBe(true);
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 6 } })).toBe(true);
  expect(project.putCellData(MARK, 'edit', { '2,3': null })).toBe(true);
  expect(project.cellData).toEqual({});
  project.undo();
  expect(marks(project)).toEqual({ '2,3': { h: 6 } });
  project.undo();
  expect(marks(project)).toEqual({ '2,3': { h: 5 } });
  project.undo();
  expect(project.cellData).toEqual({});
  project.redo();
  project.redo();
  expect(marks(project)).toEqual({ '2,3': { h: 6 } });
  project.redo();
  expect(project.cellData).toEqual({});
});

test('a record is stored as given, a value past its field kept, and the same values again are no step', async () => {
  const { project } = await drawing();
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 500, junk: [1, 2] } })).toBe(true);
  expect(marks(project)['2,3']).toEqual({ h: 500, junk: [1, 2] }); // read as the default, kept as it is till it's changed
  expect(Object.isFrozen(marks(project)['2,3'].junk)).toBe(true);
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 500, junk: [1, 2] } })).toBe(false);
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 1 } })).toBe(true); // a value left out is gone
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 1, bad: NaN } })).toBe(false); // nothing written
  expect(marks(project)['2,3']).toEqual({ h: 1 });
  const version = project.history.version, before = project.cellData;
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 1 } })).toBe(false);
  expect(project.putCellData(MARK, 'edit', { '9,9': null })).toBe(false);
  expect(project.history.version).toBe(version);
  expect(project.cellData).toBe(before);
});

test('refused without the kind, on a layer the drawing hasn\'t, at a key that isn\'t a place, and in a room; a large change is written', async () => {
  const { project } = await drawing();
  expect(project.putCellData('plugin:nobody.x/mark', 'edit', { '1,1': { h: 2 } })).toBe(false);
  expect(project.putCellData(`plugin:${PLUGIN}/other`, 'edit', { '1,1': { h: 2 } })).toBe(false);
  for (const layer of ['L1', 'vector', 'nope', undefined]) expect(project.putCellData(MARK, layer, { '1,1': { h: 2 } })).toBe(false); // a layer the stack hasn't
  for (const key of ['x,y', '01,1', '-1,0']) expect(project.putCellData(MARK, 'edit', { '1,1': { h: 2 }, [key]: { h: 3 } })).toBe(false); // nothing written, the good key either
  expect(project.cellData).toEqual({});

  const note = 'x'.repeat(200), many = {};
  for (let i = 0; i < 1500; i++) many[`${i % 100},${Math.floor(i / 100)}`] = { h: 2, note };
  expect(JSON.stringify(many).length).toBeGreaterThan(300 * 1024);
  expect(project.putCellData(MARK, 'edit', many)).toBe(true);
  expect(marks(project)).toEqual(many);
  const pushed = vi.spyOn(project.history, 'push');
  expect(project.putCellData(MARK, 'edit', { '0,0': { h: 3 } })).toBe(true);
  expect(pushed.mock.calls[0][0].bytes).toBeLessThan(500); // the step holds one record's before and after, not the map
  project.undo();
  project.undo();

  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    expect(project.putCellData(MARK, 'edit', { '1,1': { h: 2 } })).toBe(false);
    expect(project.cellData).toEqual({});
  } finally {
    project.stopSharing();
  }
});

test('records make a Dimensions change a canvas resize and are kept past the edge', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '15,5': { h: 3 } });
  project.clearHistory(); // as a drawing reopened: nothing to undo holds the grid
  const kept = project.cellData;
  expect(project.resizesCanvas).toBe(true);
  project.aspectLock = false;
  project.updateCols(10);
  await settle(project);
  expect(project.cols).toBe(10);
  expect(project.cellData).toBe(kept);
  project.updateCols(20);
  await settle(project);
  expect(marks(project)).toEqual({ '15,5': { h: 3 } });
});

test('a crop moves every layer\'s records and cuts the rest, and undo brings them back', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 }, '5,5': { h: 7 } });
  project.putCellData(MARK, 'base', { '6,4': { h: 8 }, '0,0': { h: 9 } });
  const both = project.cellData;
  project.cropTo({ c0: 4, r0: 4, c1: 9, r1: 9 });
  expect(project.cellData[PLUGIN].mark).toEqual({ edit: { '1,1': { h: 7 } }, base: { '2,0': { h: 8 } } });
  project.undo();
  expect(project.cellData).toBe(both);
  project.redo();
  expect(marks(project)).toEqual({ '1,1': { h: 7 } });
});

test('a record is on the layer it was put on, each layer\'s apart', async () => {
  const { project } = await drawing();
  expect(project.putCellData(MARK, 'base', { '2,3': { h: 1 } })).toBe(true);
  expect(project.putCellData(MARK, 'edit', { '2,3': { h: 2 } })).toBe(true);
  expect(project.cellData[PLUGIN].mark).toEqual({ base: { '2,3': { h: 1 } }, edit: { '2,3': { h: 2 } } });
  expect(project.putCellData(MARK, 'base', { '2,3': null })).toBe(true);
  expect(project.cellData[PLUGIN].mark).toEqual({ edit: { '2,3': { h: 2 } } });
  project.undo();
  expect(marks(project, 'base')).toEqual({ '2,3': { h: 1 } });
});

// An older drawing's records, a kind's keys its places, as cellData was before records were on layers.
async function reopened(project, cellData) {
  const parts = await project.projectParts();
  const rest = await (await writeProject({ ...parts, settings: { ...parts.settings, cellData }, imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  await project.restoreDocument({ record: { rest, filename: 'older', savedToFile: false, dirty: false }, imageBuffer: project.imageBuffer }, { documentId: 'older' });
  await settle(project);
}

test('an older drawing\'s records each go to the topmost layer with something at the cell, hidden or not, else the base', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.useLayer('edit');
  for (const [col, char] of [[1, 'a'], [2, 'b'], [6, '漢']]) project.typeAt(col, 0, char, { fg: '#ffffff' });
  project.commitPending();
  expect(project.editCells.has('7,0')).toBe(true); // typed, the wide character's second column has the layer's space
  project.editCells = new Map([...project.editCells].filter(([key]) => key !== '7,0')); // and without it, the lead alone
  project.paintStroke([{ x: 3, y: 1, alpha: 1 }], '#ff0000'); // paint alone, under the cell's lower half
  project.commitPending();
  project.useLayer(top);
  project.typeAt(2, 0, 'c', { fg: '#ffffff' });
  project.commitPending();
  project.setLayerHidden(top, true);
  const record = (h) => ({ h });
  await reopened(project, { [PLUGIN]: { mark: { '1,0': record(1), '2,0': record(2), '3,0': record(3), '5,0': record(5), '6,0': record(6), '7,0': record(7), '25,30': record(8), L9: { '0,0': record(9) } } } });
  expect(project.cellData).toEqual({ [PLUGIN]: { mark: {
    edit: { '1,0': record(1), '3,0': record(3), '6,0': record(6), '7,0': record(7) }, // a wide character's two columns together
    [top]: { '2,0': record(2) },
    base: { '5,0': record(5), '25,30': record(8) }, // past the grid's edge: nothing's there
  } } });
  expect(project.isDirty).toBe(false);
  const moved = project.cellData;
  await reopened(project, moved); // on layers already: as they are
  expect(project.cellData).toEqual(moved);
});

test('in a movie, an older drawing\'s records go by the frame it opens on', async () => {
  const { project } = await drawing();
  project.addFrame('duplicate');
  project.showFrame(1);
  project.typeAt(8, 0, 'z', { fg: '#ffffff' });
  project.commitPending();
  await settle(project);
  await reopened(project, { [PLUGIN]: { mark: { '8,0': { h: 1 } } } });
  expect(project.frame).toBe(1);
  expect(project.cellData).toEqual({ [PLUGIN]: { mark: { edit: { '8,0': { h: 1 } } } } });
});

test('an older drawing with no cells layer over the base: its records go to the base, where the Cell data tool puts more', async () => {
  const { project } = await drawing();
  await project.setBlankCanvas({ cols: 20, rows: 20 });
  project.addLayer('vector');
  await settle(project);
  await reopened(project, { [PLUGIN]: { mark: { '1,1': { h: 4 } } } });
  expect(project.layers.map(({ id }) => id)).toEqual(['base', 'vector']);
  expect(project.cellData).toEqual({ [PLUGIN]: { mark: { base: { '1,1': { h: 4 } } } } });
  expect(cellDataLayer(project)).toBe('base');
  expect(project.putCellData(MARK, cellDataLayer(project), { '2,2': { h: 5 } })).toBe(true);
});

test('a new drawing starts with none', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  expect(project.cellData).toEqual({});
});

test('kept through save and reopen without the plugin', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2, note: 'hi' }, '4,0': { h: 9 } });
  const before = project.cellData;
  const file = await project.projectFile();
  unregisterScript(PLUGIN);
  await project.loadProject(new File([file], 'marks.pho'));
  await settle(project);
  expect(project.cellData).toEqual(before);
  expect(project.isDirty).toBe(false);
});

test('kept in memory, not in localStorage, and brought back by autosave\'s restore', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2, extra: [1, { a: 'b' }] } });
  const before = project.cellData;
  expect(Object.keys(localStorage).some((key) => key.includes('cellData'))).toBe(false);
  const rest = await (await writeProject({ ...await project.projectParts(), imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  const imageBuffer = project.imageBuffer;
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  expect(project.cellData).toEqual({});
  await project.restoreDocument({ record: { rest, filename: 'back', savedToFile: false, dirty: false }, imageBuffer }, { documentId: 'restored' });
  await settle(project);
  expect(project.cellData).toEqual(before);
});

test('art edits leave records alone: typing in Insert mode, a moved selection', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '3,0': { h: 4 } });
  const kept = project.cellData;
  project.typeAt(4, 0, 'b', { fg: '#ffffff' });
  project.commitPending();
  expect(project.typeAt(0, 0, 'a', { fg: '#ffffff' }, { mode: 'insert' })).toBe(true);
  project.commitPending();
  expect(project.editCellAt(5, 0)?.char).toBe('b'); // pushed along past the record's cell
  expect(project.cellData).toBe(kept);
  expect(project.moveSelection({ c0: 0, r0: 0, c1: 5, r1: 0 }, ['base', 'edit'], 2, 1)).toBeTruthy();
  project.commitPending();
  expect(project.editCellAt(7, 1)?.char).toBe('b');
  expect(project.cellData).toBe(kept);
});

const type = (project, id, col, row) => {
  project.useLayer(id);
  project.typeAt(col, row, 'x', { fg: '#ffffff' });
  project.commitPending();
};
const all = (project) => project.cellData[PLUGIN]?.mark ?? {};

test('Duplicate copies a layer\'s records onto the copy, in its undo step', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.putCellData(MARK, top, { '1,1': { h: 1 } });
  project.putCellData(MARK, 'edit', { '2,2': { h: 2 } });
  const before = project.cellData, copy = project.duplicateLayer(top);
  expect(all(project)).toEqual({ [top]: { '1,1': { h: 1 } }, [copy]: { '1,1': { h: 1 } }, edit: { '2,2': { h: 2 } } });
  project.undo();
  expect(project.cellData).toEqual(before);
  project.redo();
  expect(marks(project, copy)).toEqual({ '1,1': { h: 1 } });
});

test('Delete takes a layer\'s records with it and undo brings them back; a layer added in its place has none', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.putCellData(MARK, top, { '1,1': { h: 1 } });
  project.putCellData(MARK, 'edit', { '2,2': { h: 2 } });
  const before = project.cellData;
  expect(project.deleteLayer(top)).toBe(true);
  expect(all(project)).toEqual({ edit: { '2,2': { h: 2 } } });
  expect(project.addLayer('cells')).toBe(top); // its id used again
  expect(marks(project, top)).toEqual({});
  project.undo(); // the add
  project.undo(); // the delete
  expect(project.cellData).toEqual(before);
  project.redo();
  expect(all(project)).toEqual({ edit: { '2,2': { h: 2 } } });
  project.undo();

  project.startSharing({ send: () => {}, role: 'host', me: 'mine' }); // in a room, with no undo step, they go too
  try {
    expect(project.deleteLayer(top)).toBe(true);
    expect(all(project)).toEqual({ edit: { '2,2': { h: 2 } } });
  } finally {
    project.stopSharing();
  }
  expect(marks(project, project.addLayer('cells'))).toEqual({});
});

test('in a room, a record step from before going live can\'t put back a deleted or merged layer\'s records', async () => {
  const changes = [(project, top) => project.deleteLayer(top), (project, top) => project.mergeDown(top)];
  for (const [change, erased] of changes.flatMap((change) => [[change, false], [change, true]])) {
    const { project } = await drawing();
    const top = project.addLayer('cells');
    type(project, top, 1, 1);
    project.putCellData(MARK, top, { '1,1': { h: 1 } });
    project.putCellData(MARK, 'edit', { '2,2': { h: 2 } });
    if (erased) project.putCellData(MARK, top, { '1,1': null }); // a step whose undo would bring it back, with the layer having none
    project.shareWholeDocument = vi.fn();
    project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
    try {
      expect(change(project, top)).toBe(true);
      const after = project.cellData;
      project.undo(); // the records' steps went with the change: nothing of theirs to undo
      expect(project.cellData).toBe(after);
      expect(marks(project, top)).toEqual({});
    } finally {
      project.stopSharing();
    }
    expect(marks(project, project.addLayer('cells'))).toEqual({});
  }
});

test('a layer the room\'s stack no longer has (applyLayers: a host\'s reload replaying its tail) takes its records with it, and undo brings none back', async () => {
  const gone = (project, top) => project.applyLayers({ stack: project.layers.filter(({ id }) => id !== top).map(({ id, kind, name }) => ({ id, kind, name })) });
  for (const live of [false, true]) {
    const { project } = await drawing();
    const top = project.addLayer('cells');
    project.putCellData(MARK, top, { '1,1': { h: 1 } });
    project.putCellData(MARK, 'edit', { '2,2': { h: 2 } });
    if (!live) { // before sharing starts: the adding's step is still there, for undo to trip on
      gone(project, top);
      expect(project.layerById(top)).toBe(undefined);
      expect(all(project)).toEqual({ edit: { '2,2': { h: 2 } } });
      continue;
    }
    project.shareWholeDocument = vi.fn();
    project.startSharing({ send: () => {}, role: 'host', me: 'mine' }); // the record steps stay; the layer's own went
    try {
      gone(project, top);
      expect(all(project)).toEqual({ edit: { '2,2': { h: 2 } } });
      const after = project.cellData;
      project.undo(); // the records' steps went with the layer (dropRecordSteps): none puts its records back on its id
      expect(project.cellData).toBe(after);
    } finally {
      project.stopSharing();
    }
    expect(marks(project, project.addLayer('cells'))).toEqual({});
  }
});

test('Merge down joins the upper layer\'s records into the lower\'s, the upper\'s winning a cell both have, in its undo step', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  type(project, top, 1, 1);
  project.putCellData(MARK, top, { '1,1': { h: 1 }, '5,5': { h: 5 } });
  project.putCellData(MARK, 'edit', { '1,1': { h: 9 }, '4,4': { h: 4 } });
  project.putCellData(MARK, 'base', { '4,4': { h: 0 } });
  const before = project.cellData;
  expect(project.mergeDown(top)).toBe(true);
  expect(all(project)).toEqual({ edit: { '1,1': { h: 1 }, '4,4': { h: 4 }, '5,5': { h: 5 } }, base: { '4,4': { h: 0 } } });
  project.undo();
  expect(project.cellData).toEqual(before);
  project.redo();
  expect(marks(project, 'edit')).toEqual({ '1,1': { h: 1 }, '4,4': { h: 4 }, '5,5': { h: 5 } });
  project.undo();

  expect(project.mergeDown(top, { c0: 0, r0: 0, c1: 2, r1: 2 })).toBe(true); // a selection's: those inside it
  expect(all(project)).toEqual({ [top]: { '5,5': { h: 5 } }, edit: { '1,1': { h: 1 }, '4,4': { h: 4 } }, base: { '4,4': { h: 0 } } });
  project.undo();
  expect(project.cellData).toEqual(before);

  type(project, 'edit', 4, 4);
  expect(project.mergeDown('edit')).toBe(true); // onto the base
  expect(all(project)).toEqual({ [top]: { '1,1': { h: 1 }, '5,5': { h: 5 } }, base: { '1,1': { h: 9 }, '4,4': { h: 4 } } });
});

test('a vector layer\'s records go onto the base with its shapes, by way of a cells layer too, and undo leaves none behind', async () => {
  const { project, workspace } = await drawing();
  const vector = project.addLayer('vector', 'base');
  workspace.pickLayer(vector);
  project.addShape(rectShape(2, 2, 6, 6, { fill: '#ff0000' }));
  project.commitEdit();
  project.setLayerChars(vector, { chars: '#' }); // its own characters: merged through a cells layer made for it
  project.commitLayerChars();
  await settle(project);
  project.putCellData(MARK, vector, { '1,1': { h: 1 } });
  project.putCellData(MARK, 'base', { '1,1': { h: 0 }, '3,3': { h: 3 } });
  const before = project.cellData;
  for (const merge of [() => project.mergeDown(vector), () => project.mergeShapesIntoPicture(vector)]) {
    expect(await merge()).toBe(true);
    await settle(project);
    expect(project.layerById(vector)).toBe(undefined);
    expect(all(project)).toEqual({ base: { '1,1': { h: 1 }, '3,3': { h: 3 } } });
    project.undo();
    await settle(project);
    expect(project.cellData).toEqual(before);
    const added = project.addLayer('cells'); // the id the cells layer between had
    expect(marks(project, added)).toEqual({});
    project.undo();
  }
});

test('Into the image and Flatten put the layers\' records on the base, the upper\'s winning, and undo puts them back', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  type(project, 'edit', 2, 2);
  project.putCellData(MARK, 'base', { '1,1': { h: 0 }, '5,5': { h: 5 } });
  project.putCellData(MARK, 'edit', { '1,1': { h: 1 }, '2,2': { h: 2 } });
  project.putCellData(MARK, top, { '2,2': { h: 3 } });
  const before = project.cellData;
  await project.mergeIntoPicture();
  await settle(project);
  expect(project.layerById('edit')).toBe(undefined);
  expect(all(project)).toEqual({ base: { '1,1': { h: 1 }, '2,2': { h: 2 }, '5,5': { h: 5 } }, [top]: { '2,2': { h: 3 } } });
  project.undo();
  await settle(project);
  expect(project.cellData).toEqual(before);

  for (const layer of ['edit', 'base']) {
    expect(await project.flattenDrawing({ layer })).toBe(true);
    expect(all(project)).toEqual({ base: { '1,1': { h: 1 }, '2,2': { h: 3 }, '5,5': { h: 5 } } });
    project.undo();
    await settle(project);
    expect(project.cellData).toEqual(before);
  }

  project.setLayerHidden(top, true); // its art doesn't go into the cells, but its records are kept, a higher layer's winning as ever
  project.putCellData(MARK, top, { '5,5': { h: 6 }, '7,7': { h: 7 } });
  expect(await project.flattenDrawing({ layer: 'edit' })).toBe(true);
  expect(all(project)).toEqual({ base: { '1,1': { h: 1 }, '2,2': { h: 3 }, '5,5': { h: 6 }, '7,7': { h: 7 } } });
});

// The test plugin (tests/fixtures/plugins/cell-marks/): its mark refuses a layer whose Side setting is Right.
const MARKS = 'test.cell-marks', SIDE = `plugin:${MARKS}/side`, MARKS_MARK = `plugin:${MARKS}/mark`;

test('a setting a layer\'s records are refused on removes them in its step, said with a count; undo brings both back', async () => {
  const { project, pinia } = await drawing();
  await onPlugin(readScript({ default: cellMarks }, 8), { pluginId: MARKS, pinia, manifest: { phosphor: 8 } });
  try {
    const on = (layer) => project.cellData[MARKS]?.mark?.[layer] ?? {};
    project.putCellData(MARKS_MARK, 'edit', { '1,1': { weight: 2 }, '2,1': { weight: 3 }, '3,1': { weight: 4 } });
    project.putCellData(MARKS_MARK, 'base', { '1,1': { weight: 5 } });
    project.putCellData(MARK, 'edit', { '4,4': { h: 1 } }); // another plugin's: its kind isn't asked
    const [records, settings, version] = [project.cellData, project.layerSettings, project.history.version];
    expect(project.putLayerSetting(SIDE, 'edit', { side: 1 })).toBe(true); // Right
    expect(project.history.version).toBe(version + 1);
    expect(on('edit')).toEqual({});
    expect(Object.keys(on('base'))).toEqual(['1,1']);
    expect(marks(project)).toEqual({ '4,4': { h: 1 } });
    expect(toastMessage.value).toBe(t('plugins.recordsRemoved', { count: 3, name: 'Mark', words: 'No marks on a right side' }, 3));
    expect(project.resizesCanvas).toBe(true); // the step moved records: it holds the grid as their step would
    project.undo();
    expect([project.cellData, project.layerSettings]).toEqual([records, settings]);
    project.redo();
    expect([on('edit'), project.layerSettings[MARKS].side.edit]).toEqual([{}, { side: 1 }]);

    toastMessage.value = null;
    project.putCellData(MARKS_MARK, 'base', { '2,2': { weight: 1 } });
    expect(project.putLayerSetting(SIDE, 'base', { side: 0 })).toBe(true); // Left: taken, nothing removed
    expect(project.putLayerSetting(SIDE, 'edit', null)).toBe(true); // removed: back to Left, its defaults
    expect(Object.keys(on('base'))).toEqual(['1,1', '2,2']);
    expect(toastMessage.value).toBe(null);
  } finally {
    unregisterScript(MARKS);
  }
});

test('a failing accepts keeps a layer\'s records when its setting changes: a plugin\'s fault never takes a person\'s marks', async () => {
  const { project, pinia } = await drawing();
  const [kind] = readScript({ default: { cellData: [{ ...KIND, accepts: () => { throw new Error('no layers today'); } }] } }, 7).cellData;
  const [setting] = readScript({ default: { layerSettings: cellMarks.layerSettings } }, 8).layerSettings;
  await onPlugin({ cellData: [kind], layerSettings: [setting] }, { pluginId: PLUGIN, hash: 'accepts-throws-on-change', pinia, manifest: { phosphor: 7 } });
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  expect(project.putLayerSetting(`plugin:${PLUGIN}/side`, 'edit', { side: 1 })).toBe(true);
  expect(marks(project)).toEqual({ '1,1': { h: 2 } });
  expect(usePluginStore(pinia).problems[PLUGIN]).toBe(t('plugins.acceptsFailed', { name: 'Mark', message: 'no layers today' }));
});
