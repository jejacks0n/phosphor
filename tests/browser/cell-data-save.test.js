// A plugin's chunk on Save (src/plugins/cellData.js, docs/pho.md, Plugins' chunks): its save handed the drawing, its
// answer written as a phPg chunk after the project's, and nothing written (the file still saved) when it can't be.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { readProject, writeProject } from '@/document/projectIO.js';
import { unescapeBytes } from '@/document/phoTerminal.js';
import { pluginChunks } from '@/plugins/cellData.js';
import { toastMessage } from '@/composables/useToast';
import { charRowsOf } from '@/lib/Cells';
import { t } from '@/i18n';

const PLUGIN = 'jane.marks', MARK = `plugin:${PLUGIN}/mark`;
const TINT = { r: 0x10, g: 0x20, b: 0x30 }; // the tint field's default, '#102030', as save is handed a color
let answer = () => null;
const save = vi.fn((drawing) => answer(drawing));
const { cellData: [KIND] } = readScript({ default: {
  cellData: [{ id: 'mark', name: 'Mark', draw() {}, fields: [
    { id: 'h', kind: 'slider', name: 'H', min: 0, max: 100, step: 1, default: 1 },
    { id: 'tint', kind: 'color', name: 'Tint', default: '#102030' },
  ] }],
  save,
} }, 5);

afterEach(() => {
  unregisterScript(PLUGIN);
  window.showSaveFilePicker = undefined; // as tests/support/noFilePickers.js leaves it
  toastMessage.value = null;
  answer = () => null;
  save.mockClear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function drawing() {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 4 });
  await settle(app.project);
  await onPlugin({ cellData: [KIND], save }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 5, name: 'Marks', version: '1.2.0' } });
  return app;
}

// Save, as the toolbar's Save does where the browser saves in place, into a file of the origin's own: its bytes.
async function saved(project, name = 'marks.pho') {
  const handle = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
  window.showSaveFilePicker = async () => handle;
  expect(await project.saveProject('marks', { as: true })).toBe(true);
  return new Uint8Array(await (await handle.getFile()).arrayBuffer());
}

// The phPg chunks' data, unescaped, read as id, version and the plugin's bytes.
function pluginChunksOf(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.length), out = [];
  for (let at = 8; at + 12 <= file.length; at += 12 + view.getUint32(at)) {
    if (new TextDecoder().decode(file.subarray(at + 4, at + 8)) !== 'phPg') continue;
    const data = unescapeBytes(file.subarray(at + 8, at + 8 + view.getUint32(at)));
    const text = (from, length) => new TextDecoder().decode(data.subarray(from, from + length));
    const version = 1 + data[0];
    out.push({ id: text(1, data[0]), version: text(version + 1, data[version]), bytes: data.subarray(version + 1 + data[version]) });
  }
  return out;
}

test('Save writes the plugin\'s chunk with its records and cells', async () => {
  const { project } = await drawing();
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  project.commitPending();
  project.putCellData(MARK, 'edit', { '2,1': { h: 5, tint: '#ff8000', extra: [1, { a: 'b' }] }, '3,1': { h: 6, other: '#ff8000' } });
  answer = async (drawing) => JSON.stringify({ data: drawing.data, first: (await drawing.cells(0))[0], frozen: Object.isFrozen(drawing) && Object.isFrozen(drawing.data.mark['2,1']) });
  const [chunk, ...more] = pluginChunksOf(await saved(project));
  expect(more).toEqual([]);
  expect([chunk.id, chunk.version]).toEqual([PLUGIN, '1.2.0']);
  const { data, first, frozen } = JSON.parse(new TextDecoder().decode(chunk.bytes));
  // A declared color as { r, g, b }, as draw's values have it; an undeclared value as stored.
  expect(data).toEqual({ mark: { '2,1': { h: 5, tint: { r: 255, g: 128, b: 0 }, extra: [1, { a: 'b' }] }, '3,1': { h: 6, tint: TINT, other: '#ff8000' } } });
  expect(first).toEqual({ char: 'Q', fg: { r: 255, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 255 } });
  expect(frozen).toBe(true);
});

test('save is handed every layer\'s records together as data, a higher layer\'s winning a cell, and each layer\'s as layers, bottom first', async () => {
  const { project } = await drawing();
  const top = project.addLayer('vector');
  project.renameLayer('edit', 'Ink');
  project.putCellData(MARK, 'base', { '1,1': { h: 1 }, '2,1': { h: 2 } });
  project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  project.putCellData(MARK, top, { '0,0': { h: 4 } });
  let seen;
  answer = (drawing) => { seen = drawing; return null; };
  await saved(project);
  const mark = (h) => ({ h, tint: TINT });
  expect(seen.data).toEqual({ mark: { '0,0': mark(4), '1,1': mark(1), '2,1': mark(3) } });
  expect(seen.layers).toEqual([
    { id: 'base', kind: 'base', name: t('layers.base'), settings: {}, area: { col: 0, row: 0, cols: 20, rows: 2 }, box: { col: 0, row: 0, cols: 20, rows: 2 }, data: { mark: { '1,1': mark(1), '2,1': mark(2) } } },
    { id: 'edit', kind: 'cells', name: 'Ink', settings: {}, area: null, box: null, data: { mark: { '2,1': mark(3) } } },
    { id: top, kind: 'vector', name: t('layers.vectorDefault', { n: 1 }), settings: {}, area: null, box: null, data: { mark: { '0,0': mark(4) } } },
  ]);
  expect([seen.layers, seen.layers[0], seen.layers[0].data, seen.layers[0].data.mark['1,1']].every(Object.isFrozen)).toBe(true);
  expect(seen.layers[0].data.mark['1,1']).toBe(seen.data.mark['1,1']);
});

test('each layer save is handed has its area: the bounds of what it has of its own, the base\'s the whole grid', async () => {
  const { project } = await drawing();
  project.typeAt(5, 1, '中', { fg: '#ff0000', bg: '#000000' }); // its second column, 6, is the layer's too
  project.commitPending();
  project.paintStroke([{ x: 2, y: 3, alpha: 1 }], '#ffffff'); // the lower half of 2, 1
  project.commitEdit();
  const empty = project.addLayer('cells'), top = project.addLayer('vector');
  project.putCellData(MARK, 'edit', { '5,1': { h: 3 } });
  let seen;
  answer = (drawing) => { seen = drawing; return null; };
  await saved(project);
  expect(seen.layers.map(({ id, area }) => [id, area])).toEqual([
    ['base', { col: 0, row: 0, cols: 20, rows: 2 }],
    ['edit', { col: 2, row: 1, cols: 5, rows: 1 }],
    [empty, null],
    [top, null],
  ]);
  expect(Object.isFrozen(seen.layers[1].area)).toBe(true);
});

test('each layer save is handed has its box: the base\'s picture as fitted, a cells layer\'s paint, rows in lines and half lines', async () => {
  const { project } = await drawing();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 6, rows: 20 }); // square, in a tall grid
  project.typeAt(4, 1, 'Q', { fg: '#ff0000' }); // a character: no paint, so no box
  project.commitPending();
  const painted = project.addLayer('cells');
  project.useLayer(painted);
  project.paintStroke([{ x: 2, y: 3, alpha: 1 }, { x: 4, y: 6, alpha: 0.5 }], '#ffffff'); // the lower half of 2, 1 to the upper of 4, 3
  project.commitEdit();
  project.putCellData(MARK, 'edit', { '0,0': { h: 1 } });
  let seen;
  answer = (drawing) => { seen = drawing; return null; };
  await saved(project);
  expect(project.fit).toEqual({ dx: 0, dy: 7, dw: 6, dh: 6 });
  expect(seen.layers.map(({ id, box }) => [id, box])).toEqual([
    ['base', { col: 0, row: 3.5, cols: 6, rows: 3 }],
    ['edit', null],
    [painted, { col: 2, row: 1.5, cols: 3, rows: 2 }],
  ]);
  expect(Object.isFrozen(seen.layers[2].box)).toBe(true);
});

test('a plugin with layer settings and no records is asked too, each layer handed its settings as accepts is', async () => {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 4 });
  await settle(app.project);
  const parts = readScript({ default: { layerSettings: [{ id: 'side', name: 'Side', fields: [{ id: 'side', kind: 'choice', name: 'Side', choices: ['Left', 'Right'], default: 0 }] }], save } }, 7);
  await onPlugin(parts, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 7, name: 'Marks', version: '1.2.0' } });
  let seen = null;
  answer = (drawing) => { seen = drawing; return 'sides'; };
  await saved(app.project);
  expect(seen).toBe(null); // no records and no settings: not asked
  app.project.putLayerSetting(`plugin:${PLUGIN}/side`, 'edit', { side: 1 });
  const [chunk] = pluginChunksOf(await saved(app.project, 'sides.pho'));
  expect(new TextDecoder().decode(chunk.bytes)).toBe('sides');
  expect(seen.data).toEqual({});
  expect(seen.layers.map(({ id, settings }) => [id, settings])).toEqual([['base', { side: { side: 0 } }], ['edit', { side: { side: 1 } }]]);
});

test('an older drawing opened and saved again is in the new shape, and save\'s data is the records as they were', async () => {
  const { project } = await drawing();
  project.typeAt(2, 1, 'Q', { fg: '#ff0000' });
  project.commitPending();
  const old = { '2,1': { h: 5 }, '5,0': { h: 6 } }; // before records were on layers: a kind's places straight under it
  const parts = await project.projectParts();
  const rest = await (await writeProject({ ...parts, settings: { ...parts.settings, cellData: { [PLUGIN]: { mark: old } } }, imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  await project.restoreDocument({ record: { rest, filename: 'older', savedToFile: false, dirty: false }, imageBuffer: project.imageBuffer }, { documentId: 'older' });
  await settle(project);
  let seen;
  answer = (drawing) => { seen = drawing.data; return null; };
  const file = await saved(project);
  expect(seen).toEqual({ mark: { '2,1': { h: 5, tint: TINT }, '5,0': { h: 6, tint: TINT } } });
  expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { edit: { '2,1': { h: 5 } }, base: { '5,0': { h: 6 } } } } });
});

test('an edit made while a save is pending reaches neither the chunk nor the file: all three are the moment Save began', async () => {
  const { project } = await drawing();
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  project.commitPending();
  project.putCellData(MARK, 'edit', { '2,1': { h: 5 } });
  answer = async (drawing) => {
    project.putCellData(MARK, 'edit', { '5,0': { h: 9 } });
    project.typeAt(0, 0, 'Z', { fg: '#ff0000', bg: '#0000ff' });
    project.commitPending();
    return JSON.stringify({ data: drawing.data, first: (await drawing.cells(0))[0].char });
  };
  const file = await saved(project);
  const { data, first } = JSON.parse(new TextDecoder().decode(pluginChunksOf(file)[0].bytes));
  expect(data).toEqual({ mark: { '2,1': { h: 5, tint: TINT } } });
  expect(first).toBe('Q');
  expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { edit: { '2,1': { h: 5 } } } } });
  expect(project.cellData[PLUGIN].mark.edit['5,0']).toEqual({ h: 9 }); // the drawing has it, for the next Save
});

test('a string is written as UTF-8, and a frame past the last has no cells', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  let past;
  answer = async (drawing) => { past = await drawing.cells(1); return 'é✓'; };
  const [chunk] = pluginChunksOf(await saved(project));
  expect([...chunk.bytes]).toEqual([...new TextEncoder().encode('é✓')]);
  expect(past).toEqual([]);
  expect(Object.isFrozen(past)).toBe(true);
});

test('a wide character\'s second column is \'\' in cells(i)', async () => {
  const { project } = await drawing();
  expect(project.typeAt(4, 0, '漢', { fg: '#ffffff', bg: '#000000' })).toBe(true);
  project.commitPending();
  project.putCellData(MARK, 'edit', { '4,0': { h: 2 } });
  answer = async (drawing) => JSON.stringify((await drawing.cells(0)).slice(4, 6).map(({ char }) => char));
  const [chunk] = pluginChunksOf(await saved(project));
  expect(JSON.parse(new TextDecoder().decode(chunk.bytes))).toEqual(['漢', '']);
});

test('save is handed records past the edge, and the grid\'s size', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '15,0': { h: 3 } });
  project.updateCols(10);
  await settle(project);
  let seen;
  answer = (drawing) => { seen = { cols: drawing.cols, rows: drawing.rows, frames: drawing.frames, data: drawing.data }; return new Uint8Array([7]); };
  const [chunk] = pluginChunksOf(await saved(project));
  expect([...chunk.bytes]).toEqual([7]);
  expect(seen).toEqual({ cols: 10, rows: charRowsOf(project.rows), frames: 1, data: { mark: { '15,0': { h: 3, tint: TINT } } } });
});

test('no records, no save, an off plugin, a room: no chunk', async () => {
  const { project, pinia } = await drawing();
  const plugins = usePluginStore(pinia);
  answer = () => 'x';
  expect(await pluginChunks(project, plugins)).toEqual([]); // no records
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  expect(await pluginChunks(project, plugins)).toHaveLength(1);
  plugins.plugins.find(({ id }) => id === PLUGIN).enabled = false;
  expect(await pluginChunks(project, plugins)).toEqual([]);
  plugins.plugins.find(({ id }) => id === PLUGIN).enabled = true;
  plugins.off = true;
  expect(await pluginChunks(project, plugins)).toEqual([]);
  plugins.off = false;
  project._sharing = { role: 'host' };
  expect(await pluginChunks(project, plugins)).toEqual([]);
  project._sharing = null;
  expect(save).toHaveBeenCalledTimes(1);
  plugins.useScript(PLUGIN, 'h', { cellData: [KIND] }); // no save
  expect(await pluginChunks(project, plugins)).toEqual([]);
});

test('a Save while hosting, with records, says plugins\' parts weren\'t written', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  answer = () => 'x';
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    const file = await saved(project);
    expect(pluginChunksOf(file)).toEqual([]);
    expect(save).not.toHaveBeenCalled();
    expect(toastMessage.value).toBe(t('plugins.saveInRoom'));
    expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { edit: { '1,1': { h: 2 } } } } }); // the records are kept
  } finally {
    project.stopSharing();
  }
});

for (const [what, give] of [
  ['throws', () => { throw new Error('no marks today'); }],
  ['answers a number', () => 12],
  ['never settles', () => new Promise(() => {})],
]) {
  test(`a save that ${what} writes no chunk, says so and the file is saved`, async () => {
    const { project } = await drawing();
    project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
    answer = give;
    if (what === 'never settles') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const saving = saved(project);
    if (what === 'never settles') {
      await vi.waitFor(() => expect(save).toHaveBeenCalled(), { interval: 5 });
      await vi.advanceTimersByTimeAsync(10_000);
    }
    const file = await saving;
    expect(pluginChunksOf(file)).toEqual([]);
    expect(toastMessage.value).toContain('Marks');
    expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { edit: { '1,1': { h: 2 } } } } });
  });
}

test('a movie\'s cells are built once', async () => {
  const { project, pinia } = await drawing();
  project.addFrame('duplicate');
  await settle(project);
  project.putCellData(MARK, 'edit', { '1,1': { h: 2 } });
  const built = vi.spyOn(project, 'animationCells');
  let frames;
  answer = async (drawing) => { frames = [drawing.frames, (await drawing.cells(0)).length, (await drawing.cells(1)).length]; return null; };
  expect(await pluginChunks(project, usePluginStore(pinia))).toEqual([]);
  const size = project.cols * charRowsOf(project.rows);
  expect(frames).toEqual([2, size, size]);
  expect(built).toHaveBeenCalledTimes(1);
});
