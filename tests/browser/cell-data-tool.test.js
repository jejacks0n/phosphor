// The Cell data tool (src/tools/cellData.js): it paints, erases and moves the records a plugin keeps on grid cells, each
// gesture one undo step, offered only while a plugin that's on declares a kind, out of a room.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { getTool, offeredTools } from '@/tools';
import { i18n, t } from '@/i18n';
import { toastMessage } from '@/composables/useToast';
import EditToolbar from '@/components/EditToolbar.vue';
import cellMarks from '../fixtures/plugins/cell-marks/cell-marks.js';

const PLUGIN = 'jane.marks', MARK = `plugin:${PLUGIN}/mark`;
const MARKS = 'test.cell-marks'; // the test plugin (tests/fixtures/plugins/cell-marks/): its mark refuses a layer set to the Right side
const KIND_DEF = {
  id: 'mark', name: 'Mark', draw() {},
  fields: [
    { id: 'h', kind: 'slider', name: 'H', min: 0, max: 100, step: 1, default: 1 },
    { id: 'note', kind: 'text', name: 'Note', default: '', most: 200 },
    { id: 'w', kind: 'number', name: 'W', min: 0, max: 9, step: 1, default: 2 },
  ],
};
const [KIND] = readScript({ default: { cellData: [KIND_DEF] } }, 5).cellData;

let mounted = null;
afterEach(() => {
  mounted?.app.unmount();
  mounted?.host.remove();
  mounted = null;
  unregisterScript(PLUGIN);
  unregisterScript(MARKS);
  toastMessage.value = null;
});

async function drawing({ cols = 20, rows = 20, plugin = true } = {}) {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols, rows });
  await settle(app.project);
  app.workspace.editorTab = 'output';
  if (plugin) await onPlugin({ cellData: [KIND] }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 5 } });
  app.workspace.setActiveTool('celldata');
  return app;
}

const tool = () => getTool('celldata');
const ctxOf = ({ project, workspace }) => ({ project, workspace, view: 'output', unit: { x: 1, y: 1 } });
const at = (col, row) => ({ x: col + 0.5, y: row * 2 + 0.5 }); // a cell's middle, in grid pixels (two to a line)
const drag = (app, ...cells) => {
  const ctx = ctxOf(app);
  if (tool().begin(ctx, at(...cells[0]), {}) === false) return false;
  for (let i = 1; i < cells.length; i++) tool().move(ctx, at(...cells[i - 1]), at(...cells[i]));
  tool().end(ctx);
  return true;
};
const marks = (project) => project.cellData[PLUGIN]?.mark?.edit ?? {};
const field = (id) => tool().options.find((option) => option.key === `${MARK}/${id}`);

test('offered only with a declared kind, out of a room, plugins on', async () => {
  const app = await drawing({ plugin: false });
  const offered = () => offeredTools('output', app.project).some((each) => each.id === 'celldata');
  expect(offered()).toBe(false);
  expect(app.workspace.activeTool).toBe('hand'); // chosen, but not offered
  await onPlugin({ cellData: [KIND] }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 5 } });
  expect(offered()).toBe(true);
  expect(app.workspace.activeTool).toBe('celldata');
  expect(offeredTools('vector', app.project).some((each) => each.id === 'celldata')).toBe(false);
  useRoomStore(app.pinia).role = 'host';
  expect(offered()).toBe(false);
  expect(app.workspace.activeTool).toBe('hand');
  useRoomStore(app.pinia).role = null;
  usePluginStore(app.pinia).off = true;
  expect(offered()).toBe(false);
  usePluginStore(app.pinia).off = false;
  usePluginStore(app.pinia).plugins.find(({ id }) => id === PLUGIN).enabled = false;
  expect(offered()).toBe(false);
  expect(app.workspace.activeTool).toBe('hand');
});

test('a drag paints the row\'s values on every cell crossed, one step', async () => {
  const app = await drawing();
  app.project.setLayerHidden(app.workspace.pickedLayer, true); // records aren't the art: a hidden layer doesn't refuse them
  field('h').set(app.workspace, 7);
  const version = app.project.history.version;
  expect(drag(app, [1, 1], [4, 1])).toBe(true);
  expect(Object.keys(marks(app.project)).sort()).toEqual(['1,1', '2,1', '3,1', '4,1']);
  expect(marks(app.project)['3,1']).toEqual({ h: 7, note: '', w: 2 });
  expect(app.project.history.version).toBe(version + 1);
  app.project.undo();
  expect(app.project.cellData).toEqual({});
  expect(tool().begin(ctxOf(app), { x: 25, y: 2 }, {})).toBe(false); // off the grid: nothing
});

test('painting over a record sets the row\'s fields and keeps its other values', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '1,1': { h: 1, extra: 'x' } });
  field('h').set(app.workspace, 4);
  drag(app, [0, 1], [2, 1]);
  expect(marks(app.project)).toEqual({ '0,1': { h: 4, note: '', w: 2 }, '1,1': { h: 4, note: '', w: 2, extra: 'x' }, '2,1': { h: 4, note: '', w: 2 } });
});

test('a click on a record opens its box and changes nothing', async () => {
  const app = await drawing();
  drag(app, [2, 3]); // a click on an empty cell sets a record
  expect(Object.keys(marks(app.project))).toEqual(['2,3']);
  expect(app.workspace.cellDataBox).toBe(null);
  const version = app.project.history.version, before = app.project.cellData;
  drag(app, [2, 3]);
  expect(app.workspace.cellDataBox).toEqual({ col: 2, row: 3 });
  expect(app.project.history.version).toBe(version);
  expect(app.project.cellData).toBe(before);
  drag(app, [5, 5]); // a press elsewhere closes it
  expect(app.workspace.cellDataBox).toBe(null);
});

test('erase removes under a drag', async () => {
  const app = await drawing();
  drag(app, [1, 1], [5, 1]);
  app.workspace.cellDataMode = 'erase';
  const version = app.project.history.version;
  drag(app, [2, 1], [3, 1]);
  expect(Object.keys(marks(app.project)).sort()).toEqual(['1,1', '4,1', '5,1']);
  expect(app.project.history.version).toBe(version + 1);
  drag(app, [5, 1]); // a click erases too: no box
  expect(Object.keys(marks(app.project)).sort()).toEqual(['1,1', '4,1']);
  expect(app.workspace.cellDataBox).toBe(null);
});

test('select, drag, delete', async () => {
  const app = await drawing();
  field('h').set(app.workspace, 3);
  drag(app, [1, 1]);
  field('h').set(app.workspace, 5);
  drag(app, [2, 1]);
  app.workspace.cellDataMode = 'select';
  drag(app, [0, 0], [2, 1]); // a region, from the press to the pointer
  expect(app.workspace.cellDataRegion).toEqual({ c0: 0, r0: 0, c1: 2, r1: 1 });
  const version = app.project.history.version;
  drag(app, [1, 1], [3, 1]); // inside it: its records move by (2, 0)
  expect(marks(app.project)).toEqual({ '3,1': { h: 3, note: '', w: 2 }, '4,1': { h: 5, note: '', w: 2 } });
  expect(app.workspace.cellDataRegion).toEqual({ c0: 2, r0: 0, c1: 4, r1: 1 });
  expect(app.project.history.version).toBe(version + 1);
  drag(app, [3, 1], [-1, 1]); // the one moved off the grid is dropped
  expect(marks(app.project)).toEqual({ '0,1': { h: 5, note: '', w: 2 } });
  app.project.undo();
  expect(Object.keys(marks(app.project)).sort()).toEqual(['3,1', '4,1']);
  app.workspace.cellDataRegion = { c0: 2, r0: 0, c1: 4, r1: 1 };
  const beforeDelete = app.project.history.version;
  expect(tool().keydown(ctxOf(app), new KeyboardEvent('keydown', { key: 'Delete' }))).toBe(true);
  expect(app.project.cellData).toEqual({});
  expect(app.project.history.version).toBe(beforeDelete + 1);
  expect(tool().keydown(ctxOf(app), new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
  expect(app.workspace.cellDataRegion).toBe(null);
  expect(tool().keydown(ctxOf(app), new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(false); // nothing to drop: someone else's key
});

test('a move keeps a record as stored, a value past its field too', async () => {
  const app = await drawing();
  app.project.cellData = { [PLUGIN]: { mark: { edit: { '1,1': Object.freeze({ h: 500 }) } } } }; // a plugin's update narrowed h
  app.workspace.cellDataMode = 'select';
  drag(app, [1, 1]);
  drag(app, [1, 1], [2, 1]);
  expect(marks(app.project)).toEqual({ '2,1': { h: 500 } });
});

test('a field set with a region sets it on every record there, and shows blank when they differ', async () => {
  const app = await drawing();
  field('h').set(app.workspace, 3);
  drag(app, [1, 1]);
  field('h').set(app.workspace, 5);
  drag(app, [2, 1]);
  drag(app, [8, 8]); // outside the region
  app.workspace.cellDataMode = 'select';
  drag(app, [1, 1], [2, 1]);
  expect(field('h').get(app.workspace)).toBe(undefined);
  const version = app.project.history.version;
  field('h').set(app.workspace, 9);
  field('h').commit({ nudge: false });
  expect(marks(app.project)).toEqual({ '1,1': { h: 9, note: '', w: 2 }, '2,1': { h: 9, note: '', w: 2 }, '8,8': { h: 5, note: '', w: 2 } });
  expect(app.project.history.version).toBe(version + 1);
  expect(field('h').get(app.workspace)).toBe(9);
  field('note').set(app.workspace, 'hi');
  expect(marks(app.project)['1,1']).toEqual({ h: 9, note: 'hi', w: 2 });
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 9, note: 'hi', extra: [1] } }); // a value the kind doesn't declare stays
  field('h').set(app.workspace, 2);
  field('h').commit({ nudge: false });
  field('note').set(app.workspace, 'yo');
  expect(marks(app.project)).toMatchObject({ '1,1': { h: 2, note: 'yo' }, '2,1': { h: 2, note: 'yo', extra: [1] } });
  expect(field('note')).toMatchObject({ type: 'text', most: 200 });
  // A value that no longer fits the field (a plugin's update narrowed it) reads as its default.
  app.project.cellData = { [PLUGIN]: { mark: { edit: { '1,1': { h: 500, note: '', w: 2 }, '2,1': { h: 1, note: '', w: 2 } } } } };
  expect(field('h').get(app.workspace)).toBe(1);
});

test('a slider dragged with a region is one step, at its last value', async () => {
  const app = await drawing();
  drag(app, [1, 1], [2, 1]);
  app.workspace.cellDataMode = 'select';
  drag(app, [1, 1], [2, 1]);
  const before = app.project.cellData, version = app.project.history.version;
  for (const h of [10, 20, 30]) field('h').set(app.workspace, h); // a drag's ticks: drawn, not written
  expect(field('h').get(app.workspace)).toBe(30);
  expect(app.project.cellData).toBe(before);
  field('h').commit({ nudge: false }); // the drag ends
  expect(marks(app.project)).toEqual({ '1,1': { h: 30, note: '', w: 2 }, '2,1': { h: 30, note: '', w: 2 } });
  expect(app.project.history.version).toBe(version + 1);
});

test('changing the kind drops the region and closes the box', async () => {
  const app = await drawing();
  const [, tag] = readScript({ default: { cellData: [KIND_DEF, { ...KIND_DEF, id: 'tag', name: 'Tag' }] } }, 5).cellData;
  await onPlugin({ cellData: [KIND, tag] }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 5 } });
  const kind = tool().options.find((option) => option.key === 'cellDataKind');
  expect(kind.choices.map(({ label }) => label)).toEqual(['Mark', 'Tag']);
  app.workspace.cellDataRegion = { c0: 0, r0: 0, c1: 1, r1: 1 };
  app.workspace.cellDataBox = { col: 1, row: 1 };
  kind.set(app.workspace, `plugin:${PLUGIN}/tag`);
  expect(app.workspace.cellDataKind).toBe(`plugin:${PLUGIN}/tag`);
  expect(app.workspace.cellDataRegion).toBe(null);
  expect(app.workspace.cellDataBox).toBe(null);
});

test('the toolbar shows a text field, at its most length, and keeps what\'s typed', async () => {
  const app = await drawing();
  const host = document.body.appendChild(document.createElement('div'));
  mounted = { host, app: createApp({ render: () => h(EditToolbar) }).use(app.pinia).use(i18n) };
  mounted.app.mount(host);
  await nextTick();
  const input = host.querySelector('input[type=text][aria-label="Note"]');
  expect(input.maxLength).toBe(200);
  input.value = 'hi';
  input.dispatchEvent(new Event('change'));
  expect(app.workspace.pluginTools[`celldata:${MARK}`].note).toBe('hi');
  input.value = 'a\tb'; // pasted: a tab is a space, not a value the field reads as its default
  input.dispatchEvent(new Event('change'));
  expect(app.workspace.pluginTools[`celldata:${MARK}`].note).toBe('a b');
  const w = host.querySelector('input[type=number][aria-label="W"]');
  expect([w.min, w.max, w.step, w.value]).toEqual(['0', '9', '1', '2']);
  w.value = '5';
  w.dispatchEvent(new Event('change'));
  expect(app.workspace.pluginTools[`celldata:${MARK}`].w).toBe(5);
  w.value = '30';
  w.dispatchEvent(new Event('change'));
  expect(app.workspace.pluginTools[`celldata:${MARK}`].w).toBe(9);
  await nextTick();
  expect(w.value).toBe('9');
  expect([...host.querySelectorAll('.segmented button')].map((b) => b.textContent.trim())).toEqual(['Paint', 'Erase', 'Select']);
});

test('either half of a wide character marks both columns', async () => {
  const app = await drawing();
  expect(app.project.typeAt(4, 0, '漢', { fg: '#ffffff', bg: '#000000' })).toBe(true);
  app.project.commitEdit();
  await settle(app.project);
  drag(app, [5, 0]);
  expect(Object.keys(marks(app.project)).sort()).toEqual(['4,0', '5,0']);
});

// Records on a layer: the one picked in LAYERS, or inside an art layer its vector layer.
const on = (project, layer) => project.cellData[PLUGIN]?.mark?.[layer] ?? {};

test('Paint puts records on the selected layer: the base, and inside an art layer its vector layer', async () => {
  const app = await drawing();
  expect(app.workspace.pickLayer('base')).toBe(true);
  drag(app, [1, 1]);
  expect(Object.keys(on(app.project, 'base'))).toEqual(['1,1']);
  expect(on(app.project, 'edit')).toEqual({});
  app.workspace.pickLayer('edit');
  app.project.typeAt(2, 1, 'H', { fg: '#ff0000' });
  app.project.commitEdit();
  app.workspace.selection = { c0: 1, r0: 0, c1: 6, r1: 2 };
  const key = app.project.makeArtLayer();
  expect(app.project.enterArt(key)).toBe(true);
  app.workspace.editorTab = 'output';
  app.workspace.setActiveTool('celldata');
  expect(app.workspace.shownPick).toBe('vector');
  drag(app, [3, 1]);
  expect(Object.keys(on(app.project, 'vector'))).toEqual(['3,1']);
  expect(on(app.project, 'edit')).toEqual({});
});

test('a gesture writes the layer picked when it began', async () => {
  const app = await drawing();
  const ctx = ctxOf(app);
  tool().begin(ctx, at(1, 1), {});
  app.workspace.pickLayer('base');
  tool().end(ctx);
  expect(Object.keys(on(app.project, 'edit'))).toEqual(['1,1']);
  expect(on(app.project, 'base')).toEqual({});
  app.workspace.pickLayer('edit');
  app.workspace.cellDataMode = 'select';
  drag(app, [1, 1]);
  tool().begin(ctx, at(1, 1), {});
  tool().move(ctx, at(1, 1), at(3, 1));
  app.workspace.pickLayer('base');
  tool().end(ctx);
  expect(Object.keys(on(app.project, 'edit'))).toEqual(['3,1']);
  expect(on(app.project, 'base')).toEqual({});
});

test('a slider dragged while another layer is picked shows and writes the layer it began on', async () => {
  const app = await drawing();
  app.workspace.cellDataMode = 'select';
  app.workspace.cellDataRegion = { c0: 1, r0: 1, c1: 2, r1: 1 };
  app.project.putCellData(MARK, 'edit', { '1,1': { h: 5 }, '2,1': { h: 5 } });
  app.project.putCellData(MARK, 'base', { '1,1': { h: 7 }, '2,1': { h: 7 } });
  const base = on(app.project, 'base');
  for (const h of [10, 20]) field('h').set(app.workspace, h);
  app.workspace.pickLayer('base'); // mid-drag
  expect(field('h').get(app.workspace)).toBe(20);
  field('h').set(app.workspace, 30);
  expect(field('h').get(app.workspace)).toBe(30);
  field('h').commit({ nudge: false });
  expect(on(app.project, 'edit')).toEqual({ '1,1': { h: 30 }, '2,1': { h: 30 } });
  expect(on(app.project, 'base')).toBe(base);
});

test('Erase, Select\'s move, Delete and a field set leave another layer\'s records, and a click there paints', async () => {
  const app = await drawing();
  const theirs = { '1,1': { h: 8 }, '2,1': { h: 8 }, '5,5': { h: 8 } };
  app.project.putCellData(MARK, 'base', theirs);
  drag(app, [1, 1], [2, 1]);
  app.workspace.cellDataMode = 'erase';
  drag(app, [2, 1]);
  expect(Object.keys(on(app.project, 'edit'))).toEqual(['1,1']);
  app.workspace.cellDataMode = 'select';
  drag(app, [0, 0], [3, 2]);
  drag(app, [1, 1], [1, 2]);
  expect(Object.keys(on(app.project, 'edit'))).toEqual(['1,2']);
  field('note').set(app.workspace, 'x');
  expect(on(app.project, 'edit')['1,2'].note).toBe('x');
  tool().keydown(ctxOf(app), new KeyboardEvent('keydown', { key: 'Delete' }));
  expect(on(app.project, 'edit')).toEqual({});
  expect(on(app.project, 'base')).toEqual(theirs);
  app.workspace.cellDataMode = 'paint';
  drag(app, [5, 5]); // only the base has a record here: no box, a record painted
  expect(app.workspace.cellDataBox).toBe(null);
  expect(Object.keys(on(app.project, 'edit'))).toEqual(['5,5']);
  expect(on(app.project, 'base')).toEqual(theirs);
});

test('Paint places nothing on a layer the kind refuses, in the plugin\'s words; Erase still clears it', async () => {
  const app = await drawing({ plugin: false });
  await onPlugin(readScript({ default: cellMarks }, 7), { pluginId: MARKS, pinia: app.pinia, manifest: { phosphor: 7 } });
  app.workspace.setActiveTool('celldata');
  const marksOn = (layer) => app.project.cellData[MARKS]?.mark?.[layer] ?? {};
  expect(app.project.putLayerSetting(`plugin:${MARKS}/side`, 'edit', { side: 1 })).toBe(true); // Right
  app.project.putCellData(`plugin:${MARKS}/mark`, 'edit', { '5,5': { weight: 2 } }); // one there anyway
  const version = app.project.history.version;
  expect(drag(app, [1, 1], [3, 1])).toBe(false);
  expect(toastMessage.value).toBe('No marks on a right side');
  expect(marksOn('edit')).toEqual({ '5,5': { weight: 2 } });
  expect(app.project.history.version).toBe(version);
  app.workspace.pickLayer('base'); // Left, by default: taken
  expect(drag(app, [1, 1])).toBe(true);
  expect(Object.keys(marksOn('base'))).toEqual(['1,1']);
  app.workspace.pickLayer('edit');
  app.workspace.cellDataMode = 'erase';
  expect(drag(app, [5, 5])).toBe(true);
  expect(marksOn('edit')).toEqual({});
});

test('Paint places nothing when the kind\'s accepts throws, said and kept on the plugin\'s row', async () => {
  const app = await drawing({ plugin: false });
  const [kind] = readScript({ default: { cellData: [{ ...KIND_DEF, accepts: () => { throw new Error('no layers today'); } }] } }, 7).cellData;
  await onPlugin({ cellData: [kind] }, { pluginId: PLUGIN, hash: 'accepts-throws', pinia: app.pinia, manifest: { phosphor: 7 } });
  app.workspace.setActiveTool('celldata');
  expect(drag(app, [1, 1])).toBe(false);
  const words = t('plugins.acceptsFailed', { name: 'Mark', message: 'no layers today' });
  expect([toastMessage.value, usePluginStore(app.pinia).problems[PLUGIN]]).toEqual([words, words]);
  expect(app.project.cellData).toEqual({});
});
