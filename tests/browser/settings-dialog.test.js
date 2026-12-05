// The Settings dialog (SettingsDialog): its tabs, and General's preferences, each written where the app keeps it.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp } from '../support/app.js';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { toastTime } from '@/composables/useToast';
import { commandById } from '@/lib/commands';
import { keysOf, resetKeys, setKeys } from '@/lib/keyChanges';
import { keyLabel } from '@/lib/keymap';
import { isMac } from '@/lib/keyLabels';

let app = null;
afterEach(() => {
  app?.unmount();
  app = null;
  toastTime.value = 10;
  resetKeys();
  resetKeys(undefined, { mac: !isMac });
});

// With a drawing and the app's keys, so a key pressed while a row listens would run its command if it got through.
async function mount(tab) {
  const { project, workspace, pinia } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  workspace.settingsDialog = tab;
  app = createApp({
    setup() { useKeyboardShortcuts(project, workspace); },
    render: () => h(SettingsDialog, { onClose: () => { workspace.settingsDialog = false; } }),
  }).use(pinia).use(i18n);
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
  return { workspace };
}
const button = (words) => [...document.querySelectorAll('dialog button')].find((b) => b.textContent.trim() === words);

test('General: the toast time and Plugins…, which opens the Plugins dialog in Settings\' place', async () => {
  const { workspace } = await mount('general');
  expect(document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim()).toBe('General');
  button('Until clicked').click();
  expect(toastTime.value).toBe(0);
  button('5 s').click();
  expect(toastTime.value).toBe(5);
  button('Plugins…').click();
  expect(workspace.pluginsOpen).toBe(true);
  expect(workspace.settingsDialog).toBe(false);
});

// Keyboard: a row's chips, + Add, and the key pressed while one listens. Built for the platform the tests run on.
const rowOf = (words) => [...document.querySelectorAll('.key-row')].find((row) => row.querySelector('.words').textContent.trim() === words);
const chips = (row) => [...row.querySelectorAll('.chip .key')].map((key) => key.textContent.trim());
const press = (init) => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
const MOD = isMac ? { metaKey: true } : { ctrlKey: true };

test('Keyboard: + Add listens, and the key pressed is added to the command, which runs nothing', async () => {
  const { workspace } = await mount('keys');
  const exported = commandById('file.export'), words = exported.title();
  [...rowOf(words).querySelectorAll('button')].find((b) => b.textContent.includes('Add')).click();
  await nextTick();
  expect(workspace.listeningForKey).toBe(true);
  press({ key: 'E', code: 'KeyE', shiftKey: true, ...MOD });
  await nextTick();
  expect(workspace.exportModal).toBe(false);
  expect(chips(rowOf(words))).toEqual([keyLabel('Mod+E'), keyLabel('Shift+Mod+KeyE')]);
  expect(keysOf(exported).map((key) => keyLabel(key))).toEqual([keyLabel('Mod+E'), keyLabel('Shift+Mod+KeyE')]);
  await expect.poll(() => workspace.listeningForKey).toBe(false);
  expect(rowOf(words).querySelector('button.reset')).toBeTruthy();
});

test('Keyboard: listening stops on a click anywhere but its chip, and takes a key the desktop menu took first', async () => {
  const { workspace } = await mount('keys');
  const words = commandById('file.export').title();
  const add = () => [...rowOf(words).querySelectorAll('button')].find((b) => b.textContent.includes('Add')).click();
  add();
  await nextTick();
  document.querySelector('dialog input[type="search"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await nextTick();
  expect(document.querySelector('.chip.listening')).toBe(null);
  await expect.poll(() => workspace.listeningForKey).toBe(false);

  add();
  await nextTick();
  window.dispatchEvent(new CustomEvent('phosphor:menu-key', { detail: 'Shift+Mod+KeyE' }));
  await nextTick();
  expect(keysOf(commandById('file.export'))).toEqual(['Mod+E', 'Shift+Mod+KeyE']);
  expect(document.querySelector('.chip.listening')).toBe(null);
});

test('Keyboard: a key another command has asks to swap; a refused one says why; Escape changes nothing', async () => {
  await mount('keys');
  const brush = rowOf('Brush');
  brush.querySelector('.chip .key').click();
  await nextTick();
  press({ key: '∫', code: 'KeyB', altKey: true });
  await nextTick();
  const note = document.querySelector('.key-note');
  expect(note.textContent).toContain(commandById('colors.openBg').label());
  button('Swap').click();
  await nextTick();
  expect(chips(rowOf('Brush'))).toEqual([keyLabel('Alt+KeyB')]);
  expect(keysOf(commandById('colors.openBg'))).toEqual([]); // a bare B is refused it

  // Its Reset would give it Alt+B back, the Brush's now: asked, as a key pressed would be.
  rowOf(commandById('colors.openBg').label()).querySelector('button.reset').click();
  await nextTick();
  expect(document.querySelector('.key-note').textContent).toContain('Brush');
  expect(keysOf(commandById('colors.openBg'))).toEqual([]);
  button('Swap').click();
  await nextTick();
  expect(keysOf(commandById('colors.openBg'))).toEqual(['Alt+KeyB']);
  expect(chips(rowOf('Brush'))).toEqual([]);

  const undo = rowOf(commandById('general.undo').label());
  undo.querySelector('.chip .key').click();
  await nextTick();
  press({ key: 's', code: 'KeyS' });
  await nextTick();
  expect(document.querySelector('.key-note').textContent).toMatch(/Ctrl|⌘/);
  button('OK').click();
  expect(keysOf(commandById('general.undo'))).toEqual(['Mod+Z']);

  undo.querySelector('.chip .key').click();
  await nextTick();
  press({ key: 'Escape', code: 'Escape' });
  await nextTick();
  expect(document.querySelector('dialog[open]')).toBeTruthy(); // the dialog stays open
  expect(keysOf(commandById('general.undo'))).toEqual(['Mod+Z']);
  expect(document.querySelector('.chip.listening')).toBe(null);
});

// Back up: a file read in replaces the settings it names that are good now, and lists the rest.
test('Back up: an import applies what\'s good, keeps a plugin\'s theme for later, lists the rest, and its keys replace yours', async () => {
  const { workspace } = await mount('backup');
  const platform = isMac ? 'mac' : 'other';
  setKeys(commandById('file.open'), ['Alt+Mod+KeyO']); // changed before: the file doesn't name it, so it goes back
  const file = new File([JSON.stringify({
    phosphor: 'settings', format: 1,
    settings: { wandTolerance: 140, madeUp: 1, theme: 'plugin:nope/dark', toastTime: 5, wandContiguous: false },
    keys: { [platform]: { 'file.export': ['Mod+E', 'Shift+Mod+KeyE'], 'nope.gone': ['Mod+KeyJ'], 'file.save': ['KeyS'], 'tool.plugin:later/brush': ['Alt+KeyJ'],
      'colors.openFg': ['Alt+KeyF', 'Alt+KeyB'] } },
  })], 'phosphor-settings.json', { type: 'application/json' });
  const input = document.querySelector('dialog input[type="file"]');
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await expect.poll(() => document.querySelector('.import-result')).toBeTruthy();

  expect(toastTime.value).toBe(5);
  expect(workspace.theme).toBe('plugin:nope/dark');
  expect(workspace.wandContiguous).toBe(false);
  expect(workspace.wandTolerance).toBe(10);
  expect(keysOf(commandById('file.export'))).toEqual(['Mod+E', 'Shift+Mod+KeyE']);
  expect(keysOf(commandById('file.save'))).toEqual(['Mod+S']);
  expect(keysOf(commandById('file.open'))).toEqual(['Mod+O']);
  expect(keysOf({ id: 'tool.plugin:later/brush', keys: [] })).toEqual(['Alt+KeyJ']); // a plugin brush's, kept for when it's there
  expect(keysOf(commandById('colors.openBg'))).toEqual([]); // its Alt+B taken by the file's, as a swap would
  const listed = [...document.querySelectorAll('.import-result li')].map((li) => li.dataset.reason + ' ' + li.dataset.key);
  expect(listed).toEqual(expect.arrayContaining(['bad wandTolerance', 'unknown madeUp', 'waits theme', 'keyGone nope.gone', 'keyRefused file.save', 'tookKey colors.openBg']));
  workspace.theme = 'dark';
});

// A file's keys taken from the commands it doesn't name, as Swap takes them: only where they'd clash, every key it
// names counted, and a bad key's value shown as text.
async function importKeys(keys) {
  await mount('backup');
  const file = new File([JSON.stringify({ phosphor: 'settings', format: 1, settings: {}, keys: { [isMac ? 'mac' : 'other']: keys } })], 'phosphor-settings.json');
  const input = document.querySelector('dialog input[type="file"]');
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await expect.poll(() => document.querySelector('.import-result')).toBeTruthy();
  return [...document.querySelectorAll('.import-result li')];
}

test('Back up: a tool\'s key is taken only from a tool it would clash with, and a key named twice is taken once', async () => {
  const listed = await importKeys({ 'tool.brush': ['P'], 'tool.pencil': ['B'], 'colors.openBg': ['Alt+KeyF', 'Alt+KeyA'] });
  expect(keysOf({ id: 'tool.pen', keys: ['P'] })).toEqual(['P']); // not named, and sharing no view with the Brush: kept
  expect(keysOf(commandById('colors.openFg'))).toEqual([]); // both its keys are the file's Background color's
  expect(listed.filter((li) => li.dataset.reason === 'tookKey').map((li) => li.dataset.key)).toEqual(['colors.openFg', 'colors.openFg']);
});

test('Back up: a bad key in the file is listed as the text it was', async () => {
  const listed = await importKeys({ 'file.export': ['Mod+E', 'a\nb', 42] });
  expect(listed.filter((li) => li.dataset.reason === 'keyBad')).toHaveLength(2);
  expect(keysOf(commandById('file.export'))).toEqual(['Mod+E']);
});
