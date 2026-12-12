// The Settings dialog (SettingsDialog): its tabs, and General's preferences, each written where the app keeps it.
import { test, expect, afterEach, onTestFinished, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, PATIENT } from '../support/app.js';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { toastTime } from '@/composables/useToast';
import { usePluginStore } from '@/store/PluginStore';
import { commandById } from '@/lib/commands';
import { keysOf, resetKeys, setKeys } from '@/lib/keyChanges';
import { addBitmapFont, addFont, loadFonts, removeFont, storedBitmapFont, storeFontPart } from '@/lib/userFonts';
import { toBase64url } from '@/social/base64url';
import { exportSettings, storesNow } from '@/store/preferences';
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
  return { workspace, pinia };
}
const button = (words) => [...document.querySelectorAll('dialog button')].find((b) => b.textContent.trim() === words);

test('General: the toast time and the touch screen\'s button over the art', async () => {
  const { workspace } = await mount('general');
  expect(document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim()).toBe('General');
  expect([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim())).toEqual(['General', 'Plugins', 'Keyboard']);
  button('Until clicked').click();
  expect(toastTime.value).toBe(0);
  button('5 s').click();
  expect(toastTime.value).toBe(5);

  const touch = [...document.querySelectorAll('dialog label')].find((l) => l.textContent.includes('Show the Commands button over the art')).querySelector('input');
  onTestFinished(() => localStorage.removeItem('phosphor.touchButton'));
  expect(touch.checked).toBe(true);
  touch.click();
  expect(workspace.touchButton).toBe(false);
  await nextTick();
  expect(localStorage.getItem('phosphor.touchButton')).toBe('false');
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
  // The desktop menu's quiet after listening, on the test's clock: on the page's, a loaded run's timer came later than a
  // poll waits.
  vi.useFakeTimers();
  onTestFinished(() => vi.useRealTimers());
  press({ key: 'E', code: 'KeyE', shiftKey: true, ...MOD });
  await nextTick();
  expect(workspace.exportModal).toBe(false);
  expect(chips(rowOf(words))).toEqual([keyLabel('Mod+E'), keyLabel('Shift+Mod+KeyE')]);
  expect(keysOf(exported).map((key) => keyLabel(key))).toEqual([keyLabel('Mod+E'), keyLabel('Shift+Mod+KeyE')]);
  expect(workspace.listeningForKey).toBe(true); // a moment more, for the menu's own copy of the key
  vi.advanceTimersByTime(250);
  expect(workspace.listeningForKey).toBe(false);
  vi.useRealTimers();
  expect(rowOf(words).querySelector('button.reset')).toBeTruthy();
});

test('Keyboard: listening stops on a click anywhere but its chip, and takes a key the desktop menu took first', async () => {
  const { workspace } = await mount('keys');
  const words = commandById('file.export').title();
  const add = () => [...rowOf(words).querySelectorAll('button')].find((b) => b.textContent.includes('Add')).click();
  add();
  await nextTick();
  vi.useFakeTimers(); // the menu's quiet on the test's clock, as above
  onTestFinished(() => vi.useRealTimers());
  document.querySelector('dialog input[type="search"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await nextTick();
  expect(document.querySelector('.chip.listening')).toBe(null);
  vi.advanceTimersByTime(250);
  expect(workspace.listeningForKey).toBe(false);
  vi.useRealTimers();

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

// Import/export: a file read in replaces the settings it names that are good now, and lists the rest.
test('Import/export: an import applies what\'s good, keeps a plugin\'s theme for later, lists the rest, and its keys replace yours', async () => {
  const { workspace } = await mount('general');
  const platform = isMac ? 'mac' : 'other';
  setKeys(commandById('file.open'), ['Alt+Mod+KeyO']); // changed before: the file doesn't name it, so it goes back
  const file = new File([JSON.stringify({
    phosphor: 'settings', format: 1,
    settings: { wandTolerance: 140, madeUp: 1, theme: 'plugin:nope/dark', toastTime: 5, wandContiguous: false, displayFontSetups: { vga: { blocks: ['ab'] } } },
    keys: { [platform]: { 'file.export': ['Mod+E', 'Shift+Mod+KeyE'], 'nope.gone': ['Mod+KeyJ'], 'file.save': ['KeyS'], 'tool.plugin:later/brush': ['Alt+KeyJ'],
      'colors.openFg': ['Alt+KeyF', 'Alt+KeyB'] } },
  })], 'phosphor-settings.json', { type: 'application/json' });
  const input = document.querySelector('dialog input[type="file"]');
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await expect.poll(() => document.querySelector('.import-result'), PATIENT).toBeTruthy();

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
  expect(listed).toEqual(expect.arrayContaining(['bad wandTolerance', 'bad displayFontSetups', 'unknown madeUp', 'waits theme', 'keyGone nope.gone', 'keyRefused file.save', 'tookKey colors.openBg']));
  workspace.theme = 'dark';
});

// A file's keys taken from the commands it doesn't name, as Swap takes them: only where they'd clash, every key it
// names counted, and a bad key's value shown as text.
async function importKeys(keys) {
  await mount('general');
  const file = new File([JSON.stringify({ phosphor: 'settings', format: 1, settings: {}, keys: { [isMac ? 'mac' : 'other']: keys } })], 'phosphor-settings.json');
  const input = document.querySelector('dialog input[type="file"]');
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await expect.poll(() => document.querySelector('.import-result'), PATIENT).toBeTruthy();
  return [...document.querySelectorAll('.import-result li')];
}

test('Import/export: a tool\'s key is taken only from a tool it would clash with, and a key named twice is taken once', async () => {
  const listed = await importKeys({ 'tool.brush': ['P'], 'tool.pencil': ['B'], 'colors.openBg': ['Alt+KeyF', 'Alt+KeyA'] });
  expect(keysOf({ id: 'tool.pen', keys: ['P'] })).toEqual(['P']); // not named, and sharing no view with the Brush: kept
  expect(keysOf(commandById('colors.openFg'))).toEqual([]); // both its keys are the file's Background color's
  expect(listed.filter((li) => li.dataset.reason === 'tookKey').map((li) => li.dataset.key)).toEqual(['colors.openFg', 'colors.openFg']);
});

test('Import/export: a bad key in the file is listed as the text it was', async () => {
  const listed = await importKeys({ 'file.export': ['Mod+E', 'a\nb', 42] });
  expect(listed.filter((li) => li.dataset.reason === 'keyBad')).toHaveLength(2);
  expect(keysOf(commandById('file.export'))).toEqual(['Mod+E']);
});

// Your fonts and plugins in the file: a font comes back as it was kept (its id, and a bitmap font's own setup), and a
// plugin is listed, never installed: one from the Marketplace is found there.
const fontFile = async (fixture, name) => new File([await (await fetch(`/tests/fixtures/fonts/${fixture}`)).arrayBuffer()], name);
async function importText(text) {
  const input = document.querySelector('dialog input[type="file"]');
  const files = new DataTransfer();
  files.items.add(new File([text], 'phosphor-settings.json'));
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await expect.poll(() => document.querySelector('.import-result'), PATIENT).toBeTruthy();
  return [...document.querySelectorAll('.import-result li')];
}

test('Import/export: your fonts go in the file and come back, a bitmap font with its own setup; one that can\'t be used is listed', async () => {
  const { workspace } = await mount('general');
  const outline = await addFont(await fontFile('tall.ttf', 'Tall Mono.ttf'));
  const bitmap = await addBitmapFont(new File([new Uint8Array(256 * 16).fill(5)], 'Mine.F16'));
  const LINES = { hide: [], styles: [{ id: 'l1', name: 'H', slots: Array(11).fill(219) }] };
  await storeFontPart(bitmap.id, 'lines', LINES);
  await storeFontPart(bitmap.id, 'width', 8);
  const text = await exportSettings(storesNow());
  await removeFont(outline.id);
  await removeFont(bitmap.id);
  onTestFinished(async () => { await removeFont(outline.id); await removeFont(bitmap.id); });

  const file = JSON.parse(text);
  const wobbly = toBase64url(new Uint8Array(await (await fontFile('proportional.ttf', 'x')).arrayBuffer()));
  file.fonts.push({ kind: 'outline', id: 'user-wobbly', name: 'Wobbly', data: wobbly }, { kind: 'bitmap', name: 'Short', data: 'AAAA' });
  const listed = await importText(JSON.stringify(file));

  const kept = await loadFonts();
  expect(kept.find((f) => f.id === outline.id)).toMatchObject({ name: 'Tall Mono', kind: 'outline' });
  expect(await storedBitmapFont(bitmap.id)).toMatchObject({ name: 'Mine', height: 16, lines: LINES, width: 8 });
  expect(kept.some((f) => f.id === 'user-wobbly')).toBe(false);
  expect(workspace.userFonts.map((f) => f.id)).toEqual(expect.arrayContaining([outline.id, bitmap.id]));
  expect(listed.filter((li) => li.dataset.reason === 'fontBad').map((li) => li.dataset.key)).toEqual(['Wobbly', 'Short']);
});

test('Import/export: your plugins are listed in the file, and an import lists those not here: the Marketplace\'s to find there', async () => {
  const { workspace, pinia } = await mount('general');
  const plugins = usePluginStore(pinia);
  plugins.plugins = [{ id: 'someone.glow', manifest: { id: 'someone.glow', name: 'Glow', themes: [] }, enabled: true, source: 'marketplace' }];
  expect(JSON.parse(await exportSettings(storesNow())).plugins).toEqual([{ id: 'someone.glow', name: 'Glow', source: 'marketplace' }]);
  plugins.plugins = [];

  const listed = await importText(JSON.stringify({
    phosphor: 'settings', format: 1,
    plugins: [{ id: 'someone.glow', name: 'Glow', source: 'marketplace' }, { id: 'me.mine', name: 'Mine', source: 'file' }, { id: 7 }],
  }));
  expect(listed.map((li) => `${li.dataset.reason} ${li.dataset.key}`)).toEqual(['pluginMarket someone.glow', 'pluginFile me.mine']);
  listed[0].querySelector('button').click();
  expect(workspace.settingsDialog).toBe('plugins');
  expect(plugins.dialogTab).toBe('market');
  expect(plugins.marketView.search).toBe('Glow');
  workspace.settingsDialog = 'general';   // back on General, the list is still there
  await nextTick();
  expect([...document.querySelectorAll('.import-result li')].map((li) => li.dataset.key)).toEqual(['someone.glow', 'me.mine']);
});
