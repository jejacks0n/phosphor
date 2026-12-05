// The Settings dialog (SettingsDialog): its tabs, and General's preferences, each written where the app keeps it.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp } from '../support/app.js';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { toastTime } from '@/composables/useToast';

let app = null;
afterEach(() => {
  app?.unmount();
  app = null;
  toastTime.value = 10;
});

async function mount(tab) {
  const { workspace, pinia } = await createTestApp();
  workspace.settingsDialog = tab;
  app = createApp({ render: () => h(SettingsDialog, { onClose: () => { workspace.settingsDialog = false; } }) }).use(pinia).use(i18n);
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
