// Every control marked data-help names an article in /help/index.json (src/composables/useHelpFollow.js follows it).
import { afterEach, expect, test } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, openSections } from '../support/app.js';
import { loadIndex } from '@/help/load.js';
import EditToolbar from '@/components/EditToolbar.vue';
import ControlPanel from '@/components/ControlPanel.vue';
import LayersList from '@/components/LayersList.vue';
import PicturePreview from '@/components/PicturePreview.vue';

let app, host;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
});

// Skipped until the articles for these controls are written (HELP plan, Task 7), which turns it on.
test.skip('every data-help names an article', async () => {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  openSections();
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => [EditToolbar, ControlPanel, LayersList, PicturePreview].map((c) => h(c)) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  const ids = new Set([...host.querySelectorAll('[data-help]')].map((el) => el.dataset.help));
  const known = new Set((await loadIndex()).groups.flatMap((g) => g.articles.map((a) => a.id)));
  expect([...ids].filter((id) => !known.has(id)).sort()).toEqual([]);
});
