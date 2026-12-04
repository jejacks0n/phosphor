// Opening an art file whose text looks like a board's codes: it opens as it is, says so with Review, and the drawing
// holds the file and the way it was opened until another drawing opens. Opened again with kinds given (a re-read), the
// kinds and the color list are part of the open.
import { test, expect, vi, afterEach } from 'vitest';
import { createApp, nextTick } from 'vue';
import { i18n } from '@/i18n';
import EditWorkspace from '@/components/EditWorkspace.vue';
import { PATIENT, createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { readScript } from '@/plugins/script';
import { readArtFile } from '@/lib/ArtFile';
import { readArt } from '@/plugins/formats';
import { closeToast, toastAction, toastMessage, toastSecond, TOAST_MS } from '@/composables/useToast';
import { writeProject } from '@/document/projectIO.js';

const { t } = i18n.global;
const LOOKS_LIKE = t('document.codes.looksLike'), REVIEW = t('document.codes.review'), SHOW = t('document.codes.show');
const textFile = (text, name) => new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], name);
const read = async (file, options) => readArtFile(new Uint8Array(await file.arrayBuffer()), file.name, undefined, null, options);
const chars = (project, n) => project.cells.slice(0, n).map((cell) => cell.char).join('');

let synchronetOn = null; // the test's Pinia with Synchronet on: dropped after it, as the registry outlives a Pinia
afterEach(() => {
  if (synchronetOn) usePluginStore(synchronetOn).dropScript(SYNCHRONET);
  synchronetOn = null;
  vi.restoreAllMocks();
});

// A file opened on a fresh app; with synchronet, the official plugin on first, so a .msg opens through it.
async function open(file, options, { synchronet = false } = {}) {
  if (synchronet) {
    await ownDatabase('phosphor-plugins', 'codes-open')(); // before any store is made
    ownHangMark('codes-open');
  }
  const { project, workspace, pinia } = await createTestApp();
  if (synchronet) await onSynchronet({ pinia: synchronetOn = pinia });
  closeToast();
  await project.openArtFile(file, options);
  // What the open said, read as it's said: on a busy machine the file's first render has run for 15 s, past the toast's
  // ten seconds, and the toast was gone by the time it settled.
  const said = { message: toastMessage.value, action: toastAction.value, second: toastSecond.value };
  await settle(project);
  return { project, workspace, pinia, said };
}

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

test('a file that looks like codes opens untouched, says so, and holds the file', async () => {
  const file = textFile('|04Hi %UN |__|', 'menu.asc');
  const { project, workspace, said } = await open(file, { layer: 'edit' });
  expect(project.cells.map((cell) => cell.char).join('')).toBe('|04Hi %UN |__|');
  expect(project.cells.every((cell) => cell.fg.hex.toLowerCase() === '#aaaaaa' && cell.bg.hex.toLowerCase() === '#000000')).toBe(true);
  expect([project.codeKinds, project.colorCodes, project.hasCodes]).toEqual(['', '', false]);
  expect([said.message, said.action.label, said.second]).toEqual([LOOKS_LIKE, REVIEW, null]);
  expect(workspace.codesDialog).toBe(false);
  said.action.run();
  expect(workspace.codesDialog).toBe(true);
  expect(project._artFile.file).toBe(file);
  expect(project._artFile).toMatchObject({ layer: 'edit', keptBy: null, guessed: false, reads: { pipeColors: false, plain: false }, colorsOver: 0 });
  expect([project._artFile.found.pipeColors.count, project._artFile.found.percent.count]).toEqual([1, 1]);
});

test('a file with nothing that looks like a code says nothing', async () => {
  const { project, said } = await open(textFile('Hello', 'hello.txt'), { layer: 'edit' });
  expect(said.message).toBeFalsy();
  expect(project._artFile.file.name).toBe('hello.txt');
});

test('a Synchronet file still gets its note, with Review beside Show codes when other kinds were found', async () => {
  const { project, workspace, said } = await open(textFile('hi\x01, %UN\x01P', 'logoff.msg'), { layer: 'edit' }, { synchronet: true });
  expect(project.codeKinds).toBe('ctrlA at');
  expect(said.message).toBe(t('document.codes.has', { count: 2 }, 2));
  expect([said.action.label, said.second.label]).toEqual([SHOW, REVIEW]);
  said.second.run();
  expect(workspace.codesDialog).toBe(true);
  expect(project._artFile.keptBy).toEqual({ pluginId: SYNCHRONET, formatId: 'ctrl-a' });

  // only an @-code beside its kept codes: that kind is on, so there's nothing to review
  closeToast();
  await project.openArtFile(textFile('hi\x01, @BBS@\x01P', 'logoff.msg'), { layer: 'edit' });
  expect([toastAction.value.label, toastSecond.value]).toEqual([SHOW, null]);

  // nothing to show, so Review is its one button
  closeToast();
  await project.openArtFile(textFile('\x01P|04X', 'logoff.msg'), { layer: 'picture' });
  expect(toastMessage.value).toBe(t('document.codes.image', { count: 1 }, 1));
  expect([toastAction.value.label, toastSecond.value]).toEqual([REVIEW, null]);

  // no Synchronet note to carry it, so the other kinds are said as any file's
  closeToast();
  await project.openArtFile(textFile('hi %UN', 'plain.msg'), { layer: 'edit' });
  expect(project.codeKinds).toBe('ctrlA at');
  expect([toastMessage.value, toastAction.value.label]).toEqual([LOOKS_LIKE, REVIEW]);
});

// Synchronet 1.0 (level 3) keeps no codes and says what it left out in a note of its own, as the file is read: the note
// that something looks like codes, after the choice, says it again, so it isn't lost.
test('a format\'s own note is said again before Review', async () => {
  const format10 = readScript({ default: (await import('../fixtures/plugins/synchronet-1.0/synchronet.js')).default }, 3).formats[0];
  const file = textFile('hi\x01, %UN', 'old.msg');
  const art = { ...readArtFile(new Uint8Array(await file.arrayBuffer()), file.name, undefined, format10), keptBy: null };
  expect(art.note).toBeTruthy();
  const { project, said } = await open(file, { layer: 'edit', art });
  expect([project.codeKinds, project.codes]).toEqual(['', {}]);
  expect([said.message, said.action.label]).toEqual([`${art.note} ${LOOKS_LIKE}`, REVIEW]);
});

// A menu line with an @-code, in red: a .msg lays it out as a board prints it; an .asc (taken for Synchronet's by its
// color) keeps it as text until Codes in reads it again; a picture has it as text.
const MENU = '\x01RA @FileNoun@ menu';

test('a .msg opens with its @-codes laid out, an .asc and a picture with them as text', async () => {
  const msg = textFile(MENU, 'menu.msg');
  const { project, pinia } = await open(msg, { layer: 'edit' }, { synchronet: true });
  expect([project.codeKinds, project.codes, chars(project, 11)]).toEqual(['ctrlA at', { '2,0': { text: '@FileNoun@' } }, 'A      menu']);
  expect([...project.laidCodes.covered]).toEqual([2, 3, 4, 5]);
  expect([project._artFile.ats, project._artFile.reads.atCodes]).toEqual([1, true]);

  closeToast();
  await project.openArtFile(textFile(MENU, 'menu.asc'), { layer: 'edit' });
  await settle(project);
  expect([project.codeKinds, project.codes, chars(project, 17)]).toEqual(['ctrlA', {}, 'A @FileNoun@ menu']);
  expect([toastMessage.value, toastAction.value.label, toastSecond.value]).toEqual([LOOKS_LIKE, REVIEW, null]);
  expect([project._artFile.ats, project._artFile.reads.atCodes]).toEqual([1, false]);

  // beside a kept code, the note counts that one alone: the @-code is text, which Review offers
  closeToast();
  await project.openArtFile(textFile('\x01Rhi\x01, @BBS@', 'logoff.asc'), { layer: 'edit' });
  expect(toastMessage.value).toBe(t('document.codes.has', { count: 1 }, 1));
  expect([toastAction.value.label, toastSecond.value.label]).toEqual([SHOW, REVIEW]);

  // as an image, read with its @-codes as text, though the file was read laid out to ask how to open it
  for (const art of [undefined, await readArt(msg, undefined, usePluginStore(pinia))]) {
    await project.openArtFile(msg, { layer: 'picture', art });
    await settle(project);
    expect([project.codeKinds, project.codes, project.chars.includes('@'), project._artFile.reads.atCodes]).toEqual(['', {}, true, false]);
  }
});

test('a .msg added to a drawing brings its @-codes as the text they are', async () => {
  const { project, workspace, pinia } = await open(textFile('hi', 'plain.msg'), { layer: 'edit' }, { synchronet: true });
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp(EditWorkspace).use(pinia).use(i18n);
  app.mount(host);
  try {
    await workspace.askArt(textFile(MENU, 'menu.msg'), { at: { col: 0, row: 0 } });
    await nextTick();
    [...document.querySelectorAll('button.choice')].find((b) => b.textContent.includes('Add to this drawing')).click();
    await vi.waitFor(() => expect(workspace.selection).not.toBeNull(), PATIENT);
    await settle(project);
    expect([chars(project, 17), project.codes]).toEqual(['A @FileNoun@ menu', {}]);
  } finally {
    app.unmount();
    host.remove();
  }
});

test('opened with kinds given, they\'re on from the start with nothing to undo and no unsaved change', async () => {
  const file = textFile('|04Hi %UN', 'menu.asc');
  const art = await read(file, { pipeColors: true });
  expect(art.colorCodes).toBe('0,0|04');
  const { project, workspace, said } = await open(file, { layer: 'edit', art, kinds: 'percent bogus pipeColors' });
  expect([project.codeKinds, project.colorCodes]).toEqual(['pipeColors percent', '0,0|04']);
  expect(project.cells.map((cell) => cell.char).join('')).toBe('Hi %UN');
  expect([project.canUndo, project.unsavedChanges, workspace.codesShown]).toEqual([false, false, true]);
  expect(said.message).not.toBe(LOOKS_LIKE);
  expect(project._artFile.reads.pipeColors).toBe(true);

  // every kind unchecked is a re-read too: none on, and still nothing said about codes
  closeToast();
  await project.openArtFile(file, { layer: 'edit', art: await read(file), kinds: '' });
  expect([project.codeKinds, project.colorCodes, workspace.codesShown, toastMessage.value]).toEqual(['', '', true, null]);

  // the color codes past the list's most are said
  const many = textFile(`${'|04'.repeat(2001)}X`, 'many.asc');
  closeToast();
  await project.openArtFile(many, { layer: 'edit', art: await read(many, { pipeColors: true }), kinds: 'pipeColors' });
  expect(toastMessage.value).toBe(t('document.codes.colorsOver', { count: 1 }, 1));
  expect(project._artFile.colorsOver).toBe(1);
  const more = textFile(`${'|04'.repeat(3234)}X`, 'more.asc'); // the count written as the size note writes its numbers
  closeToast();
  await project.openArtFile(more, { layer: 'edit', art: await read(more, { pipeColors: true }), kinds: 'pipeColors' });
  expect([toastMessage.value, project._artFile.colorsOver]).toEqual([t('document.codes.colorsOver', { count: '1,234' }, 1234), 1234]);
});

test('as an image a file keeps no kinds and no color list, and pipe colors chosen color the picture', async () => {
  const file = textFile('|04XXXX', 'red.asc');
  const { project, workspace, said } = await open(file, { layer: 'picture' });
  await settle(project);
  expect([project.codeKinds, project.colorCodes, redPixels(project.image)]).toEqual(['', '', 0]);
  expect([said.message, said.action.label]).toEqual([LOOKS_LIKE, REVIEW]);
  expect(project._artFile.layer).toBe('picture');

  closeToast();
  await project.openArtFile(file, { layer: 'picture', art: await read(file, { pipeColors: true }) });
  await settle(project);
  expect([project.codeKinds, project.colorCodes, workspace.codesShown, toastMessage.value]).toEqual(['', '', false, null]);
  expect(redPixels(project.image)).toBeGreaterThan(0);

  // a picture has no text: a text kind found says nothing
  await project.openArtFile(textFile('%UN @BBS@', 'note.asc'), { layer: 'picture' });
  expect(toastMessage.value).toBe(null);
});

test('the next drawing holds no file', async () => {
  const file = textFile('|04Hi', 'menu.asc');
  const { project, workspace } = await open(file, { layer: 'edit' });
  workspace.codesDialog = true;
  await project.setBlankCanvas({ cols: 4, rows: 4 });
  expect([project._artFile, workspace.codesDialog]).toEqual([null, false]);

  await project.openArtFile(file, { layer: 'base' });
  const saved = new File([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })], 'menu.phosphor');
  expect(project._artFile.layer).toBe('base');
  await project.loadProject(saved);
  expect(project.filename).toBe('menu');
  expect(project._artFile).toBe(null);
});

test('a file added to a drawing says nothing new', async () => {
  const { project, workspace, pinia } = await open(textFile('|04Hi', 'menu.asc'), { layer: 'edit' });
  const held = project._artFile;
  expect(held.file.name).toBe('menu.asc');
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp(EditWorkspace).use(pinia).use(i18n);
  app.mount(host);
  try {
    closeToast();
    await workspace.askArt(textFile('%UN |07', 'other.asc'), { at: { col: 0, row: 0 } });
    await nextTick();
    [...document.querySelectorAll('button.choice')].find((b) => b.textContent.includes('Add to this drawing')).click();
    await vi.waitFor(() => expect(workspace.selection).not.toBeNull(), PATIENT);
    await settle(project);
    expect(project._artFile).toBe(held);
    expect(toastMessage.value).toBeFalsy();
  } finally {
    app.unmount();
    host.remove();
  }
});

// A file too big as it is, only for the room its pipe colors take as text (an 80-cell rule with a color at each cell is
// 320 characters): its size note says the size it would be read with them, and offers that.
const RULE = Array.from({ length: 80 }, (_, k) => `|${k % 2 ? '07' : '08'}-`).join('');
const TOO_BIG = t('document.artTooBig', { cols: 301, rows: 1, maxCols: 300, maxLines: '5,000', maxCells: '500,000' });
const tenSeconds = (timers) => timers.mock.calls.filter(([, ms]) => ms === TOAST_MS).length; // what a toast that goes away sets

test('a file too big only for its pipe colors says the size it would be, and Read pipe colors opens it with them', async () => {
  const { project, workspace, pinia } = await createTestApp();
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp(EditWorkspace).use(pinia).use(i18n);
  app.mount(host);
  const timers = vi.spyOn(window, 'setTimeout');
  try {
    closeToast();
    const file = textFile(`${RULE}\r\n|04Hi %UN`, 'menu.asc');
    await workspace.askArt(file);
    expect(workspace.artDrop).toBe(null);
    expect(toastMessage.value).toBe(`${TOO_BIG} ${t('document.codes.fitsColored', { cols: 80, rows: 2 })}`);
    expect([toastAction.value.label, toastSecond.value, tenSeconds(timers)]).toEqual([t('document.codes.readColors'), null, 0]); // it stays until it's pressed or closed

    await toastAction.value.run(); // the question every art file asks, with the art read again with its colors
    await nextTick();
    expect([workspace.artDrop.file, workspace.artDrop.art.cols, workspace.artDrop.art.rows]).toEqual([file, 80, 2]);
    [...document.querySelectorAll('button.choice')].find((b) => b.textContent.includes('Edit artwork')).click();
    await vi.waitFor(() => expect(project._artFile?.file).toBe(file), PATIENT);
    await settle(project);
    expect([project.cols, project.codeKinds, workspace.codesShown, project._artFile.reads.pipeColors]).toEqual([80, 'pipeColors', true, true]);
    expect(project.colorCodes.startsWith('0,0|08 1,0|07 2,0|08')).toBe(true);
    expect(project.cells.slice(80, 86).map((cell) => cell.char).join('')).toBe('Hi %UN');
    expect(project.cells[80].fg.hex.toLowerCase()).toBe('#aa0000');
    // its percent code is still text, so the note that offers Review comes as on any first open
    expect([toastMessage.value, toastAction.value.label, toastSecond.value]).toEqual([LOOKS_LIKE, REVIEW, null]);
  } finally {
    timers.mockRestore();
    app.unmount();
    host.remove();
  }
});

test('a file too big either way is refused as it was, with nothing to press', async () => {
  const { workspace } = await createTestApp();
  const timers = vi.spyOn(window, 'setTimeout');
  try {
    closeToast();
    await workspace.askArt(textFile(`|07${'x'.repeat(301)}`, 'wide.asc'));
    expect([workspace.artDrop, toastMessage.value, toastAction.value, tenSeconds(timers)]).toEqual([null, TOO_BIG, null, 1]);
  } finally {
    timers.mockRestore();
  }
});

test('opened by that button, the color codes past the list\'s most are said; as an image nothing is', async () => {
  const dense = textFile(`${RULE}\r\n`.repeat(26), 'dense.asc'); // 2,080 pipe colors
  const refused = await read(dense).catch((error) => error);
  expect([refused.userMessage, refused.pipeColored.cols]).toEqual([TOO_BIG, 80]);
  const { project, workspace, pinia, said } = await open(dense, { layer: 'edit', art: await read(dense, { pipeColors: true }) }, { synchronet: true }); // as its button reads it
  const button = (file) => readArt(file, undefined, usePluginStore(pinia), { pipeColors: true });
  expect([project.cols, project.codeKinds, workspace.codesShown]).toEqual([80, 'pipeColors', true]);
  expect([said.message, said.action]).toEqual([t('document.codes.colorsOver', { count: 80 }, 80), null]);

  closeToast();
  workspace.codesShown = false;
  await project.openArtFile(dense, { layer: 'picture', art: await button(dense) });
  await settle(project);
  expect([project.codeKinds, project.colorCodes, workspace.codesShown, toastMessage.value]).toEqual(['', '', false, null]);

  // a Synchronet file read that way keeps its codes hidden, as its note says, with Show codes
  const msg = textFile('|04Hi\x01P', 'menu.msg');
  await project.setBlankCanvas({ cols: 4, rows: 4 });
  closeToast();
  await project.openArtFile(msg, { layer: 'edit', art: await button(msg) });
  await settle(project);
  expect([project.codeKinds, workspace.codesShown]).toEqual(['ctrlA pipeColors at', false]);
  expect([toastMessage.value, toastAction.value.label]).toEqual([t('document.codes.has', { count: 1 }, 1), SHOW]);

  // one with no code to show has no such note, so its color chips are shown as any other file's
  const colors = textFile('|04Hi\x01r!', 'colors.msg');
  closeToast();
  await project.openArtFile(colors, { layer: 'edit', art: await button(colors) });
  await settle(project);
  expect([project.codeKinds, workspace.codesShown, toastMessage.value]).toEqual(['ctrlA pipeColors at', true, null]);
});
