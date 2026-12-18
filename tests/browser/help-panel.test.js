// The HELP tab (help/HelpPanel.vue, help/HelpArticle.vue): the contents, search, an article and a failed load, read
// through the test server's real /help/index.json and public/help/*.md (src/help/load.js).
import { test, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { page } from 'vitest/browser';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp } from '../support/app.js';
import { forgetHelp, loadIndex } from '@/help/load.js';
import { HELP_GROUPS } from '@/help/articles.js';
import SidePanel from '@/components/SidePanel.vue';

let app = null, host = null;
beforeAll(() => page.viewport(1200, 800)); // a wide screen, where the side panel shows
afterAll(() => page.viewport(414, 896));
afterEach(() => {
  app?.unmount();
  host?.remove();
  vi.restoreAllMocks();
  forgetHelp();
});

async function mount() {
  const { pinia, workspace } = await createTestApp();
  host = document.createElement('div');
  host.style.cssText = 'display:flex;height:600px';
  document.body.append(host);
  app = createApp({ render: () => h(SidePanel) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  return workspace;
}
const help = () => host.querySelector('.side-panel aside.help');
const shown = (selector) => [...(help()?.querySelectorAll(selector) ?? [])].map((el) => el.textContent.replace(/\s+/g, ' ').trim());
const search = async (text) => {
  const box = help().querySelector('input[type=search]');
  box.value = text;
  box.dispatchEvent(new Event('input'));
  await nextTick();
};
const fetched = (spy) => spy.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('help/'));
const failOnce = (path, answer) => {
  const real = window.fetch.bind(window);
  let done = false;
  return vi.spyOn(window, 'fetch').mockImplementation((url, ...rest) => {
    if (!done && String(url).includes(path)) {
      done = true;
      return answer();
    }
    return real(url, ...rest);
  });
};

test('opening Help shows the contents in HELP_GROUPS order', async () => {
  const workspace = await mount();
  expect([...host.querySelectorAll('.side-panel [role=tab]')].map((b) => b.textContent.trim())).toContain('Help');
  workspace.openHelp();
  await vi.waitFor(() => expect(shown('.group h3 .name')).toEqual(HELP_GROUPS.map((g) => g.title)));   // every group has articles
  expect(workspace.sidePanelTab).toBe('help');
  expect(shown('.group[data-group=tools] li')[0]).toBe('Brush');
  expect(shown('.group[data-group=sliders] li')[0]).toBe('Sliders overview');   // the group's overview comes first
});

test('search fetches no article', async () => {
  const spy = vi.spyOn(window, 'fetch');
  const workspace = await mount();
  workspace.openHelp();
  await vi.waitFor(() => expect(help()?.querySelector('.group')).toBeTruthy());
  await search('contr');
  expect(shown('.results .title')[0]).toBe('Contrast');   // a title match first; others may mention it
  expect(fetched(spy).map((url) => url.replace(/^.*\/help\//, ''))).toEqual(['index.json']);
});

test('search with no match says No results; Escape clears it', async () => {
  const workspace = await mount();
  workspace.openHelp();
  await vi.waitFor(() => expect(help()?.querySelector('.group')).toBeTruthy());
  await search('zzzz');
  expect(shown('.none')).toEqual(['No results']);
  const box = help().querySelector('input[type=search]');
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await nextTick();
  expect(box.value).toBe('');
  expect(help().querySelector('.group')).not.toBeNull();
});

test('↓ and Return open a result', async () => {
  const workspace = await mount();
  workspace.openHelp();
  await vi.waitFor(() => expect(help()?.querySelector('.group')).toBeTruthy());
  await search('r');   // Brush and Contrast
  const box = help().querySelector('input[type=search]');
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await nextTick();
  expect(shown('.results li.on .title')).toHaveLength(1);
  const picked = shown('.results li.on .title')[0];
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await vi.waitFor(() => expect(shown('article h2 .title')).toEqual([picked]));
});

test('an article opens, and a link in its text and its related chip open others', async () => {
  const workspace = await mount();
  workspace.openHelp('contrast');
  await vi.waitFor(() => expect(help().querySelector('article h2')).toBeTruthy());
  expect(shown('article .back')).toEqual(['Sliders']);
  expect(help().querySelector('article .lede')).toBeTruthy();
  expect(help().querySelectorAll('article h4').length).toBeGreaterThan(0);
  expect(help().querySelector('article .body b')).toBeTruthy();
  const where = location.href;
  help().querySelector('article .body a.inline').click();
  await vi.waitFor(() => expect(workspace.helpArticle).not.toBe('contrast'));
  expect(location.href).toBe(where);   // the link opens its article here, and the page goes nowhere
  workspace.openHelp('contrast');
  await vi.waitFor(() => expect(shown('article h2')).toEqual(['Contrast']));
  const first = (await loadIndex()).articles.contrast.related[0];
  help().querySelector('article .related button').click();
  await vi.waitFor(() => expect(workspace.helpArticle).toBe(first));
  await vi.waitFor(() => expect(help().querySelector('article h2')).toBeTruthy());
  help().querySelector('article .back').click();
  await vi.waitFor(() => expect(help().querySelector('.group[data-group=tools]')).not.toBeNull());
  expect(workspace.helpArticle).toBe(null);
});

test('inline UI icons render as hidden inline SVGs', async () => {
  const workspace = await mount();
  workspace.openHelp('bake');
  await vi.waitFor(() => expect(help().querySelector('article h2')).toBeTruthy());
  const icon = help().querySelector('article .body span.icon');
  expect(icon).not.toBeNull();
  expect(icon.getAttribute('aria-hidden')).toBe('true');
  expect(icon.querySelector('svg')).not.toBeNull();
});

test('no video card while the walkthrough has no address', async () => {
  failOnce('help/filmed.md', async () => new Response('---\ntitle: Filmed\ngroup: tools\nsummary: Has a chapter.\nvideo: walkthrough@5:32\nchapter: Tools\n---\nBody.\n'));
  const workspace = await mount();
  workspace.openHelp('filmed');
  await vi.waitFor(() => expect(shown('article h2')).toEqual(['Filmed']));
  expect(help().querySelector('article .video')).toBeNull();
});

test('an article with its own video has a card that opens it in a new tab, with its poster', async () => {
  failOnce('help/own.md', async () => new Response('---\ntitle: Own\ngroup: tools\nsummary: Filmed.\nvideo: https://vimeo.com/1\nposter: own.jpg\n---\nBody.\n'));
  const workspace = await mount();
  workspace.openHelp('own');
  await vi.waitFor(() => expect(shown('article h2')).toEqual(['Own']));
  const card = help().querySelector('article a.video');
  expect(card.getAttribute('href')).toBe('https://vimeo.com/1');
  expect(card.getAttribute('target')).toBe('_blank');
  expect(card.querySelector('img').getAttribute('src')).toMatch(/help\/posters\/own\.jpg$/);
  expect(card.textContent).toContain('Vimeo');
});

test('a failed index shows words and Retry', async () => {
  failOnce('help/index.json', () => Promise.reject(new TypeError('offline')));
  const workspace = await mount();
  workspace.openHelp();
  await vi.waitFor(() => expect(shown('.failed p')).toEqual(["Help couldn't be loaded."]));
  help().querySelector('.failed button').click();
  await vi.waitFor(() => expect(help()?.querySelector('.group')).toBeTruthy());
});

test('a missing article (HTML back with 200) shows the failure, not the page', async () => {
  failOnce('help/nope.md', async () => new Response('<!doctype html><html><body>Phosphor</body></html>', { status: 200 }));
  const workspace = await mount();
  workspace.openHelp('nope');
  await vi.waitFor(() => expect(shown('.failed p')).toEqual(["Help couldn't be loaded."]));
  expect(help().textContent).not.toContain('Phosphor');
  const [, contents] = help().querySelectorAll('.failed button');   // not a dead end: back to the contents
  contents.click();
  await vi.waitFor(() => expect(help()?.querySelector('.group')).toBeTruthy());
  expect(workspace.helpArticle).toBe(null);
});

async function openAt(id) {
  const workspace = await mount();
  workspace.openHelp(id);
  await vi.waitFor(() => expect(help()?.querySelector('article h2')).toBeTruthy());
  return workspace;
}
const press = (el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
function marked(id) {
  const el = document.body.appendChild(document.createElement('button'));
  el.dataset.help = id;
  return el;
}

test('following: picking a tool, or a marked control, shows its article', async () => {
  const workspace = await openAt('contrast');
  workspace.setActiveTool('brush');
  await vi.waitFor(() => expect(workspace.helpArticle).toBe('brush'));
  const el = marked('contrast');
  press(el);
  await vi.waitFor(() => expect(workspace.helpArticle).toBe('contrast'));
  await vi.waitFor(() => expect(help().querySelector('article .back')).toBeTruthy());
  press(marked('nothing-here'));   // not in the index: nothing happens
  press(help().querySelector('article .back'));   // inside the panel: nothing happens
  expect(workspace.helpArticle).toBe('contrast');
  el.remove();
});

test('pinned: it does not follow, and leaving the tab lets go of the pin', async () => {
  const workspace = await openAt('contrast');
  workspace.helpPinned = true;
  const el = marked('brush');
  press(el);
  await nextTick();
  expect(workspace.helpArticle).toBe('contrast');
  workspace.sidePanelTab = 'layers';
  await nextTick();
  expect(workspace.helpPinned).toBe(false);
  press(el);
  await nextTick();
  expect(workspace.helpArticle).toBe('contrast');   // HELP isn't showing: nothing follows
  el.remove();
});
