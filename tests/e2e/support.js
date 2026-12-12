// The e2e flows' helpers: open the app with an image loaded through its file input, and read the
// stores (for assertions only; actions go through the UI).
import { fileURLToPath } from 'node:url';
import { test as base } from '@playwright/test';
import { CONSENT_KEY, CONSENT_VERSION } from '../../src/social/consent.js';
import { COVERAGE, coverageSpec, watchCoverage, writeCoverage } from './coverage.js';

import { expect } from '@playwright/test';
export { expect };

// Every spec's test: the SOCIAL server (localhost:8787, the API and the lobby's socket) is cut off for
// every page in the context unless the spec installs fakeServer (social-support.js), whose page routes
// come before the context's.
// And anything the built page's Content-Security-Policy refuses fails the test, even if the flow went on without it.
// SOCIAL's first question is already answered, as most specs want; social-consent.spec.js turns that off.
export const seedConsent = (context, version = CONSENT_VERSION) => context.addInitScript(([key, value]) => {
  try {
    localStorage.setItem(key, value);
  } catch { /* about:blank has no storage */ }
}, [CONSENT_KEY, version]);

// No backdrop blur behind the dialogs: software compositing redraws it every frame, which made every action under
// a dialog several times slower on CI (no test looks at it).
const noBlur = (context) => context.addInitScript(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('* { backdrop-filter: none !important; }');
  document.adoptedStyleSheets = [sheet];
});

// No File System Access: Playwright can't answer the browser's own open and save pickers, so Save is the save dialog
// and a download, and Open the file input, as in Safari and Firefox. save-in-place.spec.js puts stand-ins back.
export const noFilePickers = (context) => context.addInitScript(() => {
  for (const name of ['showOpenFilePicker', 'showSaveFilePicker']) Object.defineProperty(window, name, { value: undefined, writable: true, configurable: true });
});

// The settings column's sections start folded; a test of what's in them finds them open, as a person who's opened them
// before left them (unless the test sets them itself). `openSections: false` is a new browser's, every one folded.
const SECTIONS = ['characters', 'transform', 'adjust', 'effects', 'plugin:phosphor.aberration/aberration'];
const openSections = (context) => context.addInitScript((ids) => {
  try {
    if (localStorage.getItem('phosphor.panel.open') === null) localStorage.setItem('phosphor.panel.open', JSON.stringify(ids));
  } catch { /* about:blank has no storage */ }
}, SECTIONS);

export const test = base.extend({
  consented: [true, { option: true }],
  openSections: [true, { option: true }],
  // A policy refusal a test expects (framing's), as a regular expression on the console message.
  expectedRefusal: [null, { option: true }],
  // The font the art is drawn in at first (an id in displayFonts.js), for a file whose numbers were measured in another
  // than the app's default, IBM VGA: `test.use({ displayFont: 'jetbrains' })`. A font the test then picks is kept.
  displayFont: [null, { option: true }],
  context: async ({ context, consented, displayFont, openSections: open }, use, testInfo) => {
    coverageSpec(testInfo.file);
    const flushCoverage = watchCoverage(context);
    await noBlur(context);
    await noFilePickers(context);
    if (consented) await seedConsent(context);
    if (open) await openSections(context);
    if (displayFont) await context.addInitScript((id) => {
      try {
        if (localStorage.getItem('phosphor.displayFont') === null) localStorage.setItem('phosphor.displayFont', id);
      } catch { /* about:blank has no storage */ }
    }, displayFont);
    await context.route('http://localhost:8787/**', (route) => route.abort());
    await context.routeWebSocket('ws://localhost:8787/**', (ws) => ws.close());
    await use(context);
    await flushCoverage();
    for (const flush of others.splice(0)) await flush();   // a second person's browser the test left open
  },
  coverageOut: [async ({}, use, workerInfo) => { // eslint-disable-line no-empty-pattern
    await use();
    if (COVERAGE) writeCoverage(workerInfo.workerIndex);
  }, { scope: 'worker', auto: true }],
  page: async ({ page, expectedRefusal }, use) => {
    const refused = [];
    page.on('console', (m) => { if (m.text().includes('Content Security Policy') && !expectedRefusal?.test(m.text())) refused.push(m.text()); });
    await use(page);
    base.expect(refused).toEqual([]);
  },
});

// A second person's browser, in a spec that has one, who's been asked too. Its coverage is read when the test ends.
const others = [];
export async function otherBrowser(browser) {
  const context = await browser.newContext();
  others.push(watchCoverage(context));
  await noBlur(context);
  await noFilePickers(context);
  await seedConsent(context);
  return context;
}

export const fixture = (path) => fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));

// The workspace's file input (images and projects), not the Font field's.
// The start screen itself: there when nothing is open.
export const zeroState = (page) => page.locator('article.zero-state');
export const imageInput = (page) => page.locator('input.open-input');

// The app with an image loaded, on the ANSI tab, with Layer 1 picked: a picture opens with only the base, picked, and
// the flows here draw on a layer above it, added with Add layer and then as if the picture had opened with it: nothing
// to undo, nothing unsaved. A page that has the app open is reopened as a new tab
// would be: a tab's document comes back on a reload, so the tab forgets it first (a page still at
// about:blank has no storage to forget).
export async function openApp(page, image = 'images/gradient.png') {
  if (page.url() !== 'about:blank') await page.evaluate(() => sessionStorage.removeItem('phosphor-autosave-document'));
  await page.goto('/');
  await imageInput(page).setInputFiles(fixture(image));
  await tab(page, 'ANSI').click();
  await settled(page);
  await pickLayer(page, 'Layer 1');
  await store(page, 'project', (p) => { p.clearHistory(); p.markSaved(); });
}

// The palette layer, opened on its Fonts page by the Font field's Manage fonts.
export async function fontsPage(page) {
  await page.getByRole('button', { name: 'Manage fonts' }).click();
  return page.locator('.palette-layer');
}

// A font loaded with the Fonts page's + Load button: a file's path, or its name, type and bytes.
export async function loadFont(page, file) {
  const layer = await fontsPage(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), layer.getByRole('button', { name: '+ Load' }).click()]);
  await chooser.setFiles(file);
}

// A file dropped on the drop zone: the drop event alone, with no drag over it first.
export async function dropFile(page, bytes, name) {
  await page.evaluate(([bytes, name]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], name));
    document.querySelector('article.drop-zone').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [[...bytes], name]);
}

// Drop a file on the element at a selector, at a page point (or its middle), as dragging one from the desktop does.
export async function dropOn(page, selector, bytes, name, at = null, type = '') {
  await page.evaluate(([selector, bytes, name, at, type]) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type }));
    const target = document.querySelector(selector), box = target.getBoundingClientRect();
    const point = at ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true, clientX: point.x, clientY: point.y }));
    }
  }, [selector, [...bytes], name, at, type]);
}

// Save or export through the save dialog: the button, then the dialog's Save/Export; the download.
export async function saveAs(page, button, { name } = {}) {
  await page.getByRole('button', { name: button }).click();
  const dialog = page.getByRole('dialog');
  if (name !== undefined) await dialog.getByRole('textbox', { name: 'File name' }).fill(name);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /^(Save|Export)$/ }).click()]);
  return download;
}

// The Marketplace as the page sees it, answered here: `list` at /plugins.json, and from raw GitHub `files`, by their path
// after RAW (anything else there not found).
export const RAW = 'https://raw.githubusercontent.com/';
export async function routeMarket(page, list, files) {
  await page.route('**/plugins.json', (route) => route.fulfill({ json: list }));
  await page.route(`${RAW}**`, (route) => {
    const body = files[route.request().url().slice(RAW.length)];
    return body === undefined ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ body, contentType: 'text/plain' });
  });
}

// The settings panel's project menu (its trigger is the project's name), opened, and `item` picked in it when given.
export const projectMenuTrigger = (page) => page.locator('aside.control-panel .project-menu .dropdown-trigger');
// The name is scrolled to first, and the scroll heard, as a person's would be: the scroll a click brings the trigger
// into view with arrives a frame after the menu opens, and closes it.
export async function projectMenu(page, item) {
  await projectMenuTrigger(page).scrollIntoViewIfNeeded();
  await frames(page);
  await projectMenuTrigger(page).click();
  if (item) await page.locator('.project-menu .dropdown-content').getByRole('button', { name: item, exact: true }).click();
}

// The × beside the project's name: Close project.
export async function closeProject(page) {
  const close = page.locator('aside.control-panel .project-menu').getByRole('button', { name: 'Close project', exact: true });
  await close.scrollIntoViewIfNeeded();
  await close.click();
}

// An editor tab: PIXEL, ANSI, SAUCE or SOCIAL.
// Settings > Plugins, opened from the settings panel's foot.
export async function openPlugins(page) {
  await page.getByRole('button', { name: 'Settings…' }).click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Plugins', exact: true }).click();
}
export const tab = (page, label) => page.getByRole('tab', { name: label, exact: true });

// A layer picked in LAYERS, as the tabs follow: 'Vector 1' (the default) is VECTOR, added with Add vector layer when the
// drawing has none (above the layer picked); 'Layer 1' is back to PIXEL or ANSI, added with Add layer when the drawing
// has none (a new drawing has only the base). A folded side panel is folded again after, so the canvas keeps its size (a
// phone's, over the art, is shut again after). A row already picked isn't clicked again: a click on its name would rename it.
const pickRow = async (list, name) => {
  const row = list.locator('li button.pick', { hasText: name });
  if (name === 'Vector 1' && !await row.count()) return list.getByRole('button', { name: 'Add vector layer' }).click();
  if (name === 'Layer 1' && !await row.count()) return list.getByRole('button', { name: 'Add layer', exact: true }).click();
  if (await row.getAttribute('aria-pressed') !== 'true') await row.click();
};
export async function pickLayer(page, name = 'Vector 1') {
  const panel = page.locator('.side-panel');
  const open = page.getByRole('button', { name: 'Expand panel' });
  const folded = await open.isVisible();
  if (folded) await open.click();
  await panel.getByRole('tab', { name: 'Layers' }).click();
  await pickRow(panel, name);
  if (folded) await page.getByRole('button', { name: 'Collapse panel' }).click();
}

// The theme the page is in: its <html>'s data-theme.
export const theme = (page) => page.locator('html').getAttribute('data-theme');

// Nothing open: the start screen, with no tab selected.
export async function startScreen(page) {
  await expect(zeroState(page)).toBeAttached();
  await expect(page.locator('.tab-list').getByRole('tab', { selected: true })).toHaveCount(0);   // the editor's tabs (the side panel's are its own)
}

// The record autosave keeps of the open document, without its bytes; null until it's written.
export async function autosaveRecord(page) {
  const id = await store(page, 'project', (p) => p.documentId);
  return page.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open('phosphor-autosave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction('documents').objectStore('documents').get(id);
      get.onsuccess = () => {
        db.close();
        resolve(get.result ? { ...get.result, rest: null } : null);
      };
    };
  }), id);
}

// Autosave has written the open document, so a reload can bring it back. Its first write is a second after the
// document opens: a reload before that hangs on the write as the page goes, which a slow runner can lose. changed: and
// a change since it opened (a layer added, say), which is written a second after it's made.
export const autosaved = (page, { changed = false } = {}) => expect.poll(async () => {
  const record = await autosaveRecord(page);
  return !!record && !(changed && record.asOpened);
}).toBe(true);

// A store's state, or an expression over it: store(page, 'project', (p) => p.cells.length).
export function store(page, name, read = (s) => s.$state) {
  return page.evaluate(([name, source]) => {
    const pinia = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia;
    return new Function('s', `return (${source})(s)`)(pinia._s.get(name));
  }, [name, typeof read === 'string' ? read : read.toString()]);
}

// Two animation frames gone by: what a resize or a scroll sends goes out before a frame's callbacks.
export const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

// The workspace store's state, or an expression over it: ws(page, (w) => w.ansiZoom).
export const ws = (page, read) => store(page, 'workspace', read);

// The tool in hand, by its id.
export const tool = (page) => store(page, 'workspace', (w) => w.activeTool);

// No render queued or running, nor an upper layer's Floyd–Steinberg waiting to settle (settleLater).
export async function settled(page) {
  await page.waitForFunction(() => {
    const p = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('project');
    return p.image && p.cells.length && !p._renderQueued && !p._rendering && !p._settling;
  });
}

// The ANSI view's scrolling box.
export const scroller = (page) => page.locator('.ansi-editor > article');

// The page position of a cell's center in the ANSI view (half: 0 top, 1 bottom, or the middle).
export async function cellPoint(page, col, row, half) {
  const box = await page.locator('.ansi-editor .display').boundingBox();
  const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
  const w = box.width / cols, h = box.height / rows;
  return { x: box.x + (col + 0.5) * w, y: box.y + (row + (half === undefined ? 0.5 : half * 0.5 + 0.25)) * h };
}

// The PIXEL view's box, once the view is placed. It mounts on each visit to the tab and, a frame later, centers itself
// or goes back to where it was, recording its scroll: until then the canvas is not where it will be, and may be off
// the page.
export async function pixelBox(page) {
  await page.waitForFunction(() => {
    const view = document.querySelector('.pixel-display')?.closest('article');
    const w = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('workspace');
    return !!view && view.scrollLeft === w.inputScrollX && view.scrollTop === w.inputScrollY;
  });
  return page.locator('.pixel-display').boundingBox();
}

// The page position of a grid pixel's center in the PIXEL view.
export async function pixelPoint(page, x, y) {
  const box = await pixelBox(page);
  const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: p.rows }));
  return { x: box.x + (x + 0.5) * (box.width / cols), y: box.y + (y + 0.5) * (box.height / rows) };
}

// Touch points through the DevTools protocol (the touchscreen API only taps): touch(type, ...points), a point's id its
// place in the list. Each call is sent at once, without waiting for the one before, so a pinch's second finger lands as
// quickly as a real one.
export async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  return (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(({ x, y }, id) => ({ x, y, id })) });
}

// A mouse wheel turned with Ctrl held: a zoom, at the pointer.
export async function ctrlWheel(page, deltaY) {
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
}

export async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

// A row's characters, cols c0..c1 (a wide character's trail adds nothing).
export const chars = (page, row, c0, c1) => store(page, 'project', `(p) => p.cells.slice(${row} * p.cols + ${c0}, ${row} * p.cols + ${c1} + 1).filter((c) => c.wide !== 'trail').map((c) => c.char).join('')`);

// A row's colors, cols c0..c1: each cell's foreground and background, as one string.
export const colors = (page, row, c0, c1) => store(page, 'project', `(p) => p.cells.slice(${row} * p.cols + ${c0}, ${row} * p.cols + ${c1} + 1).map((c) => c.fg.hex + c.bg.hex)`);

// The colors the cells use, foreground and background, each once, sorted.
export const cellColors = (page) => store(page, 'project', (p) => [...new Set(p.cells.flatMap((c) => [c.fg.hex, c.bg.hex]))].sort());

// Every cell's character and colors as one string: what shows, to compare before and after, or on two pages.
export const cells = (page) => store(page, 'project', (p) => p.cells.map((c) => c.char + c.fg.hex + c.bg.hex).join('|'));

// Whether the text input that types into the cells has focus. It has it again after a dialog or the color box closes, so
// input methods keep typing into cells and Space types instead of picking up the hand.
export const typingFocused = (page) => page.evaluate(() => document.activeElement?.dataset?.textInput !== undefined);

// Whether anything is drawn on the cells layers or the vector layer.
export const hasEdits = (page) => store(page, 'project', (p) => p.hasEdits);

// A Pencil line across a row, cols 4 to 14, its top halves.
export async function drawLine(page, row) {
  await page.getByRole('button', { name: 'Pencil' }).click();
  await drag(page, await cellPoint(page, 4, row, 0), await cellPoint(page, 14, row, 0));
}

// Edit Mode with the cursor at a cell, its text input focused (it takes focus a moment after the click).
export async function editAt(page, col, row) {
  await page.getByRole('button', { name: 'Edit Mode' }).click();
  const at = await cellPoint(page, col, row);
  await page.mouse.click(at.x, at.y);
  await page.getByRole('textbox', { name: 'Type into the canvas' }).waitFor();
  await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
}

// Types at a cell, and the run of typing ends.
export async function typeAt(page, col, row, text) {
  await editAt(page, col, row);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
}

// The screen's RGBA bytes over a page rect (the e2e browser runs at deviceScaleFactor 1), decoded
// by the browser.
export async function screenPixels(page, clip) {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (png) => {
    // Not fetch() of a data: URL, which the page's Content-Security-Policy refuses.
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(0, 0, image.width, image.height).data);
  }, png);
}

// The screen's [r, g, b] at a page point.
export async function screenPixel(page, x, y) {
  const [r, g, b] = await screenPixels(page, { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 });
  return [r, g, b];
}
