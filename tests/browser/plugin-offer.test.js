// findOffer: which plugin would open a file Phosphor can't read, with the store's records and the Marketplace's list
// (the fixture list, tests/fixtures/plugin-list.json, served at /plugins.json); and the question it leads to when such a
// file is chosen (PluginOffer, in EditWorkspace). Real IndexedDB, a database of this file's own, and a hang mark of its
// own.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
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
import { useProjectStore } from '@/store/ProjectStore';
import { useDrawingStore } from '@/store/DrawingStore';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { serveMarket, listWith, listed } from '../support/servedMarket.js';
import { createTestApp, settle } from '../support/app.js';
import EditWorkspace from '@/components/EditWorkspace.vue';
import { i18n, t } from '@/i18n';
import { closeToast, toastMessage } from '@/composables/useToast';

const newStore = () => {
  setActivePinia(createPinia());
  useWorkspaceStore();
  return usePluginStore();
};
let fetched, served, pinia = null, mounted = null, host = null;
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'plugin-offer')();
  ownHangMark('plugin-offer');
  localStorage.removeItem(HANG_KEY);
  ({ served, fetched } = serveMarket());
});
afterEach(() => {
  mounted?.unmount();
  host?.remove();
  mounted = host = null;
  if (pinia) {
    usePluginStore(pinia).dropScript('phosphor.synchronet'); // the registry outlives the Pinia
    useProjectStore(pinia)._sharing = null;
  }
  pinia = null;
  closeToast();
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

test('a hung plugin removed and installed again, then turned off by the person, is offered Turn on, not the hung line', async () => {
  const manifest = readManifest(synchronetManifest);
  const record = { id: manifest.id, manifest, enabled: true, source: 'file', installedAt: 1, script: synchronetScript, scriptHash: await sha256(synchronetScript) };
  await putPlugin(record);
  localStorage.setItem(HANG_KEY, JSON.stringify({ pluginId: manifest.id, page: 'a page long gone' }));
  const plugins = newStore();
  await plugins.load();
  expect(plugins.hungOff).toBe(manifest.id);
  await plugins.uninstall(manifest.id);
  expect(plugins.hungOff).toBe(null);
  await plugins.changing(manifest.id, { ...record, enabled: false });
  expect(await findOffer('boat.msg', plugins)).toMatchObject({ kind: 'enable', record: { id: manifest.id } });
});

// The question: EditWorkspace on the start screen (or over a drawing), a file chosen through its open box.
const A = '\x01';
const cp = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const menu = () => new File([cp(`${A}hHello${A}n\r\n`)], 'menu.msg');
const mail = () => new File([Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0])], 'mail.msg');
const PATIENT = { interval: 10, timeout: 10_000 };
const synchronet = readManifest(synchronetManifest);

// before: what's put in the database (or the hang mark) once the app's made, before its plugins load.
async function workspace({ before = async () => {} } = {}) {
  const app = await createTestApp();
  ({ pinia } = app);
  await before(app);
  const plugins = usePluginStore(pinia);
  await plugins.load(); // as App.vue's first load
  host = document.body.appendChild(document.createElement('div'));
  mounted = createApp(EditWorkspace).use(pinia).use(i18n);
  mounted.mount(host);
  return { ...app, plugins };
}
const choose = (file) => {
  const input = host.querySelector('input[type=file]');
  const data = new DataTransfer();
  data.items.add(file);
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
};
const plugins = () => usePluginStore(pinia);
const question = () => document.querySelector('dialog.modal-dialog');
const asked = () => vi.waitFor(() => expect(question()).toBeTruthy(), PATIENT);
const said = (words) => vi.waitFor(() => expect(toastMessage.value).toBe(words), PATIENT);
const press = (title) => [...document.querySelectorAll('button.choice')].find((b) => b.querySelector('b').textContent.trim() === title).click();
const installed = async (record = {}) => putPlugin({ id: synchronet.id, manifest: synchronet, enabled: true, source: 'file', installedAt: 1, script: synchronetScript, scriptHash: await sha256(synchronetScript), ...record });
const cantOpen = (name, ...more) => [t('actions.cantOpen', { name }), ...more].join(' ');

test('a .msg with nothing installed asks to install Synchronet, in the Plugins dialog\'s words; Install and open installs it and opens the file', async () => {
  const { workspace: work, plugins } = await workspace();
  choose(menu());
  await asked();
  expect(work.pluginOffer.offer.kind).toBe('install');
  expect(question().querySelector('h2, [id=modal-dialog-title]').textContent).toBe(t('plugins.offer.install', { name: 'Synchronet', file: 'menu.msg' }));
  expect(question().textContent).toContain(t('plugins.official'));
  const go = [...document.querySelectorAll('button.choice')];
  expect(go.map((b) => b.querySelector('b').textContent.trim())).toEqual([t('plugins.offer.installGo')]);
  expect(go[0].textContent).toContain(synchronet.description.en); // what it is, in its own words
  expect(go[0].textContent).toContain(t('plugins.install.addsOnlyScript'));
  expect(go[0].textContent).toContain(t('plugins.install.warning'));
  expect(question().querySelector('button.cancel').textContent.trim()).toBe(t('plugins.offer.notNow'));
  expect(question().textContent).not.toContain(t('plugins.offer.notOfficial'));
  expect(plugins.pluginState(synchronet.id)).toBe('absent'); // nothing fetched or run before the answer

  press(t('plugins.offer.installGo'));
  await vi.waitFor(() => expect(work.artDrop?.file.name).toBe('menu.msg'), PATIENT); // asked how to open it, as with the plugin there
  expect(plugins.pluginState(synchronet.id)).toBe('on');
  expect(work.artDrop.art.cells.map((cell) => cell.char).join('')).toContain('Hello');
  expect(work.pluginOffer).toBe(null);
});

test.each([
  ['Not now', () => question().querySelector('button.cancel').click()],
  ['Escape', () => question().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
])('%s leaves nothing installed and nothing open', async (_, answer) => {
  const { workspace: work, project, plugins } = await workspace();
  choose(menu());
  await asked();
  answer();
  await vi.waitFor(() => expect(question()).toBe(null));
  await settle(project);
  expect([work.pluginOffer, work.artDrop, project.image, plugins.pluginState(synchronet.id)]).toEqual([null, null, null, 'absent']);
});

test('Synchronet installed and off: Turn on and open turns it on and opens the file', async () => {
  const { workspace: work, plugins } = await workspace({ before: () => installed({ enabled: false }) });
  choose(menu());
  await asked();
  expect(question().textContent).toContain(t('plugins.offer.enable', { file: 'menu.msg', name: 'Synchronet' }));
  press(t('plugins.offer.enableGo'));
  await vi.waitFor(() => expect(work.artDrop?.file.name).toBe('menu.msg'), PATIENT);
  expect(plugins.pluginState(synchronet.id)).toBe('on');
});

test('a plugin that can\'t be turned on says why, and isn\'t asked about again', async () => {
  const broken = 'export default {'; // a script that won't import
  const { workspace: work, plugins } = await workspace({ before: async () => installed({ enabled: false, script: broken, scriptHash: await sha256(broken) }) });
  choose(menu());
  await asked();
  press(t('plugins.offer.enableGo'));
  await vi.waitFor(() => expect(plugins.problems[synchronet.id]).toBeTruthy(), PATIENT);
  await said(plugins.problems[synchronet.id]);
  await settle(useProjectStore(pinia)); // a file handed back would be asked about by now
  expect([question(), work.pluginOffer, work.artDrop, plugins.pluginState(synchronet.id)]).toEqual([null, null, null, 'off']);
});

test('an older copy from the Marketplace, off: Update and open updates it, turns it on and opens the file', async () => {
  const { opens, ...older } = JSON.parse(synchronetManifest);
  expect(opens).toEqual(['msg', 'asc']);
  const listing = { repo: 'jejacks0n/phosphor', path: 'plugins/synchronet', commit: '0123456789abcdef0123456789abcdef01234567', official: true };
  const { workspace: work, plugins } = await workspace({
    before: () => installed({ manifest: readManifest(JSON.stringify({ ...older, version: '0.9.0' })), enabled: false, source: 'marketplace', listing }),
  });
  choose(menu());
  await asked();
  expect(question().textContent).toContain(t('plugins.offer.update', { name: 'Synchronet', file: 'menu.msg' }));
  press(t('plugins.offer.updateGo'));
  await vi.waitFor(() => expect(work.artDrop?.file.name).toBe('menu.msg'), PATIENT);
  expect(plugins.pluginState(synchronet.id)).toBe('on');
  expect(plugins.plugins.find(({ id }) => id === synchronet.id).manifest.version).toBe('1.0.0');
});

test('a plugin turned off for hanging is not offered: cannot open, saying why', async () => {
  const { workspace: work } = await workspace({
    before: async () => {
      await installed();
      localStorage.setItem(HANG_KEY, JSON.stringify({ pluginId: synchronet.id, page: 'a page long gone' }));
    },
  });
  choose(menu());
  await said(cantOpen('menu.msg', t('plugins.offer.hung', { name: 'Synchronet' })));
  expect([question(), work.pluginOffer]).toEqual([null, null]);
});

test('a plugin only a third party lists says it isn\'t one of Phosphor\'s own', async () => {
  served['/plugins.json'] = listWith((entries) => [
    ...entries.filter(({ manifest }) => manifest.id !== synchronet.id),
    listed({ repo: 'kim/ctrl-a', id: 'kim.ctrla', name: 'Ctrl-A', script: 'ctrla.js', phosphor: 3, opens: ['msg'] }),
  ]);
  await workspace();
  choose(menu());
  await asked();
  expect(question().textContent).toContain(t('plugins.offer.install', { name: 'Ctrl-A', file: 'menu.msg' }));
  expect(question().textContent).toContain(t('plugins.offer.notOfficial'));
  expect(question().textContent).toContain('kim/ctrl-a');
});

test('with the Marketplace unreachable, cannot open says it couldn\'t look (Review Focus 1)', async () => {
  fetched.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
  await workspace();
  choose(menu());
  await said(cantOpen('menu.msg', t('plugins.offer.unreachable')));
  expect(question()).toBe(null);
});

test('a second file while the question is up closes it and is handled itself (Review Focus 2)', async () => {
  const { workspace: work } = await workspace();
  choose(menu());
  await asked();
  work.fileRequest = new File([new Uint8Array(8)], 'theme.sue');
  await said(cantOpen('theme.sue'));
  expect([question(), work.pluginOffer]).toEqual([null, null]);
});

test('a file that opens while the first is still being looked up: the first is never asked about (Review Focus 2)', async () => {
  let answer;
  const list = fetched.getMockImplementation();
  fetched.mockImplementation((url) => (url === '/plugins.json' ? new Promise((resolve) => { answer = () => resolve(list(url)); }) : list(url)));
  const { workspace: work, project } = await workspace();
  choose(menu());
  await vi.waitFor(() => expect(answer).toBeTypeOf('function'), PATIENT); // the list asked for, not yet had
  const canvas = new OffscreenCanvas(16, 16);
  canvas.getContext('2d').fillRect(0, 0, 8, 8);
  work.fileRequest = new File([await canvas.convertToBlob()], 'square.png', { type: 'image/png' });
  await vi.waitFor(() => expect(project.image).toBeTruthy(), PATIENT);
  answer();
  await vi.waitFor(() => expect(plugins().market.status).toBe('ready'), PATIENT);
  await settle(project);
  expect([work.pluginOffer, question()]).toEqual([null, null]);
});

test('a file that comes in while the install runs is the one handled: the first isn\'t opened over it', async () => {
  let release;
  const files = fetched.getMockImplementation();
  fetched.mockImplementation((url) => (url.endsWith('/synchronet.js') ? new Promise((resolve) => { release = () => resolve(files(url)); }) : files(url)));
  const { workspace: work, plugins, project } = await workspace();
  choose(menu());
  await asked();
  press(t('plugins.offer.installGo'));
  await vi.waitFor(() => expect(release).toBeTypeOf('function'), PATIENT); // the script asked for, not yet had
  work.fileRequest = new File([new Uint8Array(8)], 'theme.sue');
  await said(cantOpen('theme.sue'));
  release();
  await vi.waitFor(() => expect(plugins.pluginState(synchronet.id)).toBe('on'), PATIENT);
  await settle(project); // menu.msg, handed back, would be read and asked about by now
  expect([work.artDrop, question(), toastMessage.value]).toEqual([null, null, cantOpen('theme.sue')]);
});

test('several plugins open it: the question names them, a choice each saying where it\'s from, and that they aren\'t Phosphor\'s own', async () => {
  const third = (repo, id, name) => listed({ repo, id, name, description: `${name} reads Ctrl-A.`, script: 'reader.js', phosphor: 3, opens: ['msg'] });
  served['/plugins.json'] = listWith((entries) => [
    ...entries.filter(({ manifest }) => manifest.id !== synchronet.id),
    third('sam/msg-reader', 'sam.msgreader', 'Msg reader'),
    third('kim/ctrl-a', 'kim.ctrla', 'Ctrl-A'),
  ]);
  const { workspace: work } = await workspace();
  choose(menu());
  await asked();
  expect(work.pluginOffer.offer.entries.map(({ manifest }) => manifest.id)).toEqual(['kim.ctrla', 'sam.msgreader']);
  expect(question().textContent).toContain(t('plugins.offer.install', { name: 'Ctrl-A or Msg reader', file: 'menu.msg' }));
  expect(question().textContent).toContain(t('plugins.offer.notOfficial'));
  const go = [...document.querySelectorAll('button.choice')];
  expect(go.map((b) => b.querySelector('b').textContent.trim())).toEqual(['Ctrl-A', 'Msg reader']);
  for (const [button, repo, name] of [[go[0], 'kim/ctrl-a', 'Ctrl-A'], [go[1], 'sam/msg-reader', 'Msg reader']]) {
    expect(button.textContent).toContain(`${name} reads Ctrl-A.`);
    expect(button.textContent).toContain(t('plugins.market.from', { author: 'Sam Ortiz', source: repo }));
    expect(button.textContent).toContain(t('plugins.install.warning'));
  }
});

test('a mail program\'s .msg installs the plugin, then says its refusal once (Review Focus 3)', async () => {
  const { workspace: work, plugins, project } = await workspace();
  const toasts = [];
  const stop = (await import('vue')).watch(toastMessage, (words) => words && toasts.push(words));
  choose(mail());
  await asked();
  press(t('plugins.offer.installGo'));
  await said('mail.msg is a mail message, not a Synchronet file.');
  await settle(project); // a second read of it would be said by now
  stop();
  expect(toasts).toEqual(['mail.msg is a mail message, not a Synchronet file.']);
  expect(plugins.pluginState(synchronet.id)).toBe('on');
  expect([work.artDrop, question()]).toEqual([null, null]);
});

test('with a drawing open, Install and open asks Add or Open (Review Focus 4)', async () => {
  const { workspace: work, project } = await workspace({ before: ({ project }) => project.setBlankCanvas({ withLayer: true }) });
  choose(menu());
  await asked();
  press(t('plugins.offer.installGo'));
  await vi.waitFor(() => expect(work.artDrop?.file.name).toBe('menu.msg'), PATIENT);
  expect([...document.querySelectorAll('button.choice b')].map((b) => b.textContent.trim())[0]).toBe(t('actions.artAdd'));
  work.artDrop = null;
  await settle(project);
});

test('as a room\'s artist on the start screen, Install and open leads to the room\'s toast (Review Focus 4)', async () => {
  const { workspace: work, project } = await workspace({ before: ({ project }) => { project._sharing = { role: 'artist' }; } });
  choose(menu());
  await asked();
  press(t('plugins.offer.installGo'));
  await said(useDrawingStore(pinia).offWithOthers);
  expect(useDrawingStore(pinia).offWithOthers).toBeTruthy();
  expect(work.artDrop).toBe(null);
  expect(project.image).toBeFalsy();
});

test('with plugins off for the visit, cannot open and no question (Review Focus 5)', async () => {
  const { plugins } = await workspace();
  plugins.off = true;
  choose(menu());
  await said(cantOpen('menu.msg'));
  expect(question()).toBe(null);
  expect(fetched).not.toHaveBeenCalled();
});

test('an install that fails says why, and the file doesn\'t open', async () => {
  served['/plugins.json'] = listWith((entries) => entries.map((entry) => (entry.manifest.id === synchronet.id ? { ...entry, scriptHash: 'c'.repeat(64) } : entry)));
  const { workspace: work, plugins } = await workspace();
  choose(menu());
  await asked();
  press(t('plugins.offer.installGo'));
  await said('This plugin changed after it was listed. Try again after the list is next updated.');
  expect([work.artDrop, plugins.pluginState(synchronet.id)]).toEqual([null, 'absent']);
});
