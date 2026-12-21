// The records a plugin keeps on grid cells drawn over the ANSI view (CellDataOverlay.vue): each by its kind's draw, on
// its own cell, while the Cell data tool is the tool; and a record's box, which edits its fields, adds and removes its
// other values, and deletes it, each one undo step.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createTestApp, frames, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { toastMessage } from '@/composables/useToast';
import { usePluginStore } from '@/store/PluginStore';
import { i18n, t } from '@/i18n';
import CellDataOverlay from '@/components/CellDataOverlay.vue';

const PLUGIN = 'jane.marks', MARK = `plugin:${PLUGIN}/mark`, PIN = `plugin:${PLUGIN}/pin`;
// What each kind's draw does, set by a test.
let onMark = () => {}, onPin = () => {};
const [KIND, PIN_KIND] = readScript({ default: { cellData: [
  {
    id: 'mark', name: 'Mark', draw: (...args) => onMark(...args),
    fields: [
      { id: 'h', kind: 'slider', name: 'H', min: 0, max: 100, step: 1, default: 1 },
      { id: 'shape', kind: 'choice', name: 'Shape', choices: ['Round', 'Square'], default: 0 },
      { id: 'label', kind: 'text', name: 'Label', default: '-' },
      { id: 'w', kind: 'number', name: 'W', min: 0, max: 100, step: 1, default: 1 },
    ],
  },
  { id: 'pin', name: 'Pin', draw: (...args) => onPin(...args), fields: [] },
] } }, 5).cellData;

const CELL = { width: 10, height: 20 };
const place = (col, row) => ({ left: `${col * CELL.width}px`, top: `${row * CELL.height}px` });

let mounted = null, host = null;
afterEach(() => {
  mounted?.unmount();
  host?.remove();
  mounted = host = null;
  onMark = onPin = () => {};
  unregisterScript(PLUGIN);
});

// A 20 by 20 grid (10 lines) with the Cell data tool on Mark, five cells by three in view, and the overlay mounted.
async function drawing({ hash = 'h' } = {}) {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  await settle(app.project);
  app.workspace.editorTab = 'output';
  await onPlugin({ cellData: [KIND, PIN_KIND] }, { pluginId: PLUGIN, hash, pinia: app.pinia, manifest: { phosphor: 5 } });
  app.workspace.setActiveTool('celldata');
  app.workspace.cellDataKind = MARK;
  app.workspace.ansiViewOrigin = { col: 0, row: 0 };
  app.workspace.ansiViewSize = { cols: 5, rows: 3 };
  await mount(app);
  return app;
}
async function mount(app) {
  host = document.createElement('div');
  document.body.append(host);
  mounted = createApp({ render: () => h(CellDataOverlay, { cell: CELL, place }) }).use(app.pinia).use(i18n);
  mounted.mount(host);
  await frames(2);
}
function unmount() {
  mounted.unmount();
  host.remove();
  mounted = host = null;
}
const marks = (project) => project.cellData[PLUGIN]?.mark?.edit ?? {};
const box = () => host.querySelector('[role="dialog"]');
async function change(el, value, type = 'change') {
  el.value = value;
  el.dispatchEvent(new Event(type, { bubbles: true }));
  await nextTick();
}
async function press(button) {
  button.click();
  await nextTick();
}

test('draw is called once per record in view, clipped, with values, box and look', async () => {
  const calls = [];
  onMark = (ctx, values, cellBox, look) => {
    calls.push({ values, box: cellBox, look });
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 1000, 1000); // the clip keeps it to the record's cell
  };
  const app = await drawing();
  app.project.typeAt(2, 1, 'A', { fg: '#ffffff', bg: '#000000' });
  app.project.commitEdit();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 }, '12,1': { h: 4 } }); // the second is out of view
  await settle(app.project);
  calls.length = 0;
  app.workspace.ansiViewSize = { cols: 5, rows: 4 }; // drawn again
  await frames(2);
  expect(calls).toHaveLength(1);
  const [{ values, box: cellBox, look }] = calls;
  expect(values.h).toBe(3);
  expect(values.shape).toBe(0);
  expect(Object.isFrozen(values)).toBe(true);
  expect(cellBox).toEqual({ x: 2 * CELL.width, y: 1 * CELL.height, width: CELL.width, height: CELL.height });
  expect(look.char).toBe('A');
  expect(look.fg).toEqual({ r: 255, g: 255, b: 255 });
  expect(Object.isFrozen(look) && Object.isFrozen(look.fg)).toBe(true);
  const canvas = host.querySelector('[data-cell-data-overlay]'), dpr = devicePixelRatio, ctx = canvas.getContext('2d');
  const alphaAt = (col, row) => ctx.getImageData(Math.floor((col + 0.5) * CELL.width * dpr), Math.floor((row + 0.5) * CELL.height * dpr), 1, 1).data[3];
  expect(alphaAt(2, 1)).toBe(255);
  expect(alphaAt(1, 1)).toBe(0);
  expect(alphaAt(2, 0)).toBe(0);
  app.project.putCellData(MARK, 'edit', { '2,1': null }); // drawn again at the same size: what was there is cleared
  await frames(2);
  expect(alphaAt(2, 1)).toBe(0);
});

test('a value that no longer fits reaches draw as the default, and other values as stored', async () => {
  const calls = [];
  onMark = (ctx, values) => calls.push(values);
  const app = await drawing();
  app.project.cellData = { [PLUGIN]: { mark: { edit: { '1,1': Object.freeze({ h: 500, tags: Object.freeze([1, 2]) }) } } } };
  await frames(2);
  expect(calls.at(-1).h).toBe(1);
  expect(calls.at(-1).tags).toEqual([1, 2]);
});

test('nothing is drawn while the tool is off, or for another kind', async () => {
  let marked = 0, pinned = 0;
  onMark = () => { marked++; };
  onPin = () => { pinned++; };
  const app = await drawing();
  app.project.putCellData(PIN, 'edit', { '1,1': {} });
  await frames(2);
  expect(pinned).toBe(0); // Mark is the kind chosen
  app.workspace.setActiveTool('brush');
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  await frames(2);
  expect(marked).toBe(0);
  expect(host.querySelector('[data-cell-data-overlay]').style.display).toBe('none');
  app.workspace.setActiveTool('celldata');
  await frames(2);
  expect(marked).toBe(1);
});

test('a draw that throws is said once and the kind stops drawing', async () => {
  let calls = 0;
  onMark = () => {
    calls++;
    throw new Error('no ink');
  };
  const app = await drawing({ hash: 'throws' }); // a hash of its own: a failure is remembered for the visit
  toastMessage.value = null;
  app.project.putCellData(MARK, 'edit', { '1,1': { h: 2 }, '2,1': { h: 3 } });
  await frames(2);
  expect(calls).toBe(1);
  expect(toastMessage.value).toBe(t('tools.cellData.drawFailed', { name: 'Mark', message: 'no ink' }));
  toastMessage.value = null;
  app.project.putCellData(MARK, 'edit', { '3,1': { h: 4 } });
  await frames(2);
  expect(calls).toBe(1);
  expect(toastMessage.value).toBe(null);
  onMark = () => { calls++; };
  usePluginStore(app.pinia).useScript(PLUGIN, 'throws-fixed', { cellData: [KIND, PIN_KIND] }); // a Reload, a new script
  await frames(2);
  expect(calls).toBeGreaterThan(1);
});

test('the box edits and deletes, each one step, and a press or a wheel in it stays in it', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3, extra: 'x' } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  await nextTick();
  expect(box().getAttribute('aria-label')).toBe('Mark');
  expect(document.activeElement).toBe(box().querySelector('input[type="range"]'));
  const reached = [];
  for (const type of ['pointerdown', 'wheel']) host.addEventListener(type, () => reached.push(type));
  box().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  box().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40 }));
  expect(reached).toEqual([]); // the art's viewport would start a stroke, and scroll the art in place of the box
  await press(box().querySelectorAll('[aria-label=Shape] button')[1]); // Square
  expect(marks(app.project)['2,1']).toEqual({ h: 3, shape: 1, extra: 'x' });
  const slider = box().querySelector('input[type="range"]');
  for (const value of ['10', '20', '30']) await change(slider, value, 'input'); // a drag
  expect(marks(app.project)['2,1'].h).toBe(3);
  await change(slider, '30'); // let go
  expect(marks(app.project)['2,1']).toEqual({ h: 30, shape: 1, extra: 'x' });
  [...box().querySelectorAll('button')].find((el) => el.textContent.trim() === t('tools.cellData.delete')).click();
  await nextTick();
  expect(marks(app.project)).toEqual({});
  expect(app.workspace.cellDataBox).toBe(null);
  expect(box()).toBe(null);
  // One undo each: the delete, the whole drag, the choice.
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 30, shape: 1, extra: 'x' });
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, shape: 1, extra: 'x' });
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, extra: 'x' });
});

test('the box adds and removes other values, and Escape closes it', async () => {
  const calls = [];
  onMark = (ctx, values) => calls.push(values);
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  const [name, value] = box().querySelectorAll('.add input');
  const add = box().querySelector('.add button');
  await change(name, 'h', 'input'); // a declared field's name
  expect(add.disabled).toBe(true);
  await change(name, 'tags', 'input');
  await change(value, '[1, 2]', 'input');
  add.click();
  await nextTick();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, tags: [1, 2] });
  await change(name, 'note', 'input');
  await change(value, 'hello', 'input');
  add.click();
  await nextTick();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, tags: [1, 2], note: 'hello' });
  expect(box().textContent).toContain('[1,2]');
  await frames(2);
  expect(calls.at(-1).tags).toEqual([1, 2]);
  const removeTags = box().querySelector('button[aria-label="' + t('tools.cellData.removeNamed', { name: 'tags' }) + '"]');
  removeTags.focus();
  removeTags.click();
  await nextTick();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, note: 'hello' });
  expect(box().contains(document.activeElement)).toBe(true); // the button went with its row: focus stays in the box, so Escape still reaches it
  box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await nextTick();
  expect(app.workspace.cellDataBox).toBe(null);
  // One undo each: the remove, the second add, the first.
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, tags: [1, 2], note: 'hello' });
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, tags: [1, 2] });
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3 });
});

test('the box\'s add, remove and a field\'s change keep a value past its field as stored', async () => {
  const app = await drawing();
  app.project.cellData = { [PLUGIN]: { mark: { edit: { '2,1': Object.freeze({ h: 500, extra: 'x' }) } } } }; // a plugin's update narrowed h
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  await nextTick();
  const [name, value] = box().querySelectorAll('.add input');
  await change(name, 'tags', 'input');
  await change(value, '[1]', 'input');
  box().querySelector('.add button').click();
  await nextTick();
  expect(marks(app.project)['2,1']).toEqual({ h: 500, extra: 'x', tags: [1] });
  box().querySelector('button[aria-label="' + t('tools.cellData.removeNamed', { name: 'extra' }) + '"]').click();
  await nextTick();
  expect(marks(app.project)['2,1']).toEqual({ h: 500, tags: [1] });
  await press(box().querySelectorAll('[aria-label=Shape] button')[1]); // Square
  expect(marks(app.project)['2,1']).toEqual({ h: 500, shape: 1, tags: [1] });
});

test('a text field takes a pasted tab or other control character as a space, never the field\'s default', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  await nextTick();
  const label = box().querySelector('#cell-data-box-label');
  await change(label, 'a\tb\u0007c', 'input');
  await change(label, 'a\tb\u0007c');
  expect(marks(app.project)['2,1']).toEqual({ h: 3, label: 'a b c' });
});

test('a number field is typed, and held to its range', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  await nextTick();
  const w = box().querySelector('#cell-data-box-w');
  expect(w.type).toBe('number');
  expect([w.min, w.max, w.step, w.value]).toEqual(['0', '100', '1', '1']);
  await change(w, '42');
  expect(marks(app.project)['2,1']).toEqual({ h: 3, w: 42 });
  await change(w, '250');
  expect(marks(app.project)['2,1']).toEqual({ h: 3, w: 100 });
  expect(w.value).toBe('100');
  await change(w, '');
  expect(marks(app.project)['2,1']).toEqual({ h: 3, w: 100 });
  expect(w.value).toBe('100');
  app.project.undo();
  expect(marks(app.project)['2,1']).toEqual({ h: 3, w: 42 });
});

test('a field\'s change heard after its record went writes nothing', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  await nextTick();
  const label = box().querySelector('#cell-data-box-label');
  await change(label, 'typed', 'input');
  app.project.undo(); // the record goes before the box is drawn again, and the field's change comes then
  label.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
  expect(app.project.cellData).toEqual({});
  expect(box()).toBe(null);
});

test('the box closes when its record goes, and a new drawing or a grid size drops the region and the box', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  app.project.undo();
  await nextTick();
  expect(app.workspace.cellDataBox).toBe(null);
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  app.workspace.cellDataRegion = { c0: 0, r0: 0, c1: 3, r1: 3 };
  await nextTick();
  app.project.aspectLock = false;
  app.project.updateCols(10);
  await settle(app.project);
  expect(app.workspace.cellDataBox).toBe(null);
  expect(app.workspace.cellDataRegion).toBe(null);
  app.workspace.cellDataBox = { col: 2, row: 1 };
  app.workspace.cellDataRegion = { c0: 0, r0: 0, c1: 3, r1: 3 };
  await app.project.setBlankCanvas({ withLayer: true, cols: 10, rows: 20 });
  await settle(app.project);
  expect(app.workspace.cellDataBox).toBe(null);
  expect(app.workspace.cellDataRegion).toBe(null);
});

test('a wide character\'s second column reaches draw as \'\'', async () => {
  const looks = {};
  onMark = (ctx, values, cellBox, look) => { looks[cellBox.x / CELL.width] = look.char; };
  const app = await drawing();
  expect(app.project.typeAt(3, 0, '漢', { fg: '#ffffff', bg: '#000000' })).toBe(true);
  app.project.commitEdit();
  await settle(app.project);
  app.project.putCellData(MARK, 'edit', { '3,0': { h: 3 }, '4,0': { h: 3 } });
  await frames(2);
  expect(looks).toEqual({ 3: '漢', 4: '' });
});

test('the box writes and deletes both columns of a wide character', async () => {
  const app = await drawing();
  expect(app.project.typeAt(4, 0, '漢', { fg: '#ffffff', bg: '#000000' })).toBe(true);
  app.project.commitEdit();
  await settle(app.project);
  app.project.putCellData(MARK, 'edit', { '4,0': { h: 3 }, '5,0': { h: 3 } });
  app.workspace.cellDataBox = { col: 5, row: 0 };
  await nextTick();
  await press(box().querySelectorAll('[aria-label=Shape] button')[1]); // Square
  expect(marks(app.project)).toEqual({ '4,0': { h: 3, shape: 1 }, '5,0': { h: 3, shape: 1 } });
  [...box().querySelectorAll('button')].find((el) => el.textContent.trim() === t('tools.cellData.delete')).click();
  await nextTick();
  expect(marks(app.project)).toEqual({});
});

test('the box closes with another tool or when the view goes, and a grid changed meanwhile drops the region', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  app.workspace.setActiveTool('brush');
  await nextTick();
  expect(app.workspace.cellDataBox).toBe(null);
  app.workspace.setActiveTool('celldata');
  await nextTick();
  app.workspace.cellDataBox = { col: 2, row: 1 };
  app.workspace.cellDataRegion = { c0: 0, r0: 0, c1: 3, r1: 3 };
  await nextTick();
  expect(box()).not.toBe(null);
  unmount(); // another tab
  expect(app.workspace.cellDataBox).toBe(null);
  app.project.aspectLock = false;
  app.project.updateCols(10);
  await settle(app.project);
  expect(app.workspace.cellDataRegion).not.toBe(null);
  await mount(app);
  expect(app.workspace.cellDataRegion).toBe(null);
});

test('the selected layer\'s records are drawn as they are, every other shown layer\'s faint, and a hidden layer\'s not at all', async () => {
  onMark = (ctx) => {
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 1000, 1000);
  };
  const app = await drawing();
  const top = app.project.addLayer('cells', 'edit');
  app.workspace.pickLayer('edit');
  app.project.putCellData(MARK, 'base', { '1,1': { h: 3 } });
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.project.putCellData(MARK, top, { '3,1': { h: 3 } });
  app.project.setLayerHidden(top, true);
  await settle(app.project);
  await frames(2);
  const selected = host.querySelector('[data-cell-data-overlay]'), faint = host.querySelector('[data-cell-data-faint]');
  expect(Number(getComputedStyle(faint).opacity)).toBeLessThan(1);
  expect(getComputedStyle(faint).pointerEvents).toBe('none');
  const alphaAt = (canvas, col, row) => canvas.getContext('2d').getImageData(Math.floor((col + 0.5) * CELL.width * devicePixelRatio), Math.floor((row + 0.5) * CELL.height * devicePixelRatio), 1, 1).data[3];
  expect([1, 2, 3].map((col) => alphaAt(selected, col, 1))).toEqual([0, 255, 0]);
  expect([1, 2, 3].map((col) => alphaAt(faint, col, 1))).toEqual([255, 0, 0]);
  app.workspace.pickLayer('base');
  await frames(2);
  expect([1, 2, 3].map((col) => alphaAt(selected, col, 1))).toEqual([255, 0, 0]);
  expect([1, 2, 3].map((col) => alphaAt(faint, col, 1))).toEqual([0, 255, 0]);
  app.project.setLayerHidden(top, false);
  await settle(app.project);
  await frames(2);
  expect([1, 2, 3].map((col) => alphaAt(faint, col, 1))).toEqual([0, 255, 255]);
});

test('the box is the selected layer\'s record\'s, and closes when another layer is selected', async () => {
  const app = await drawing();
  app.project.putCellData(MARK, 'base', { '2,1': { h: 7 }, '3,1': { h: 7 } });
  app.project.putCellData(MARK, 'edit', { '2,1': { h: 3 } });
  app.workspace.cellDataBox = { col: 3, row: 1 }; // only the base has one here
  await nextTick();
  expect(app.workspace.cellDataBox).toBe(null);
  app.workspace.cellDataBox = { col: 2, row: 1 };
  await nextTick();
  expect(box()).not.toBe(null);
  app.workspace.pickLayer('base');
  await nextTick();
  expect(app.workspace.cellDataBox).toBe(null);
});
