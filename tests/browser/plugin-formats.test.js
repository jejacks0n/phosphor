// Opening a file through a plugin's format (plugins/formats.js): askArt and openArtFile read through it, a failure is
// said and kept on its plugin's row while Phosphor's own errors stay Phosphor's, its extensions come and go with its
// script, the hang mark around each claims and read, rooms, and a file asked for before the plugins have loaded. Real
// IndexedDB, a database of this file's own; the registry outlives a Pinia, so each test drops what it registered.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { i18n, t } from '@/i18n';
import EditWorkspace from '@/components/EditWorkspace.vue';
import { PATIENT, createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { HANG_KEY } from '@/plugins/hangMark';
import { FORMATS_WAIT_MS, isOpenableArt } from '@/plugins/formats';
import { readScript, sha256 } from '@/plugins/script';
import { readManifest } from '@/plugins/manifest';
import { putPlugin } from '@/plugins/storage';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { PALETTES } from '@/lib/ColorUtils';
import { writeXBin } from '@/lib/XBinFile';
import { closeToast, toastAction, toastMessage } from '@/composables/useToast';

const ID = 'jane.pipes';
const cga = (i) => PALETTES.cga[i].hex.toLowerCase();
// A pipe-code format: | and a digit is that ANSI color (|1 red), |r moves 500 columns right and puts an x. No width, so
// a line is as wide as it runs.
const code = (file, at) => {
  const next = file.chars[at + 1];
  if (next === 'r') {
    file.terminal.right(500);
    file.terminal.put('x');
  } else file.terminal.sgr(30 + Number(next));
  return at + 1;
};
const pipe = ({ read = {}, ...over } = {}) => ({
  id: 'pipe', name: 'Pipes', extensions: ['pip'],
  read: { text: 'cp437', width: 0, starts: [0x7c], code, end: () => ({ note: 'Read with pipes.' }), ...read },
  ...over,
});
const formats = (over, level = 3) => readScript({ default: { formats: [pipe(over)] } }, level);

let pinia = null, mounted = null, host = null;
const start = async (over, level) => {
  const app = await createTestApp();
  ({ pinia } = app);
  await onPlugin(formats(over, level), { pluginId: ID, pinia });
  return app;
};
const mount = () => {
  host = document.body.appendChild(document.createElement('div'));
  mounted = createApp(EditWorkspace).use(pinia).use(i18n);
  mounted.mount(host);
};
const marked = () => JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null;

beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'plugin-formats')();
  ownHangMark('plugin-formats');
});
afterEach(() => {
  mounted?.unmount();
  host?.remove();
  mounted = host = null;
  if (pinia) {
    usePluginStore(pinia).dropScript(ID);
    useRoomStore(pinia).role = null;
  }
  closeToast();
  localStorage.removeItem(HANG_KEY);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('a .pip file opens through the format, in its colors, and its note is said', async () => {
  const { project, workspace } = await start();
  await workspace.askArt(new File(['a|1b'], 'boat.pip'));
  const { art } = workspace.artDrop;
  expect(art.cells.map((cell) => [cell.char, cell.fg])).toEqual([['a', cga(7)], ['b', cga(1)]]);
  expect(toastMessage.value).toBe('Read with pipes.');

  await project.openArtFile(new File(['a|1b'], 'boat.pip'), { layer: 'edit' }); // read again, without askArt's
  expect([project.cols, project.filename]).toEqual([2, 'boat']);
  await settle(project); // its render done here, so it can't make this Pinia the active one in the next test
});

// A level 4 measure is asked along an @-code's line: the @CENTER@ measures the rest of it, and the | in it.
test.each([
  ['a code that answers 99', 3, { code: () => 99 }, 'a|1b', t('plugins.errors.scriptShape', { field: 'code' })],
  ['a code that throws', 3, { code: () => { throw new Error('a pipe burst'); } }, 'a|1b', 'a pipe burst'],
  ['a measure that throws', 4, { measure: () => { throw new Error('no ruler'); } }, '@CENTER@a|1b', 'no ruler'],
  ['a measure that answers {}', 4, { measure: () => ({}) }, '@CENTER@a|1b', t('plugins.errors.scriptShape', { field: 'measure' })],
])("%s is the plugin's failure: said, and kept on its row", async (_, level, read, text, message) => {
  const { project, workspace } = await start({ read }, level);
  const words = t('plugins.errors.formatRead', { name: 'Pipes', file: 'boat.pip', message });
  await workspace.askArt(new File([text], 'boat.pip'));
  expect(workspace.artDrop).toBe(null);
  expect(toastMessage.value).toBe(words);
  expect(usePluginStore(pinia).problems[ID]).toBe(words);
  await expect(project.openArtFile(new File([text], 'boat.pip'))).rejects.toMatchObject({ userMessage: words });
});

test.each([
  ['a line 400 columns wide', 'x'.repeat(400)],
  ['a code that moves 500 columns right, then puts', 'a|r'],
])("%s is too big: Phosphor's own words, and nothing on the plugin's row", async (_, text) => {
  const { workspace } = await start();
  await workspace.askArt(new File([text], 'wide.pip'));
  expect(workspace.artDrop).toBe(null);
  expect(toastMessage.value).toMatch(/^This file is \d+ × 1\. Phosphor opens at most 300 columns/);
  expect(usePluginStore(pinia).problems).toEqual({});
});

// A format whose codes start at ~, so the file's pipe colors are Phosphor's to read: an 80-cell rule with a color at each
// cell is 320 characters as text.
const RULE = Array.from({ length: 80 }, (_, k) => `|${k % 2 ? '07' : '08'}-`).join('');
const tilde = (read = {}) => ({ read: { starts: [0x7e], ...read } });

test("a file a format reads, too big only for its pipe colors: Phosphor's own words with the offer, and the button reads it through the format", async () => {
  const { workspace } = await start(tilde());
  await workspace.askArt(new File([RULE], 'rule.pip'));
  const tooBig = t('document.artTooBig', { cols: 301, rows: 1, maxCols: 300, maxLines: '5,000', maxCells: '500,000' });
  expect([workspace.artDrop, toastMessage.value]).toEqual([null, `${tooBig} ${t('document.codes.fitsColored', { cols: 80, rows: 1 })}`]);
  expect([toastAction.value.label, usePluginStore(pinia).problems]).toEqual([t('document.codes.readColors'), {}]);
  await toastAction.value.run();
  expect([workspace.artDrop.art.cols, workspace.artDrop.art.reads.pipeColors, toastMessage.value]).toEqual([80, true, 'Read with pipes.']);
});

// What the format's code throws is its failure, whatever it carries: the file isn't read again with its pipe colors.
test("a format's own error that says it's too big is the plugin's failure, the file read once", async () => {
  const begin = vi.fn();
  const mine = Object.assign(new Error('too big, it says'), { userMessage: 'too big, it says', tooBig: true, pipes: 80 });
  const { workspace } = await start(tilde({ begin, code: () => { throw mine; } }));
  await workspace.askArt(new File([`~1${RULE}`], 'rule.pip'));
  const words = t('plugins.errors.formatRead', { name: 'Pipes', file: 'rule.pip', message: 'too big, it says' });
  expect([workspace.artDrop, toastMessage.value, toastAction.value]).toEqual([null, words, null]);
  expect([usePluginStore(pinia).problems[ID], begin.mock.calls.length]).toEqual([words, 1]);
});

// The retry with the pipe colors read is Phosphor's, which the person didn't ask for: a format that fails only then
// leaves the refusal as it was. Its code is at the rule's end, which only the retry reaches.
test("a format that fails only once the file's pipe colors are read leaves Phosphor's own size words, nothing on its row", async () => {
  const { workspace } = await start(tilde({ code: () => { throw new Error('no pipes for me'); } }));
  await workspace.askArt(new File([`${RULE}~1`], 'rule.pip'));
  const tooBig = t('document.artTooBig', { cols: 301, rows: 1, maxCols: 300, maxLines: '5,000', maxCells: '500,000' });
  expect([workspace.artDrop, toastMessage.value, toastAction.value, usePluginStore(pinia).problems]).toEqual([null, tooBig, null, {}]);
});

test("a claims' words refuse the file in a toast of their own; with no format taking it, a .pip can't be opened", async () => {
  const { workspace } = await start({ claims: ({ bytes }) => (bytes[0] === 0x6d ? 'A mail program wrote this one.' : false) });
  await workspace.askArt(new File(['mail'], 'boat.pip'));
  expect([workspace.artDrop, toastMessage.value]).toEqual([null, 'A mail program wrote this one.']);
  await workspace.askArt(new File(['a|1b'], 'boat.pip'));
  expect([workspace.artDrop, toastMessage.value]).toEqual([null, t('actions.cantOpen', { name: 'boat.pip' })]);
  expect(usePluginStore(pinia).problems).toEqual({});
});

test("an XBin's bytes go to its own reader, whatever the name: no format is asked", async () => {
  const claims = vi.fn(() => true);
  const { workspace } = await start({ extensions: ['pip', 'asc'], claims });
  const font = { name: 'F', height: 16, bytes: new Uint8Array(16 * 256) };
  const xbin = writeXBin({ cols: 1, rows: 1, cells: [{ char: 'A', fg: PALETTES.cga[7], bg: PALETTES.cga[0] }], palette: PALETTES.cga.map((c) => c.hex), font, sauce: false });
  await workspace.askArt(new File([xbin], 'renamed.asc'));
  expect(workspace.artDrop.art.xbin).toBe(true);
  expect(claims).not.toHaveBeenCalled();
});

test("dropped, its extension isn't Phosphor's to open, and an .asc it claimed reads as Phosphor's own", async () => {
  const { workspace } = await start({ extensions: ['pip', 'asc'], claims: () => true });
  expect(isOpenableArt('boat.pip')).toBe(true);
  await workspace.askArt(new File(['a|1b'], 'boat.asc'));
  expect(workspace.artDrop.art.cells.map((cell) => cell.char).join('')).toBe('ab');

  usePluginStore(pinia).dropScript(ID);
  expect(isOpenableArt('boat.pip')).toBe(false);
  expect(isOpenableArt('boat.asc')).toBe(true);
  await workspace.askArt(new File(['a|1b'], 'boat.asc'));
  expect(workspace.artDrop.art.cells.map((cell) => cell.char).join('')).toBe('a|1b');
});

test('each claims and each read runs under the hang mark, and the mark is gone after; a code has no this', async () => {
  const marks = [];
  const { workspace } = await start({
    extensions: ['pip', 'asc'],
    claims: () => { marks.push(['claims', marked()]); return true; },
    read: { code(file, at) { marks.push(['code', marked(), this]); return at + 1; } },
  });
  await workspace.askArt(new File(['a|1b'], 'boat.asc'));
  expect(marks).toEqual([['claims', ID], ['code', ID, undefined]]); // code called as a plain function, as claims is
  expect(localStorage.getItem(HANG_KEY)).toBe(null);
});

test('in a room, a file still opens through the format, asked about or opened straight', async () => {
  const { project, workspace } = await start();
  await project.setBlankCanvas({ cols: 4, rows: 4 });
  project.startSharing({ send: () => {}, role: 'host', me: 'host' });
  useRoomStore(pinia).role = 'host';
  try {
    await workspace.askArt(new File(['a|1b'], 'boat.pip'));
    expect(workspace.artDrop.art.cells[1].fg).toBe(cga(1));
    await project.openArtFile(new File(['a|1b'], 'boat.pip'), { layer: 'edit' }); // read again, without askArt's
    expect([project.cols, project.editCellAt(1, 0).fg]).toEqual([2, cga(1)]);
  } finally {
    project.stopSharing(); // its slice timer calls a project action, which would make this Pinia the active one in the next test
    await settle(project);
  }
});

test("a file asked for before the plugins' first load is done waits for it, then opens through the format", async () => {
  const { workspace, pinia: own } = await createTestApp();
  pinia = own;
  const plugins = usePluginStore(pinia);
  const script = `export default { formats: [{ id: 'pipe', name: 'Pipes', extensions: ['pip'],
    read: { text: 'cp437', width: 0, starts: [0x7c], code: ${code} } }] };`;
  const manifest = readManifest(JSON.stringify({ phosphor: 3, id: ID, name: 'Pipes', version: '1.0.0', author: 'Jane', script: 'pipes.js' }));
  await putPlugin({ id: ID, manifest, enabled: true, source: 'file', installedAt: 1, script, scriptHash: await sha256(script) });
  mount();
  const loading = plugins.load();
  workspace.fileRequest = new File(['a|1b'], 'boat.pip');
  await loading;
  await vi.waitFor(() => expect(workspace.artDrop?.art).toBeTruthy(), PATIENT);
  expect(workspace.artDrop.art.cells[1].fg).toBe(cga(1));
  expect(document.querySelector('input.open-input').accept.split(',')).toContain('.pip');
});

test("with the plugins' first load never done, a picture opens at once and an art file once the wait gives up", async () => {
  const { project, workspace } = await start();
  vi.spyOn(usePluginStore(pinia), 'ready').mockReturnValue(new Promise(() => {})); // a script whose top-level await never ends
  mount();
  const canvas = new OffscreenCanvas(4, 2);
  canvas.getContext('2d').fillRect(0, 0, 4, 2);
  workspace.fileRequest = new File([await canvas.convertToBlob()], 'dot.png', { type: 'image/png' });
  await vi.waitFor(() => expect(project.image).toBeTruthy(), PATIENT);

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  workspace.fileRequest = new File(['a|1b'], 'boat.pip');
  await nextTick();
  await vi.advanceTimersByTimeAsync(FORMATS_WAIT_MS);
  vi.useRealTimers();
  await vi.waitFor(() => expect(workspace.artDrop?.art).toBeTruthy(), PATIENT); // the read's own wait is over too: no second one
  expect(workspace.artDrop.art.cells[1].fg).toBe(cga(1));
  await settle(project);
});

test("the open picker offers an official plugin's extension with no plugin installed", async () => {
  ({ pinia } = await createTestApp());
  mount();
  await vi.waitFor(() => expect(document.querySelector('input.open-input').accept.split(',')).toContain('.msg'));
});
