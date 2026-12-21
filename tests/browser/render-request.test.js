// The render service's page side (desktop/render.js asks, the hidden window answers): a .pho's bytes opened, sized,
// rendered and exported, with nothing of the app around it.
import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { cellsKey, createTestApp, loadImage, settle } from '../support/app.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { serveMarket } from '../support/servedMarket.js';
import { renderRequest } from '@/document/renderRequest.js';
import { rectShape } from '@/document/shapes.js';
import { installRenderPlugins } from '@/document/renderPlugins.js';
import { drawnCells } from '@/lib/GifFile.js';
import { readManifest } from '@/plugins/manifest';
import { solverRef } from '@/plugins/solvers';
import { HANG_KEY } from '@/plugins/hangMark';
import { usePluginStore } from '@/store/PluginStore';
import { resetDesktop, useFakeDesktop } from '@/social/desktop';
import outlinesManifest from '../../plugins/outlines/phosphor-plugin.json?raw';
import outlinesScript from '../../plugins/outlines/outlines.js?raw';
import marksManifest from '../fixtures/plugins/cell-marks/phosphor-plugin.json?raw';
import marksScript from '../fixtures/plugins/cell-marks/cell-marks.js?raw';
import cellMarks from '../fixtures/plugins/cell-marks/cell-marks.js';
import { readScript } from '@/plugins/script';

const OUTLINES = 'phosphor.outlines';
const MARKS = 'test.cell-marks';
const installOutlines = (plugins) => plugins.install(readManifest(outlinesManifest), { script: outlinesScript });

// The plugin storage outlives a test: this file's own database, and its own hang mark, and what a test installs is gone after.
let fetched;
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'render-request')();
  ownHangMark('render-request');
  const real = globalThis.fetch;
  let served;
  ({ fetched, served } = serveMarket()); // the Marketplace as the page's own fetch has it (the desktop build's is desktop-plugin-market.test.js's)
  fetched.mockImplementation(async (url, ...rest) => (url in served ? new Response(served[url]) : real(url, ...rest))); // the fixtures come from the server
});
afterEach(async () => {
  resetDesktop();
  const plugins = usePluginStore();
  if (plugins.pluginState(OUTLINES) !== 'absent') await plugins.uninstall(OUTLINES);
  if (plugins.pluginState(MARKS) !== 'absent') await plugins.uninstall(MARKS);
  vi.restoreAllMocks();
});

const NOT_A_PROJECT = 'Not a Phosphor project: open it in Phosphor and use Save project';
const bytesOf = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const lines = (bytes) => new TextDecoder().decode(bytes).split('\n').slice(0, -1); // the last line ends with one

// A project holding only a picture, as Save writes it: its own size 80 columns.
async function pictureProject() {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png');
  expect(project.cols).toBe(80);
  return { project, bytes: new Uint8Array(await (await project.projectFile()).arrayBuffer()) };
}

test('a picture-only project is rendered at the columns asked: every text line that wide', async () => {
  const { project, bytes } = await pictureProject();
  const narrow = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 40, rows: null, format: 'txt', sauce: false });
  expect(narrow.cols).toBe(40);
  expect(narrow.rows).toBeGreaterThan(0);
  const text = lines(narrow.bytes);
  expect(text).toHaveLength(narrow.rows);
  for (const line of text) expect([...line]).toHaveLength(40);
  const wide = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 80, rows: null, format: 'txt', sauce: false });
  expect(wide.bytes).not.toEqual(narrow.bytes);
  expect(narrow.missing).toEqual([]); // an answer's fields: cols, rows, bytes and the plugins it used that aren't loaded
});

test('what isn\'t a project is refused, never answered with the drawing the last request opened', async () => {
  const { project, bytes } = await pictureProject();
  await renderRequest(project, { name: 'gradient.pho', bytes, cols: 40, rows: null, format: 'txt', sauce: false });
  const ans = await bytesOf('/tests/fixtures/ansi/fixed-black-white.ans');
  await expect(renderRequest(project, { name: 'art.ans', bytes: ans, cols: 40, rows: null, format: 'txt', sauce: false }))
    .rejects.toMatchObject({ userMessage: NOT_A_PROJECT });
  await expect(renderRequest(project, { name: 'art.pho', bytes: ans, cols: 40, rows: null, format: 'txt', sauce: false })) // named as one
    .rejects.toMatchObject({ userMessage: NOT_A_PROJECT });
});

test('a project cut short says it couldn\'t be read, and why', async () => {
  const { project } = await createTestApp();
  const bytes = await bytesOf('/tests/fixtures/projects/euphio.pho');
  await expect(renderRequest(project, { name: 'euphio.pho', bytes: bytes.slice(0, bytes.length >> 1), cols: 40, rows: null, format: 'txt', sauce: false }))
    .rejects.toMatchObject({ userMessage: 'This project couldn\'t be read: the file is damaged or cut short' });
});

test('with rows the grid is that size whatever the aspect lock: a PNG that many cells of the font', async () => {
  const { project, bytes } = await pictureProject();
  const cell = await drawnCells(1, 1, {}, ({ width, height }) => ({ width, height }));
  const answer = await renderRequest(project, { name: 'gradient.pho', bytes, cols: 100, rows: 30, format: 'png', sauce: false });
  expect([answer.cols, answer.rows]).toEqual([100, 30]);
  const view = new DataView(answer.bytes.buffer, answer.bytes.byteOffset);
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([100 * cell.width, 30 * cell.height]); // IHDR
});

test('a drawn project (a canvas resize) answers at the columns asked', async () => {
  const { project } = await createTestApp();
  const bytes = await bytesOf('/tests/fixtures/projects/euphio.pho');
  const answer = await renderRequest(project, { name: 'euphio.pho', bytes, cols: 100, rows: null, format: 'txt', sauce: false });
  expect(answer.cols).toBe(100);
  for (const line of lines(answer.bytes)) expect([...line]).toHaveLength(100);
});

test('a drawing on Outlines: drawn with it when it is installed, as with it off when not, and missing names it', async () => {
  const { project, pinia } = await createTestApp();
  const plugins = usePluginStore(pinia);
  await installOutlines(plugins);
  await loadImage(project, '/tests/fixtures/images/square.png', { cols: 24, rows: 32 });
  project.charChoice = solverRef(OUTLINES, 'outlines');
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  const request = { name: 'square.pho', bytes, cols: 60, rows: null, format: 'utf8ans', sauce: false };
  const drawn = await renderRequest(project, request);
  expect(drawn.missing).toEqual([]);
  // on, but without the solver the drawing chose (made with another version): a stand-in, so missing too
  project.charChoice = solverRef(OUTLINES, 'no-such-solver');
  const other = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  expect((await renderRequest(project, { ...request, bytes: other })).missing).toEqual([OUTLINES]);
  await plugins.uninstall(OUTLINES);
  const without = await renderRequest(project, request);
  expect(without.bytes).not.toEqual(drawn.bytes);
  expect(without.missing).toEqual([OUTLINES]);
}, 30_000);

test('installRenderPlugins: a zip, a Marketplace id, the same plugin twice listed once', async () => {
  const { pinia } = await createTestApp();
  const plugins = usePluginStore(pinia);
  const zip = await bytesOf('/tests/fixtures/plugins/outlines.zip');
  const loaded = await installRenderPlugins(plugins, [
    { entry: 'o.zip', zip: { name: 'outlines.zip', bytes: zip } },
    { entry: OUTLINES, id: OUTLINES },
  ]);
  expect(loaded).toEqual([{ id: OUTLINES, version: '1.1.0', from: 'marketplace' }]);
  expect(plugins.pluginState(OUTLINES)).toBe('on');
}, 30_000);

test('installRenderPlugins refuses naming the entry', async () => {
  const { pinia } = await createTestApp();
  const plugins = usePluginStore(pinia);
  const refuses = (source) => installRenderPlugins(plugins, [source]);
  await expect(refuses({ entry: 'phosphor.nope', id: 'phosphor.nope' })).rejects.toMatchObject({ userMessage: 'phosphor.nope: phosphor.nope isn\'t on the Marketplace' });
  await expect(refuses({ entry: 'bad.zip', zip: { name: 'bad.zip', bytes: new Uint8Array([1, 2, 3]) } })).rejects.toMatchObject({ userMessage: expect.stringMatching(/^bad\.zip: /) });
  const manifest = JSON.stringify({ phosphor: 4, id: 'kim.throws', name: 'Throws', version: '1.0.0', author: 'Kim', description: 'Throws.', script: 'throws.js' });
  await expect(refuses({ entry: 'throws', files: [
    { path: 'phosphor-plugin.json', bytes: new TextEncoder().encode(manifest) },
    { path: 'throws.js', bytes: new TextEncoder().encode('throw new Error("boom");') },
  ] })).rejects.toMatchObject({ userMessage: expect.stringMatching(/^throws: /) });
  fetched.mockImplementation(async () => new Response('<html>sign in</html>'));
  setActivePinia(createPinia());
  await expect(installRenderPlugins(usePluginStore(), [{ entry: OUTLINES, id: OUTLINES }])).rejects.toMatchObject({ userMessage: `${OUTLINES}: The Marketplace's list can't be read (notJson)` });
  fetched.mockRejectedValue(new Error('offline'));
  setActivePinia(createPinia()); // a store keeps one load of the list: the earlier success would answer
  await expect(installRenderPlugins(usePluginStore(), [{ entry: OUTLINES, id: OUTLINES }])).rejects.toMatchObject({ userMessage: `${OUTLINES}: Couldn't reach the Marketplace` });
}, 30_000);

test('in render mode a plugin\'s hang mark leaves it on', async () => {
  const { pinia } = await createTestApp();
  await installOutlines(usePluginStore(pinia));
  localStorage.setItem(HANG_KEY, JSON.stringify({ pluginId: OUTLINES, page: 'a page that has gone' })); // a hang left by another page
  useFakeDesktop({ renderMode: true });
  const fresh = createPinia();
  setActivePinia(fresh);
  const plugins = usePluginStore(fresh);
  await plugins.load();
  expect(plugins.pluginState(OUTLINES)).toBe('on');
  expect(plugins.problems[OUTLINES]).toBeUndefined();
});

// A format that writes the whole file is handed the size asked and makes the drawing at it itself: the grid stays as drawn.
// The drawing has a record of the plugin's on a cell, which the project file keeps and the format is handed.
async function wholeFile(request) {
  const { project, pinia } = await createTestApp();
  await usePluginStore(pinia).install(readManifest(marksManifest), { script: marksScript });
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 }); // 4 columns, 2 lines
  expect(project.putCellData(solverRef(MARKS, 'mark'), 'edit', { '1,0': { weight: 3, note: 'hi' } })).toBe(true);
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  const answer = await renderRequest(project, { name: 'small.pho', bytes, format: `plugin:${MARKS}/json`, sauce: false, ...request });
  return { answer, file: JSON.parse(new TextDecoder().decode(answer.bytes)) };
}

test('a whole-file format gets the size asked and the grid stays as drawn', async () => {
  const { answer, file } = await wholeFile({ cols: 10, rows: 5 });
  expect(file.size).toEqual({ cols: 10, rows: 5 });
  expect([file.cols, file.rows]).toEqual([4, 2]);
  expect(file.data).toEqual({ mark: { '1,0': { weight: 3, note: 'hi' } } }); // the record, through the .pho and the render
  expect(file.layers.map(({ id, data }) => [id, data])).toEqual([['base', {}], ['edit', { mark: { '1,0': { weight: 3, note: 'hi' } } }]]); // on its layer
  expect([answer.cols, answer.rows]).toEqual([4, 2]);
}, 30_000);

test("a whole-file format with no rows gets the drawing's own lines", async () => {
  const { file } = await wholeFile({ cols: 10, rows: null });
  expect(file.size).toEqual({ cols: 10, rows: 2 });
}, 30_000);

// Two cells layers on 4 columns and 2 lines: A at 0,0 and B at 3,1 on the edit layer, Z at 2,0 on one above it, and a
// mark on the edit layer at 1,0 with the note given (grow: the cell-marks format's layout grows that layer at it), and
// with base, one on the base at 2,1 too.
async function twoLayers(note, { frames = false, base = false } = {}) {
  const { project, pinia } = await createTestApp();
  await usePluginStore(pinia).install(readManifest(marksManifest), { script: marksScript });
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  const type = (col, row, char) => { project.typeAt(col, row, char, { fg: '#aaaaaa', bg: '#000000' }); project.commitEdit(); };
  type(0, 0, 'A');
  type(3, 1, 'B');
  const top = project.addLayer('cells', 'edit');
  project.useLayer(top);
  type(2, 0, 'Z');
  expect(project.putCellData(solverRef(MARKS, 'mark'), 'edit', { '1,0': { weight: 3, note } })).toBe(true);
  if (base) expect(project.putCellData(solverRef(MARKS, 'mark'), 'base', { '2,1': { weight: 1, note } })).toBe(true);
  if (frames) project.addFrame('duplicate');
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  return { project, pinia, top, bytes };
}
const LAID = { name: 'two.pho', cols: 6, rows: 3, format: `plugin:${MARKS}/json`, sauce: false };
const fileOf = (answer) => JSON.parse(new TextDecoder().decode(answer.bytes));

test('a whole-file format with layout: the layer it maps grows to the size it answers, the other stays as drawn, and file is told how', async () => {
  const { project, top, bytes } = await twoLayers('grow', { base: true });
  const answer = await renderRequest(project, { ...LAID, bytes });
  const file = fileOf(answer);
  expect([answer.cols, answer.rows]).toEqual([6, 3]); // the laid-out size
  expect([file.cols, file.rows, file.size]).toEqual([6, 3, { cols: 6, rows: 3 }]);
  // the edit layer's column 1 and line 0 repeated; Z, on the layer above, where it was drawn
  expect([...project.cellsOf('edit').keys()].sort()).toEqual(['0,0', '0,1', '5,2']);
  expect([...project.cellsOf(top).keys()]).toEqual(['2,0']);
  expect([file.text[0][0], file.text[1][0], file.text[0][2], file.text[2][5]]).toEqual(['A', 'A', 'Z', 'B']);
  const edit = [0, 1, 1, 1, 2, 3, 0, 1, 1, 1, 2, 3, 4, 5, 5, 5, 6, 7];
  const base = [0, 1, 2, 2, 2, 3, 4, 5, 6, 6, 6, 7, 4, 5, 6, 6, 6, 7]; // the base's (moved after its render at the drawn size)
  expect(file.layout).toEqual({ cols: 4, rows: 2, layers: { base, edit } });
  expect(file.layers.find(({ id }) => id === 'edit').data).toEqual({ mark: { '1,0': { weight: 3, note: 'grow' } } }); // the records where they were drawn
}, 30_000);

test('a whole-file format with layout: a layer set to Scale Double has its paint resampled into a box twice its size, its characters left where they were drawn', async () => {
  const { project, pinia } = await createTestApp();
  await usePluginStore(pinia).install(readManifest(marksManifest), { script: marksScript });
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  await settle(project); // the layers its render makes, to paint on
  project.typeAt(0, 0, 'A', { fg: '#aaaaaa', bg: '#000000' });
  project.commitEdit();
  project.paintStroke([1, 2].flatMap((x) => [{ x, y: 0, alpha: 1 }, { x, y: 1, alpha: 1 }]), '#00ff00'); // cells 1,0 and 2,0
  project.commitEdit();
  expect(project.putLayerSetting(solverRef(MARKS, 'scale'), 'edit', { scale: 1 })).toBe(true);
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  const answer = await renderRequest(project, { ...LAID, bytes });
  const file = fileOf(answer), box = { col: 1, row: 0, cols: 4, rows: 2 };
  expect([answer.cols, answer.rows]).toEqual([6, 3]); // the size asked holds the doubled box
  expect(file.layout).toEqual({ cols: 4, rows: 2, layers: { edit: { scale: box } } });
  expect(file.layers.find(({ id }) => id === 'edit').box).toEqual(box); // the paint as laid out: in the box
  expect([...project.cellsOf('edit').keys()]).toEqual(['0,0']);
  expect(file.text[0][0]).toBe('A');
}, 30_000);

test('a whole-file format with layout: a vector layer set to Scale Double has its shapes moved into a box twice its size', async () => {
  const { project, pinia } = await createTestApp();
  await usePluginStore(pinia).install(readManifest(marksManifest), { script: marksScript });
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  await settle(project);
  const v = project.addLayer('vector');
  project.useLayer(v);
  const key = project.addShape(rectShape(0, 0, 2, 2, { fill: '#ff0000' })); // grid pixels 0..2 each way: a cell's column, a line
  project.commitEdit();
  expect(project.putLayerSetting(solverRef(MARKS, 'scale'), v, { scale: 1 })).toBe(true);
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  const file = fileOf(await renderRequest(project, { ...LAID, bytes })), box = { col: 0, row: 0, cols: 4, rows: 2 };
  expect(file.layout.layers).toEqual({ [v]: { scale: box } });
  expect(file.layers.find(({ id }) => id === v).box).toEqual(box); // its shapes as laid out: in the box
  expect(project.shapes.get(key).m).toEqual([2, 0, 0, 2, 0, 0]);
}, 30_000);

test('a whole-file format with layout: a base set to Scale Double is its picture converted again at twice the size, as a drawing made there', async () => {
  const large = (await createTestApp()).project;
  await loadImage(large, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  const want = { fit: { ...large.fit }, cells: cellsKey(large) };
  const { project, pinia } = await createTestApp();
  await usePluginStore(pinia).install(readManifest(marksManifest), { script: marksScript });
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 4, rows: 4 });
  expect(project.putLayerSetting(solverRef(MARKS, 'scale'), 'base', { scale: 1 })).toBe(true);
  const bytes = new Uint8Array(await (await project.projectFile()).arrayBuffer());
  const file = fileOf(await renderRequest(project, { ...LAID, bytes })), box = { col: 0, row: 0, cols: 8, rows: 4 };
  expect([file.cols, file.rows, file.layout.layers]).toEqual([8, 4, { base: { scale: box } }]);
  expect(file.layers.find(({ id }) => id === 'base').box).toEqual(box);
  expect([{ ...project.fit }, cellsKey(project)]).toEqual([want.fit, want.cells]);
}, 30_000);

// The cell-marks plugin's script with its format's layout taken out: the file as 2a wrote it.
const withoutLayout = readScript({ default: { ...cellMarks, formats: cellMarks.formats.map(({ write: { layout, ...write }, ...format }) => ({ ...format, write })) } }, 8); // eslint-disable-line no-unused-vars

test('layout answering null, or a drawing with frames, gives the file a format without layout gives, byte for byte', async () => {
  for (const [note, frames] of [['hi', false], ['grow', true]]) {
    const { project, pinia, bytes } = await twoLayers(note, { frames });
    const asked = await renderRequest(project, { ...LAID, bytes });
    usePluginStore(pinia).useScript(MARKS, 'without-layout', withoutLayout);
    expect(asked).toEqual(await renderRequest(project, { ...LAID, bytes }));
    expect([asked.cols, asked.rows]).toEqual([4, 2]);
    expect('layout' in fileOf(asked)).toBe(false);
  }
}, 60_000);
