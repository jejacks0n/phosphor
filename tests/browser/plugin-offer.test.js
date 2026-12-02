// findOffer: which plugin would open a file Phosphor can't read, with the store's records and the Marketplace's list
// (the fixture list, tests/fixtures/plugin-list.json, served at /plugins.json). Real IndexedDB, a database of this
// file's own, and a hang mark of its own.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import listText from '../fixtures/plugin-list.json?raw';
import synchronetManifest from '../../plugins/synchronet/phosphor-plugin.json?raw';
import synchronetScript from '../../plugins/synchronet/synchronet.js?raw';
import { HANG_KEY } from '@/plugins/hangMark';
import { readManifest } from '@/plugins/manifest';
import { sha256 } from '@/plugins/script';
import { putPlugin } from '@/plugins/storage';
import { findOffer } from '@/plugins/offer';
import { busyMessage } from '@/composables/useBusy';
import { usePluginStore } from '@/store/PluginStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';

const newStore = () => {
  setActivePinia(createPinia());
  useWorkspaceStore();
  return usePluginStore();
};
let fetched;
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'plugin-offer')();
  ownHangMark('plugin-offer');
  localStorage.removeItem(HANG_KEY);
  fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (url === '/plugins.json' ? new Response(listText) : new Response('Not found', { status: 404 })));
});
afterEach(() => {
  localStorage.removeItem(HANG_KEY);
  vi.restoreAllMocks();
});

test('with plugins off for the visit, or none kept, there is no offer and the Marketplace is not asked', async () => {
  const plugins = newStore();
  const loadMarket = vi.spyOn(plugins, 'loadMarket');
  plugins.off = true;
  expect(await findOffer('boat.msg', plugins)).toEqual({ kind: 'none', why: null });
  plugins.off = false;
  plugins.unavailable = true;
  expect(await findOffer('boat.msg', plugins)).toEqual({ kind: 'none', why: null });
  expect(loadMarket).not.toHaveBeenCalled();
  expect(fetched).not.toHaveBeenCalled();
});

test('a .msg with nothing installed is offered the Marketplace\'s Synchronet, the list loaded once', async () => {
  const plugins = newStore();
  await plugins.load();
  const offer = await findOffer('boat.msg', plugins);
  expect(offer.kind).toBe('install');
  expect(offer.entries.map(({ manifest }) => manifest.id)).toEqual(['phosphor.synchronet']);
  expect(plugins.market.status).toBe('ready');
  expect((await findOffer('BOAT.ASC', plugins)).entries.map(({ manifest }) => manifest.id)).toEqual(['phosphor.synchronet']);
  expect(fetched).toHaveBeenCalledTimes(1);
});

test('a list that can\'t be fetched is no offer, saying it was unreachable; a failed list is asked for again', async () => {
  const list = fetched.getMockImplementation();
  fetched.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
  const plugins = newStore();
  await plugins.load();
  expect(await findOffer('boat.msg', plugins)).toEqual({ kind: 'none', why: 'unreachable' });
  expect(plugins.market.status).toBe('failed');

  fetched.mockImplementation(list);
  expect((await findOffer('boat.msg', plugins)).entries.map(({ manifest }) => manifest.id)).toEqual(['phosphor.synchronet']);
  expect(fetched).toHaveBeenCalledTimes(2);
});

test('a list already loading is waited for, under the busy note', async () => {
  let answer;
  const list = fetched.getMockImplementation();
  fetched.mockImplementation((url) => new Promise((resolve) => { answer = () => resolve(list(url)); }));
  const plugins = newStore();
  await plugins.load();
  const loading = plugins.loadMarket(); // the Plugins dialog's, say
  const offering = findOffer('boat.msg', plugins);
  await vi.waitFor(() => expect(busyMessage.value).toBe('Opening boat.msg…'));
  expect(plugins.market.status).toBe('loading');
  answer();
  const offer = await offering;
  await loading;
  expect(offer.kind).toBe('install');
  expect(offer.entries.map(({ manifest }) => manifest.id)).toEqual(['phosphor.synchronet']);
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(busyMessage.value).toBe(null);
});

test('a plugin turned off for hanging this visit is named as hungOff, offered nothing, and forgotten once turned back on', async () => {
  const manifest = readManifest(synchronetManifest);
  await putPlugin({ id: manifest.id, manifest, enabled: true, source: 'file', installedAt: 1, script: synchronetScript, scriptHash: await sha256(synchronetScript) });
  localStorage.setItem(HANG_KEY, JSON.stringify({ pluginId: manifest.id, page: 'a page long gone' }));
  const plugins = newStore();
  expect(plugins.hungOff).toBe(null);
  await plugins.load();
  expect(plugins.hungOff).toBe('phosphor.synchronet');
  const offer = await findOffer('boat.msg', plugins);
  expect(offer).toMatchObject({ kind: 'none', why: 'hung', record: { id: 'phosphor.synchronet', enabled: false } });

  // turned back on by the person, it's no longer the hung one
  await plugins.setEnabled('phosphor.synchronet', true);
  expect(plugins.pluginState('phosphor.synchronet')).toBe('on');
  expect(plugins.hungOff).toBe(null);
  plugins.dropScript('phosphor.synchronet');
});
