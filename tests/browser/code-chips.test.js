// The chips a drawing's codes are drawn as while they're shown (CodeChips.vue): a typed code's over its own cells, any
// other code's above the cell it comes before; and the ANSI view (its DOM renderer) showing spaces where a code is
// while they're hidden, and the chip once shown, with the document's cells never touched. A kept chip opens as a text box,
// drags to another cell, and a new one is placed.
import { describe, test, expect, afterEach, vi } from 'vitest';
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
import { closeToast, toast, toastMessage } from '@/composables/useToast';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { readArtFile } from '@/lib/ArtFile';
import { caughtUp } from '@/lib/colorCodes.js';
import { commandContext, runCommand } from '@/lib/commands';

// The real library, its functions spied on: the color chips' walk over the art is counted (catching up runs only while
// the chips would be drawn).
vi.mock('@/lib/colorCodes.js', { spy: true });
// And the toast, so what's said is counted.
vi.mock('@/composables/useToast', { spy: true });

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

// props: an object, or a function giving one each render (to hand the chips what the store holds, as AnsiEditor does).
async function mountChips(stores, props = {}) {
  host = document.createElement('div');
  document.body.append(host);
  const given = typeof props === 'function' ? props : () => props;
  app = createApp({ render: () => [ // with the question a code no plugin keeps leads to, as EditWorkspace mounts it
    h(CodeChips, { typed, cell: { width: 8, height: 16 }, place, coordsAt: () => null, ...given() }),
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
  type(project, 1, 0, '%UN');
  project.setCodeKinds('ctrlA percent');
  await settle(project);
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: 'output' }) }).use(pinia).use(i18n);
  app.mount(host);
  await nextTick();
  const cellsText = () => project.cells.slice(1, 4).map((c) => c.char).join('');
  await expect.poll(() => host.querySelector('pre')?.textContent.length > 0, { timeout: 10_000 }).toBe(true);
  expect(host.querySelector('pre').textContent).not.toContain('%UN');
  expect(host.querySelector('pre').textContent.split('\n')[0].slice(1, 4)).toBe('   ');
  expect(host.querySelector('.code-chip')).toBeNull();
  expect(cellsText()).toBe('%UN');
  workspace.codesShown = true;
  await expect.poll(() => host.querySelector('pre').textContent.includes('%UN'), { timeout: 10_000 }).toBe(true);
  expect(host.querySelector('.code-chip.typed')?.textContent).toBe('%UN');
  expect(cellsText()).toBe('%UN');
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
  type(project, 1, 0, '%UN');
  project.setCodeKinds('ctrlA percent');
  await settle(project);
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: workspace.editorTab }) }).use(pinia).use(i18n);
  app.mount(host);
  const row0 = () => host.querySelector('pre')?.textContent.split('\n')[0].slice(1, 4);
  await expect.poll(row0, { timeout: 10_000 }).toBe('   ');
  workspace.editorTab = 'vector';
  await expect.poll(row0, { timeout: 10_000 }).toBe('%UN');
  workspace.editorTab = 'output';
  await expect.poll(row0, { timeout: 10_000 }).toBe('   ');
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
  await pointerAway();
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

// With @-codes on, an @-code typed in a new box is a record laid out from its place; with them off it's text in the art.
test('a code like @ALIAS@ in a new box is kept as a record of its own with @-codes on, one undo step; off, it\'s typed in the art and turns no kind on', async () => {
  const stores = await bareChips();
  const { project } = stores;
  project.setCodeKinds('at');
  const last = project.history.last;
  await newBox(stores, 2, 1);
  await typeIn('@ALIAS@');
  await key('Enter');
  await settle(project);
  expect([input(), project.codes, project.codeKinds]).toEqual([null, { '2,1': { text: '@ALIAS@' } }, 'at']);
  expect([host.querySelector('.code-chip.laid')?.textContent, placed(host.querySelector('.code-chip.laid'))]).toEqual(['@ALIAS@', ['16px', '16px']]);
  project.undo();
  await settle(project);
  expect([project.codes, project.history.last]).toEqual([{}, last]);
  project.setCodeKinds('');
  await newBox(stores, 2, 1);
  await typeIn('@ALIAS@');
  await key('Enter');
  await settle(project);
  expect([input(), project.codes, project.codeKinds, charsAt(project, 2, 1, 7)]).toEqual([null, {}, '', '@ALIAS@']);
});

test('with @-codes off, a code like @ALIAS@ with no room on the row from its place types nothing, and says so', async () => {
  const stores = await chipsWithCodes();
  const { project } = stores;
  project.setCodeKinds('ctrlA');
  await settle(project);
  const [before, version] = [charsAt(project, 6, 1, 6), project.history.version];
  await newBox(stores, 6, 1);
  await typeIn('@TESTING@');
  await key('Enter');
  expect(chip('6,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.noRoom'));
  expect([input()?.value, charsAt(project, 6, 1, 6), project.history.version, project.codes['6,1']]).toEqual(['@TESTING@', before, version, undefined]);
});

test('with @-codes off, in a kept chip\'s box a code like @ALIAS@ is refused with a line saying where it goes', async () => {
  const { project } = await chipsWithCodes();
  project.setCodeKinds('ctrlA');
  await click('4,1');
  await typeIn('@TESTING@');
  await key('Enter');
  expect(chip('4,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.typedInArt'));
  expect([input()?.value, project.codes['4,1']]).toEqual(['@TESTING@', { text: '^A,^A,' }]);
});

test('leaving the box keeps what\'s typed as Enter does', async () => {
  const stores = await chipsWithCodes();
  const { project } = stores;
  project.setCodeKinds('ctrlA'); // @-codes off: an @-code goes in the art, and a kept chip's box refuses one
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

// Add code's box takes a code of any kind, and the code kept turns its own kind on, in the same undo step: a text kind's
// code is typed into the art, a pipe color is refused (it's painted), anything else is read as a Ctrl-A code.
async function bareChips() {
  const stores = await drawing();
  stores.workspace.codesShown = true; // as Add a code leaves it
  await mountChips(stores, () => ({ coordsAt, typed: stores.project.typedCodeList }));
  await settle(stores.project);
  return stores;
}

test('a percent code, a Mystic code and an ENiGMA field typed in a new box go into the art, and each turns its kind on', async () => {
  const stores = await bareChips();
  const { project } = stores;
  const before = charsAt(project, 2, 1, 10), last = project.history.last;
  for (const [text, kind] of [['%UN', 'percent'], ['|PA', 'mystic'], ['{userName}', 'enigma']]) {
    await newBox(stores, 2, 1);
    expect(document.activeElement).toBe(input()); // the chips came with the box, focused all the same
    await typeIn(text);
    await key('Enter');
    await settle(project);
    expect([charsAt(project, 2, 1, text.length), project.kinds, project.codes, input()]).toEqual([text, [kind], {}, null]);
    expect([chip('2,1').classList.contains('typed'), chip('2,1').textContent]).toEqual([true, text]);
    project.undo(); // one undo takes the cells and the kind
    await settle(project);
    expect([charsAt(project, 2, 1, 10), project.codeKinds, project.history.last]).toEqual([before, '', last]);
  }
});

// The room is counted in cells, as typing moves: %DF漢% is five characters and six cells, 漢 two of them.
test('a code with a wide character that fits on the row in characters but not in cells types nothing, and says so', async () => {
  const stores = await bareChips();
  const { project } = stores;
  const [before, version] = [charsAt(project, 6, 1, 6), project.history.version];
  await newBox(stores, 7, 1); // seven and five characters are the row's twelve, seven and six cells one past
  await typeIn('%DF漢%');
  await key('Enter');
  await settle(project);
  expect(chip('7,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.noRoom'));
  expect([input()?.value, charsAt(project, 6, 1, 6), project.history.version, project.codeKinds]).toEqual(['%DF漢%', before, version, '']);
});

// Its lead and its trail both hold the wide character.
test('a code with a wide character that fits on the row exactly is typed whole', async () => {
  const stores = await bareChips();
  const { project } = stores;
  await newBox(stores, 6, 1);
  await typeIn('%DF漢%');
  await key('Enter');
  await settle(project);
  expect([project.cells.slice(12 + 6, 12 + 12).map((c) => c.char), project.kinds, input()]).toEqual([['%', 'D', 'F', '漢', '漢', '%'], ['percent'], null]);
});

test('with its kind already on, the kinds don\'t change', async () => {
  const stores = await bareChips();
  const { project } = stores;
  project.setCodeKinds('ctrlA percent');
  const [before, last] = [charsAt(project, 2, 1, 3), project.history.last];
  await newBox(stores, 2, 1);
  await typeIn('%UN');
  await key('Enter');
  await settle(project);
  expect([charsAt(project, 2, 1, 3), project.codeKinds]).toEqual(['%UN', 'ctrlA percent']);
  project.undo();
  await settle(project);
  expect([charsAt(project, 2, 1, 3), project.codeKinds, project.history.last]).toEqual([before, 'ctrlA percent', last]);
});

test('a pipe color is refused with a line saying a color is painted', async () => {
  const stores = await bareChips();
  const { project } = stores;
  const [before, version] = [charsAt(project, 2, 1, 3), project.history.version];
  await newBox(stores, 2, 1);
  await typeIn('|07');
  await key('Enter');
  expect(chip('2,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.color'));
  expect([input()?.value, charsAt(project, 2, 1, 3), project.codes, project.codeKinds, project.history.version]).toEqual(['|07', before, {}, '', version]);
});

test('a bare character is still a Ctrl-A code, and turns ctrlA on', async () => {
  const stores = await bareChips();
  const { project } = stores;
  const last = project.history.last;
  await newBox(stores);
  await typeIn('P');
  await key('Enter');
  expect([project.codes, project.kinds, input()]).toEqual([{ '6,1': { text: '^AP' } }, ['ctrlA'], null]);
  expect(chip('6,1').textContent).toBe('^AP');
  project.undo();
  await ticks();
  expect([project.codes, project.codeKinds, project.history.last]).toEqual([{}, '', last]);
});

test('a kept record\'s box kept unchanged while ctrlA is off turns ctrlA on, one undo step', async () => {
  const stores = await chipsWithCodes();
  const { project, workspace } = stores;
  project.setCodeKinds('at');
  const [codes, last] = [project.codes, project.history.last];
  workspace.codeDraft = { col: 4, row: 1 }; // its chip isn't drawn: a box placed over its cell with Add a code
  await ticks();
  expect(input().value).toBe('^A,^A,');
  await key('Enter');
  expect([input(), project.codeKinds, project.codes]).toEqual([null, 'ctrlA at', codes]);
  project.undo();
  expect([project.codeKinds, project.history.last]).toEqual(['at', last]);
});

test('in a kept chip\'s box a text kind\'s code is refused as an @-code is', async () => {
  const { project } = await chipsWithCodes();
  const kinds = project.codeKinds;
  await click('4,1');
  await typeIn('%UN');
  await key('Enter');
  expect(chip('4,1').querySelector('.refused').textContent).toBe(i18n.global.t('codes.typedInArt'));
  expect([input()?.value, project.codes['4,1'], project.codeKinds]).toEqual(['%UN', { text: '^A,^A,' }, kinds]);
});

test('Add a code on a drawing with no kinds places a box and turns nothing on until a code is kept; Escape leaves no kind on', async () => {
  const stores = await bareChips();
  const { project, workspace } = stores;
  workspace.editorTab = 'output';
  workspace.setActiveTool('brush');
  const addCode = async () => { runCommand('codes.add', commandContext(project, workspace)); await ticks(); };
  await addCode();
  escape(); // placing called off
  await ticks();
  expect([workspace.placingCode, host.querySelector('.code-chips'), project.codeKinds]).toEqual([false, null, '']);
  await addCode();
  down(host.querySelector('.code-place'), at(6, 1));
  await ticks();
  expect([input().closest('.code-chip').dataset.place, project.codeKinds]).toEqual(['6,1', '']);
  await key('Escape'); // the box shut
  expect([input(), workspace.codeDraft, host.querySelector('.code-chips'), project.codeKinds, project.codes]).toEqual([null, null, null, '', {}]);
  await addCode();
  down(host.querySelector('.code-place'), at(6, 1));
  await ticks();
  await typeIn('P');
  await key('Enter');
  expect([project.codes, project.codeKinds]).toEqual([{ '6,1': { text: '^AP' } }, 'ctrlA']);
});

// A drawing's pipe colors as chips (the color list caught up to the art, AnsiEditor): each above the cell it comes before,
// on its pole, as a kept chip is, taking no press. A hand-written screen read for its pipe colors, opened with Edit
// artwork and its codes shown, in the ANSI view at desktop size; with the Synchronet plugin on for a kept code set by
// hand (synchronet true).
async function pipedEditor(text, { art: widen = (art) => art, synchronet = false } = {}) {
  await ownDatabase('phosphor-plugins', 'code-chips')(); // before any store is made
  ownHangMark('code-chips');
  const stores = await createTestApp();
  if (synchronet) {
    ({ pinia } = stores);
    await onSynchronet({ pinia });
  }
  const file = new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], 'screen.asc');
  const art = widen(await readArtFile(new Uint8Array(await file.arrayBuffer()), 'screen.asc', undefined, undefined, { pipeColors: true }));
  await stores.project.openArtFile(file, { layer: 'edit', art, kinds: 'pipeColors' });
  await settle(stores.project);
  mountEditor(stores);
  return stores;
}
function mountEditor({ workspace, pinia }) {
  workspace.editorTab = 'output';
  host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  app = createApp({ render: () => h(AnsiEditor, { view: workspace.editorTab }) }).use(pinia).use(i18n);
  app.mount(host);
}
// The color chips in the page, in reading order: small ones, and those ending a kept chip's flag (.color, not .code-chip);
// one a touch is still on after it went (.gone) isn't one.
const reading = ([a], [b]) => { const [ac, ar] = a.split(',').map(Number), [bc, br] = b.split(',').map(Number); return ar - br || ac - bc; };
const colorChips = () => [...host.querySelectorAll('.color[data-place]:not(.gone)')].map((el) => [el.dataset.place, el.textContent]).sort(reading);
const colorChip = (place) => host.querySelector(`.color[data-place="${place}"]:not(.gone)`);
// The real pointer moved off the art, so nothing after rests under it.
async function pointerAway() {
  const spot = Object.assign(document.createElement('div'), { style: 'position: fixed; right: 0; bottom: 0; width: 8px; height: 8px' });
  document.body.append(spot);
  await userEvent.hover(spot);
  spot.remove();
}
const centerOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const topAt = (el) => document.elementFromPoint(...centerOf(el));
const SCREEN = '|04abc|02def\r\nxyz\r\n';

test('with pipe colors on and codes shown, a color chip stands at each remembered place', async () => {
  const { project, workspace } = await pipedEditor(SCREEN);
  expect([project.colorCodes, project.pipeColorsOn, workspace.codesShown]).toEqual(['0,0|04 3,0|02', true, true]);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
  for (const place of ['0,0', '3,0']) expect(host.querySelectorAll(`.code-pole[data-place="${place}"]`).length).toBe(1);
  expect(colorChip('3,0').getAttribute('aria-hidden')).toBe('true'); // not read out, one by one
});

test('a repainted cell\'s chip says the new color, and undo brings the file\'s back', async () => {
  const { project } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
  project.typeAt(3, 0, 'd', { fg: '#ffff55' }); // yellow, |14: the cell after it still needs the green
  project.commitEdit();
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|14'], ['4,0', '|02']]);
  expect(project.colorCodes).toBe('0,0|04 3,0|02'); // painting never changes the list
  project.undo();
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
});

test('a row put in above moves them down a row', async () => {
  const { project } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
  project.insertLine(0);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,1', '|04'], ['3,1', '|02']]);
});

test('the end of the screen\'s color chip stands beside its pole on the last cell\'s right edge', async () => {
  const { project } = await pipedEditor(SCREEN);
  const lines = project.rows / 2;
  project.colorCodes = `0,0|04 3,0|02 0,${lines}|07`; // as a host's settings or a project bring it
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02'], [`0,${lines}`, '|07']]);
  const edges = (el) => [parseFloat(el.style.left), parseFloat(el.style.left) + parseFloat(el.style.width)];
  const poleAt = (place) => parseFloat(host.querySelector(`.code-pole[data-place="${place}"]`).style.left);
  const start = poleAt('0,0'), cell = (poleAt('3,0') - start) / 3, right = start + project.cols * cell;
  const pole = host.querySelector(`.code-pole[data-place="0,${lines}"]`);
  expect([edges(pole)[1], pole.classList.contains('join-end')]).toEqual([right, true]);
  expect(edges(colorChip(`0,${lines}`))[1]).toBeLessThanOrEqual(edges(pole)[0] + 1); // beside it
});

test('hidden, or with pipe colors off, or on another palette, there are none', async () => {
  const { project, workspace } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toHaveLength(2);
  workspace.codesShown = false;
  await ticks();
  expect(colorChips()).toEqual([]);
  workspace.codesShown = true;
  await expect.poll(colorChips).toHaveLength(2);
  project.setCodeKinds('at');
  await ticks();
  expect([project.hasCodes, colorChips()]).toEqual([true, []]);
  project.undo();
  await expect.poll(colorChips).toHaveLength(2);
  project.quantize = 'vga';
  await ticks();
  expect([project.pipeColorsOn, colorChips()]).toEqual([false, []]);
});

test('a color chip can\'t be opened or dragged, and pointing at it lights its cell', async () => {
  const { project, workspace } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toHaveLength(2);
  const list = project.colorCodes, art = vi.fn();
  host.querySelector('article').addEventListener('pointerdown', art);
  await userEvent.click(colorChip('3,0')); // a real pointer, left resting on the chip
  await ticks();
  expect([workspace.codeDraft, host.querySelector('.code-chip input')]).toEqual([null, null]);
  expect(art.mock.calls.map(([event]) => event.target.closest('.code-chip'))).toEqual([colorChip('3,0')]); // the press went on to the art
  const cell = host.querySelector('.code-pole[data-place="3,0"]').style;
  expect([lit().style.left, lit().style.top]).toEqual([cell.left, cell.top]); // pointed at: the cell its pole stands on
  // A drag from it, by the mouse (pointerId 1, which the art can capture) moves nothing.
  const mouse = (el, type, [x, y]) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
  const from = colorChip('3,0').getBoundingClientRect(), start = [from.left + 4, from.top + 4], to = [start[0] + 40, start[1] + 20];
  mouse(colorChip('3,0'), 'pointerdown', start);
  mouse(window, 'pointermove', to);
  mouse(window, 'pointerup', to);
  await ticks();
  expect([project.colorCodes, project.codes, colorChip('3,0')?.style.transform]).toEqual([list, {}, '']);
  colorChip('3,0').dispatchEvent(new PointerEvent('pointerleave'));
  await nextTick();
  expect(lit()).toBeNull();
  colorChip('3,0').dispatchEvent(new PointerEvent('pointerenter'));
  await nextTick();
  expect([lit().style.left, lit().style.top]).toEqual([cell.left, cell.top]);
  await pointerAway();
});

// A color chip at a kept chip's place is a part of its own beside the kept chip (after it, or before it where the art's
// right edge leaves no room), at the kept chip's size, after a dark line. Back to front: small color chips, these parts,
// kept chips, so a kept chip is covered by nothing it isn't without pipe colors, and its box is as it is without them. A
// press on a part is the art's.
// Pointing at a kept chip brings it and its part in front.
const kept = (place) => host.querySelector(`.code-chip.kept[data-place="${place}"]`);
const part = (place) => host.querySelector(`.code-chip.part[data-place="${place}"]`);
const boxes = (...places) => places.map((place) => placed(kept(place))); // where each stands; a size is a look
// The kept chips' places with pipe colors off.
async function boxesAlone(project, ...places) {
  project.setCodeKinds('ctrlA');
  await ticks();
  return boxes(...places);
}

test('a color chip at a kept chip\'s place is a part beside it, on top at rest; a press on it is the art\'s', async () => {
  const { project, workspace } = await pipedEditor(SCREEN, { synchronet: true });
  project.setCode(0, 0, '^AP'); // ctrlA on with it
  await expect.poll(() => part('0,0')?.textContent, { timeout: 10_000 }).toBe('|04');
  expect([kept('0,0').textContent, part('0,0').getAttribute('aria-hidden'), colorChip('0,0')]).toEqual(['^AP', 'true', part('0,0')]);
  expect([part('0,0').style.left, part('0,0').style.top]).toEqual([`${parseFloat(kept('0,0').style.left) + parseFloat(kept('0,0').style.width)}px`, kept('0,0').style.top]);
  expect(topAt(part('0,0'))).toBe(part('0,0'));
  expect(topAt(colorChip('3,0')).closest('.code-chip')).toBe(part('0,0')); // the small chip under it, as the art is
  expect([host.querySelectorAll('.code-pole.thin[data-place="3,0"]').length, host.querySelectorAll('.code-pole[data-place="0,0"]').length]).toEqual([1, 1]);
  const art = vi.fn();
  host.querySelector('article').addEventListener('pointerdown', art);
  await userEvent.click(part('0,0'));
  await ticks();
  expect([art.mock.calls.map(([event]) => event.target.closest('.code-chip')), workspace.codeDraft]).toEqual([[part('0,0')], null]);
  await pointerAway();
  // Its box open, six cells wide over the whole art: neither end has room, so the part stays inside the art at its left
  // edge (Ruling 14), under the box.
  workspace.codeDraft = { col: 0, row: 0 };
  await ticks();
  expect([input()?.value, part('0,0')?.textContent]).toEqual(['^AP', '|04']);
  expect(parseFloat(part('0,0').style.left)).toBeGreaterThanOrEqual(parseFloat(kept('0,0').style.left));
  expect(topAt(part('0,0')).closest('.code-chip')).toBe(kept('0,0')); // the box's field
  workspace.codeDraft = null;
  await ticks();
  const withColor = boxes('0,0');
  expect(await boxesAlone(project, '0,0')).toEqual(withColor);
});

test('while a kept chip is dragged, the color chip at its place is a small one on its own thin pole', async () => {
  const { project } = await pipedEditor(SCREEN, { synchronet: true });
  project.setCode(0, 0, '^AP');
  await expect.poll(() => part('0,0')?.textContent, { timeout: 10_000 }).toBe('|04');
  down(kept('0,0'), START);
  onWindow('pointermove', by(2, 1));
  await nextTick();
  expect([part('0,0'), colorChip('0,0')?.className.includes('code-chip'), host.querySelectorAll('.code-pole.thin[data-place="0,0"]').length]).toEqual([null, true, 1]);
  escape();
  onWindow('pointerup', by(2, 1));
  await ticks();
  expect([part('0,0')?.textContent, host.querySelectorAll('.code-pole.thin[data-place="0,0"]').length]).toEqual(['|04', 0]);
});

// Six columns: 0,0's part fits after it, under 3,0's chip; 3,0's doesn't, so it's before it, under 0,0's.
test('of two kept chips each is on top in its own box, and pointing at one shows its color part whole', async () => {
  const { project } = await pipedEditor(SCREEN, { synchronet: true });
  project.setCode(0, 0, '^AP');
  project.setCode(3, 0, '^A,');
  await expect.poll(() => [part('0,0')?.textContent, part('3,0')?.textContent], { timeout: 10_000 }).toEqual(['|04', '|02']);
  for (const place of ['0,0', '3,0']) expect(topAt(kept(place))).toBe(kept(place));
  expect([topAt(part('0,0')), topAt(part('3,0'))]).toEqual([kept('3,0'), kept('0,0')]);
  for (const [place, other] of [['0,0', '3,0'], ['3,0', '0,0']]) {
    await userEvent.hover(kept(place)); // a real pointer
    await ticks();
    expect(topAt(part(place))).toBe(part(place));
    await pointerAway();
    await ticks();
    expect(topAt(part(place))).toBe(kept(other));
  }
  const withColor = boxes('0,0', '3,0');
  expect(await boxesAlone(project, '0,0', '3,0')).toEqual(withColor);
});

// Twelve columns: an open box at 0,0 (six cells) and the color beside it both fit, and a kept chip at 7,0 is under where
// that color reaches.
const WIDE = '|04abc|02defghijkl\r\nxyz\r\n';
const artEdges = (cols) => {
  const poleAt = (place) => parseFloat(host.querySelector(`.code-pole[data-place="${place}"]`).style.left);
  const start = poleAt('0,0'), cell = (poleAt('3,0') - start) / 3;
  return [start, start + cols * cell];
};

test('with a box open its color part stays beside it, inside the art and seen', async () => {
  const { project, workspace } = await pipedEditor(WIDE, { synchronet: true });
  project.setCode(0, 0, '^AP');
  await expect.poll(() => part('0,0')?.textContent, { timeout: 10_000 }).toBe('|04');
  const [left, right] = artEdges(project.cols);
  workspace.codeDraft = { col: 0, row: 0 };
  await ticks();
  await pointerAway();
  const at = parseFloat(part('0,0').style.left);
  expect([at, at >= left, at + parseFloat(part('0,0').style.width) <= right]).toEqual([parseFloat(kept('0,0').style.left) + parseFloat(kept('0,0').style.width), true, true]);
  expect(topAt(part('0,0'))).toBe(part('0,0'));
});

test('with a box open, a kept chip its color part reaches is on top, and a press on it opens that one', async () => {
  const { project, workspace } = await pipedEditor(WIDE, { synchronet: true });
  project.setCode(0, 0, '^AP');
  project.setCode(7, 0, '^A,');
  await expect.poll(() => part('0,0')?.textContent, { timeout: 10_000 }).toBe('|04');
  workspace.codeDraft = { col: 0, row: 0 };
  await ticks();
  await pointerAway();
  const reach = part('0,0').getBoundingClientRect(), other = kept('7,0').getBoundingClientRect();
  expect(reach.right > other.left + other.width / 2).toBe(true); // the part reaches over 7,0's middle
  expect(topAt(kept('7,0'))).toBe(kept('7,0'));
  await userEvent.click(kept('7,0'));
  await ticks();
  expect([input()?.closest('.code-chip').dataset.place, input()?.value]).toEqual(['7,0', '^A,']);
  await pointerAway();
});

test('the count leaves color chips out', async () => {
  const { project } = await pipedEditor(SCREEN, { synchronet: true });
  await expect.poll(colorChips, { timeout: 10_000 }).toHaveLength(2);
  const codes = () => [...host.querySelectorAll('.strip button')].find((b) => b.textContent.startsWith('Codes'));
  expect(codes().textContent).toBe('Codes 0');
  project.setCode(5, 1, '^AP');
  await nextTick();
  expect(codes().textContent).toBe('Codes 1');
});

// A picture turned into a drawing: a color change at every cell, so a chip at each, 300 by 400.
const BIG = { cols: 300, lines: 400 };
const tiled = (art) => ({ ...art, cols: BIG.cols, rows: BIG.lines, cells: Array.from({ length: BIG.cols * BIG.lines }, (_, n) => art.cells[n % 2]) });
const viewed = (workspace) => workspace.ansiViewSize.rows > 0;

// The same with a color change at every fourth cell, for a taller view that stays under the most drawn.
const sparse = (art) => ({ ...tiled(art), cells: Array.from({ length: BIG.cols * BIG.lines }, (_, n) => art.cells[Math.floor(n / 4) % 2]) });
// The cells kept beside the view on each side (COLOR_MARGIN in AnsiEditor.vue).
const MARGIN = 3;
const colsOn = (row) => colorChips().filter(([place]) => place.endsWith(`,${row}`)).map(([place]) => Number(place.split(',')[0]));
const from = (first, count) => Array.from({ length: count }, (_, i) => first + i);
const dense = (options) => pipedEditor('|01x|02x', { art: tiled, ...options });
const shownAt = async (workspace) => expect.poll(() => viewed(workspace) && colorChips().length > 0, { timeout: 10_000 }).toBe(true);

test('only the chips over the cells in view are in the page', async () => {
  const { project, workspace } = await dense();
  expect([project.cols, project.pipeColorsOn, workspace.codesShown]).toEqual([BIG.cols, true, true]);
  await shownAt(workspace);
  const { rows, cols } = workspace.ansiViewSize;
  expect(workspace.ansiViewOrigin).toEqual({ col: 0, row: 0 });
  // The rows from the top to one below the view, each from the first column to the margin past the view and the one
  // chip after that: the columns out of view aren't in the page.
  expect(colsOn(1)).toEqual(from(0, cols + MARGIN + 1));
  expect(colorChips().length).toBe((rows + 2) * (cols + MARGIN + 1));
  expect(colorChips().length).toBeLessThan((rows + 3) * (cols + 2 * MARGIN + 1));
});

test('scrolling right brings a column\'s chips in and takes those left behind out, walking nothing again', async () => {
  const { workspace } = await dense();
  await shownAt(workspace);
  const walks = vi.mocked(caughtUp).mock.calls.length;
  host.querySelector('article').scrollLeft += 100 * 8;
  await expect.poll(() => workspace.ansiViewOrigin.col, { timeout: 10_000 }).toBeGreaterThan(50);
  const { col } = workspace.ansiViewOrigin, { cols } = workspace.ansiViewSize;
  await expect.poll(() => colsOn(1), { timeout: 10_000 }).toEqual(from(col - MARGIN, cols + 2 * MARGIN + 1));
  expect(Math.min(...colorChips().map(([place]) => Number(place.split(',')[0])))).toBe(col - MARGIN);
  expect(vi.mocked(caughtUp).mock.calls.length).toBe(walks);
});

test('the last chip drawn on a row has its neighbor drawn after it, and none past that', async () => {
  const { workspace } = await dense();
  await shownAt(workspace);
  const last = workspace.ansiViewSize.cols + MARGIN - 1, at = (col) => host.querySelector(`.code-chip.color[data-place="${col},1"]`);
  expect([at(last)?.textContent, at(last + 1)?.textContent, at(last + 2)]).toEqual(['|01', '|02', null]);
});

// More than MOST_COLOR_CHIPS (2,000) in view: none drawn, and a note says so as that begins.
test('with more color chips in view than are drawn, none is, while a kept chip and a typed one still are', async () => {
  const { project, workspace } = await dense({ synchronet: true });
  project.setCodeKinds('pipeColors percent');
  project.setCode(0, 1, '^AP'); // ctrlA on with it
  type(project, 2, 3, '%UN');
  const typedChip = () => host.querySelector('.code-chip.typed[data-place="2,3"]');
  await expect.poll(() => [part('0,1')?.textContent, typedChip()?.textContent], { timeout: 10_000 }).toEqual(['|01', '%UN']);
  workspace.setAnsiZoom(0.5);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([]);
  expect([host.querySelectorAll('.code-chip.color').length, host.querySelectorAll('.code-pole.thin').length]).toEqual([0, 0]);
  expect([kept('0,1')?.textContent, typedChip()?.textContent]).toEqual(['^AP', '%UN']);
  expect(host.querySelectorAll('.code-pole[data-place="0,1"]').length).toBe(1);
});

test('at the least zoom a picture-sized drawing draws no color chip', async () => {
  const { workspace } = await dense();
  await shownAt(workspace);
  workspace.setAnsiZoom(0.25);
  await expect.poll(() => workspace.ansiViewZoom, { timeout: 10_000 }).toBe(0.25);
  await ticks();
  expect([workspace.ansiZoom, colorChips().length, host.querySelectorAll('.code-pole.thin').length]).toEqual([0.25, 0, 0]);
});

test('the note says so once as that begins, not at a scroll or a cell change, and again after leaving and coming back', async () => {
  const { project, workspace } = await dense();
  const note = i18n.global.t('codes.tooManyColors');
  await shownAt(workspace);
  closeToast();
  workspace.setAnsiZoom(0.5);
  await expect.poll(() => toastMessage.value, { timeout: 10_000 }).toBe(note);
  closeToast();
  host.querySelector('article').scrollTop += 400;
  await expect.poll(() => workspace.ansiViewOrigin.row, { timeout: 10_000 }).toBeGreaterThan(10);
  project.typeAt(5, 30, 'q', { fg: '#ffff55' });
  project.commitEdit();
  await settle(project);
  workspace.setAnsiZoom(0.25);
  await expect.poll(() => workspace.ansiViewZoom, { timeout: 10_000 }).toBe(0.25);
  await ticks();
  expect([toastMessage.value, colorChips().length]).toEqual([null, 0]);
  workspace.setAnsiZoom(1);
  await expect.poll(() => colorChips().length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(toastMessage.value).toBeNull();
  workspace.setAnsiZoom(0.5);
  await expect.poll(() => toastMessage.value, { timeout: 10_000 }).toBe(note);
});

// An ANSI view mounted afresh, as coming from PIXEL mounts it, over the most drawn says the note once; under it, nothing.
test('an ANSI view mounted afresh over the most drawn says the note once, and under it says nothing', async () => {
  const stores = await dense();
  const { workspace } = stores, note = i18n.global.t('codes.tooManyColors');
  const said = () => vi.mocked(toast).mock.calls.map(([message]) => message);
  const afresh = async () => {
    app.unmount();
    host.remove();
    vi.mocked(toast).mockClear();
    mountEditor(stores);
    await expect.poll(() => host.querySelector('.code-chips') !== null, { timeout: 10_000 }).toBe(true);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); // the view published again
    await ticks();
  };
  workspace.setAnsiZoom(0.5);
  await expect.poll(() => toastMessage.value, { timeout: 10_000 }).toBe(note);
  await afresh();
  expect([said(), colorChips().length]).toEqual([[note], 0]);
  workspace.setAnsiZoom(1);
  await expect.poll(() => colorChips().length, { timeout: 10_000 }).toBeGreaterThan(0);
  await afresh();
  expect(said()).toEqual([]);
  expect(colorChips().length).toBeGreaterThan(0);
});

// A view decides nothing of the color chips from a size it didn't measure: one mounted with the store holding a bigger
// view's (zoomed out, then zoomed in while no ANSI view was mounted) says no note and draws the chips its own view holds.
test('an ANSI view mounted with a bigger view\'s size kept says no note and draws the chips its own view holds', async () => {
  const stores = await dense();
  const { workspace } = stores, note = i18n.global.t('codes.tooManyColors');
  workspace.setAnsiZoom(0.5);
  await expect.poll(() => toastMessage.value, { timeout: 10_000 }).toBe(note);
  app.unmount();
  host.remove();
  workspace.setAnsiZoom(1);
  vi.mocked(toast).mockClear();
  mountEditor(stores);
  await expect.poll(() => colorChips().length, { timeout: 10_000 }).toBeGreaterThan(0);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await ticks();
  const { rows, cols } = workspace.ansiViewSize;
  expect([vi.mocked(toast).mock.calls, colorChips().length]).toEqual([[], (rows + 2) * (cols + MARGIN + 1)]);
});

// A touch's chip stays in the page until the touch ends when it leaves the list by the view's columns or the most drawn.
for (const [how, leave] of [
  ['the view scrolls past it', () => { host.querySelector('article').scrollLeft += 100 * 8; }],
  ['the view zooms out past the most drawn', (workspace) => workspace.setAnsiZoom(0.5)],
]) {
  test(`a touch that began on a color chip keeps it in the page until the touch ends when ${how}`, async () => {
    const { workspace } = await dense();
    await shownAt(workspace);
    const el = colorChip('1,1'), heard = vi.fn(), touch = touchOn(el, 1);
    host.querySelector('article').addEventListener('touchmove', heard);
    touch('touchstart');
    leave(workspace);
    await expect.poll(() => colorChip('1,1'), { timeout: 10_000 }).toBeNull();
    expect([el.isConnected, el.classList.contains('gone')]).toEqual([true, true]);
    touch('touchmove');
    expect(heard).toHaveBeenCalledTimes(1);
    touch('touchend');
    await ticks();
    expect(el.isConnected).toBe(false);
  });
}

const rowsOf = () => colorChips().map(([place]) => Number(place.split(',')[1]));
test('a scroll, or a taller view, brings the chips of the rows now in view, walking nothing again', async () => {
  const { workspace } = await pipedEditor('|01x|02x', { art: sparse });
  await expect.poll(() => viewed(workspace) && colorChips().length > 0, { timeout: 10_000 }).toBe(true);
  const walks = vi.mocked(caughtUp).mock.calls.length;
  host.querySelector('article').scrollTop += 40 * 16 * workspace.ansiZoom; // forty lines or so down
  await expect.poll(() => workspace.ansiViewOrigin.row, { timeout: 10_000 }).toBeGreaterThan(20);
  const top = workspace.ansiViewOrigin.row, bottom = top + workspace.ansiViewSize.rows;
  await expect.poll(() => Math.min(...rowsOf()), { timeout: 10_000 }).toBe(top - 1);
  host.style.height = '600px'; // the view grows with no scroll: a panel shut, say
  await expect.poll(() => Math.max(...rowsOf()), { timeout: 10_000 }).toBeGreaterThan(bottom + 2);
  expect(vi.mocked(caughtUp).mock.calls.length).toBe(walks);
});

test('catching up doesn\'t run while codes are hidden or pipe colors are off', async () => {
  const stores = await createTestApp();
  const { project, workspace } = stores;
  const file = new File([Uint8Array.from(SCREEN, (c) => c.charCodeAt(0))], 'screen.asc');
  const art = await readArtFile(new Uint8Array(await file.arrayBuffer()), 'screen.asc', undefined, undefined, { pipeColors: true });
  await project.openArtFile(file, { layer: 'edit', art, kinds: 'pipeColors' });
  await settle(project);
  workspace.codesShown = false;
  vi.mocked(caughtUp).mockClear();
  mountEditor(stores);
  await expect.poll(() => viewed(workspace), { timeout: 10_000 }).toBe(true);
  project.typeAt(4, 1, 'q', { fg: '#ffff55' });
  project.commitEdit();
  await settle(project);
  await ticks();
  expect(vi.mocked(caughtUp)).not.toHaveBeenCalled(); // hidden
  workspace.codesShown = true;
  await expect.poll(colorChips).toHaveLength(3);
  expect(vi.mocked(caughtUp)).toHaveBeenCalled(); // shown: worked out

  // A drawing with no kinds, on the 16 colors with codes shown, the ANSI tab: a stroke walks nothing.
  app.unmount();
  host.remove();
  const fresh = await createTestApp();
  await fresh.project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6, quantize: 'cga' });
  fresh.workspace.codesShown = true;
  vi.mocked(caughtUp).mockClear();
  mountEditor(fresh);
  await expect.poll(() => viewed(fresh.workspace), { timeout: 10_000 }).toBe(true);
  fresh.project.typeAt(1, 1, 'q', { fg: '#ffff55' });
  fresh.project.commitEdit();
  await settle(fresh.project);
  await ticks();
  expect([fresh.project.codeKinds, fresh.project.quantize]).toEqual(['', 'cga']);
  expect(vi.mocked(caughtUp)).not.toHaveBeenCalled();
});

// Ruling 10: a color chip is half a cell high, its text at half size, in the lower half of the row above its cell (the
// upper half of the row below, on the top row), never wider than the room to the next color chip on its row and never
// under a cell: its text squeezed to fit, whole. Pointed at, it's shown whole at the art's size. A menu as a board has it.
const MENU = '|11Welcome to |14The Tide|07, |15caller|07.\r\n\r\n|12[|15M|12]|07essages   |12[|15F|12]|07iles   |12[|15G|12]|07oodbye\r\n\r\n|17|14 Your choice: |16|07\r\n';
const onRow = (row) => [...host.querySelectorAll('.code-chip.color')].filter((el) => el.dataset.place.endsWith(`,${row}`));
// Whether two chips cover any of the same pixels: one under another can't be seen or pressed.
const boxOf = (el) => { const left = parseFloat(el.style.left), top = parseFloat(el.style.top); return { left, top, right: left + parseFloat(el.style.width), bottom: top + parseFloat(el.style.height) }; };
const share = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('color chips on cells one apart each hold their own code, none over another, nor over the top row\'s', async () => {
  await pipedEditor(MENU);
  await expect.poll(() => onRow(2).length, { timeout: 10_000 }).toBe(12);
  const row = onRow(2).slice(0, 4);
  expect(row.map((el) => [el.dataset.place, el.textContent])).toEqual([['0,2', '|12'], ['1,2', '|15'], ['2,2', '|12'], ['3,2', '|07']]);
  const boxes = onRow(2).map(boxOf);
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(share(a, b)).toBe(false);
  for (const el of onRow(2)) expect(boxOf(el).bottom).toBeLessThanOrEqual(parseFloat(pole(el.dataset.place)[1])); // in the row above its cell
  // the top row's hang below it, in the row the third row's stand above it in: they share no pixels
  expect(onRow(0).length).toBeGreaterThan(0);
  for (const a of onRow(0).map(boxOf)) for (const b of boxes) expect(share(a, b)).toBe(false);
});

test('pointing at a squeezed color chip lights its cell, its whole text taking no press; pointing away puts it back', async () => {
  await pipedEditor(MENU);
  await expect.poll(() => onRow(2).length, { timeout: 10_000 }).toBe(12);
  const el = host.querySelector('.code-chip.color[data-place="1,2"]');
  el.dispatchEvent(new PointerEvent('pointerenter', { buttons: 1 })); // drawing across it: nothing
  await nextTick();
  expect([host.querySelector('.code-whole'), lit()]).toEqual([null, null]);
  const at = placed(el);
  el.dispatchEvent(new PointerEvent('pointerenter'));
  await nextTick();
  expect(getComputedStyle(host.querySelector('.code-whole')).pointerEvents).toBe('none');
  expect(placed(el)).toEqual(at); // what's pointed at stays where it was: no flicker
  const pole = host.querySelector('.code-pole[data-place="1,2"]').style;
  expect([lit().style.left, lit().style.top]).toEqual([pole.left, pole.top]);
  el.dispatchEvent(new PointerEvent('pointerleave'));
  await nextTick();
  expect([host.querySelector('.code-whole'), lit()]).toEqual([null, null]);
});

test('a color chip shown whole stays inside the art at its right edge, the end of the screen\'s too', async () => {
  const { project } = await pipedEditor(SCREEN);
  const lines = project.rows / 2;
  project.colorCodes = `0,0|04 3,0|02 5,1|07 0,${lines}|15`;
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02'], ['5,1', '|07'], [`0,${lines}`, '|15']]);
  const poleAt = (place) => parseFloat(host.querySelector(`.code-pole[data-place="${place}"]`).style.left);
  const right = poleAt('0,0') + project.cols * ((poleAt('3,0') - poleAt('0,0')) / 3);
  for (const place of ['5,1', `0,${lines}`]) {
    colorChip(place).dispatchEvent(new PointerEvent('pointerenter'));
    await nextTick();
    const { style } = host.querySelector('.code-whole');
    expect([host.querySelector('.code-whole').textContent, parseFloat(style.left) + parseFloat(style.width) <= right]).toEqual([colorChip(place).textContent, true]);
    colorChip(place).dispatchEvent(new PointerEvent('pointerleave'));
    await nextTick();
  }
});

// A touch's events go to the element it began on, and reach the art only while that element is in the page: a color
// chip a touch began on stays (unseen) until the touch ends, though the stroke or a pan took it away.
test('a touch that began on a color chip keeps it in the page until the touch ends, so the art hears it out', async () => {
  const { project } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
  const el = colorChip('3,0'), heard = vi.fn();
  host.querySelector('article').addEventListener('touchmove', heard);
  const touch = (type) => {
    const finger = new Touch({ identifier: 1, target: el, clientX: 2, clientY: 2 });
    el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [finger], changedTouches: [finger] }));
  };
  touch('touchstart');
  for (const col of [3, 4, 5]) project.typeAt(col, 0, 'def'[col - 3], { fg: '#aa0000' }); // red as before it: no chip needed
  project.commitEdit();
  await expect.poll(() => colorChips().some(([place]) => place === '3,0'), { timeout: 10_000 }).toBe(false);
  expect([el.isConnected, el.classList.contains('gone')]).toEqual([true, true]);
  touch('touchmove');
  expect(heard).toHaveBeenCalledTimes(1);
  touch('touchend');
  await ticks();
  expect(el.isConnected).toBe(false);
});

// A touch lands on the chip, not on a character of it (they take no pointer), so a shorter text keeps it hearing the touch;
// and each finger is held on its own.
const touchOn = (target, identifier) => (type) => {
  const finger = new Touch({ identifier, target, clientX: 2, clientY: 2 });
  target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [finger], changedTouches: [finger] }));
};
const textAtPlace = (place) => colorChips().find(([at]) => at === place)?.[1];

test('a touch where a color chip\'s character is lands on the chip, so the art hears it after the text shortens', async () => {
  const { project } = await pipedEditor(SCREEN);
  project.colorCodes = '0,0|04 3,0|02|16';
  await expect.poll(() => textAtPlace('3,0'), { timeout: 10_000 }).toBe('|02|16');
  const target = topAt(colorChip('3,0').querySelectorAll('.squeeze span')[4]), heard = vi.fn(), touch = touchOn(target, 1);
  expect(target).toBe(colorChip('3,0'));
  host.querySelector('article').addEventListener('touchmove', heard);
  touch('touchstart');
  project.colorCodes = '0,0|04 3,0|02';
  await expect.poll(() => textAtPlace('3,0'), { timeout: 10_000 }).toBe('|02');
  touch('touchmove');
  expect(heard).toHaveBeenCalledTimes(1);
  touch('touchend');
});

test('two fingers on two color chips are held each on its own: one let go keeps the other\'s chip', async () => {
  const { project } = await pipedEditor(SCREEN);
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([['0,0', '|04'], ['3,0', '|02']]);
  const [a, b] = [colorChip('0,0'), colorChip('3,0')], [first, second] = [touchOn(a, 1), touchOn(b, 2)];
  first('touchstart');
  second('touchstart');
  for (const [col, row] of [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [0, 1], [1, 1], [2, 1]]) project.typeAt(col, row, 'abcdefxyz'[row * 6 + col], { fg: '#aaaaaa' });
  project.commitEdit(); // gray on black, as a screen starts: no chip needed
  await expect.poll(colorChips, { timeout: 10_000 }).toEqual([]);
  expect([a.isConnected, b.isConnected]).toEqual([true, true]);
  second('touchend');
  await ticks();
  expect([a.isConnected, b.isConnected]).toEqual([true, false]);
  first('touchend');
  await ticks();
  expect(a.isConnected).toBe(false);
});

test('a touch that began on a color part keeps it in the page until the touch ends, so the art hears it out', async () => {
  const { project } = await pipedEditor(SCREEN, { synchronet: true });
  project.setCode(0, 0, '^AP');
  await expect.poll(() => part('0,0')?.textContent, { timeout: 10_000 }).toBe('|04');
  const el = part('0,0'), heard = vi.fn(), touch = touchOn(el, 1);
  host.querySelector('article').addEventListener('touchmove', heard);
  touch('touchstart');
  for (const col of [0, 1, 2]) project.typeAt(col, 0, 'abc'[col], { fg: '#aaaaaa' }); // gray, as a screen starts: no code
  project.commitEdit();
  await expect.poll(() => colorChips().some(([place]) => place === '0,0'), { timeout: 10_000 }).toBe(false);
  expect([el.isConnected, el.classList.contains('gone'), kept('0,0')?.textContent]).toEqual([true, true, '^AP']);
  touch('touchmove');
  expect(heard).toHaveBeenCalledTimes(1);
  touch('touchend');
  await ticks();
  expect(el.isConnected).toBe(false);
});

// Ruling 11: a color chip's pole is a thin line; a kept chip's is as it was; a cell both have shows the kept one's alone.
test('a color chip\'s pole is a thin line, a kept chip\'s is as it was, and a cell they share has the kept one alone', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores, { colors: [{ col: 4, row: 1, text: '|02' }, { col: 6, row: 1, text: '|04' }] });
  expect([poles('6,1').length, poles('4,1').length, poles('2,0').length]).toEqual([1, 1, 1]);
});

// A Synchronet menu's @-codes laid out as a board prints them (codeLayout.js): a code that takes cells is a chip lying on
// them, its text squeezed into them and shown whole while pointed at, and a record's codes that take none are one chip
// on its pole. Each chip's box edits its own codes in the record, and a value code's box has its Placeholder.
describe('laid-out codes', () => {
  async function menuChips(text) {
    const stores = await drawing();
    await stores.project.openArtFile(new File([text], 'menu.msg'));
    await settle(stores.project);
    stores.workspace.codesShown = true;
    await mountChips(stores, { typed: [], coordsAt });
    return stores;
  }
  const laid = () => [...host.querySelectorAll('.code-chip.laid')];
  const laidChip = (text) => laid().find((el) => el.textContent === text);
  const valueField = () => host.querySelector('.code-chip .value-field');
  const info = () => host.querySelector('.code-chip .help-icon'); // the app's (i), HelpInfo.vue
  const tip = () => document.querySelector('.help-tooltip');
  async function tap(button) { // as help-info.test.js taps it
    for (const type of ['pointerenter', 'pointerdown']) button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
    button.click();
    await nextTick();
  }
  const INFO = 'Saved with the Phosphor project and shown in exported images. ANSI and text exports keep the code for the board to fill in.';
  async function pressOn(el) {
    down(el, at(0, 0));
    onWindow('pointerup', at(0, 0));
    await ticks();
  }
  async function typeValue(text) {
    valueField().value = text;
    valueField().dispatchEvent(new Event('input'));
    await nextTick();
  }
  const keyIn = async (el, name) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); await ticks(); };

  test('a menu row\'s codes are each a chip at their cells, not over one another, and shown whole while pointed at', async () => {
    await menuChips('@PROTNAME-L15@ and @FileNoun@ menu');
    expect(laid().map((el) => [el.textContent, placed(el)])).toEqual([['@PROTNAME-L15@', ['0px', '0px']], ['@FileNoun@', ['160px', '0px']]]);
    const [first, second] = laid().map((el) => box(el).map(parseFloat));
    expect(first[0] + first[2]).toBeLessThanOrEqual(second[0]);
    expect([host.querySelectorAll('.code-chip.kept, .code-pole').length, getComputedStyle(laidChip('@FileNoun@')).pointerEvents]).toEqual([0, 'auto']); // no pole
    laidChip('@FileNoun@').dispatchEvent(new PointerEvent('pointerenter'));
    await nextTick();
    expect([host.querySelector('.code-whole')?.textContent, placed(host.querySelector('.code-whole'))]).toEqual(['@FileNoun@', ['160px', '0px']]);
    laidChip('@FileNoun@').dispatchEvent(new PointerEvent('pointerleave'));
    await nextTick();
    expect(host.querySelector('.code-whole')).toBeNull();
  });

  test('a record of a Ctrl-A code and an @-code is a chip on a pole for the one and a chip over its cells for the other', async () => {
    await menuChips('\x01P@FileNoun@ menu');
    expect([kept('0,0')?.textContent, poles('0,0').length, laid().map((el) => [el.textContent, placed(el)])]).toEqual(['^AP', 1, [['@FileNoun@', ['0px', '0px']]]]);
  });

  test('a @CENTER@ is on its pole, not over the cells it passes', async () => {
    await menuChips('@CENTER@Main @FileNoun@ menu');
    expect([kept('33,0')?.textContent, laid().map((el) => el.textContent)]).toEqual(['@CENTER@', ['@FileNoun@']]);
  });

  test('pressing a value code\'s chip opens a box with its Code and its Placeholder, its starting value the hint, and an (i) saying where it\'s kept', async () => {
    await menuChips('\x01P@FileNoun@ menu');
    await pressOn(laidChip('@FileNoun@'));
    expect([input()?.value, document.activeElement === input(), input().getAttribute('aria-label')]).toEqual(['@FileNoun@', true, 'The code\'s text']);
    expect([valueField().value, valueField().placeholder, valueField().labels[0].textContent.trim()]).toEqual(['', 'File', 'Placeholder']);
    expect(info().getAttribute('aria-label')).toBe('Help: Placeholder');
    await tap(info());
    expect([tip()?.textContent.trim(), info().getAttribute('aria-describedby') === tip()?.id, !!input()]).toEqual([INFO, true, true]);
    await keyIn(info(), 'Escape'); // shuts the tip alone
    expect([tip(), !!input()]).toEqual([null, true]);
  });

  test('a Placeholder typed and Enter sets the code\'s value and moves its cells, one undo step; Escape leaves both', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    const before = [project.codes, project.codeValues];
    await pressOn(laidChip('@FileNoun@'));
    await typeIn('@DirNoun@');
    await typeValue('Disks');
    await keyIn(valueField(), 'Escape');
    expect([input(), project.codes, project.codeValues]).toEqual([null, ...before]);

    await pressOn(laidChip('@FileNoun@'));
    input().dispatchEvent(new FocusEvent('blur', { relatedTarget: valueField() })); // to the Placeholder: still open
    await ticks();
    expect(input()).not.toBeNull();
    await typeValue('Files');
    await keyIn(valueField(), 'Enter');
    expect([input(), project.codeValues]).toEqual([null, { FileNoun: 'Files' }]);
    project.undo();
    expect([project.codes, project.codeValues]).toEqual(before);
  });

  test('an open box that nothing was typed in follows its placeholder, so an undo isn\'t written back as it closes', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    project.setCodeAndValues(0, 0, '^AP@FileNoun@', { FileNoun: 'Files' });
    await ticks();
    await pressOn(laidChip('@FileNoun@'));
    expect(valueField().value).toBe('Files');
    project.undo();
    await ticks();
    expect(valueField().value).toBe('');
    input().dispatchEvent(new FocusEvent('blur'));
    await ticks();
    expect([input(), project.codeValues]).toEqual([null, {}]);
    project.setCode(0, 0, '@FileNoun@^AP');
    await ticks();
    await pressOn(laidChip('@FileNoun@'));
    expect(useWorkspaceStore().codeDraft).toEqual({ col: 0, row: 0, part: 0 });
    await typeIn('@DirNoun@');
    project.undo(); // its code's place in the record taken by one that takes no cells: what's typed goes nowhere
    await ticks();
    expect([input(), useWorkspaceStore().codeDraft, project.codes]).toEqual([null, null, { '0,0': { text: '^AP@FileNoun@' } }]);
  });

  test('with a box open, a press on a chip whose code the row\'s move takes elsewhere only keeps what was typed', async () => {
    const { project, workspace } = await menuChips('P @FileNoun@ scan\x01,|');
    await pressOn(laidChip('@FileNoun@'));
    await typeValue('Files');
    down(kept('11,0'), START);
    onWindow('pointerup', START);
    await ticks();
    expect([input(), workspace.codeDraft, Object.keys(project.codes), project.codeValues]).toEqual([null, null, ['2,0', '12,0'], { FileNoun: 'Files' }]);
  });

  test('a code renamed in an untouched box leaves the new name\'s placeholder as it was', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu @DirNoun@');
    expect(project.setCodeAndValues(18, 0, '@DirNoun@', { DirNoun: 'Dirs' })).toBe(true);
    await ticks();
    await pressOn(laidChip('@FileNoun@'));
    await typeIn('@DirNoun@');
    await key('Enter');
    expect([input(), project.codes['0,0'], project.codeValues]).toEqual([null, { text: '^AP@DirNoun@' }, { DirNoun: 'Dirs' }]);
  });

  test('Enter on the (i) opens its tip and leaves the box open, applying nothing', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    await pressOn(laidChip('@FileNoun@'));
    await typeValue('Files');
    info().focus();
    await userEvent.keyboard('{Enter}');
    await ticks();
    expect([!!input(), tip()?.textContent.trim(), project.codeValues]).toEqual([true, INFO, {}]);
  });

  test('a press on the Placeholder\'s label, the box\'s padding or the (i) keeps the box open', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    await pressOn(laidChip('@FileNoun@'));
    await typeIn('@DirNoun@');
    await userEvent.click(valueField().labels[0], { position: { x: 3, y: 4 } }); // its words, not the field
    await ticks();
    expect([!!input(), document.activeElement === valueField(), project.codes['0,0']]).toEqual([true, true, { text: '^AP@FileNoun@' }]);
    await userEvent.click(host.querySelector('.code-chip .value'), { position: { x: 2, y: 2 } }); // its padding
    await userEvent.click(info());
    await ticks();
    expect([!!input(), document.activeElement === valueField(), project.codes['0,0']]).toEqual([true, true, { text: '^AP@FileNoun@' }]);
  });

  test('a placeholder with an @ is refused in the box, saying what one can hold', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    await pressOn(laidChip('@FileNoun@'));
    await typeValue('Fi@les');
    await keyIn(valueField(), 'Enter');
    expect([host.querySelector('.code-chip .refused')?.textContent, project.codeValues, valueField()?.value])
      .toEqual(['A placeholder is up to 80 characters, with no @ and no control characters.', {}, 'Fi@les']);
  });

  test('a placeholder that moves art past the edge is refused in the box, saying its line', async () => {
    const { project } = await menuChips(`Menu\r\n\x01P@FileNoun@${' '.repeat(74)}X`); // on line 2: the box counts from 1
    await pressOn(laidChip('@FileNoun@'));
    await typeValue('Folders');
    await keyIn(valueField(), 'Enter');
    expect([host.querySelector('.code-chip .refused')?.textContent, project.codeValues, valueField()?.value]).toEqual([i18n.global.t('codes.lineFull', { row: 2 }), {}, 'Folders']);
  });

  test('each chip\'s box edits its own codes in the record: a value code\'s in its place, the pole\'s in their own places', async () => {
    const stores = await bareChips();
    const { project } = stores;
    expect(project.setCode(0, 1, '^AP@FileNoun@^A,@AB@')).toBe(true);
    await ticks();
    expect([kept('0,1')?.textContent, laid().map((el) => el.textContent)]).toEqual(['^AP^A,', ['@FileNoun@', '@AB@']]);
    await pressOn(laidChip('@AB@'));
    expect(input().value).toBe('@AB@');
    await typeIn('@CD@');
    await key('Enter');
    expect(project.codes['0,1']).toEqual({ text: '^AP@FileNoun@^A,@CD@' });
    await pressOn(kept('0,1'));
    expect(input().value).toBe('^AP^A,');
    await typeIn('^AP^A,^A,'); // one more: after the last of its own
    await key('Enter');
    expect(project.codes['0,1']).toEqual({ text: '^AP@FileNoun@^A,^A,@CD@' });
    await pressOn(kept('0,1'));
    await typeIn(','); // fewer: in the first of its own places
    await key('Enter');
    expect(project.codes['0,1']).toEqual({ text: '^A,@FileNoun@@CD@' });
  });

  test('with no plugin on, a code typed in the pole\'s box asks for the plugin with the whole record, its @-codes kept', async () => {
    serveMarket();
    const stores = await drawing({ synchronet: false });
    const { project, workspace } = stores;
    project.setCodeKinds('ctrlA at');
    project.codes = { '0,1': { text: '^A,@FileNoun@' } };
    workspace.codesShown = true;
    await mountChips(stores, () => ({ coordsAt, typed: [] }));
    await settle(project);
    await pressOn(kept('0,1'));
    await typeIn('^AP');
    await key('Enter');
    await vi.waitFor(() => expect(workspace.pluginOffer?.code).toEqual({ col: 0, row: 1, text: '^AP@FileNoun@' }), PATIENT);
    expect(project.codes).toEqual({ '0,1': { text: '^A,@FileNoun@' } });
  });

  test('a drag into a code\'s cells is refused: the chip goes back and nothing changes', async () => {
    const { project } = await menuChips('@PROTNAME-L15@ and @FileNoun@ menu');
    const [codes, version] = [project.codes, project.history.version];
    down(laidChip('@FileNoun@'), START);
    onWindow('pointermove', by(-15, 0));
    await nextTick();
    expect(laidChip('@FileNoun@').style.transform).toBe('translate(-120px, 0px)');
    onWindow('pointerup', by(-15, 0));
    await ticks();
    expect([project.codes, project.history.version, laidChip('@FileNoun@').style.transform]).toEqual([codes, version, '']);
    down(laidChip('@FileNoun@'), START); // past its own cells, before the e of menu: it moves there, its old cells closed up
    onWindow('pointerup', by(6, 0));
    await ticks();
    expect(Object.keys(project.codes)).toEqual(['0,0', '22,0']);
  });

  test('a drag refused for the art it would move says why, as the box does, and nothing changes', async () => {
    const { project } = await menuChips(`P @FileNoun@ scan\r\nQ list${' '.repeat(73)}X`);
    const [codes, version] = [project.codes, project.history.version];
    toastMessage.value = null;
    down(laidChip('@FileNoun@'), START); // onto line 2, whose X would go past the edge
    onWindow('pointerup', by(0, 1));
    await ticks();
    expect([project.codes, project.history.version, toastMessage.value]).toEqual([codes, version, i18n.global.t('codes.lineFull', { row: 2 })]);
    project.addFrame();
    await nextTick();
    const framed = project.history.version;
    toastMessage.value = null;
    down(laidChip('@FileNoun@'), START); // along its own line, before the c of scan
    onWindow('pointerup', by(6, 0));
    await ticks();
    expect([project.codes, project.history.version, toastMessage.value]).toEqual([codes, framed, i18n.global.t('codes.framesOff')]);
  });

  test('an artist\'s box is read-only and says why', async () => {
    const { project } = await menuChips('\x01P@FileNoun@ menu');
    project._sharing = { role: 'artist' };
    await nextTick();
    expect(laidChip('@FileNoun@').title).toBe(useDrawingStore().hostOnly);
    await pressOn(laidChip('@FileNoun@'));
    expect([input()?.readOnly, valueField()?.readOnly, host.querySelector('.code-chip .refused')?.textContent]).toEqual([true, true, 'Only the room\'s host can change this.']);
    await key('Enter');
    expect([input(), project.codes, project.codeValues]).toEqual([null, { '0,0': { text: '^AP@FileNoun@' } }, {}]);
    down(laidChip('@FileNoun@'), START);
    onWindow('pointerup', by(6, 0));
    await ticks();
    expect(project.codes).toEqual({ '0,0': { text: '^AP@FileNoun@' } });
  });
});
