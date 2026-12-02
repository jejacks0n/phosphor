// The chips a drawing's codes are drawn as while they're shown (CodeChips.vue): a typed code's over its own cells, any
// other code's above the cell it comes before; and the ANSI view (its DOM renderer) showing spaces where a code is
// while they're hidden, and the chip once shown, with the document's cells never touched. A kept chip opens as a text box,
// drags to another cell, and a new one is placed.
import { test, expect, afterEach, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, settle, PATIENT } from '../support/app.js';
import { serveMarket } from '../support/servedMarket.js';
import CodeChips from '@/components/CodeChips.vue';
import PluginOffer from '@/components/PluginOffer.vue';
import AnsiEditor from '@/components/AnsiEditor.vue';
import { useDrawingStore } from '@/store/DrawingStore';
import { usePluginStore } from '@/store/PluginStore';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { closeToast, toastMessage } from '@/composables/useToast';

let app = null, host = null, workspaceKept = null, pinia = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  if (workspaceKept) workspaceKept.ansiRenderer = 'canvas'; // kept in this browser's storage, for the tests after
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the registry outlives a Pinia
  app = host = workspaceKept = pinia = null;
  closeToast();
  vi.restoreAllMocks();
});

const chip = (place) => host.querySelector(`.code-chip[data-place="${place}"]`);
const box = (el) => [el.style.left, el.style.top, el.style.width, el.style.height];
const placed = (el) => [el.style.left, el.style.top]; // a kept chip's place; its size is a look
const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

// A drawing with the official Synchronet plugin on, which a code typed in the box is asked of (or off: synchronet false).
async function drawing({ synchronet = true, cols = 12, rows = 6 } = {}) {
  await ownDatabase('phosphor-plugins', 'code-chips')(); // before any store is made
  ownHangMark('code-chips');
  const stores = await createTestApp();
  if (synchronet) {
    ({ pinia } = stores);
    await onSynchronet({ pinia });
  }
  await stores.project.setBlankCanvas({ withLayer: true, cols, rows }); // 6 grid rows are 3 lines
  return stores;
}
const typed = [{ col: 1, row: 1, length: 4, text: '@AB@' }];
const place = (col, row) => ({ left: `${col * 8}px`, top: `${row * 16}px` });

async function mountChips(stores, props = {}) {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => [ // with the question a code no plugin keeps leads to, as EditWorkspace mounts it
    h(CodeChips, { typed, cell: { width: 8, height: 16 }, place, coordsAt: () => null, ...props }),
    stores.workspace.pluginOffer && h(PluginOffer, { opener: () => () => {} }),
  ] })
    .use(stores.pinia).use(i18n);
  app.mount(host);
  await nextTick();
}
function withCodes({ project, workspace }) {
  project.setCodeKinds('ctrlA at');
  project.codes = {
    ...project.codes,
    '4,1': Object.freeze({ text: '^A,^A,' }),
    '2,0': Object.freeze({ text: '^AP' }),
    '11,2': Object.freeze({ text: '^A"tide.msg' }),
    '0,3': Object.freeze({ text: '^A~' }), // the end of the screen can't be made by hand
  };
  workspace.codesShown = true;
}

test('nothing is drawn while the codes are hidden, or in a drawing with none', async () => {
  const stores = await drawing();
  stores.workspace.codesShown = true;
  await mountChips(stores);
  expect(host.querySelector('.code-chips')).toBeNull(); // shown, but the drawing has no codes
  stores.project.setCodeKinds('ctrlA at');
  stores.workspace.codesShown = false;
  await nextTick();
  expect(host.querySelector('.code-chips')).toBeNull(); // codes, but hidden
  stores.workspace.codesShown = true;
  await nextTick();
  expect(host.querySelector('.code-chips')).not.toBeNull();
});

test('a typed code\'s chip lies over exactly its own cells and takes no press', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  expect([chip('1,1').className.includes('typed'), chip('1,1').textContent, box(chip('1,1'))]).toEqual([true, '@AB@', ['8px', '16px', '32px', '16px']]);
  expect(getComputedStyle(chip('1,1')).pointerEvents).toBe('none');
});

// The chip's dark edge takes no room: each character is over its own cell and the last isn't cut off past the edge.
test('a chip\'s characters lie each over its own cell, all inside the chip', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  for (const place of ['1,1', '4,1']) {
    const outer = chip(place).getBoundingClientRect();
    const lefts = [...chip(place).querySelectorAll('span')].map((span) => span.getBoundingClientRect().left - outer.left);
    const last = chip(place).querySelector('span:last-child').getBoundingClientRect();
    expect([lefts, last.right <= outer.right]).toEqual([lefts.map((_, i) => i * 8), true]);
  }
});

test('a kept code\'s chip sits above the cell it comes before, holding its text', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  expect(chip('4,1').className.includes('kept')).toBe(true);
  expect([chip('4,1').textContent, placed(chip('4,1'))]).toEqual(['^A,^A,', ['32px', '0px']]); // one row up
});

test('on the top row it sits below; past the right edge it\'s pulled in; the end of the screen is in the last corner', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  expect(placed(chip('2,0'))).toEqual(['16px', '16px']); // below row 0
  expect(placed(chip('11,2'))).toEqual(['8px', '16px']); // eleven wide, ending at the art's right edge (96px)
  expect(placed(chip('0,3'))).toEqual(['68px', '32px']); // on the last row, beside its pole on the right edge
});

test('a record off the grid has no chip', async () => {
  const stores = await drawing();
  withCodes(stores);
  stores.project.codes = { ...stores.project.codes, '40,9': Object.freeze({ text: '^AP' }) };
  await mountChips(stores);
  expect(chip('40,9')).toBeNull();
});

test('in the ANSI view a typed code is spaces while hidden and a chip once shown, and the cells keep it', async () => {
  const stores = await drawing();
  const { project, workspace, pinia } = stores;
  workspaceKept = workspace;
  workspace.ansiRenderer = 'dom';
  type(project, 1, 0, '@AB@');
  project.setCodeKinds('ctrlA at');
  await settle(project);
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: 'output' }) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  const cellsText = () => project.cells.slice(1, 5).map((c) => c.char).join('');
  await expect.poll(() => host.querySelector('pre')?.textContent.length > 0, { timeout: 10_000 }).toBe(true);
  expect(host.querySelector('pre').textContent).not.toContain('@AB@');
  expect(host.querySelector('pre').textContent.split('\n')[0].slice(1, 5)).toBe('    ');
  expect(host.querySelector('.code-chip')).toBeNull();
  expect(cellsText()).toBe('@AB@');
  workspace.codesShown = true;
  await expect.poll(() => host.querySelector('pre').textContent.includes('@AB@'), { timeout: 10_000 }).toBe(true);
  expect(host.querySelector('.code-chip.typed')?.textContent).toBe('@AB@');
  expect(cellsText()).toBe('@AB@');
});

test('hidden, a percent code\'s cells are blank at its width, and shown it\'s a chip', async () => {
  const { project, workspace, pinia } = await drawing();
  workspaceKept = workspace;
  workspace.ansiRenderer = 'dom';
  type(project, 1, 0, '%UNx');
  project.setCodeKinds('percent');
  await settle(project);
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: 'output' }) }).use(pinia).use(i18n);
  app.mount(host);
  const row0 = () => host.querySelector('pre')?.textContent.split('\n')[0].slice(1, 5);
  await expect.poll(row0, { timeout: 10_000 }).toBe('   x');
  expect(host.querySelector('.code-chip')).toBeNull();
  workspace.codesShown = true;
  await expect.poll(row0, { timeout: 10_000 }).toBe('%UNx');
  expect(host.querySelector('.code-chip.typed')?.textContent).toBe('%UN');
  expect(project.cells.slice(1, 5).map((c) => c.char).join('')).toBe('%UNx');
  workspace.codesShown = false;
  await expect.poll(row0, { timeout: 10_000 }).toBe('   x');
  project.codeKinds = 'at'; // the same cells, percent off as an undo or a host's settings leave it: its text again
  await expect.poll(row0, { timeout: 10_000 }).toBe('%UNx');
});

test('with ctrlA off the kept chips aren\'t shown, a typed one is, and a box opened still is', async () => {
  const { project, workspace } = await chipsWithCodes();
  expect([!!chip('4,1'), !!chip('2,0')]).toEqual([true, true]);
  project.setCodeKinds('at');
  await ticks();
  expect([chip('4,1'), chip('2,0'), chip('11,2'), chip('0,3'), chip('1,1')?.className.includes('typed')]).toEqual([null, null, null, null, true]);
  workspace.codeDraft = { col: 5, row: 2 };
  await ticks();
  expect(input()?.closest('.code-chip').dataset.place).toBe('5,2');
});

test('hidden changes the ANSI tab alone: on VECTOR a typed code is its text, and back on ANSI it\'s spaces again', async () => {
  const { project, workspace, pinia } = await drawing();
  workspaceKept = workspace;
  workspace.ansiRenderer = 'dom';
  type(project, 1, 0, '@AB@');
  project.setCodeKinds('ctrlA at');
  await settle(project);
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: workspace.editorTab }) }).use(pinia).use(i18n);
  app.mount(host);
  const row0 = () => host.querySelector('pre')?.textContent.split('\n')[0].slice(1, 5);
  await expect.poll(row0, { timeout: 10_000 }).toBe('    ');
  workspace.editorTab = 'vector';
  await expect.poll(row0, { timeout: 10_000 }).toBe('@AB@');
  workspace.editorTab = 'output';
  await expect.poll(row0, { timeout: 10_000 }).toBe('    ');
});

test('placing ends when the chips stop being shown: leaving the ANSI tab', async () => {
  const { project, workspace, pinia } = await drawing();
  project.setCodeKinds('ctrlA at');
  workspace.editorTab = 'output';
  workspace.codesShown = true;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: workspace.editorTab }) }).use(pinia).use(i18n);
  app.mount(host);
  workspace.placingCode = true;
  await expect.poll(() => !!host.querySelector('.code-place'), { timeout: 10_000 }).toBe(true);
  workspace.editorTab = 'vector';
  await nextTick();
  await nextTick();
  expect(workspace.placingCode).toBe(false);
  workspace.editorTab = 'output';
  await nextTick();
  expect(host.querySelector('.code-place')).toBeNull();
});

// A kept chip pressed, dragged and placed: presses are real events on the chip, the pointer followed on the window, and
// coordsAt maps a client point to the grid (half-cells down) as the editor's does, a cell 8 by 16.
const coordsAt = (e) => ({ x: e.clientX / 8, y: e.clientY / 8 });
const at = (col, row) => [col * 8 + 2, row * 16 + 2];
const down = (el, [x, y]) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: y }));
const onWindow = (type, [x, y]) => window.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y }));
const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
const input = () => host.querySelector('.code-chip input');
const ticks = async () => { await nextTick(); await nextTick(); };
async function click(place) {
  down(chip(place), at(0, 0));
  onWindow('pointerup', at(0, 0));
  await ticks();
}
// A drag from a point on the chip by whole cells (8 px) and lines (16 px), and a few pixels off them, as a hand is.
const START = [100, 100];
const by = (cols, lines, [x, y] = [3, -5]) => [START[0] + cols * 8 + x, START[1] + lines * 16 + y];
async function dragBy(place, cols, lines, { cancel = false } = {}) {
  down(chip(place), START);
  onWindow('pointermove', by(cols, lines));
  await nextTick();
  if (cancel) escape();
  onWindow('pointerup', by(cols, lines));
  await ticks();
}
async function typeIn(text) {
  input().value = text;
  input().dispatchEvent(new Event('input'));
  await nextTick();
}
async function key(name) {
  input().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  await ticks();
}
async function chipsWithCodes() {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores, { coordsAt });
  return stores;
}

// A kept chip is a flag on a pole: the pole stands on the left edge of the cell the code comes before, wherever the chip
// is; the end of the screen's on the last cell's right edge. Pointing at the chip, its box open or a drag lights that
// cell (the one it will land on, dragged). Places only: their sizes are a look.
const poles = (place) => host.querySelectorAll(`.code-pole[data-place="${place}"]`);
const pole = (place) => placed(poles(place)[0]);
const lit = () => host.querySelector('.code-cell');

test('a kept chip stands on a pole at the left edge of the cell it comes before, the end of the screen\'s at the last cell\'s right edge', async () => {
  await chipsWithCodes();
  for (const place of ['4,1', '2,0', '11,2', '0,3']) expect(poles(place).length).toBe(1);
  expect(pole('4,1')).toEqual(['32px', '16px']); // hanging from the chip above
  expect([pole('2,0'), chip('2,0').style.top]).toEqual([['16px', '0px'], '16px']); // rising from the chip below
  expect(pole('11,2')).toEqual(['88px', '32px']); // under the chip pulled in, not at its left end
  expect(chip('11,2').style.left).not.toBe('88px');
  const end = poles('0,3')[0].style;
  expect([parseFloat(end.left) + parseFloat(end.width), end.top]).toEqual([96, '32px']);
  expect(poles('1,1').length).toBe(0); // a typed code's chip has none
  expect(getComputedStyle(poles('4,1')[0]).pointerEvents).toBe('none');
});

test('pointing at a kept chip lights the cell it comes before, and leaving puts it out', async () => {
  const { workspace } = await chipsWithCodes();
  expect(lit()).toBeNull();
  chip('4,1').dispatchEvent(new PointerEvent('pointerenter'));
  await nextTick();
  expect(placed(lit())).toEqual(['32px', '16px']);
  chip('4,1').dispatchEvent(new PointerEvent('pointerleave'));
  await nextTick();
  expect(lit()).toBeNull();
  chip('0,3').dispatchEvent(new PointerEvent('pointerenter'));
  await nextTick();
  expect([placed(lit()), lit().classList.contains('end')]).toEqual([['88px', '32px'], true]); // the last cell's right edge
  workspace.codesShown = false; // hidden under the pointer: shown again, nothing is pointed at
  await nextTick();
  workspace.codesShown = true;
  await ticks();
  expect(lit()).toBeNull();
});

test('an open box lights its cell, and a drag the cell it will land on, its pole there too', async () => {
  const { workspace } = await chipsWithCodes();
  workspace.codeDraft = { col: 2, row: 0 };
  await ticks();
  expect(placed(lit())).toEqual(['16px', '0px']);
  workspace.codeDraft = null;
  await ticks();
  expect(lit()).toBeNull();
  down(chip('4,1'), START);
  onWindow('pointermove', by(5, 1));
  await nextTick();
  expect([placed(lit()), pole('4,1')]).toEqual([['72px', '32px'], ['72px', '32px']]);
  escape();
  onWindow('pointerup', by(5, 1));
  await ticks();
  expect([lit(), pole('4,1')]).toEqual([null, ['32px', '16px']]);
});

test('a press that doesn\'t move opens a kept chip as a text box; Enter keeps it, Escape leaves it, empty removes it', async () => {
  const { project, workspace } = await chipsWithCodes();
  await click('4,1');
  expect(input().value).toBe('^A,^A,');
  expect(document.activeElement).toBe(input());
  await typeIn('^AP');
  await key('Enter');
  expect(project.codes['4,1']).toEqual({ text: '^AP' });
  expect([input(), workspace.codeDraft]).toEqual([null, null]);
  project.undo();
  expect(project.codes['4,1']).toEqual({ text: '^A,^A,' });
  project.redo();
  await ticks();

  await click('4,1');
  await typeIn('x');
  await key('Escape');
  expect([input(), project.codes['4,1']]).toEqual([null, { text: '^AP' }]);

  await click('4,1');
  await typeIn('');
  await key('Enter');
  expect(input()).toBeNull();
  expect(project.codes['4,1']).toBeUndefined();
});

test('a text that isn\'t a code is refused with a line saying so, and the box stays open', async () => {
  const { project } = await chipsWithCodes();
  await click('4,1');
  await typeIn('^AR');
  await key('Enter');
  expect(chip('4,1').querySelector('.refused').getAttribute('role')).toBe('alert');
  expect(input()).not.toBeNull();
  expect(project.codes['4,1']).toEqual({ text: '^A,^A,' });
});

test('with no plugin on to keep a code, Enter asks to install the one that would (with none to offer, says so), and installing it keeps the code; an older one off is updated', async () => {
  const { fetched } = serveMarket();
  const list = fetched.getMockImplementation();
  fetched.mockImplementation(async () => { throw new TypeError('Failed to fetch'); }); // the Marketplace unreachable
  const stores = await drawing({ synchronet: false });
  ({ pinia } = stores); // the plugin installed here is dropped after
  withCodes(stores);
  await mountChips(stores, { coordsAt });
  await click('4,1');
  await typeIn('^AP');
  await key('Enter');
  await vi.waitFor(() => expect(toastMessage.value).toBeTruthy(), PATIENT);
  expect([input(), stores.project.codes['4,1'], stores.workspace.pluginOffer]).toEqual([null, { text: '^A,^A,' }, null]);

  fetched.mockImplementation(list);
  await click('4,1');
  await typeIn('^AP');
  await key('Enter');
  await vi.waitFor(() => expect(stores.workspace.pluginOffer?.offer.kind).toBe('install'), PATIENT);
  expect([input(), stores.project.codes['4,1'], stores.workspace.pluginOffer.code]).toEqual([null, { text: '^A,^A,' }, { col: 4, row: 1, text: '^AP' }]);
  await nextTick();
  document.querySelector('button.choice').click();
  await vi.waitFor(() => expect(stores.project.codes['4,1']).toEqual({ text: '^AP' }), PATIENT);
  expect([usePluginStore(pinia).pluginState(SYNCHRONET), stores.workspace.pluginOffer]).toEqual(['on', null]);

  // Synchronet 1.0 from the Marketplace, off: it keeps no codes, so it's updated, not turned on
  const plugins = usePluginStore(pinia), { listing } = plugins.plugins.find(({ id }) => id === SYNCHRONET);
  const { readManifest } = await import('@/plugins/manifest');
  const manifest10 = readManifest(JSON.stringify((await import('../fixtures/plugins/synchronet-1.0/phosphor-plugin.json')).default));
  await plugins.install(manifest10, { script: (await import('../fixtures/plugins/synchronet-1.0/synchronet.js?raw')).default, listing });
  await plugins.setEnabled(SYNCHRONET, false);
  await click('4,1');
  await typeIn('^A,');
  await key('Enter');
  await vi.waitFor(() => expect(stores.workspace.pluginOffer?.offer.kind).toBe('update'), PATIENT);
  await nextTick();
  document.querySelector('button.choice').click();
  await vi.waitFor(() => expect(stores.project.codes['4,1']).toEqual({ text: '^A,' }), PATIENT);
  expect([plugins.pluginState(SYNCHRONET), plugins.plugins.find(({ id }) => id === SYNCHRONET).manifest.phosphor]).toEqual(['on', 4]);
});

test('leaving the box keeps a good text and drops a bad one', async () => {
  const { project } = await chipsWithCodes();
  await click('4,1');
  await typeIn('^AP');
  input().dispatchEvent(new FocusEvent('blur'));
  await ticks();
  expect([input(), project.codes['4,1']]).toEqual([null, { text: '^AP' }]);
  await click('4,1');
  await typeIn('hi');
  input().dispatchEvent(new FocusEvent('blur'));
  await ticks();
  expect([input(), project.codes['4,1']]).toEqual([null, { text: '^AP' }]);
});

test('a press that moves carries the chip by whole cells, and its code lands that many cells away; Escape puts it back', async () => {
  const { project } = await chipsWithCodes();
  down(chip('4,1'), START);
  onWindow('pointermove', by(5, 1));
  await nextTick();
  expect(chip('4,1').style.transform).toBe('translate(40px, 16px)'); // drawn where it will land, snapped to the cells
  onWindow('pointerup', by(5, 1));
  await ticks();
  expect([project.codes['9,2'], project.codes['4,1'], input()]).toEqual([{ text: '^A,^A,' }, undefined, null]);
  project.undo();
  expect([project.codes['9,2'], project.codes['4,1']]).toEqual([undefined, { text: '^A,^A,' }]);
  await ticks();

  await dragBy('4,1', 5, 1, { cancel: true });
  expect([project.codes['9,2'], project.codes['4,1'], input()]).toEqual([undefined, { text: '^A,^A,' }, null]);
  expect(chip('4,1').style.transform).toBe('');
});

test('a drag that goes out and comes back to where it began moves nothing and makes no undo step', async () => {
  const { project } = await chipsWithCodes();
  const [codes, version] = [project.codes, project.history.version];
  down(chip('4,1'), START);
  onWindow('pointermove', by(3, 1));
  await nextTick();
  onWindow('pointermove', by(0, 0, [1, 2]));
  await nextTick();
  expect(chip('4,1').style.transform).toBe('translate(0px, 0px)');
  onWindow('pointerup', by(0, 0, [1, 2]));
  await ticks();
  expect([project.codes, project.history.version, input()]).toEqual([codes, version, null]);
});

test('dropped on another chip, the two are one, the moved one\'s codes after', async () => {
  const { project } = await chipsWithCodes();
  await dragBy('2,0', 2, 1); // from 2,0 to 4,1
  expect([project.codes['4,1'], project.codes['2,0']]).toEqual([{ text: '^A,^A,^AP' }, undefined]);
});

test('dropped where the two can\'t join, the chip goes back', async () => {
  const { project } = await chipsWithCodes();
  project.codes = { ...project.codes, '4,1': Object.freeze({ text: '^A`' }) };
  await nextTick();
  await dragBy('2,0', 2, 1);
  expect([project.codes['4,1'], project.codes['2,0']]).toEqual([{ text: '^A`' }, { text: '^AP' }]);
  expect(chip('2,0').style.transform).toBe('');
});

test('for an artist a chip neither opens nor moves, and says why', async () => {
  const { project } = await chipsWithCodes();
  project._sharing = { role: 'artist' };
  await nextTick();
  expect(chip('4,1').title).toBe(useDrawingStore().hostOnly);
  await click('4,1');
  expect(input()).toBeNull();
  await dragBy('4,1', 5, 1);
  expect([project.codes['4,1'], project.codes['9,2']]).toEqual([{ text: '^A,^A,' }, undefined]);
});

test('while a code is being placed, the next press on the art opens an empty chip there; Escape calls it off', async () => {
  const { project, workspace } = await chipsWithCodes();
  workspace.placingCode = true;
  await nextTick();
  down(host.querySelector('.code-place'), at(6, 1));
  await ticks();
  expect(workspace.placingCode).toBe(false);
  expect(host.querySelector('.code-place')).toBeNull();
  expect([input().closest('.code-chip').dataset.place, input().value]).toEqual(['6,1', '']);
  await typeIn(',');
  await key('Enter');
  expect(project.codes['6,1']).toEqual({ text: '^A,' });

  workspace.placingCode = true;
  await nextTick();
  const editorKeys = vi.fn(); // the editor's own keys, on the window, never hear it
  window.addEventListener('keydown', editorKeys);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  window.removeEventListener('keydown', editorKeys);
  await ticks();
  expect([workspace.placingCode, host.querySelector('.code-place'), input()]).toEqual([false, null, null]);
  expect(editorKeys).not.toHaveBeenCalled();
});

test('a draft opens the chip at its place, and one there already opens with its text', async () => {
  const { workspace } = await chipsWithCodes();
  workspace.codeDraft = { col: 4, row: 1 };
  await ticks();
  expect(input().value).toBe('^A,^A,');
  expect(input().getAttribute('maxlength')).toBe('256');
});

test('placing ends when the codes are hidden, and the Escapes after it are the editor\'s', async () => {
  const { workspace } = await chipsWithCodes();
  workspace.placingCode = true;
  await nextTick();
  workspace.codesShown = false;
  await ticks();
  expect(workspace.placingCode).toBe(false);
  const editorKeys = vi.fn();
  window.addEventListener('keydown', editorKeys);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  window.removeEventListener('keydown', editorKeys);
  expect(editorKeys).toHaveBeenCalledTimes(1);
  workspace.codesShown = true;
  await ticks();
  expect(host.querySelector('.code-place')).toBeNull();
});

test('while placing, a right or middle press places nothing', async () => {
  const { workspace } = await chipsWithCodes();
  workspace.placingCode = true;
  await nextTick();
  for (const button of [1, 2]) host.querySelector('.code-place').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button, clientX: 50, clientY: 18 }));
  await ticks();
  expect([workspace.placingCode, workspace.codeDraft, input()]).toEqual([true, null, null]);
});

test('the chip being edited is in front of the chips it covers', async () => {
  const stores = await drawing();
  withCodes(stores);
  stores.project.codes = { ...stores.project.codes, '6,1': Object.freeze({ text: '^AP' }) };
  await mountChips(stores, { coordsAt });
  stores.workspace.codeDraft = { col: 4, row: 1 }; // its box spans 4 to 10, over 6,1's chip
  await ticks();
  const other = chip('6,1').getBoundingClientRect();
  expect(document.elementFromPoint(other.left + 4, other.top + 8)?.closest('.code-chip')?.dataset.place).toBe('4,1');
});

test('with a box open, a press on another chip keeps what was typed and opens that one', async () => {
  const stores = await drawing({ cols: 40, rows: 12 }), { project, workspace } = stores;
  project.setCodeKinds('ctrlA at');
  project.setCode(4, 2, '^A,');
  project.setCode(14, 2, '^AP');
  workspace.codesShown = true;
  await mountChips(stores, { typed: [], coordsAt });
  await userEvent.click(chip('4,2'));
  await ticks();
  expect(document.activeElement).toBe(input());
  await userEvent.keyboard('^A;');
  await userEvent.click(chip('14,2'));
  await ticks();
  expect(project.codes['4,2']).toEqual({ text: '^A;' });
  expect([input()?.closest('.code-chip').dataset.place, input()?.value]).toEqual(['14,2', '^AP']);
});

test('an open box that nothing was typed in follows its record, so an undo isn\'t written back as it closes', async () => {
  const { project } = await chipsWithCodes();
  project.setCode(4, 1, '^AP');
  await click('4,1');
  expect(input().value).toBe('^AP');
  project.undo();
  await ticks();
  expect(input().value).toBe('^A,^A,');
  input().dispatchEvent(new FocusEvent('blur'));
  await ticks();
  expect([input(), project.codes['4,1']]).toEqual([null, { text: '^A,^A,' }]);
  project.redo();
  await click('4,1');
  await typeIn('^A;');
  project.undo();
  await ticks();
  expect(input().value).toBe('^A;'); // typed in: what's typed stays
});

// A new chip's box takes either kind of code: a Ctrl-A code's character (P is read as ^AP), or a code typed in the art,
// which is typed into the cells from its place. A refusal says what a code looks like.
async function newBox(stores, col = 6, row = 1) {
  stores.workspace.codeDraft = { col, row };
  await ticks();
}
const charsAt = (project, col, row, length) => project.cells.slice(row * project.cols + col, row * project.cols + col + length).map((c) => c.char).join('');

test('a box whose text is the character alone keeps it as its code', async () => {
  const stores = await chipsWithCodes();
  for (const [col, typed, text] of [[6, 'P', '^AP'], [8, ',', '^A,']]) {
    await newBox(stores, col);
    await typeIn(typed);
    await key('Enter');
    expect([input(), stores.project.codes[`${col},1`]]).toEqual([null, { text }]);
  }
});

test('a new box kept empty adds nothing, closes, and makes no undo step', async () => {
  const stores = await chipsWithCodes();
  const [codes, version] = [stores.project.codes, stores.project.history.version];
  await newBox(stores);
  await key('Enter');
  expect([input(), stores.workspace.codeDraft, stores.project.codes, stores.project.history.version]).toEqual([null, null, codes, version]);
});

test('a code like @ALIAS@ in a new box is typed into the art from its place, as one undo step', async () => {
  const stores = await chipsWithCodes();
  const { project } = stores;
  await settle(project);
  const before = charsAt(project, 1, 2, 9);
  await newBox(stores, 1, 2);
  await typeIn('@TESTING@');
  await key('Enter');
  await settle(project);
  expect([charsAt(project, 1, 2, 9), project.codes['1,2'], input()]).toEqual(['@TESTING@', undefined, null]);
  expect(project.typedCodeList).toContainEqual({ col: 1, row: 2, length: 9, text: '@TESTING@', kind: 'at' });
  project.undo();
  await settle(project);
  expect(charsAt(project, 1, 2, 9)).toBe(before);
});

test('a code like @ALIAS@ with no room on the row from its place types nothing, and says so', async () => {
  const stores = await chipsWithCodes();
  const { project } = stores;
  await settle(project);
  const [before, version] = [charsAt(project, 6, 1, 6), project.history.version];
  await newBox(stores, 6, 1);
  await typeIn('@TESTING@');
  await key('Enter');
  expect(chip('6,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.noRoom'));
  expect([input()?.value, charsAt(project, 6, 1, 6), project.history.version, project.codes['6,1']]).toEqual(['@TESTING@', before, version, undefined]);
});

test('in a kept chip\'s box a code like @ALIAS@ is refused with a line saying where it goes', async () => {
  const { project } = await chipsWithCodes();
  await click('4,1');
  await typeIn('@TESTING@');
  await key('Enter');
  expect(chip('4,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.typedInArt'));
  expect([input()?.value, project.codes['4,1']]).toEqual(['@TESTING@', { text: '^A,^A,' }]);
});

test('leaving the box keeps what\'s typed as Enter does', async () => {
  const stores = await chipsWithCodes();
  const { project } = stores;
  await newBox(stores);
  await typeIn('P');
  input().dispatchEvent(new FocusEvent('blur'));
  await ticks();
  expect([input(), project.codes['6,1']]).toEqual([null, { text: '^AP' }]);
  await newBox(stores, 1, 2);
  await typeIn('@TESTING@');
  input().dispatchEvent(new FocusEvent('blur'));
  await settle(project);
  expect([input(), charsAt(project, 1, 2, 9), project.codes['1,2']]).toEqual([null, '@TESTING@', undefined]);
  await click('4,1');
  await typeIn('@USER@');
  input().dispatchEvent(new FocusEvent('blur'));
  await ticks();
  expect([input(), project.codes['4,1']]).toEqual([null, { text: '^A,^A,' }]);
});
