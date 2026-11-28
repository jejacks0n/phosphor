// The plugin store: installed plugins kept in IndexedDB, read from a manifest file, switched on and off and removed,
// and what happens to the theme in use when its plugin stops offering it. Real IndexedDB, a database of this file's own.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import midnight from '../../plugins/midnight/phosphor-plugin.json?raw';
import { MOST_MANIFEST_BYTES } from '@/plugins/manifest';
import { loadPlugins, putPlugin } from '@/plugins/storage';
import { usePluginStore } from '@/store/PluginStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { ownDatabase } from '../support/socialDatabase.js';

const MIDNIGHT = 'plugin:phosphor.midnight/midnight';

beforeEach(() => ownDatabase('phosphor-plugins', 'plugin-store')());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem('phosphor.theme');
});

const file = (text, name = 'phosphor-plugin.json') => new File([text], name, { type: 'application/json' });
const changed = (change) => {
  const raw = JSON.parse(midnight);
  change(raw);
  return JSON.stringify(raw);
};
const stores = () => {
  setActivePinia(createPinia());
  return { store: usePluginStore(), workspace: useWorkspaceStore() };
};
const installed = async (store, text = midnight) => store.install((await store.read(file(text))).manifest);

test('a manifest read from a file is installed on, listed, and still there after a load in a new store', async () => {
  const { store } = stores();
  const read = await store.read(file(midnight));
  expect(read.manifest.id).toBe('phosphor.midnight');
  expect(read.replaces).toBe(null);
  await store.install(read.manifest);
  expect(store.plugins).toHaveLength(1);
  expect(store.plugins[0]).toMatchObject({ id: 'phosphor.midnight', enabled: true, source: 'file' });

  const again = stores().store;
  await again.load();
  expect(again.plugins.map(({ id }) => id)).toEqual(['phosphor.midnight']);
  expect(again.themes).toEqual([{
    ref: MIDNIGHT, name: 'Midnight', base: 'dark',
    colors: JSON.parse(midnight).themes[0].colors, // every color it sets, as its file has them
    fonts: {},
  }]);
});

test('a file that is not a manifest is refused in words, and nothing is stored', async () => {
  const { store } = stores();
  await expect(store.read(file('{nope'))).rejects.toMatchObject({ userMessage: 'That file isn\'t a plugin\'s manifest.' });
  await expect(store.read(file(' '.repeat(MOST_MANIFEST_BYTES + 1))))
    .rejects.toMatchObject({ userMessage: 'That file is too big for a plugin.' });
  await expect(store.read(file(changed((m) => { m.themes[0].colors.accent = 'red'; }))))
    .rejects.toMatchObject({ userMessage: 'The theme “Midnight” sets “accent” to “red”, which isn\'t a hex color.' });
  // A field Phosphor doesn't know isn't left out, and a plugin for a higher level says so whatever else it has.
  await expect(store.read(file(changed((m) => { m.themes[0].fonts = { ui: 'serif' }; }))))
    .rejects.toMatchObject({ userMessage: 'The manifest has a field this Phosphor doesn\'t know: “themes[0].fonts”.' });
  await expect(store.read(file(changed((m) => { m.phosphor = 99; m.themes[0].fonts = { ui: 'serif' }; }))))
    .rejects.toMatchObject({ userMessage: 'This plugin was made for a newer Phosphor.' });
  expect(await loadPlugins()).toEqual([]);
});

test('off, its themes leave the list and the theme in use goes to its base; on again, they are back', async () => {
  const { store, workspace } = stores();
  await installed(store);
  workspace.theme = MIDNIGHT;
  await store.setEnabled('phosphor.midnight', false);
  expect(store.themes).toEqual([]);
  expect(workspace.theme).toBe('dark');
  await store.setEnabled('phosphor.midnight', true);
  expect(store.themes.map(({ ref }) => ref)).toEqual([MIDNIGHT]);
  expect(workspace.theme).toBe('dark');
});

test('removed, it is forgotten and the theme in use goes to its base', async () => {
  const { store, workspace } = stores();
  await installed(store, changed((m) => { m.themes[0].base = 'light'; }));
  workspace.theme = MIDNIGHT;
  await store.uninstall('phosphor.midnight');
  expect(store.plugins).toEqual([]);
  expect(workspace.theme).toBe('light');
  expect(await loadPlugins()).toEqual([]);
});

test('a newer version replaces it and keeps it off; without the theme in use, the app goes to its base', async () => {
  const { store, workspace } = stores();
  await installed(store);
  await store.setEnabled('phosphor.midnight', false);
  const read = await store.read(file(changed((m) => { m.version = '1.3.0'; })));
  expect(read.replaces.manifest.version).toBe('1.2.0');
  await store.install(read.manifest);
  expect(store.plugins).toHaveLength(1);
  expect(store.plugins[0]).toMatchObject({ enabled: false, manifest: { version: '1.3.0' } });

  await store.setEnabled('phosphor.midnight', true);
  workspace.theme = MIDNIGHT;
  await installed(store, changed((m) => { m.version = '1.4.0'; m.themes[0].id = 'dusk'; }));
  expect(workspace.theme).toBe('dark');
});

test('a stored record that is no longer a good manifest is skipped', async () => {
  const { store } = stores();
  const manifest = JSON.parse(midnight);
  await putPlugin({ id: 'phosphor.midnight', manifest, enabled: true, source: 'file', installedAt: 1 });
  await putPlugin({ id: 'jane.later', manifest: { ...manifest, id: 'jane.later', phosphor: 99 }, enabled: true, source: 'file', installedAt: 2 });
  await store.load();
  expect(store.plugins.map(({ id }) => id)).toEqual(['phosphor.midnight']);
});

// A theme installed before two slots were renamed and one dropped (white, black, border-dark) is kept in the browser
// with the old names, which the manifest's reader refuses now. Left at that, the plugin would go from the list without a
// word and the theme in use with it. A kept record's old names are read as the new ones.
test('a theme kept from before the slots were renamed stays installed, its colors under the new names', async () => {
  const { store, workspace } = stores();
  const manifest = JSON.parse(midnight), { colors } = manifest.themes[0];
  const old = { ...colors, white: colors['text-on-accent'], black: colors.tooltip, 'border-dark': '#161d38' };
  delete old['text-on-accent'];
  delete old.tooltip;
  await putPlugin({ id: 'phosphor.midnight', manifest: { ...manifest, themes: [{ ...manifest.themes[0], colors: old }] }, enabled: true, source: 'marketplace', installedAt: 1 });
  workspace.theme = MIDNIGHT;
  await store.load();
  expect(store.plugins.map(({ id }) => id)).toEqual(['phosphor.midnight']);
  expect(store.themes).toEqual([{ ref: MIDNIGHT, name: 'Midnight', base: 'dark', colors, fonts: {} }]);
  expect(workspace.theme).toBe(MIDNIGHT);
  // A new name set beside an old one wins, and a file's manifest gets no such reading: there the old names are refused.
  await putPlugin({ id: 'phosphor.midnight', manifest: { ...manifest, themes: [{ ...manifest.themes[0], colors: { white: '#111111', 'text-on-accent': '#222222' } }] }, enabled: true, source: 'file', installedAt: 2 });
  await store.load();
  expect(store.themes[0].colors).toEqual({ 'text-on-accent': '#222222' });
  await expect(store.read(file(changed((m) => { m.themes[0].colors.white = '#ffffff'; }))))
    .rejects.toMatchObject({ userMessage: 'The theme “Midnight” sets “white”, which isn\'t one of Phosphor\'s colors.' });
});

test('a browser that will not keep anything starts with no plugins and says so', async () => {
  const { store } = stores();
  vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('no', 'SecurityError'); });
  await store.load();
  expect(store.plugins).toEqual([]);
  expect(store.unavailable).toBe(true);
});

test('started with plugins off, no theme is on offer though the plugins are listed', async () => {
  const { store } = stores();
  await installed(store);
  store.off = true;
  expect(store.themes).toEqual([]);
  expect(store.plugins).toHaveLength(1);
});

test('a plugin with no homepage is still listed after a load in a new store', async () => {
  const { store } = stores();
  await installed(store, changed((m) => { delete m.homepage; delete m.description; delete m.license; }));
  const again = stores().store;
  await again.load();
  expect(again.plugins.map(({ id }) => id)).toEqual(['phosphor.midnight']);
});
