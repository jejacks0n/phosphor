// The Plugins dialog in the desktop app: a window started with plugins off has no address to load again without
// them, so the note says to open a new window.
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';

let app, host;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
  vi.restoreAllMocks(); // ownHangMark's spies, so the next test's own aren't laid over them
});

test('started with plugins off, the desktop note says to open a new window', async () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  usePluginStore().off = true;
  host = document.createElement('div');
  document.body.append(host);
  useWorkspaceStore(pinia).settingsDialog = 'plugins';
  app = createApp(SettingsDialog).use(pinia).use(i18n);
  app.mount(host);
  await expect.element(page.getByText('Plugins are off in this window. Switch one off or remove it here, then open a new window (File > New Window).')).toBeVisible();
});

// The extensions of a window's plugin formats go to the main process (desktop/main.js checks them there), and come back
// out of the list when the script goes.
test("the door is sent a plugin format's extensions beyond Phosphor's own, and none once its script is dropped", async () => {
  const [{ effectScope, nextTick }, { useFakeDesktop, resetDesktop }, { useDesktopMenu }, { createTestApp }, { onPlugin }, { readScript }, { ownDatabase }, { ownHangMark }] = await Promise.all([
    import('vue'), import('@/social/desktop'), import('@/composables/useDesktopMenu'), import('../support/app.js'),
    import('../support/pluginSolvers.js'), import('@/plugins/script'), import('../support/socialDatabase.js'), import('../support/ownHangMark.js'),
  ]);
  await ownDatabase('phosphor-plugins', 'desktop-plugins')();
  ownHangMark('desktop-plugins');
  const { pinia } = await createTestApp();
  const plugins = usePluginStore(pinia);
  const setOpenable = vi.fn(async () => {});
  useFakeDesktop({ setMenu: vi.fn(async () => {}), onMenu: vi.fn(), onOpenedFile: vi.fn(), setOpenable });
  const scope = effectScope();
  try {
    scope.run(() => useDesktopMenu());
    expect(setOpenable.mock.lastCall).toEqual([[]]);
    const script = readScript({ default: { formats: [{ id: 'pipe', name: 'Pipes', extensions: ['pip'], read: { text: 'cp437', width: 0, starts: [0x7c], code: (file, at) => at } }] } }, 3);
    await onPlugin(script, { pluginId: 'jane.pipes', pinia });
    await nextTick();
    expect(setOpenable.mock.lastCall).toEqual([['pip']]);
    plugins.dropScript('jane.pipes');
    await nextTick();
    expect(setOpenable.mock.lastCall).toEqual([[]]);
  } finally {
    scope.stop();
    resetDesktop();
    plugins.dropScript('jane.pipes');
  }
});

// A .msg the desktop app hands the page (double-clicked, Open With, Open Recent) with no plugin installed asks to install
// the one that opens it, the list from the main process.
test('a .msg handed as the workspace\'s fileRequest asks to install Synchronet', async () => {
  const [{ default: listText }, { default: EditWorkspace }, { useFakeDesktop, resetDesktop }, { createTestApp }, { ownDatabase }, { ownHangMark }, { t }] = await Promise.all([
    import('../fixtures/plugin-list.json?raw'), import('@/components/EditWorkspace.vue'), import('@/social/desktop'), import('../support/app.js'),
    import('../support/socialDatabase.js'), import('../support/ownHangMark.js'), import('@/i18n'),
  ]);
  await ownDatabase('phosphor-plugins', 'desktop-plugins')();
  ownHangMark('desktop-plugins');
  const { pinia, workspace } = await createTestApp();
  const pluginList = vi.fn(async () => listText);
  useFakeDesktop({ pluginList });
  try {
    host = document.body.appendChild(document.createElement('div'));
    app = createApp(EditWorkspace).use(pinia).use(i18n);
    app.mount(host);
    workspace.fileRequest = new File([Uint8Array.from([1, 0x68, 0x48, 0x69])], 'menu.msg');
    await vi.waitFor(() => expect(document.querySelector('dialog.modal-dialog')?.textContent).toContain(t('plugins.offer.install', { name: 'Synchronet', file: 'menu.msg' })), { interval: 10, timeout: 10_000 });
    expect(pluginList).toHaveBeenCalledTimes(1);
    expect(usePluginStore(pinia).pluginState('phosphor.synchronet')).toBe('absent');
  } finally {
    resetDesktop();
  }
});
