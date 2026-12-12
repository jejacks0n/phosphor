// Cell data in the drawing (the cellData setting, src/store/project/cellData.js): records a plugin keeps on grid cells,
// each change an undo step, kept through a canvas resize, moved by a crop, saved with the drawing whether or not the
// plugin is there, and left alone by every edit of the art.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { writeProject } from '@/document/projectIO.js';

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

const marks = (project) => project.cellData[PLUGIN]?.mark ?? {};

test('a record set, changed and removed is one undo step each', async () => {
  const { project } = await drawing();
  expect(project.putCellData(MARK, { '2,3': { h: 5 } })).toBe(true);
  expect(project.putCellData(MARK, { '2,3': { h: 6 } })).toBe(true);
  expect(project.putCellData(MARK, { '2,3': null })).toBe(true);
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
  expect(project.putCellData(MARK, { '2,3': { h: 500, junk: [1, 2] } })).toBe(true);
  expect(marks(project)['2,3']).toEqual({ h: 500, junk: [1, 2] }); // read as the default, kept as it is till it's changed
  expect(Object.isFrozen(marks(project)['2,3'].junk)).toBe(true);
  expect(project.putCellData(MARK, { '2,3': { h: 500, junk: [1, 2] } })).toBe(false);
  expect(project.putCellData(MARK, { '2,3': { h: 1 } })).toBe(true); // a value left out is gone
  expect(project.putCellData(MARK, { '2,3': { h: 1, bad: NaN } })).toBe(false); // nothing written
  expect(marks(project)['2,3']).toEqual({ h: 1 });
  const version = project.history.version, before = project.cellData;
  expect(project.putCellData(MARK, { '2,3': { h: 1 } })).toBe(false);
  expect(project.putCellData(MARK, { '9,9': null })).toBe(false);
  expect(project.history.version).toBe(version);
  expect(project.cellData).toBe(before);
});

test('refused without the kind, at a key that isn\'t a place, and in a room; a large change is written', async () => {
  const { project } = await drawing();
  expect(project.putCellData('plugin:nobody.x/mark', { '1,1': { h: 2 } })).toBe(false);
  expect(project.putCellData(`plugin:${PLUGIN}/other`, { '1,1': { h: 2 } })).toBe(false);
  for (const key of ['x,y', '01,1', '-1,0']) expect(project.putCellData(MARK, { '1,1': { h: 2 }, [key]: { h: 3 } })).toBe(false); // nothing written, the good key either
  expect(project.cellData).toEqual({});

  const note = 'x'.repeat(200), many = {};
  for (let i = 0; i < 1500; i++) many[`${i % 100},${Math.floor(i / 100)}`] = { h: 2, note };
  expect(JSON.stringify(many).length).toBeGreaterThan(300 * 1024);
  expect(project.putCellData(MARK, many)).toBe(true);
  expect(marks(project)).toEqual(many);
  const pushed = vi.spyOn(project.history, 'push');
  expect(project.putCellData(MARK, { '0,0': { h: 3 } })).toBe(true);
  expect(pushed.mock.calls[0][0].bytes).toBeLessThan(500); // the step holds one record's before and after, not the map
  project.undo();
  project.undo();

  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    expect(project.putCellData(MARK, { '1,1': { h: 2 } })).toBe(false);
    expect(project.cellData).toEqual({});
  } finally {
    project.stopSharing();
  }
});

test('records make a Dimensions change a canvas resize and are kept past the edge', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '15,5': { h: 3 } });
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

test('a crop moves records and cuts the rest, and undo brings them back', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '1,1': { h: 2 }, '5,5': { h: 7 } });
  const both = project.cellData;
  project.cropTo({ c0: 4, r0: 4, c1: 9, r1: 9 });
  expect(marks(project)).toEqual({ '1,1': { h: 7 } });
  project.undo();
  expect(project.cellData).toBe(both);
  project.redo();
  expect(marks(project)).toEqual({ '1,1': { h: 7 } });
});

test('a new drawing starts with none', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '1,1': { h: 2 } });
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  expect(project.cellData).toEqual({});
});

test('kept through save and reopen without the plugin', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '1,1': { h: 2, note: 'hi' }, '4,0': { h: 9 } });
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
  project.putCellData(MARK, { '1,1': { h: 2, extra: [1, { a: 'b' }] } });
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

test('art edits leave records alone: typing in Insert mode, a moved selection, Merge down', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '3,0': { h: 4 } });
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
  expect(project.mergeDown('edit')).toBe(true);
  expect(project.cellData).toBe(kept);
});
