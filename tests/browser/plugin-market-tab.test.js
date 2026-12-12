// The Plugins dialog's Marketplace tab: the loaded list as cards (art band, name, version, Official or author, what it
// adds, the description), searched and filtered, each card's button by what's installed (Read more for a plugin with a
// script, whose detail view installs it), installing through the install question, and a list that couldn't be had. fetch is stubbed with tests/fixtures/plugin-list.json and the
// files it lists; real IndexedDB, a database of this file's own.
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import midnight from '../../plugins/midnight/phosphor-plugin.json?raw';
import fog from '../fixtures/plugins/fog/phosphor-plugin.json?raw';
import { i18n, locale } from '@/i18n';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePluginStore } from '@/store/PluginStore';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { serveMarket, listWith, listed, COMMIT, RAW } from '../support/servedMarket.js';
import '@/assets/global.css';

const WARNING = '⚠ This plugin runs code in Phosphor. Install it only if you trust where it came from.';
const UNAVAILABLE = 'The marketplace couldn\'t be reached. Check your connection and try again.';
const NEWER = 'This marketplace needs a newer Phosphor. Update Phosphor to see it.';
const CHANGED = 'This plugin changed after it was listed. Try again after the list is next updated.';

let app, host, loads = [], served;
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'plugin-market-tab')();
  ownHangMark('plugin-market-tab');
  ({ served } = serveMarket());
});
afterEach(async () => {
  await Promise.all(loads);
  loads = [];
  usePluginStore().dropScript('phosphor.outlines'); // the registry outlives the Pinia
  app?.unmount();
  host?.remove();
  app = host = null;
  vi.restoreAllMocks();
});

// The dialog over a new Pinia, its own loads awaited; `before` may install first (and pick the tab).
const mount = async (before = async () => {}) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = usePluginStore();
  for (const name of ['load', 'loadMarket']) {
    const real = store[name];
    store[name] = (...args) => { const loading = real(...args); loads.push(loading); return loading; };
  }
  await before(store);
  host = document.createElement('div');
  document.body.append(host);
  useWorkspaceStore(pinia).settingsDialog = 'plugins';
  app = createApp(SettingsDialog).use(pinia).use(i18n);
  app.mount(host);
  await Promise.all(loads);
  await Promise.all(loads); // a load started by one that finished
  return store;
};
const cards = () => [...document.querySelectorAll('dialog li.card')];
const card = (name) => cards().find((one) => one.querySelector('.name').textContent === name);
const names = () => cards().map((one) => one.querySelector('.name').textContent);
// What the dialog on top is called: a question's title, or Settings' name (its tabs are in a title's place).
const top = () => [...document.querySelectorAll('dialog[open]')].at(-1); // a question over Settings, or Settings
const heading = () => top().querySelector('h2')?.textContent ?? top().getAttribute('aria-label');
const dialogText = () => top().textContent;
const question = () => page.elementLocator(top()); // the question asked over Settings
const button = (name) => card(name).querySelector('div.foot button');
// A plugin's detail view, open in the tab in the cards' place, and its button.
const detail = () => document.querySelector('dialog div.detail');
const detailButton = () => detail().querySelector('div.foot button');
const readMore = async (name) => {
  button(name).click();
  await vi.waitFor(() => expect(detail()?.querySelector('h3').textContent).toBe(name));
};
const amber = listed({ description: 'The warm glow of a 1983 terminal.', script: 'amber.js' });

test('with nothing installed it opens on Marketplace: the line under the tabs and a card per entry, Official first, then by name', async () => {
  served['/plugins.json'] = listWith((plugins) => [...plugins, amber]);
  await mount();
  await expect.element(page.getByRole('tab', { name: 'Marketplace' })).toHaveAttribute('aria-selected', 'true');
  expect(document.querySelector('div.plugins [role=tabpanel]').textContent).toContain('Anyone\'s plugins, as their authors made them.');
  expect(names()).toEqual(['Aberration', 'BBS', 'Midnight', 'OLED', 'Outlines', 'Rain', 'Smear', 'Superformula', 'Synchronet', 'Amber CRT', 'Fog']);

  const outlines = card('Outlines');
  for (const words of ['1.0.3', 'Official', 'Adds a script']) expect(outlines.textContent).toContain(words);
  expect(outlines.textContent).not.toContain('by Phosphor');
  const description = outlines.querySelector('p.description');
  expect(description.textContent).toBe('Traces the edges in a picture with - | / \\ characters, and leaves everything else to By shape.');
  expect(description.title).toBe(description.textContent);
  const link = outlines.querySelector('a.name');
  expect(link.href).toBe('https://github.com/jejacks0n/phosphor/tree/main/plugins/outlines');
  expect(link.target).toBe('_blank');
  expect(link.rel).toContain('noopener');

  const fogCard = card('Fog');
  for (const words of ['1.2.0', 'by Kim', '1 theme']) expect(fogCard.textContent).toContain(words);
  expect(fogCard.textContent).not.toContain('Official');
  expect(card('Amber CRT').querySelector('a.name').href).toBe('https://github.com/sam/phosphor-amber'); // no homepage: the repo
});

test('the art band: the preview as text, else a block per theme color, else empty', async () => {
  served['/plugins.json'] = listWith((plugins) => [
    ...plugins,
    amber,
    listed({ id: 'sam.bold', name: 'Bold', script: 'bold.js', preview: '<b>x</b>' }),
    listed({ id: 'sam.two', name: 'Two', themes: [
      { id: 'dusk', name: 'Dusk', base: 'dark', colors: { background: '#010203', 'surface-0': '#040506', accent: '#070809' } },
      { id: 'dawn', name: 'Dawn', base: 'light', colors: { background: '#a0a1a2', accent: '#b0b1b2' } },
    ] }),
  ]);
  await mount();
  const art = (name) => card(name).querySelector('div.art');
  expect(art('Outlines').textContent).toBe(' ╱──╲ \n│    │\n ╲──╱ ');
  expect(art('Bold').textContent).toBe('<b>x</b>');
  expect(art('Bold').querySelector('b')).toBe(null);
  const blocks = (name) => [...art(name).querySelectorAll('i')].map((block) => getComputedStyle(block).backgroundColor);
  expect(blocks('Midnight')).toEqual(['rgb(11, 16, 32)', 'rgb(16, 22, 43)', 'rgb(122, 162, 247)']);
  // each theme's background, surface and accent, a slot the theme leaves to its base left out
  expect(blocks('Two')).toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', 'rgb(7, 8, 9)', 'rgb(160, 161, 162)', 'rgb(176, 177, 178)']);
  expect(art('Amber CRT').textContent).toBe('');
  expect(art('Amber CRT').children).toHaveLength(0);
});

test('search matches name, author, description and id; the filter is All, Official, Themes or Scripts', async () => {
  served['/plugins.json'] = listWith((plugins) => [...plugins, amber]);
  await mount();
  const search = page.getByRole('searchbox', { name: 'Search plugins' });
  const find = async (words) => {
    await search.fill(words);
    return names();
  };
  expect(await find('FOG')).toEqual(['Fog']);
  expect(await find('sam ortiz')).toEqual(['Amber CRT']);
  expect(await find('late nights')).toEqual(['Midnight']);
  expect(await find('phosphor.outl')).toEqual(['Outlines']);
  expect(await find('nothing like it')).toEqual([]);
  expect(dialogText()).toContain('No plugins match.');
  await search.fill('');

  const filter = page.getByRole('combobox', { name: 'Show' });
  expect([...filter.element().options].map((option) => option.textContent)).toEqual(['All', 'Official', 'Themes', 'Scripts']);
  await filter.selectOptions('Official');
  expect(names()).toEqual(['Aberration', 'BBS', 'Midnight', 'OLED', 'Outlines', 'Rain', 'Smear', 'Superformula', 'Synchronet']);
  await filter.selectOptions('Themes');
  expect(names()).toEqual(['BBS', 'Midnight', 'OLED', 'Rain', 'Fog']);
  await filter.selectOptions('Scripts');
  expect(names()).toEqual(['Aberration', 'Outlines', 'Smear', 'Superformula', 'Synchronet', 'Amber CRT']);
  await search.fill('amber');
  expect(names()).toEqual(['Amber CRT']);
  await filter.selectOptions('All');
  await search.fill('');
  expect(names()).toHaveLength(11);
});

// Words by language (level 3): a card shows the name, description and preview in the app's language, else the first
// given, and the cards sort by the name shown; the search finds a plugin by its words in any language.
test('a card shows its words in the app\'s language and sorts by the name shown, changing with the language', async () => {
  onTestFinished(() => { locale.value = 'en'; });
  served['/plugins.json'] = listWith(() => [
    listed({ phosphor: 3, id: 'sam.zebra', name: { en: 'Zebra', fr: 'Aardvark' }, script: 'z.js', description: { en: 'Stripes.', fr: 'Des rayures.' }, preview: { en: 'en', fr: 'fr' } }),
    listed({ phosphor: 3, id: 'sam.mango', name: 'Mango', script: 'm.js' }),
  ]);
  await mount();
  expect(names()).toEqual(['Mango', 'Zebra']);
  expect(card('Zebra').querySelector('p.description').textContent).toBe('Stripes.');
  locale.value = 'fr';
  await vi.waitFor(() => expect(names()).toEqual(['Aardvark', 'Mango']));
  expect(card('Aardvark').querySelector('p.description').textContent).toBe('Des rayures.');
  expect(card('Aardvark').querySelector('p.description').title).toBe('Des rayures.');
  expect(card('Aardvark').querySelector('div.art').textContent).toBe('fr');
  await page.getByRole('searchbox').fill('zebra');
  expect(names()).toEqual(['Aardvark']);
  await page.getByRole('searchbox').fill('');
  locale.value = 'en';
  await vi.waitFor(() => expect(names()).toEqual(['Mango', 'Zebra']));
});

test('a card\'s button reads Install, Installed, Update or Replace by what is installed', async () => {
  served['/plugins.json'] = listWith((plugins) => {
    plugins.find(({ manifest }) => manifest.id === 'kim.fog').manifest.version = '1.3.0';
  });
  const store = await mount(async (store) => {
    const listing = (repo, path) => ({ repo, path, commit: COMMIT, official: repo === 'jejacks0n/phosphor' });
    await store.install(JSON.parse(midnight), { listing: listing('jejacks0n/phosphor', 'plugins/midnight') });
    await store.install(JSON.parse(fog), { listing: listing('kim/phosphor-fog', '') });
    // the same id from a file: not the listed one
    await store.install({ ...JSON.parse(midnight), id: 'phosphor.outlines', name: 'My outlines' });
    store.dialogTab = 'market';
  });
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  expect(button('Midnight').textContent).toBe('Installed');
  expect(button('Midnight').disabled).toBe(true);
  expect(button('Fog').textContent).toBe('Update');
  expect(button('Outlines').textContent).toBe('Read more'); // a script: its detail view says what it would do
  await readMore('Outlines');
  expect(detailButton().textContent).toBe('Replace');
  expect(detailButton().disabled).toBe(false);
  detail().querySelector('button.back').click();
  await vi.waitFor(() => expect(names()).toHaveLength(10));

  await store.uninstall('kim.fog');
  await vi.waitFor(() => expect(button('Fog').textContent).toBe('Install'));
});

test('Install asks first, naming Official and warning of code, and the answer installs it as from the marketplace', async () => {
  const store = await mount();
  await expect.element(page.getByRole('tab', { name: 'Marketplace' })).toHaveAttribute('aria-selected', 'true');
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  await readMore('Outlines');
  detailButton().click();
  await vi.waitFor(() => expect(heading()).toBe('Install Outlines 1.0.3?'));
  expect(top().querySelector('p.sub').textContent).toBe('Official');
  expect(dialogText()).toContain('Adds a script.');
  expect(dialogText()).toContain(WARNING);
  await question().getByRole('button', { name: /^Install/ }).click();
  await vi.waitFor(() => expect(store.plugins).toHaveLength(1));
  expect(store.plugins[0]).toMatchObject({
    id: 'phosphor.outlines', source: 'marketplace',
    listing: { repo: 'jejacks0n/phosphor', path: 'plugins/outlines', commit: COMMIT, official: true },
  });
  // back on the detail view it was asked from, which says so, focus on its Back
  await expect.element(page.getByRole('tab', { name: 'Marketplace' })).toHaveAttribute('aria-selected', 'true');
  await vi.waitFor(() => expect(detailButton().textContent).toBe('Installed'));
  expect(detailButton().disabled).toBe(true);
  await vi.waitFor(() => expect(document.activeElement).toBe(detail().querySelector('button.back')));
  detail().querySelector('button.back').click();
  await vi.waitFor(() => expect(names()).toHaveLength(10));

  button('Fog').click();
  await vi.waitFor(() => expect(heading()).toBe('Install Fog 1.2.0?'));
  expect(top().querySelector('p.sub').textContent).toBe('by Kim, from the marketplace, kim/phosphor-fog');
  expect(dialogText()).not.toContain(WARNING);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(page.getByRole('tab', { name: 'Marketplace' })).toBeVisible();
  expect(store.plugins).toHaveLength(1);
});

test('Replace names where the new one comes from, and the answer keeps its listing', async () => {
  const store = await mount(async (plugins) => {
    await plugins.install(JSON.parse(fog)); // from a file
    plugins.dialogTab = 'market';
  });
  await vi.waitFor(() => expect(button('Fog').textContent).toBe('Replace'));
  button('Fog').click();
  await vi.waitFor(() => expect(heading()).toBe('Replace Fog 1.2.0 with 1.2.0?'));
  expect(top().querySelector('p.sub').textContent).toBe('by Kim, from the marketplace, kim/phosphor-fog');
  await question().getByRole('button', { name: /^Replace/ }).click();
  await vi.waitFor(() => expect(store.plugins[0].source).toBe('marketplace'));
  expect(store.plugins[0].listing).toEqual({ repo: 'kim/phosphor-fog', path: '', commit: COMMIT, official: false });
});

test('a listed plugin whose files changed says so on the tab, and installs nothing', async () => {
  served[`${RAW}/kim/phosphor-fog/${COMMIT}/phosphor-plugin.json`] = fog.replace('1.2.0', '1.3.0');
  const store = await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  button('Fog').click();
  await expect.element(page.getByRole('alert')).toHaveTextContent(CHANGED);
  expect(heading()).toBe('Settings');
  expect(store.plugins).toEqual([]);
});

test('a list that can\'t be had says so, and Try again loads it again', async () => {
  delete served['/plugins.json'];
  const store = await mount();
  await expect.element(page.getByText(UNAVAILABLE)).toBeVisible();
  expect(cards()).toEqual([]);
  served['/plugins.json'] = listWith(() => {});
  const again = vi.spyOn(store, 'loadMarket');
  await page.getByRole('button', { name: 'Try again' }).click();
  expect(again).toHaveBeenCalledWith({ again: true });
  await vi.waitFor(() => expect(names()).toEqual(['Aberration', 'BBS', 'Midnight', 'OLED', 'Outlines', 'Rain', 'Smear', 'Superformula', 'Synchronet', 'Fog']));
  expect(page.getByText(UNAVAILABLE).query()).toBe(null);
});

test('a list for a newer Phosphor asks for an update in place of the connection\'s words', async () => {
  served['/plugins.json'] = JSON.stringify({ ...JSON.parse(listWith(() => {})), format: 2 });
  await mount();
  await expect.element(page.getByText(NEWER)).toBeVisible();
  expect(page.getByRole('alert').element().textContent).toBe(NEWER);
  expect(page.getByText(UNAVAILABLE).query()).toBe(null);
  expect(cards()).toEqual([]);
});

test('Tab goes from the search field to the filter, then into the cards', async () => {
  await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  page.getByRole('searchbox', { name: 'Search plugins' }).element().focus();
  await userEvent.tab();
  expect(document.activeElement).toBe(page.getByRole('combobox', { name: 'Show' }).element());
  await userEvent.tab();
  expect(document.activeElement).toBe(card('Aberration').querySelector('a.name'));
});

test('a card read late never takes the place of the question already showing', async () => {
  const store = await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  const real = store.readListed.bind(store);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  vi.spyOn(store, 'readListed').mockImplementation(async (entry) => {
    if (entry.manifest.id === 'phosphor.outlines') await held;
    return real(entry);
  });
  await readMore('Outlines');
  detailButton().click(); // a script, read slowly
  detail().querySelector('button.back').click();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  button('Fog').click();
  await vi.waitFor(() => expect(heading()).toBe('Install Fog 1.2.0?'));
  release();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(heading()).toBe('Install Fog 1.2.0?');
  expect(dialogText()).not.toContain(WARNING);
  expect(store.plugins).toEqual([]);
});

test('a card being read says Reading… and can\'t be pressed again until its question is up or the read fails; the rest stay usable', async () => {
  const store = await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  const real = store.readListed.bind(store);
  const held = {};
  vi.spyOn(store, 'readListed').mockImplementation(async (entry) => {
    await new Promise((resolve, reject) => { held[entry.manifest.id] = { resolve, reject }; });
    return real(entry);
  });
  button('Midnight').click();
  await vi.waitFor(() => expect(button('Midnight').textContent).toBe('Reading…'));
  expect(button('Midnight').disabled).toBe(true);
  expect(button('Fog').textContent).toBe('Install');
  expect(button('Fog').disabled).toBe(false);
  expect(button('Rain').disabled).toBe(false);

  held['phosphor.midnight'].reject(Object.assign(new Error('changed'), { userMessage: CHANGED }));
  await expect.element(page.getByRole('alert')).toHaveTextContent(CHANGED);
  expect(button('Midnight').textContent).toBe('Install');
  expect(button('Midnight').disabled).toBe(false);

  button('Fog').click();
  await vi.waitFor(() => expect(button('Fog').textContent).toBe('Reading…'));
  held['kim.fog'].resolve();
  await vi.waitFor(() => expect(heading()).toBe('Install Fog 1.2.0?'));
  await page.getByRole('button', { name: 'Cancel' }).click();
  await vi.waitFor(() => expect(heading()).toBe('Settings'));
  expect(button('Fog').textContent).toBe('Install');
  expect(button('Fog').disabled).toBe(false);
});

// A plugin with a script is installed only from its detail view: Read more opens it in the cards' place, with what the
// card says, its license and homepage, and its about as headings, lists and paragraphs. Back, or Escape (not Settings'
// close), comes back to the cards where they were, on its Read more.
test('Read more opens a script plugin\'s detail view, and Back or Escape comes back to the cards where they were', async () => {
  const themed = (i) => listed({ id: `sam.theme${i}`, name: `Theme ${i}`, themes: [
    { id: 'one', name: 'One', base: 'dark', colors: { background: '#101010', accent: '#808080' } },
  ] });
  served['/plugins.json'] = listWith((plugins) => [...plugins, ...Array.from({ length: 12 }, (_, i) => themed(i))]);
  await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(22));
  expect(button('Midnight').textContent).toBe('Install'); // a theme keeps its Install
  const grid = () => document.querySelector('dialog ul.cards');
  // scrolled down to a card, as one is to press it
  const scrolledTo = (name) => { button(name).scrollIntoView({ block: 'center' }); return grid().scrollTop; };
  let scroll = scrolledTo('Outlines');
  expect(scroll).toBeGreaterThan(0);

  await readMore('Outlines');
  expect(grid()).toBe(null);
  expect(document.activeElement).toBe(detail().querySelector('button.back'));
  for (const words of ['1.0.3', 'Official', 'Traces the edges in a picture', 'Adds a script', 'MIT license', 'github.com/jejacks0n/phosphor/tree/main/plugins/outlines']) {
    expect(detail().textContent).toContain(words);
  }
  const about = detail().querySelector('div.about');
  expect([...about.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Where to find it', 'Its settings', 'Tips']);
  expect([...about.querySelectorAll('li')].map((li) => li.textContent.split(':')[0])).toEqual(['Threshold', 'Lines', 'Elsewhere', 'Clean up']);
  expect(about.querySelector('p').textContent).toMatch(/^Outlines is a new way to choose characters\./);
  expect(detail().querySelector('div.foot').textContent).toContain('Runs its author’s code.');
  expect(detailButton().textContent).toBe('Install');

  detail().querySelector('button.back').click();
  await vi.waitFor(() => expect(grid()?.scrollTop).toBe(scroll));
  expect(document.activeElement).toBe(button('Outlines'));

  scroll = scrolledTo('Smear');
  await readMore('Smear');
  await userEvent.click(detail().querySelector('div.about p')); // reading, focus off the buttons
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(grid()?.scrollTop).toBe(scroll));
  expect(heading()).toBe('Settings'); // still open
  expect(document.activeElement).toBe(button('Smear'));

  // Escape at the question over the detail view is the question's: it's gone, the detail view stays
  await readMore('Superformula');
  detailButton().click();
  await vi.waitFor(() => expect(heading()).toBe('Install Superformula 1.0.4?'));
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(heading()).toBe('Settings'));
  expect(detail()?.querySelector('h3').textContent).toBe('Superformula');

  // kept through a question, not past Settings: it opens again on the cards
  app.unmount();
  app = null;
  expect(usePluginStore().marketView.open).toBe(null);
});

// Installed: a plugin with an about has Read more too, its detail view in the list's place with nothing to install.
test('an installed plugin with an about has Read more, its detail view with no button', async () => {
  const about = 'Glows.\n\n## Where to find it\n- Settings, General, Theme';
  await mount(async (store) => {
    await store.install({ ...JSON.parse(midnight), phosphor: 4, about });
    await store.install(JSON.parse(fog));
    store.dialogTab = 'installed';
  });
  const row = (id) => document.querySelector(`dialog li[data-id="${id}"]`);
  await vi.waitFor(() => expect(row('phosphor.midnight')).toBeTruthy());
  expect(row('kim.fog').querySelector('button.more')).toBe(null);
  row('phosphor.midnight').querySelector('button.more').click();
  await vi.waitFor(() => expect(detail()?.querySelector('h3').textContent).toBe('Midnight'));
  expect(detail().querySelector('div.about li').textContent).toBe('Settings, General, Theme');
  expect(detail().querySelector('div.foot')).toBe(null);
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(document.activeElement).toBe(row('phosphor.midnight')?.querySelector('button.more')));
  expect(heading()).toBe('Settings');
});

test('a browser that will not keep plugins asks nothing about a card', async () => {
  const store = await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(10));
  store.unavailable = true;
  const read = vi.spyOn(store, 'readListed');
  button('Fog').click();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(read).not.toHaveBeenCalled();
  expect(heading()).toBe('Settings');
});

test('the search, the filter and where the grid was scrolled to come back after a question', async () => {
  const themed = (i) => listed({ id: `sam.theme${i}`, name: `Theme ${i}`, description: 'Another theme.', themes: [
    { id: 'one', name: 'One', base: 'dark', colors: { background: '#101010', accent: '#808080' } },
  ] });
  served['/plugins.json'] = listWith((plugins) => [...plugins, amber, ...Array.from({ length: 8 }, (_, i) => themed(i))]);
  await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(19));
  await page.getByRole('combobox', { name: 'Show' }).selectOptions('Themes');
  await page.getByRole('searchbox', { name: 'Search plugins' }).fill('theme');
  expect(names()).toHaveLength(11);
  const cards = () => document.querySelector('dialog ul.cards');
  cards().scrollTop = 300;
  await vi.waitFor(() => expect(cards().scrollTop).toBe(300));

  button('Fog').click();
  await vi.waitFor(() => expect(heading()).toBe('Install Fog 1.2.0?'));
  await page.getByRole('button', { name: 'Cancel' }).click();
  await vi.waitFor(() => expect(heading()).toBe('Settings'));
  expect(page.getByRole('searchbox', { name: 'Search plugins' }).element().value).toBe('theme');
  expect(page.getByRole('combobox', { name: 'Show' }).element().value).toBe('themes');
  expect(names()).toHaveLength(11);
  await vi.waitFor(() => expect(cards().scrollTop).toBe(300));
});

test('only the cards scroll: the tabs, the search and the filter stay where they are', async () => {
  const themed = (i) => listed({ id: `sam.theme${i}`, name: `Theme ${i}`, description: 'Another theme.', themes: [
    { id: 'one', name: 'One', base: 'dark', colors: { background: '#101010', accent: '#808080' } },
  ] });
  served['/plugins.json'] = listWith((plugins) => [...plugins, amber, ...Array.from({ length: 12 }, (_, i) => themed(i))]);
  await mount();
  await vi.waitFor(() => expect(names()).toHaveLength(23));
  const body = document.querySelector('dialog > div.body');
  const cards = document.querySelector('dialog ul.cards');
  const search = page.getByRole('searchbox', { name: 'Search plugins' }).element();
  const tab = document.querySelector('dialog [role=tab]');
  expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight + 1);
  expect(cards.scrollHeight).toBeGreaterThan(cards.clientHeight);
  const before = [search.getBoundingClientRect().top, tab.getBoundingClientRect().top];
  cards.scrollTop = 400;
  await vi.waitFor(() => expect(cards.scrollTop).toBe(400));
  expect([search.getBoundingClientRect().top, tab.getBoundingClientRect().top]).toEqual(before);
});

test('on a wide window the dialog keeps one height, whatever a search finds or the tab shown, and follows the window\'s', async () => {
  await page.viewport(1200, 800);
  await vi.waitFor(() => expect(window.innerWidth).toBe(1200));
  try {
    await mount();
    await vi.waitFor(() => expect(names().length).toBeGreaterThan(3));
    const height = () => Math.round(document.querySelector('dialog.modal-dialog').getBoundingClientRect().height);
    expect(height()).toBe(720);
    const search = page.getByRole('searchbox', { name: 'Search plugins' });
    await search.fill('no plugin is named this');
    await vi.waitFor(() => expect(names()).toHaveLength(0));
    expect(height()).toBe(720);
    await search.fill('fog');
    await vi.waitFor(() => expect(names()).toEqual(['Fog']));
    expect(height()).toBe(720);
    const installed = [...document.querySelectorAll('dialog [role=tab]')].find((tab) => tab.textContent.includes('Installed'));
    installed.click();
    await vi.waitFor(() => expect(installed.getAttribute('aria-selected')).toBe('true'));
    expect(height()).toBe(720);
    // A shorter window: 20px clear of its edges, as every dialog is.
    await page.viewport(1200, 600);
    await vi.waitFor(() => expect(height()).toBe(560));
  } finally {
    await page.viewport(414, 896);
  }
});
