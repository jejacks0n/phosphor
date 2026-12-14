// Every control marked data-help names an article in /help/index.json (src/composables/useHelpFollow.js follows it).
import { afterEach, expect, test } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, openSections } from '../support/app.js';
import { SETTINGS } from '@/store/settings.js';
import { TOOLS } from '@/tools/index.js';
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

test('every data-help names an article', async () => {
  const { project, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  openSections();
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => [EditToolbar, ControlPanel, LayersList, PicturePreview].map((c) => h(c)) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  // The rendered ones, then what other tools, settings and styles would show: the settings with help, every tool, and
  // the ids the components name themselves.
  const ids = new Set([...host.querySelectorAll('[data-help]')].map((el) => el.dataset.help));
  for (const s of SETTINGS) if (s.help || s.helpId) ids.add(s.helpId ?? s.key);
  for (const tool of TOOLS) if (tool.id !== 'none') ids.add(tool.id);
  for (const id of ['cols', 'renderStyle', 'quantize', 'charChoice', 'chars', 'seed', 'ditherStyle', 'smoothing', 'font', 'layers', 'preview']) ids.add(id);
  const known = new Set((await loadIndex()).groups.flatMap((g) => g.articles.map((a) => a.id)));
  expect([...ids].filter((id) => !known.has(id)).sort()).toEqual([]);
});

// The components the test above doesn't mount (dialogs, SOCIAL, the animation bar, settings): every id they write out.
const SOURCES = import.meta.glob(['/src/**/*.vue', '/src/**/*.js'], { query: '?raw', import: 'default', eager: true });
test('every data-help written in the source names an article, and every ChoiceDialog\'s help', async () => {
  const ids = new Set(Object.values(SOURCES).flatMap((text) => [...text.matchAll(/(?:data-help|<ChoiceDialog[^>]*\shelp)="([\w-]+)"/g)].map((m) => m[1])));
  const known = new Set((await loadIndex()).groups.flatMap((g) => g.articles.map((a) => a.id)));
  expect(ids.size).toBeGreaterThan(50);
  expect([...ids].filter((id) => !known.has(id)).sort()).toEqual([]);
});
