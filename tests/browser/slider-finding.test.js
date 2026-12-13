// "No visible change · Why?": a slider's move that changed nothing on screen, once its render is done, says why when the
// cells say (src/document/sliderFinding.js), as project.sliderFinding; the next move or any edit clears it.
import { test, expect, vi, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { getSetting } from '@/store/settings.js';
import { rectShape } from '@/document/shapes.js';
import RangeField from '@/components/RangeField.vue';
import HelpArticle from '@/components/help/HelpArticle.vue';
import { createTestApp, loadImage, settle } from '../support/app.js';

const COLS = 20, ROWS = 12;
async function app() {
  const { project, workspace, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: COLS, rows: ROWS }); // with Layer 1 over the base
  return { project, workspace, pinia };
}
async function move(project, key, values) {
  for (const v of values) project.setSlider(key, v);
  project.commitSliders(key);
  await settle(project);
  return project.sliderFindingNow;
}
const everyCell = (attrs) => Array.from({ length: COLS * ROWS / 2 }, (_, i) => ({ col: i % COLS, row: Math.floor(i / COLS), attrs }));

let host = null, mounted = null;
afterEach(() => {
  vi.useRealTimers();
  mounted?.unmount();
  host?.remove();
  mounted = host = null;
});

test('a covered change names the layer, and its cells', async () => {
  const { project } = await app();
  project.writeEditCells(everyCell({ char: 'A', fg: '#ffffff', bg: '#000000' }));
  project.commitEdit();
  await settle(project);
  const finding = await move(project, 'contrast', [130, 160]);
  expect(finding).toMatchObject({ kind: 'covered', key: 'contrast', layer: project.editId, slider: 'contrast', article: 'contrast' });
  expect(finding.cells.length).toBe(finding.count);
  expect(finding.count).toBeGreaterThan(0);
});

test('a visible change has no finding', async () => {
  const { project } = await app();
  expect(await move(project, 'contrast', [160])).toBeNull();
});

test('Edge thickness at Edges 0 waits on Edges', async () => {
  const { project } = await app();
  expect(await move(project, 'edgeThickness', [3])).toMatchObject({ kind: 'waits', on: 'edges', slider: 'edgeThickness' });
});

test('a companion color is found under its slider', async () => {
  const { project } = await app();
  expect(await move(project, 'edgeColor', ['#ff0000'])).toMatchObject({ kind: 'waits', on: 'edges', slider: 'edges', article: 'edges' });
});

test('the next move clears it, and so does any edit', async () => {
  const { project } = await app();
  await move(project, 'edgeThickness', [3]);
  project.setSlider('contrast', 160);
  expect(project.sliderFindingNow).toBeNull();
  project.commitSliders('contrast');
  await settle(project);
  expect(await move(project, 'edgeThickness', [2])).not.toBeNull();
  project.writeEditCells([{ col: 0, row: 0, attrs: { char: 'A', fg: '#ffffff', bg: '#000000' } }]);
  project.commitEdit();
  expect(project.sliderFindingNow).toBeNull();
  await move(project, 'edgeThickness', [3]);
  project.smoothing = 'low'; // a setting no slider has: the render it causes
  await settle(project);
  expect(project.sliderFindingNow).toBeNull();
});

test('switching frames clears it', async () => {
  const { project } = await app();
  expect(await move(project, 'edgeThickness', [3])).not.toBeNull();
  project.addFrame('blank');
  await settle(project);
  expect(project.sliderFindingNow).toBeNull();
  expect(project.sliderFinding).toBeNull();
});

test('a hidden base says so, never that the picture was absorbed', async () => {
  const { project } = await app();
  project.setLayerHidden('base', true);
  await settle(project);
  expect(await move(project, 'contrast', [160])).toMatchObject({ kind: 'hidden' });
});

const paintAll = (project) => {
  project.paintStroke(Array.from({ length: COLS * ROWS }, (_, i) => ({ x: i % COLS, y: Math.floor(i / COLS), alpha: 1 })), '#ff0000');
  project.commitEdit();
};

test('paint over the whole picture on an upper layer covers it', async () => {
  const { project } = await app();
  project.useLayer(project.addLayer('cells', project.editId));
  paintAll(project);
  await settle(project);
  expect(await move(project, 'contrast', [160])).toMatchObject({ kind: 'covered', layer: project.editId });
});

test("paint on the lower group's cells layer is in the base's cells: no finding, the first move after it or the next", async () => {
  const { project } = await app();
  paintAll(project);
  await settle(project);
  expect(await move(project, 'contrast', [160])).toBeNull();
  expect(await move(project, 'contrast', [220])).toBeNull();
});

test('a shown vector layer over the covering cells layer: no finding, as hiding that layer would show nothing', async () => {
  const { project, workspace } = await app();
  project.writeEditCells(everyCell({ char: 'A', fg: '#ffffff', bg: '#000000' }));
  project.commitEdit();
  const vector = project.addLayer('vector', project.editId);
  workspace.pickLayer(vector);
  project.addShape(rectShape(0, 0, COLS, ROWS, { fill: '#ff0000' })); // a color Contrast leaves as it is
  project.commitEdit();
  await settle(project);
  expect(await move(project, 'contrast', [160])).toBeNull();
});

test('a render that fails says nothing about the move it was for', async () => {
  const { project } = await app();
  const quiet = (event) => event.preventDefault();
  window.addEventListener('unhandledrejection', quiet);
  vi.spyOn(project.renderer, 'render').mockRejectedValueOnce(new Error('a solver failed'));
  try {
    expect(await move(project, 'contrast', [160])).toBeNull();
  } finally {
    window.removeEventListener('unhandledrejection', quiet);
    vi.restoreAllMocks();
  }
});

test('the mark under the slider opens its article in HELP', async () => {
  const { project, workspace, pinia } = await app();
  await move(project, 'edgeThickness', [3]);
  host = document.createElement('div');
  document.body.append(host);
  mounted = createApp({ render: () => h(RangeField, { setting: getSetting('edgeThickness'), modelValue: 3 }) }).use(pinia).use(i18n);
  mounted.mount(host);
  await nextTick();
  const why = host.querySelector('.finding button');
  expect(why.closest('.finding').textContent).toContain('No visible change');
  why.click();
  expect([workspace.sidePanelTab, workspace.helpArticle]).toEqual(['help', 'edgeThickness']);
});

test("the box in the slider's article says why; Show them outlines the cells a moment, Hide hides the layer", async () => {
  const { project, workspace, pinia } = await app();
  project.writeEditCells(everyCell({ char: 'A', fg: '#ffffff', bg: '#000000' }));
  project.commitEdit();
  await settle(project);
  const finding = await move(project, 'contrast', [160]);
  host = document.createElement('div');
  document.body.append(host);
  const article = { id: 'contrast', meta: { title: 'Contrast', group: 'sliders', summary: '', related: [] }, blocks: [] };
  mounted = createApp({ render: () => h(HelpArticle, { article, index: { articles: {} } }) }).use(pinia).use(i18n);
  mounted.mount(host);
  await nextTick();
  expect(finding).toMatchObject({ kind: 'covered', layer: project.editId });
  expect(host.querySelector('.finding p').textContent).toContain(String(finding.count));
  const [show, hide] = host.querySelectorAll('.finding .acts button');
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  show.click();
  expect([...workspace.findingCells.mask.keys()].filter((i) => workspace.findingCells.mask[i])).toEqual(finding.cells);
  vi.advanceTimersByTime(2000);
  expect(workspace.findingCells).toBeNull();
  vi.useRealTimers();
  hide.click();
  expect(project.layerHidden(project.editId)).toBe(true);
  await nextTick();
  expect(host.querySelector('.finding')).toBeNull(); // what shows has changed: the finding goes
});
