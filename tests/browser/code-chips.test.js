// The chips a drawing's codes are drawn as while they're shown (CodeChips.vue): a typed code's over its own cells, any
// other code's above the cell it comes before; and the ANSI view (its DOM renderer) showing spaces where a code is
// while they're hidden, and the chip once shown, with the document's cells never touched.
import { test, expect, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, settle } from '../support/app.js';
import CodeChips from '@/components/CodeChips.vue';
import AnsiEditor from '@/components/AnsiEditor.vue';

let app = null, host = null, workspaceKept = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  if (workspaceKept) workspaceKept.ansiRenderer = 'canvas'; // kept in this browser's storage, for the tests after
  app = host = workspaceKept = null;
});

const chip = (place) => host.querySelector(`.code-chip[data-place="${place}"]`);
const box = (el) => [el.style.left, el.style.top, el.style.width, el.style.height];
const at = (el) => [el.style.left, el.style.top]; // a kept chip's place; its size is a look
const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

async function drawing() {
  const stores = await createTestApp();
  await stores.project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 }); // 6 grid rows are 3 lines
  return stores;
}
const typed = [{ col: 1, row: 1, length: 4, text: '@AB@' }];
const place = (col, row) => ({ left: `${col * 8}px`, top: `${row * 16}px` });

async function mountChips(stores, props = {}) {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(CodeChips, { typed, cell: { width: 8, height: 16 }, place, coordsAt: () => null, ...props }) })
    .use(stores.pinia).use(i18n);
  app.mount(host);
  await nextTick();
}
function withCodes({ project, workspace }) {
  project.setCodeKind('synchronet');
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
  stores.project.setCodeKind('synchronet');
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

test('a kept code\'s chip sits above the cell it comes before, holding its text', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  expect(chip('4,1').className.includes('kept')).toBe(true);
  expect([chip('4,1').textContent, at(chip('4,1'))]).toEqual(['^A,^A,', ['32px', '0px']]); // one row up
});

test('on the top row it sits below; past the right edge it\'s pulled in; the end of the screen is in the last corner', async () => {
  const stores = await drawing();
  withCodes(stores);
  await mountChips(stores);
  expect(at(chip('2,0'))).toEqual(['16px', '16px']); // below row 0
  expect(at(chip('11,2'))).toEqual(['8px', '16px']); // eleven wide, ending at the art's right edge (96px)
  expect(at(chip('0,3'))).toEqual(['72px', '32px']); // on the last row, against the right edge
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
  project.setCodeKind('synchronet');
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
