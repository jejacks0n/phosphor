// A plugin's chunk on Save (src/plugins/cellData.js, docs/pho.md, Plugins' chunks): its save handed the drawing, its
// answer written as a phPg chunk after the project's, and nothing written (the file still saved) when it can't be.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { readProject } from '@/document/projectIO.js';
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
  project.putCellData(MARK, { '2,1': { h: 5, tint: '#ff8000', extra: [1, { a: 'b' }] }, '3,1': { h: 6, other: '#ff8000' } });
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

test('an edit made while a save is pending reaches neither the chunk nor the file: all three are the moment Save began', async () => {
  const { project } = await drawing();
  project.typeAt(0, 0, 'Q', { fg: '#ff0000', bg: '#0000ff' });
  project.commitPending();
  project.putCellData(MARK, { '2,1': { h: 5 } });
  answer = async (drawing) => {
    project.putCellData(MARK, { '5,0': { h: 9 } });
    project.typeAt(0, 0, 'Z', { fg: '#ff0000', bg: '#0000ff' });
    project.commitPending();
    return JSON.stringify({ data: drawing.data, first: (await drawing.cells(0))[0].char });
  };
  const file = await saved(project);
  const { data, first } = JSON.parse(new TextDecoder().decode(pluginChunksOf(file)[0].bytes));
  expect(data).toEqual({ mark: { '2,1': { h: 5, tint: TINT } } });
  expect(first).toBe('Q');
  expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { '2,1': { h: 5 } } } });
  expect(project.cellData[PLUGIN].mark['5,0']).toEqual({ h: 9 }); // the drawing has it, for the next Save
});

test('a string is written as UTF-8, and a frame past the last has no cells', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '1,1': { h: 2 } });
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
  project.putCellData(MARK, { '4,0': { h: 2 } });
  answer = async (drawing) => JSON.stringify((await drawing.cells(0)).slice(4, 6).map(({ char }) => char));
  const [chunk] = pluginChunksOf(await saved(project));
  expect(JSON.parse(new TextDecoder().decode(chunk.bytes))).toEqual(['漢', '']);
});

test('save is handed records past the edge, and the grid\'s size', async () => {
  const { project } = await drawing();
  project.putCellData(MARK, { '15,0': { h: 3 } });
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
  project.putCellData(MARK, { '1,1': { h: 2 } });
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
  project.putCellData(MARK, { '1,1': { h: 2 } });
  answer = () => 'x';
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    const file = await saved(project);
    expect(pluginChunksOf(file)).toEqual([]);
    expect(save).not.toHaveBeenCalled();
    expect(toastMessage.value).toBe(t('plugins.saveInRoom'));
    expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { '1,1': { h: 2 } } } }); // the records are kept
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
    project.putCellData(MARK, { '1,1': { h: 2 } });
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
    expect((await readProject(new Blob([file]))).settings.cellData).toEqual({ [PLUGIN]: { mark: { '1,1': { h: 2 } } } });
  });
}

test('a movie\'s cells are built once', async () => {
  const { project, pinia } = await drawing();
  project.addFrame('duplicate');
  await settle(project);
  project.putCellData(MARK, { '1,1': { h: 2 } });
  const built = vi.spyOn(project, 'animationCells');
  let frames;
  answer = async (drawing) => { frames = [drawing.frames, (await drawing.cells(0)).length, (await drawing.cells(1)).length]; return null; };
  expect(await pluginChunks(project, usePluginStore(pinia))).toEqual([]);
  const size = project.cols * charRowsOf(project.rows);
  expect(frames).toEqual([2, size, size]);
  expect(built).toHaveBeenCalledTimes(1);
});
