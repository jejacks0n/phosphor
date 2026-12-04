// Codes in name (CodesDialog.vue): every kind of code with what the drawing has of it, and Read, which applies the kinds
// checked, reading the held file again where it would read differently. Nothing is applied that isn't checked here.
import { test, expect, vi, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { PATIENT, createTestApp, settle } from '../support/app.js';
import { useDrawingStore } from '@/store/DrawingStore';
import { usePluginStore } from '@/store/PluginStore';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { readManifest } from '@/plugins/manifest';
import synchronet10Manifest from '../fixtures/plugins/synchronet-1.0/phosphor-plugin.json';
import synchronet10Script from '../fixtures/plugins/synchronet-1.0/synchronet.js?raw';
import { closeToast, toastAction, toastMessage } from '@/composables/useToast';
import CodesDialog from '@/components/CodesDialog.vue';
import { readArt } from '@/plugins/formats';

const { t } = i18n.global;
const textFile = (text, name) => new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], name);
const RED = '#aa0000', GRAY = '#aaaaaa';
const NEEDS_CGA = t('codes.dialog.needsCga'), OPEN_AGAIN = t('codes.dialog.openAgain'), OPEN_AGAIN_AT = t('codes.dialog.openAgainAt'), NONE = t('codes.dialog.none');
const KIND = (id) => t(`codes.kinds.${id}`);

let app = null, host = null, synchronetOn = null; // the test's Pinia with Synchronet on: dropped after it, as the registry outlives a Pinia
function unmount() {
  app?.unmount();
  host?.remove();
  app = host = null;
}
afterEach(() => {
  unmount();
  if (synchronetOn) usePluginStore(synchronetOn).dropScript(SYNCHRONET);
  synchronetOn = null;
  vi.restoreAllMocks();
});

// A file opened on a fresh app; with synchronet, the official plugin on first (once a test), so a .msg opens through it,
// or with '1.0' its 1.0 (level 3), which reads as Ctrl-A and keeps no codes.
async function opened(text, name, options = { layer: 'base' }, { synchronet = false } = {}) {
  if (synchronet) {
    await ownDatabase('phosphor-plugins', 'codes-dialog')(); // before any store is made
    ownHangMark('codes-dialog');
  }
  const stores = await createTestApp();
  if (synchronet === '1.0') await usePluginStore(synchronetOn = stores.pinia).install(readManifest(JSON.stringify(synchronet10Manifest)), { script: synchronet10Script });
  else if (synchronet) await onSynchronet({ pinia: synchronetOn = stores.pinia });
  closeToast();
  await stores.project.openArtFile(textFile(text, name), options);
  await settle(stores.project);
  return stores;
}

// The dialog as App.vue has it: there while workspace.codesDialog, so each opening looks at the drawing afresh.
async function show({ workspace, pinia }) {
  workspace.codesDialog = true;
  if (!app) {
    host = document.body.appendChild(document.createElement('div'));
    app = createApp({ render: () => (workspace.codesDialog ? h(CodesDialog) : null) }).use(pinia).use(i18n);
    app.mount(host);
  }
  await nextTick();
}

const dialog = () => document.querySelector('dialog.modal-dialog');
const kindRows = () => [...dialog().querySelectorAll('li.kind')];
// Each row as [name, count, samples, checked].
const rows = () => kindRows().map((li) => [li.querySelector('.name').textContent, li.querySelector('.count').textContent,
  [...li.querySelectorAll('.samples code')].map((code) => code.textContent), li.querySelector('input').checked]);
const box = (name) => kindRows().find((li) => li.querySelector('.name').textContent === name).querySelector('input');
// The words a row that's off says under it, as a screen reader is pointed to them.
const reasonOf = (name) => document.getElementById(box(name).getAttribute('aria-describedby') ?? '')?.textContent ?? null;
// A person's click, and the dialog drawn again before the next (a box's v-model reads what it last drew).
async function toggle(name) {
  box(name).click();
  await nextTick();
}
async function press(words) {
  [...dialog().querySelectorAll('.actions button')].find((b) => b.textContent.trim() === words).click();
  await nextTick();
}
const chars = (project, n) => project.cells.slice(0, n).map((cell) => cell.char).join('');

// How many of the picture's pixels are red (CGA's #aa0000, or a mix of it with black at a glyph's edge).
function redPixels(image) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 100 && data[i + 1] < 30 && data[i + 2] < 30) n++;
  return n;
}

test('every kind has a row, the ones found first with their counts and samples', async () => {
  const stores = await opened('|04Hi %UN %UN |PA', 'menu.asc');
  await show(stores);
  expect(dialog().querySelector('h2').textContent).toBe(t('codes.dialog.title', { name: 'menu.asc' })); // the held file's name
  expect(rows()).toEqual([
    [KIND('pipeColors'), '1', ['|04'], false], [KIND('percent'), '2', ['%UN'], false], [KIND('mystic'), '1', ['|PA'], false],
    [KIND('ctrlA'), NONE, [], false], [KIND('at'), NONE, [], false], [KIND('enigma'), NONE, [], false],
  ]);
  expect(kindRows().every((li) => li.querySelector('label').contains(li.querySelector('input')))).toBe(true); // each box its label
  expect(document.activeElement).toBe(box(KIND('pipeColors'))); // the dialog's first control
});

test('Read with only text kinds is one undo step and reads nothing again', async () => {
  const stores = await opened('|04Hi %UN %UN |PA', 'menu.asc');
  const { project, workspace } = stores;
  const held = project._artFile;
  const read = vi.spyOn(project, 'readArtAgain');
  await show(stores);
  await toggle(KIND('percent'));
  await press('Read');
  expect([project.kinds, workspace.codesShown, workspace.codesDialog, dialog()]).toEqual([['percent'], true, false, null]);
  expect(project._artFile).toBe(held);
  expect(read).not.toHaveBeenCalled();
  project.undo();
  expect(project.kinds).toEqual([]);
  expect(project.canUndo).toBe(false);
});

test('Read with pipe colors reads the file again, the way it was opened', async () => {
  const stores = await opened('|04Hi %UN %UN |PA', 'menu.asc');
  const { project, workspace } = stores;
  await show(stores);
  await toggle(KIND('pipeColors'));
  await toggle(KIND('percent'));
  await press('Read');
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors', 'percent']), PATIENT);
  await settle(project);
  expect(chars(project, 14)).toBe('Hi %UN %UN |PA');
  expect(project.cells.some((cell, i) => cell.char === '|' && project.cells[i + 1]?.char === '0')).toBe(false);
  expect(project.cells[0].fg.hex.toLowerCase()).toBe(RED);
  expect([project.colorCodes, project.canUndo, project.unsavedChanges, workspace.codesShown]).toEqual(['0,0|04', false, false, true]);
  expect([project._artFile.layer, project._artFile.reads.pipeColors, project.editCells.size]).toEqual(['base', true, 0]); // the base holds the art
});

test('unchecking pipe colors with the file held reads it plain again; with none it only turns the chips off', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project } = stores;
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors']), PATIENT);
  await settle(project);
  await show(stores);
  expect(rows()[0]).toEqual([KIND('pipeColors'), '1', [], true]); // on: what the drawing has
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.pipeColors).toBe(false), PATIENT);
  await settle(project);
  expect([project.kinds, project.colorCodes, chars(project, 5), project.cells[3].fg.hex.toLowerCase()]).toEqual([[], '', '|04Hi', GRAY]);

  // no file: the colors stay painted, the list stays, and the chips go in one undo step
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors']), PATIENT);
  await settle(project);
  project._artFile = null;
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  expect([project.kinds, project.colorCodes, chars(project, 2), project.cells[0].fg.hex.toLowerCase()]).toEqual([[], '0,0|04', 'Hi', RED]);
  project.undo();
  expect(project.kinds).toEqual(['pipeColors']);
  expect(project.canUndo).toBe(false);
});

// Read pipe colors through the dialog, then Turn off codes: the file held, read for its colors, with no kind on.
async function coloredThenOff(text) {
  const stores = await opened(text, 'menu.asc');
  const { project } = stores;
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors']), PATIENT);
  await settle(project);
  project.setCodeKinds(''); // Turn off codes
  return stores;
}

test('after Turn off codes, checking Pipe colors again only turns the kind back on', async () => {
  const stores = await coloredThenOff('|04Hi');
  const { project } = stores;
  const held = project._artFile, read = vi.spyOn(project, 'readArtAgain');
  await show(stores);
  expect(rows()[0]).toEqual([KIND('pipeColors'), '1', ['|04'], false]);
  await toggle(KIND('pipeColors'));
  await press('Read');
  expect([project.kinds, project._artFile, project.colorCodes, chars(project, 2), project.cells[0].fg.hex.toLowerCase()]).toEqual([['pipeColors'], held, '0,0|04', 'Hi', RED]);
  expect([read.mock.calls.length, project.canUndo]).toEqual([0, true]);
  project.undo();
  expect(project.kinds).toEqual([]);
});

test('after Turn off codes, checking only Percent codes reads nothing again', async () => {
  const stores = await coloredThenOff('|04Hi %UN');
  const { project } = stores;
  const held = project._artFile, read = vi.spyOn(project, 'readArtAgain');
  await show(stores);
  await toggle(KIND('percent'));
  await press('Read');
  expect([project.kinds, project._artFile, project.colorCodes, chars(project, 6), read.mock.calls.length]).toEqual([['percent'], held, '0,0|04', 'Hi %UN', 0]);
});

test('an .asc the Synchronet plugin took stays read by it when another row is what changed', async () => {
  const stores = await opened('\x01RA|04\x01GB', 'menu.asc', undefined, { synchronet: true });
  const { project } = stores;
  expect([project.kinds, project._artFile.guessed]).toEqual([['ctrlA'], true]); // an .asc's @-codes are text until checked
  project.setCodeKinds(''); // Turn off codes, a change since it opened: reading again asks first
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(stores.workspace.unsavedAsk).not.toBe(null), PATIENT);
  stores.workspace.unsavedAsk.go();
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors']), PATIENT);
  await settle(project);
  expect([chars(project, 2), project._artFile.keptBy, project._artFile.reads.pipeColors]).toEqual(['AB', { pluginId: SYNCHRONET, formatId: 'ctrl-a' }, true]);
});

test('with no file, pipe colors is off while the art has text shaped like one, and on for a blank drawing in CGA', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project } = stores;
  project._artFile = null; // after a reload, say
  await show(stores);
  expect(rows()[0]).toEqual([KIND('pipeColors'), '1', ['|04'], false]);
  expect([box(KIND('pipeColors')).disabled, reasonOf(KIND('pipeColors'))]).toEqual([true, OPEN_AGAIN]);

  unmount();
  const blank = await createTestApp();
  await blank.project.setBlankCanvas({ cols: 8, rows: 8 });
  await settle(blank.project);
  await show(blank);
  expect(dialog().querySelector('h2').textContent).toBe(t('codes.dialog.title', { name: blank.project.filename })); // with no file, the drawing's
  expect(rows().map(([name, count]) => [name, count])).toEqual(['ctrlA', 'pipeColors', 'at', 'percent', 'mystic', 'enigma'].map((id) => [KIND(id), NONE]));
  expect([blank.project.quantize, box(KIND('pipeColors')).disabled, reasonOf(KIND('pipeColors'))]).toEqual(['none', true, NEEDS_CGA]); // a new canvas is Full color
  blank.project.quantize = 'cga';
  await nextTick();
  expect([box(KIND('pipeColors')).disabled, reasonOf(KIND('pipeColors'))]).toEqual([false, null]);
  await toggle(KIND('pipeColors'));
  await press('Read');
  expect(blank.project.kinds).toEqual(['pipeColors']);
});

test('pipe colors is off with another palette', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  stores.project.quantize = 'vga';
  await show(stores);
  expect([box(KIND('pipeColors')).disabled, reasonOf(KIND('pipeColors'))]).toEqual([true, NEEDS_CGA]);
  expect([box(KIND('percent')).disabled, reasonOf(KIND('percent'))]).toEqual([false, null]);
});

test('an .asc the Synchronet plugin took reads plain when its row is unchecked', async () => {
  const stores = await opened('\x01RA\x01GB', 'menu.asc', undefined, { synchronet: true });
  const { project } = stores;
  expect([project.kinds, chars(project, 2)]).toEqual([['ctrlA'], 'AB']);
  await show(stores);
  expect(box(KIND('ctrlA')).checked).toBe(true);
  await toggle(KIND('ctrlA'));
  await press('Read');
  await vi.waitFor(() => expect(project.kinds).toEqual([]), PATIENT);
  await settle(project);
  expect([chars(project, 6), project._artFile.keptBy, project._artFile.guessed]).toEqual(['☺RA☺GB', null, true]);
});

// Synchronet 1.0 reads an .asc it claims as Ctrl-A, with no measure: it keeps no codes, and the row is how it was read.
test('an .asc Synchronet 1.0 took: its row is checked, unchecking it reads the file plain, and nothing reads it the same way twice', async () => {
  const stores = await opened('\x01RA\x01GB', 'menu.asc', undefined, { synchronet: '1.0' });
  const { project } = stores;
  expect([project._artFile.keptBy, project._artFile.guessed, chars(project, 2)]).toEqual([null, true, 'AB']);
  const read = vi.spyOn(project, 'readArtAgain');
  await show(stores);
  expect(box(KIND('ctrlA')).checked).toBe(true);
  box(KIND('ctrlA')).click();
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.plain).toBe(true), PATIENT);
  await settle(project);
  expect([chars(project, 6), read.mock.calls.length]).toEqual(['☺RA☺GB', 1]);

  // read plain: unchecked, and checking it reads it through the format again
  await show(stores);
  expect(box(KIND('ctrlA')).checked).toBe(false);
  box(KIND('ctrlA')).click();
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.plain).toBe(false), PATIENT);
  await settle(project);
  expect([chars(project, 2), read.mock.calls.length]).toEqual(['AB', 2]);

  // read through it again: checked, and a text kind turned on reads nothing
  await show(stores);
  expect(box(KIND('ctrlA')).checked).toBe(true);
  box(KIND('percent')).click();
  await press('Read');
  expect([read.mock.calls.length, project.kinds.includes('percent')]).toEqual([2, true]);
});

test('a .msg\'s row unchecked only hides its kept codes', async () => {
  const msg = await opened('hi\x01, there', 'logoff.msg', undefined, { synchronet: true });
  const before = chars(msg.project, 8);
  expect([msg.project.kinds, msg.project.codes]).toEqual([['ctrlA', 'at'], { '2,0': { text: '^A,' } }]);
  await show(msg);
  await toggle(KIND('ctrlA'));
  await press('Read');
  expect([msg.project.kinds, msg.project.codes, chars(msg.project, 8)]).toEqual([['at'], { '2,0': { text: '^A,' } }, before]);
});

const atRow = () => rows().find(([name]) => name === KIND('at'));

test('checking @-codes on an .asc reads it again laid out, asked first over unsaved changes; unchecking reads it as text', async () => {
  const stores = await opened('Hi @FileNoun@ there', 'menu.asc');
  const { project, workspace } = stores;
  project.typeAt(18, 0, 'Z', { fg: '#aaaaaa', bg: '#000000' });
  project.commitEdit();
  await show(stores);
  expect(atRow()).toEqual([KIND('at'), '1', ['@FileNoun@'], false]); // the held file's
  await toggle(KIND('at'));
  await press('Read');
  await vi.waitFor(() => expect(workspace.unsavedAsk).not.toBe(null), PATIENT);
  workspace.unsavedAsk.go();
  await vi.waitFor(() => expect(project._artFile.reads.atCodes).toBe(true), PATIENT);
  await settle(project);
  expect([project.kinds, project.codes, chars(project, 13)]).toEqual([['at'], { '3,0': { text: '@FileNoun@' } }, `Hi${' '.repeat(6)}there`]);

  await show(stores);
  expect(atRow()).toEqual([KIND('at'), '1', ['@FileNoun@'], true]); // the codes' own
  await toggle(KIND('at'));
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.atCodes).toBe(false), PATIENT);
  await settle(project);
  expect([project.kinds, project.codes, chars(project, 19)]).toEqual([[], {}, 'Hi @FileNoun@ there']);
});

test('checking pipe colors on a .msg reads it again with its @-codes still laid out', async () => {
  const stores = await opened('|04A @FileNoun@', 'menu.msg', undefined, { synchronet: true });
  const { project } = stores;
  expect(project.codes).toEqual({ '5,0': { text: '@FileNoun@' } });
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.pipeColors).toBe(true), PATIENT);
  await settle(project);
  expect([project.kinds, project.codes, project._artFile.reads.atCodes]).toEqual([['ctrlA', 'pipeColors', 'at'], { '2,0': { text: '@FileNoun@' } }, true]);
});

test('with no file, @-codes stay on while a code holds one and stay off over text shaped like one; a blank drawing\'s is a setting', async () => {
  const stores = await opened('A @FileNoun@ menu', 'menu.msg', undefined, { synchronet: true });
  stores.project._artFile = null; // after a reload, say
  await show(stores);
  expect(atRow()).toEqual([KIND('at'), '1', ['@FileNoun@'], true]);
  expect([box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([true, OPEN_AGAIN_AT]);

  unmount();
  const text = await opened('A @FileNoun@ menu', 'menu.asc');
  text.project._artFile = null;
  await show(text);
  expect(atRow()).toEqual([KIND('at'), '1', ['@FileNoun@'], false]); // the art's text
  expect([box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([true, OPEN_AGAIN_AT]);

  unmount();
  const blank = await createTestApp();
  await blank.project.setBlankCanvas({ cols: 8, rows: 8 });
  await show(blank);
  expect([box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([false, null]);
  await toggle(KIND('at'));
  await press('Read');
  expect([blank.project.kinds, blank.project.canUndo]).toEqual([['at'], true]);
  await show(blank);
  expect([box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([false, null]); // no code holds one: it can go off
});

// A held file with no @-codes isn't read again for them, so the row is as it is with none held.
test('with a file held that has no @-codes, @-codes stay on while a code holds one and stay off over text shaped like one', async () => {
  const stores = await opened('A menu', 'menu.msg', undefined, { synchronet: true });
  expect(stores.project.setCode(2, 0, '@ALIAS@')).toBe(true);
  await show(stores);
  expect([atRow()[3], box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([true, true, OPEN_AGAIN_AT]);

  unmount();
  const text = await opened('A menu', 'menu.asc');
  [...'@AB@'].forEach((char, i) => text.project.typeAt(2 + i, 0, char, { fg: GRAY, bg: '#000000' }));
  text.project.commitEdit();
  await show(text);
  expect([atRow()[3], box(KIND('at')).disabled, reasonOf(KIND('at'))]).toEqual([false, true, OPEN_AGAIN_AT]);
});

test('a kept code of a Ctrl-A code and an @-code counts one under each', async () => {
  const stores = await opened('\x01P@FileNoun@ menu', 'menu.msg', undefined, { synchronet: true });
  expect(stores.project.codes).toEqual({ '0,0': { text: '^AP@FileNoun@' } });
  await show(stores);
  expect(rows().slice(0, 2)).toEqual([[KIND('ctrlA'), '1', ['^AP'], true], [KIND('at'), '1', ['@FileNoun@'], true]]);
});

test('a drawing opened as an image has the reader\'s two rows, checked as the file was read', async () => {
  const stores = await opened('|04XXXX', 'red.asc', { layer: 'picture' });
  const { project } = stores;
  const kinds = vi.spyOn(project, 'setCodeKinds');
  await show(stores);
  expect(rows()).toEqual([[KIND('pipeColors'), '1', ['|04'], false], [KIND('ctrlA'), NONE, [], false]]);
  expect(redPixels(project.image)).toBe(0);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.pipeColors).toBe(true), PATIENT);
  await settle(project);
  expect([project.codeKinds, project.colorCodes]).toEqual(['', '']);
  expect(redPixels(project.image)).toBeGreaterThan(0);

  await show(stores);
  expect(rows()[0]).toEqual([KIND('pipeColors'), '1', ['|04'], true]);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(project._artFile.reads.pipeColors).toBe(false), PATIENT);
  await settle(project);
  expect([project.codeKinds, redPixels(project.image)]).toEqual(['', 0]);

  // a change that wouldn't read it differently closes, and keeps no kinds
  await show(stores);
  await toggle(KIND('ctrlA'));
  await press('Read');
  expect([stores.workspace.codesDialog, project.codeKinds]).toEqual([false, '']);
  expect(kinds).not.toHaveBeenCalled();

  // a Synchronet file as an image: its row checked, with no codes to count and no "none" beside the box
  unmount();
  const msg = await opened('\x01P|04X', 'logoff.msg', { layer: 'picture' }, { synchronet: true });
  await show(msg);
  expect(rows()).toEqual([[KIND('pipeColors'), '1', ['|04'], false], [KIND('ctrlA'), '', [], true]]);
});

test('reading again asks first over unsaved changes', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project, workspace } = stores;
  project.typeAt(4, 0, 'Z', { fg: '#aaaaaa', bg: '#000000' });
  project.commitEdit();
  expect(project.unsavedChanges).toBe(true);
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(workspace.unsavedAsk).not.toBe(null), PATIENT);
  expect([workspace.unsavedAsk.name, project.kinds, chars(project, 5)]).toEqual(['menu.asc', [], '|04HZ']);
  workspace.unsavedAsk.go();
  await vi.waitFor(() => expect(project.kinds).toEqual(['pipeColors']), PATIENT);
  await settle(project);
  expect(chars(project, 2)).toBe('Hi'); // the file as it is, the typed Z gone with the drawing it was typed in
});

test('a second read that fails leaves the drawing as it was', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project, workspace } = stores;
  vi.spyOn(project, 'readArtAgain').mockRejectedValue(Object.assign(new Error('gone'), { userMessage: 'menu.asc can\'t be read.' }));
  await show(stores);
  await toggle(KIND('pipeColors'));
  await press('Read');
  await vi.waitFor(() => expect(toastMessage.value).toBe('menu.asc can\'t be read.'));
  expect([workspace.codesDialog, !!dialog(), project.kinds, chars(project, 5)]).toEqual([true, true, [], '|04Hi']);
});

// The held file changed or went away on disk since it was opened: the browser's error has no words of its own.
test('a second read that fails with no message of its own says the file couldn\'t be opened', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project, workspace } = stores;
  vi.spyOn(project._artFile.file, 'arrayBuffer').mockRejectedValue(new Error('NotReadableError'));
  await show(stores);
  await toggle('Pipe colors');
  await press('Read');
  await vi.waitFor(() => expect(toastMessage.value).toBe(i18n.global.t('menu.openFailed')));
  await nextTick();
  const read = [...dialog().querySelectorAll('.actions button')].find((b) => b.textContent.trim() === 'Read');
  expect([workspace.codesDialog, !!dialog(), read.disabled, project.kinds, chars(project, 5)]).toEqual([true, true, false, [], '|04Hi']);
});

test('with others in the room a row that would read again is off, and a text kind still turns on', async () => {
  const stores = await opened('|04Hi %UN', 'menu.asc');
  const { project, pinia } = stores;
  const drawing = useDrawingStore(pinia);
  drawing.artists = ['bob'];
  drawing.connected = ['bob'];
  await show(stores);
  expect([box(KIND('pipeColors')).disabled, reasonOf(KIND('pipeColors'))]).toEqual([true, t('social.drawing.notWithOthers')]);
  expect([box(KIND('ctrlA')).disabled, box(KIND('percent')).disabled]).toEqual([false, false]); // neither reads again
  await toggle(KIND('percent'));
  await press('Read');
  expect(project.kinds).toEqual(['percent']);
});

test('others joining between the check and Read: nothing is read or opened, the room\'s reason is said, and the dialog stays', async () => {
  const stores = await opened('|04Hi', 'menu.asc');
  const { project, workspace, pinia } = stores;
  const drawing = useDrawingStore(pinia);
  const read = vi.spyOn(project, 'readArtAgain'), open = vi.spyOn(project, 'openArtFile');
  await show(stores);
  await toggle(KIND('pipeColors'));
  drawing.artists = ['bob'];
  drawing.connected = ['bob'];
  await press('Read'); // in the same moment: the box not yet put back
  expect(toastMessage.value).toBe(t('social.drawing.notWithOthers'));
  expect([read.mock.calls.length, open.mock.calls.length, workspace.unsavedAsk, workspace.codesDialog, project.kinds, chars(project, 5)])
    .toEqual([0, 0, null, true, [], '|04Hi']);
});

test('a box checked to read the file again goes back to how it opened when its row turns off', async () => {
  const stores = await opened('|04Hi %UN', 'menu.asc');
  const { project, workspace, pinia } = stores;
  const drawing = useDrawingStore(pinia);
  const read = vi.spyOn(project, 'readArtAgain');
  await show(stores);
  await toggle(KIND('pipeColors'));
  await toggle(KIND('percent'));
  drawing.artists = ['bob'];
  drawing.connected = ['bob'];
  await nextTick();
  expect([box(KIND('pipeColors')).disabled, box(KIND('pipeColors')).checked, box(KIND('percent')).checked]).toEqual([true, false, true]);
  await press('Read'); // what's shown checked is what it does
  expect([read.mock.calls.length, project.kinds, workspace.codesDialog]).toEqual([0, ['percent'], false]);
});

test('closing the dialog while the file is being read again opens nothing when the read ends', async () => {
  for (const close of ['Leave as text', 'Escape', 'room']) {
    const stores = await opened('|04Hi', 'menu.asc');
    const { project, workspace, pinia } = stores;
    let finish;
    vi.spyOn(project, 'readArtAgain').mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const open = vi.spyOn(project, 'openArtFile');
    unmount();
    await show(stores);
    await toggle(KIND('pipeColors'));
    await press('Read');
    if (close === 'Leave as text') await press('Leave as text');
    else if (close === 'Escape') dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    else Object.assign(useDrawingStore(pinia), { artists: ['bob'], connected: ['bob'] }); // others join while it reads
    await nextTick();
    finish({});
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([close, open.mock.calls.length, workspace.unsavedAsk, project.kinds, chars(project, 5)]).toEqual([close, 0, null, [], '|04Hi']);
    vi.restoreAllMocks();
  }
});

test('an artist\'s rows are all off', async () => {
  const stores = await opened('|04Hi %UN', 'menu.asc');
  stores.project._sharing = { role: 'artist' };
  await show(stores);
  const onlyHost = t('social.drawing.onlyHost');
  expect(kindRows().map((li) => li.querySelector('.name').textContent).map((name) => [box(name).disabled, reasonOf(name)]))
    .toEqual(Array(6).fill([true, onlyHost]));
});

test('Leave as text changes nothing, nor does Escape', async () => {
  const stores = await opened('|04Hi %UN', 'menu.asc');
  const { project, workspace } = stores;
  await show(stores);
  await toggle(KIND('percent'));
  await press('Leave as text');
  expect([workspace.codesDialog, dialog(), project.kinds, project.canUndo]).toEqual([false, null, [], false]);
  await show(stores);
  await toggle(KIND('percent'));
  dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await nextTick();
  expect([workspace.codesDialog, project.kinds]).toEqual([false, []]);
});

// A file too big as text, opened by its size note's button with its pipe colors read: it can't be read plain again.
test('a file opened with its pipe colors because it was too big as text says its size when they\'re unchecked, and stays', async () => {
  const rule = Array.from({ length: 80 }, (_, k) => `|${k % 2 ? '07' : '08'}-`).join(''); // 80 cells in 320 characters
  const file = textFile(`${rule}\r\n|04Hi`, 'menu.asc');
  const stores = await createTestApp();
  const { project, workspace, pinia } = stores;
  await project.openArtFile(file, { layer: 'edit', art: await readArt(file, undefined, usePluginStore(pinia), { pipeColors: true }) }); // as its button reads it
  await expect(readArt(file, undefined, usePluginStore(pinia))).rejects.toMatchObject({ pipeColored: { cols: 80 } }); // too big as text
  await settle(project);
  closeToast();
  await show(stores);
  expect(box('Pipe colors').checked).toBe(true);
  await toggle('Pipe colors');
  await press('Read');
  await vi.waitFor(() => expect(toastMessage.value).toBe(t('document.artTooBig', { cols: 301, rows: 1, maxCols: 300, maxLines: '5,000', maxCells: '500,000' })), PATIENT);
  await nextTick();
  expect([workspace.codesDialog, !!dialog(), project.codeKinds, project.cols, chars(project, 2), toastAction.value]).toEqual([true, true, 'pipeColors', 80, '--', null]); // no button there
});
