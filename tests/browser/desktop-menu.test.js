// The desktop build's menu bar from the page's side (useDesktopMenu), with a fake desktop bridge for the main process:
// its words and state sent as they change, its commands, files it's asked to open, Save and Save As through the
// system's box, and Check for Updates.
import { test, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { setLocale } from '@/i18n';
import { useFakeDesktop, resetDesktop } from '@/social/desktop';
import { MENU_LABELS, checkForUpdates, reloading, useDesktopMenu } from '@/composables/useDesktopMenu';
import { toastMessage } from '@/composables/useToast';
import { useRoomStore } from '@/store/RoomStore';
import { useSocialStore } from '@/store/SocialStore';
import { createTestApp, loadImage } from '../support/app.js';
import { commandById } from '@/lib/commands';
import { isMac } from '@/lib/keyLabels';
import { resetKeys, setKeys } from '@/lib/keyChanges';
import { remappableRows } from '@/lib/remap';

let project, workspace, pinia, desktop, scope, command, opened;
beforeEach(async () => {
  ({ project, workspace, pinia } = await createTestApp());
  desktop = {
    setMenu: vi.fn(async () => {}),
    onMenu: vi.fn((cb) => { command = cb; }),
    onOpenedFile: vi.fn((cb) => { opened = cb; }),
    saveProject: vi.fn(async ({ name }) => `/art/${name}`),
    releases: vi.fn(async () => ({ version: '1.0.0', releases: [] })),
  };
  useFakeDesktop(desktop);
  toastMessage.value = null;
  scope = effectScope();
  scope.run(() => useDesktopMenu());
});
afterEach(async () => {
  scope.stop();
  resetDesktop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await setLocale('en', { persist: false });
});
const lastMenu = () => desktop.setMenu.mock.lastCall;

test('the menu gets every label in the language showing, and what can be done, again as either changes', async () => {
  const [labels, state] = lastMenu();
  expect(Object.keys(labels)).toEqual(MENU_LABELS);
  expect(Object.values(labels).every((label) => typeof label === 'string' && label && !label.startsWith('menu.'))).toBe(true);
  expect([labels.file, labels.saveAs, labels.closeProject, labels.checkUpdates]).toEqual(['File', 'Save As…', 'Close Project', 'Check for Updates…']);
  expect(state).toEqual({ hasImage: false, canChange: true, inRoom: false, hosting: false });

  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  await nextTick();
  expect(lastMenu()[1].hasImage).toBe(true);
  useRoomStore(pinia).role = 'host';
  await nextTick();
  expect(lastMenu()[1]).toMatchObject({ inRoom: true, hosting: true });

  await setLocale('fr', { persist: false });
  await nextTick();
  expect(lastMenu()[0].file).toBe('Fichier');
});

test('the menu is sent its accelerators from the command table, as Electron writes them, none for Keyboard Shortcuts', () => {
  expect(lastMenu()[3]).toEqual({
    open: 'CmdOrCtrl+O', save: 'CmdOrCtrl+S', saveAs: 'Shift+CmdOrCtrl+S', export: 'CmdOrCtrl+E',
    undo: 'CmdOrCtrl+Z', redo: 'Shift+CmdOrCtrl+Z', commandList: 'CmdOrCtrl+K',
    settings: isMac ? 'CmdOrCtrl+,' : undefined, // Preferences…: Cmd+, on a Mac; elsewhere Ctrl+, steps the character set
  });
});

test('Preferences… opens Settings on General; no menu command runs while Settings listens for a key', () => {
  command('settings');
  expect(workspace.settingsDialog).toBe('general');
  workspace.listeningForKey = true;
  command('phosphorHelp');
  expect(workspace.sidePanelTab).not.toBe('help');
});

test('a menu key pressed while Settings listens is handed to it as the key, the command not run', () => {
  const heard = [];
  const hear = (e) => heard.push(e.detail);
  window.addEventListener('phosphor:menu-key', hear);
  onTestFinished(() => window.removeEventListener('phosphor:menu-key', hear));
  workspace.listeningForKey = true;
  command('export');
  command('new'); // Close Project: no key of its own
  expect(heard).toEqual(['Mod+E']);
  expect(workspace.exportModal).toBe(false);
});

test('Preferences\' key can change only where it has one (Cmd+, on a Mac; Ctrl+, is the character set\'s elsewhere)', async () => {
  expect(remappableRows(project, { mac: true }).some(({ id }) => id === 'panels.settings')).toBe(true);
  expect(remappableRows(project, { mac: false }).some(({ id }) => id === 'panels.settings')).toBe(false);
});

test('a changed key is sent as the menu\'s accelerator', async () => {
  onTestFinished(() => resetKeys('file.export'));
  setKeys(commandById('file.export'), ['Alt+Mod+KeyE']);
  await nextTick();
  expect(lastMenu()[3].export).toBe('CmdOrCtrl+Alt+E');
});

// The main process refuses accelerators that aren't all strings, and keeps no menu of the app's own then.
test('a menu command with no key (Export\'s taken away, Preferences off a Mac) sends no accelerator', async () => {
  onTestFinished(() => resetKeys('file.export'));
  setKeys(commandById('file.export'), []);
  await nextTick();
  const keys = lastMenu()[3];
  expect('export' in keys).toBe(false);
  expect(Object.values(keys).every((key) => typeof key === 'string')).toBe(true);
});

test('the menu says the drawing’s name, for the window’s title, and its project’s file, for which window has it open', async () => {
  expect(lastMenu()[2]).toEqual({ title: 'Phosphor', file: null });
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  await nextTick();
  expect(lastMenu()[2]).toEqual({ title: 'gradient', file: null });
  project.rename('night');
  await workspace.saveFile();
  await nextTick();
  expect(lastMenu()[2]).toEqual({ title: 'night', file: '/art/night.pho' });
  project.clearImage();
  await nextTick();
  expect(lastMenu()[2]).toEqual({ title: 'Phosphor', file: null });   // New: no file open
});

test('commands open what they name, and Undo from the menu is the drawing’s outside a text field', async () => {
  command('about');
  workspace.colorBox = 'fg';   // the ? key's where doesn't hold with the color box open; the menu's item opens Help anyway
  command('phosphorHelp');
  workspace.colorBox = null;
  const box = document.body.appendChild(document.createElement('dialog'));
  box.showModal();
  command('commandList');   // not over another dialog
  expect(workspace.commandListOpen).toBe(false);
  box.remove();
  command('commandList');
  expect(workspace.commandListOpen).toBe(true);
  command('export');   // nothing to export yet
  expect([workspace.showAboutModal, workspace.sidePanelTab, workspace.exportModal]).toEqual([true, 'help', false]);
  command('plugins');
  expect(workspace.settingsDialog).toBe('plugins');
  command('reportIssue');   // a pre-release's Help > Report an Issue…: the banner's issue report
  expect(workspace.issueReportOpen).toBe(true);
  const reload = vi.spyOn(reloading, 'withPluginsOff').mockImplementation(() => {});
  command('pluginsOff');
  expect(reload).toHaveBeenCalled();
  const requests = workspace.openRequest;
  command('open');
  expect(workspace.openRequest).toBe(requests + 1);

  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  command('export');
  command('versions');
  expect([workspace.exportModal, workspace.versionsOpen]).toEqual([true, true]);
  const undo = vi.spyOn(project, 'undo'), redo = vi.spyOn(project, 'redo');
  command('undo');
  command('redo');
  expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 1]);

  const field = document.body.appendChild(document.createElement('input'));
  field.focus();
  const typed = vi.spyOn(document, 'execCommand');
  command('undo');
  expect(typed).toHaveBeenCalledWith('undo');
  expect(undo).toHaveBeenCalledTimes(1);
  field.remove();
});

// The Room menu's items run the command table's room rows (rooms.*), as they ran before they moved there.
test('the Room menu starts, joins, copies the address of and leaves or ends a room, as before', async () => {
  const room = useRoomStore(pinia), social = useSocialStore(pinia);
  workspace.sidePanelTab = 'layers';
  social.desktopName = null;
  command('hostRoom');   // without a name: the page that asks for it first
  expect([workspace.sidePanelTab, social.page]).toEqual(['social', 'lobby']);
  social.desktopName = 'tin-owl';
  command('hostRoom');
  expect(social.page).toBe('start-room');
  command('joinRoom');
  expect(social.page).toBe('lobby');

  room.role = 'host';
  const copy = vi.spyOn(room, 'copyLink').mockResolvedValue(true);
  await command('copyAddress');
  expect(copy).toHaveBeenCalled();
  expect(toastMessage.value).toBe('Room address copied.');
  const ask = vi.spyOn(room, 'askToEnd').mockResolvedValue(true), end = vi.spyOn(room, 'endRoom').mockImplementation(() => {});
  await command('leaveRoom');   // a host's is End Room, asked first
  expect([ask.mock.calls.length, end.mock.calls.length]).toEqual([1, 1]);
  room.role = 'watch';
  const leave = vi.spyOn(room, 'leave').mockImplementation(() => {});
  await command('leaveRoom');
  expect([leave.mock.calls.length, ask.mock.calls.length]).toEqual([1, 1]);
  room.role = null;
});

test('Close Project asks first when there are unsaved changes (UnsavedDialog), and goes on once told to', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  project.cols = 9;
  command('new');
  expect(project.image).not.toBe(null);
  expect(workspace.unsavedAsk?.name).toBe(null);
  workspace.unsavedAsk.go(); // Close without saving
  expect(project.image).toBe(null);
});

test('Save asks where the first time, then writes over the same file; Save As always asks; a canceled box saves nothing', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  project.rename('night');
  // Awaited, not polled: on a loaded runner a save outlasts waitFor's second, and one still running blocks the next test's.
  await command('save');
  expect(project.filePath).toBe('/art/night.pho');
  const [first] = desktop.saveProject.mock.lastCall;
  expect(first).toMatchObject({ name: 'night.pho', path: null, as: false });
  expect(first.bytes).toBeInstanceOf(Uint8Array);
  expect([project.isDirty, project.savedToFile]).toEqual([false, true]);

  project.cols = 9;
  await workspace.saveFile();
  expect(desktop.saveProject.mock.lastCall[0]).toMatchObject({ path: '/art/night.pho', as: false });
  expect(project.isDirty).toBe(false);

  desktop.saveProject.mockImplementationOnce(async () => '/elsewhere/day.pho');
  await command('saveAs');
  expect(project.filePath).toBe('/elsewhere/day.pho');
  expect(desktop.saveProject.mock.lastCall[0]).toMatchObject({ path: '/art/night.pho', as: true });
  expect(project.filename).toBe('day');

  project.cols = 10;
  desktop.saveProject.mockImplementationOnce(async () => null);
  await workspace.saveFile({ as: true });
  expect([project.filePath, project.isDirty]).toEqual(['/elsewhere/day.pho', true]);
});

test('a second Save while the box is open opens no second box', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  let answer;
  desktop.saveProject.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  const first = workspace.saveFile();
  await vi.waitFor(() => expect(answer).toBeTypeOf('function'), { timeout: 10000 }); // the file is built first, slow on a loaded runner
  await workspace.saveFile({ as: true });
  expect(desktop.saveProject).toHaveBeenCalledTimes(1);
  answer('/art/once.pho');
  await first;
  expect(project.filePath).toBe('/art/once.pho');
  await workspace.saveFile();
  expect(desktop.saveProject).toHaveBeenCalledTimes(2);
});

test('changes made while the save box is open are still unsaved after it', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  desktop.saveProject.mockImplementationOnce(async ({ name }) => {
    project.cols = 12;   // a room's change, heard meanwhile
    return `/art/${name}`;
  });
  await workspace.saveFile();
  expect(project.filePath).toMatch(/\.pho$/);
  expect(project.isDirty).toBe(true);
});

test('a save that fails says so and keeps the work unsaved', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  desktop.saveProject.mockImplementationOnce(async () => { throw new Error('disk full'); });
  await workspace.saveFile();
  expect(toastMessage.value).toBe('Could not save the file.');
  expect([project.filePath, project.savedToFile]).toEqual([null, false]);
});

test('a project opened from its file saves back there; any other document has no file to save over', async () => {
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 8, rows: 8 });
  await workspace.saveFile();
  const { bytes } = desktop.saveProject.mock.lastCall[0];

  await project.loadProject(Object.assign(new File([bytes], 'kept.pho'), { desktopPath: '/art/kept.pho' }));
  expect([project.filePath, project.filename]).toEqual(['/art/kept.pho', 'kept']);
  await loadImage(project, '/tests/fixtures/images/gradient.png');
  expect(project.filePath).toBe(null);
  await project.loadProject(new File([bytes], 'dropped.pho'));   // dropped: no path known
  expect(project.filePath).toBe(null);
});

test('files the app is asked to open go to the workspace as chosen files, typed and with their path; a missing one is named', () => {
  opened({ path: '/art/sky.png', name: 'sky.png', bytes: new Uint8Array([1, 2]) });
  const file = workspace.fileRequest;
  expect(file).toBeInstanceOf(File);
  expect([file.name, file.type, file.size, file.desktopPath]).toEqual(['sky.png', 'image/png', 2, '/art/sky.png']);

  workspace.fileRequest = null;
  opened({ name: 'gone.ans', missing: true });
  expect(workspace.fileRequest).toBe(null);
  expect(toastMessage.value).toBe("gone.ans isn't there anymore.");
});

test('Check for Updates offers a newer release’s page, says when this is the newest, and when GitHub can’t be reached', async () => {
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  const confirm = vi.fn(() => true);
  vi.stubGlobal('confirm', confirm);
  desktop.releases.mockResolvedValueOnce({ version: '1.0.0', releases: [{ tag: 'v1.1.0', prerelease: false, url: 'https://github.com/jejacks0n/phosphor/releases/tag/v1.1.0' }] });
  await checkForUpdates();
  expect(confirm).toHaveBeenCalledWith('Phosphor 1.1.0 is out (you have 1.0.0). Open its download page?');
  expect(open).toHaveBeenCalledWith('https://github.com/jejacks0n/phosphor/releases/tag/v1.1.0', '_blank');

  await checkForUpdates();
  expect(toastMessage.value).toBe('Phosphor 1.0.0 is the newest version.');

  vi.spyOn(console, 'warn').mockImplementation(() => {});
  desktop.releases.mockRejectedValueOnce(new Error('offline'));
  command('checkUpdates');
  await vi.waitFor(() => expect(toastMessage.value).toBe("Couldn't check for updates. Check your connection and try again."));
});

// The desktop app's page has no leave to read the clipboard: the app reads it at the menu's click and hands it over.
test('File > New from Clipboard opens what the app read at the click, without the page reading the clipboard itself', async () => {
  const read = vi.spyOn(navigator.clipboard, 'read');
  command('newFromClipboard', { html: null, text: 'Hello\nWorld!!', png: null });
  // The text is made into a drawing and drawn, which a busy runner takes past waitFor's own second for.
  await vi.waitFor(() => expect(project.image).toBeTruthy(), { timeout: 10000 });
  await vi.waitFor(() => expect([project.cols, project.rows]).toEqual([7, 4]), { timeout: 10000 });
  expect(read).not.toHaveBeenCalled();
  expect(workspace.editorTab).toBe('output');
  expect(toastMessage.value).toBeNull();

  command('newFromClipboard', { html: null, text: null, png: null }); // nothing copied
  await vi.waitFor(() => expect(toastMessage.value).toBe('The clipboard has nothing to open. Copy a selection or shapes in Phosphor, a block in Moebius, text or a picture first.'), { timeout: 10000 });
  expect([project.cols, project.rows]).toEqual([7, 4]);
  expect(read).not.toHaveBeenCalled();
});

test('the command list\'s New from clipboard, which can\'t read the clipboard in the desktop app, points at the File menu', async () => {
  vi.spyOn(navigator.clipboard, 'read').mockRejectedValue(new DOMException('no', 'NotAllowedError'));
  const { runCommand, commandContext } = await import('@/lib/commands.js');
  runCommand('file.newFromClipboard', commandContext(project, workspace));
  await vi.waitFor(() => expect(toastMessage.value).toBe('Choose New from Clipboard in the File menu to open what another window or app copied, or copy something in this window first.'));
  expect(project.image).toBeFalsy();
});

