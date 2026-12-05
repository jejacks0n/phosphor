// Settings > General's theme: a select of the themes plugins add, beside the Dark, Light and System buttons and there
// only when a plugin offers one. And the settings column's footer: the Plugins button that opens the dialog, and on a
// narrow screen, where the settings are a drawer, a Commands button under it that opens the command list.
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createApp, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import midnight from '../../plugins/midnight/phosphor-plugin.json?raw';
import { i18n } from '@/i18n';
import ProjectFooter from '@/components/ProjectFooter.vue';
import GeneralSettings from '@/components/settings/GeneralSettings.vue';
import { usePluginStore } from '@/store/PluginStore';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { useProjectStore } from '@/store/ProjectStore';
import { ownDatabase } from '../support/socialDatabase.js';
import '@/assets/global.css';

const MIDNIGHT = 'plugin:phosphor.midnight/midnight';

let app, host;
beforeEach(() => ownDatabase('phosphor-plugins', 'plugin-picker')());
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
  vi.restoreAllMocks();
  localStorage.removeItem('phosphor.theme');
});

const mount = (component = ProjectFooter) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const plugins = usePluginStore(), workspace = useWorkspaceStore();
  host = document.createElement('div');
  host.style.width = '280px';
  document.body.append(host);
  app = createApp(component).use(pinia).use(i18n);
  app.mount(host);
  return { plugins, workspace };
};
const select = () => page.getByRole('combobox', { name: 'Plugin themes' });

test('with no plugin theme there is no select', async () => {
  mount(GeneralSettings);
  await nextTick();
  expect(select().query()).toBe(null);
});

test('a plugin theme is picked in the select, which unlights the buttons; a button puts the select back', async () => {
  const { plugins, workspace } = mount(GeneralSettings);
  await plugins.install(JSON.parse(midnight));
  await expect.element(select()).toBeVisible();
  expect([...select().element().options].map((option) => option.text.trim())).toEqual(['Installed themes…', 'Midnight']);
  expect(select().element().value).toBe('');

  await userEvent.selectOptions(select(), MIDNIGHT);
  expect(workspace.theme).toBe(MIDNIGHT);
  await nextTick();
  expect(page.getByRole('group', { name: 'Theme' }).element().querySelectorAll('[aria-pressed=true]')).toHaveLength(0);

  await page.getByRole('button', { name: 'Light' }).click();
  expect(workspace.theme).toBe('light');
  await nextTick();
  expect(select().element().value).toBe('');
});

test('a theme whose plugin is switched off leaves the select', async () => {
  const { plugins } = mount(GeneralSettings);
  await plugins.install(JSON.parse(midnight));
  await expect.element(select()).toBeVisible();
  await plugins.setEnabled('phosphor.midnight', false);
  await nextTick();
  expect(select().query()).toBe(null);
});

// A phone has no Cmd+K: where the settings are a drawer, Commands opens the command list and shuts the drawer, so what
// the command does shows. A wide screen has the key, and no button.
test('on a narrow screen Commands opens the command list and shuts the drawer; a wide screen has none', async () => {
  const { workspace } = mount();
  workspace.settingsOpen = true;
  await page.getByRole('button', { name: 'Commands' }).click();
  expect(workspace.commandListOpen).toBe(true);
  expect(workspace.settingsOpen).toBe(false);

  await page.viewport(1400, 800);
  onTestFinished(() => page.viewport(414, 896));
  await expect.poll(() => page.getByRole('button', { name: 'Commands' }).query()).toBe(null);
  expect(page.getByRole('button', { name: 'Settings…' }).query()).not.toBe(null);
});

// A touch screen with a drawing open has its button over the art for the command list, so the drawer's Commands goes;
// it's back where that button isn't: no drawing (the start screen), or the button turned off in Settings.
test('on a touch screen the button over the art takes Commands\' place, which is back with no drawing, no art showing or the button off', async () => {
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => (query === '(pointer: coarse)'
    ? { matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }
    : media(query)));
  const { workspace } = mount();
  const project = useProjectStore();
  const commands = () => page.getByRole('button', { name: 'Commands' }).query();
  await expect.poll(commands).not.toBe(null); // the start screen
  project.image = { width: 8, height: 8 };
  workspace.editorTab = 'output';
  await expect.poll(commands).toBe(null);
  workspace.editorTab = 'sauce'; // no art, no button over it
  await expect.poll(commands).not.toBe(null);
  workspace.editorTab = 'output';
  await expect.poll(commands).toBe(null);
  workspace.touchButton = false;
  await expect.poll(commands).not.toBe(null);
});
