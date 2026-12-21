// A plugin's settings on the picked layer (docs/plugins.md, Keeping settings on layers) as sections of their own in the
// settings column (ControlPanel.vue, LayerSetting.vue): after Layer, named with the setting, the layer and the plugin,
// each change one undo step on that layer, folded counting its shown fields off their defaults, none where no plugin runs.
import { test, expect, afterEach } from 'vitest';
import { createApp, nextTick } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, openSections, settle } from '../support/app.js';
import { readScript } from '@/plugins/script';
import { unregisterScript } from '@/plugins/solvers';
import { usePluginStore } from '@/store/PluginStore';
import { useRoomStore } from '@/store/RoomStore';
import { rectShape } from '@/document/shapes.js';
import { onPlugin } from '../support/pluginSolvers.js';
import cellMarks from '../fixtures/plugins/cell-marks/cell-marks.js';
import ControlPanel from '@/components/ControlPanel.vue';

const MARKS = 'test.cell-marks', SIDE = `plugin:${MARKS}/side`, SCALE = `plugin:${MARKS}/scale`;
const NOTES = 'test.notes', NOTE = `plugin:${NOTES}/note`;

let app = null, host = null;
afterEach(() => {
  app?.unmount();
  host?.remove();
  app = host = null;
  unregisterScript(MARKS);
  unregisterScript(NOTES);
});

// A drawing with Layer 1 and a vector layer, the cell-marks plugin on (named as its manifest names it), the sections
// given opened, and the panel mounted.
async function mount(opened = []) {
  const stores = await createTestApp();
  await stores.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 10 });
  stores.project.addShape(rectShape(0, 0, 4, 4, { fill: '#ff0000' }));
  await settle(stores.project);
  stores.workspace.pickLayer('base');
  await onPlugin(readScript({ default: cellMarks }, 8), { pluginId: MARKS, hash: 'marks', pinia: stores.pinia, manifest: { phosphor: 8, name: 'Cell marks' } });
  openSections(opened);
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(ControlPanel).use(stores.pinia).use(i18n);
  app.mount(host);
  await nextTick();
  return stores;
}
const fieldsets = () => [...host.querySelectorAll('fieldset')].filter((f) => f.querySelector('legend button.fold'));
const titles = () => fieldsets().map((f) => f.querySelector('span.title').firstChild.textContent);
const section = (title) => fieldsets().find((f) => f.querySelector('span.title').firstChild.textContent === title);
const lit = (fieldset, name) => [...fieldset.querySelectorAll(`[aria-label=${name}] button`)].findIndex((b) => b.getAttribute('aria-pressed') === 'true');

test('each setting a picked layer takes is a folded section after Layer, named with the layer and the plugin', async () => {
  const { workspace } = await mount();
  expect(titles().slice(0, 4)).toEqual(['Layer', 'Side', 'Scale', 'Transforms']);
  for (const title of ['Side', 'Scale']) {
    expect(section(title).querySelector('span.sub').textContent.trim()).toBe('Base');
    expect(section(title).querySelector('span.chip').textContent).toBe('Cell marks');
    expect(section(title).querySelector('button.fold').getAttribute('aria-expanded')).toBe('false');
    expect(section(title).dataset.help).toBe('layer-actions');
  }
  workspace.pickLayer('vector');
  await nextTick();
  expect(titles().slice(0, 3)).toEqual(['Layer', 'Scale', 'Transforms']); // no Side on a vector layer
  expect(section('Scale').querySelector('span.sub').textContent.trim()).toBe('Vector 1');
});

test('a change in it is one undo step on that layer, and picking another layer shows that one\'s', async () => {
  const { project, workspace, pinia } = await mount([`layer-setting:${SIDE}`, `layer-setting:${NOTE}`]);
  const version = project.history.version;
  section('Side').querySelectorAll('[aria-label=Side] button')[1].click();
  await nextTick();
  expect(project.layerSettings).toEqual({ [MARKS]: { side: { base: { side: 1 } } } });
  expect(project.history.version - version).toBe(1);
  expect(lit(section('Side'), 'Side')).toBe(1);
  workspace.pickLayer('edit');
  await nextTick();
  expect(section('Side').querySelector('span.sub').textContent.trim()).toBe('Layer 1');
  expect(lit(section('Side'), 'Side')).toBe(0); // Layer 1's: none, its default
  project.undo();
  workspace.pickLayer('base');
  await nextTick();
  expect(project.layerSettings).toEqual({});
  expect(lit(section('Side'), 'Side')).toBe(0);

  // What's typed is held till it's kept; picking another layer drops it, so that layer's own shows.
  await onPlugin({ layerSettings: readScript({ default: { layerSettings: [{ id: 'note', name: 'Note', fields: [{ id: 'note', kind: 'text', name: 'Note', default: '', most: 20 }] }] } }, 8).layerSettings },
    { pluginId: NOTES, hash: 'notes', pinia, manifest: { phosphor: 8, name: 'Notes' } });
  await nextTick();
  const box = () => section('Note').querySelector('input[type=text]');
  box().value = 'half';
  box().dispatchEvent(new Event('input'));
  await nextTick();
  workspace.pickLayer('edit');
  await nextTick();
  expect(box().value).toBe('');
  box().value = 'kept';
  box().dispatchEvent(new Event('input'));
  box().dispatchEvent(new Event('change'));
  await nextTick();
  expect(project.layerSettings[NOTES]).toEqual({ note: { edit: { note: 'kept' } } });
});

test('folded, it counts its shown fields off their defaults', async () => {
  const { project } = await mount();
  const on = () => section('Scale').querySelector('span.on')?.textContent ?? null;
  expect(on()).toBe(null);
  project.putLayerSetting(SCALE, 'base', { scale: 1, gap: 3 });
  await nextTick();
  expect(on()).toBe('2 on'); // Scale and Gap; Spot at its default
  project.putLayerSetting(SCALE, 'base', { scale: 0, gap: 3 });
  await nextTick();
  expect(on()).toBe(null); // Gap kept, but not shown while Scale is None
  section('Scale').querySelector('button.fold').click();
  await nextTick();
  expect(section('Scale').querySelector('[aria-label=Gap]')).toBe(null);
});

test('none in a room or with plugins off', async () => {
  const { pinia } = await mount();
  expect(titles()).toContain('Side');
  usePluginStore(pinia).off = true;
  await nextTick();
  expect(titles()).not.toContain('Side');
  usePluginStore(pinia).off = false;
  useRoomStore(pinia).role = 'host';
  await nextTick();
  expect(titles()).not.toContain('Side');
  expect(titles()).not.toContain('Scale');
});

test('inside an art layer, it\'s the art layer\'s vector layer\'s, and not locked with the drawing\'s settings', async () => {
  const { project, workspace } = await mount([`layer-setting:${SCALE}`]);
  workspace.pickLayer('edit');
  project.typeAt(2, 1, 'H', { fg: '#ff0000' });
  project.commitEdit();
  workspace.selection = { c0: 1, r0: 0, c1: 6, r1: 2 };
  expect(project.enterArt(project.makeArtLayer())).toBe(true);
  workspace.editorTab = 'output'; // as entering one does (VectorOptions, the Select tool)
  await nextTick();
  expect(titles().slice(0, 3)).toEqual(['Layer', 'Scale', 'Transforms']);
  expect(section('Scale').querySelector('span.sub').textContent.trim()).toBe(section('Layer').querySelector('span.sub').textContent.trim());
  expect(section('Scale').querySelector('span.sub').textContent.trim()).toMatch(/^Vector/);
  // The drawing's settings are off in there; this one is the layer's own, so it takes a change, one undo step.
  expect(section('Scale').disabled).toBe(false);
  const version = project.history.version;
  section('Scale').querySelectorAll('[aria-label=Scale] button')[1].click();
  await nextTick();
  expect(project.layerSettings[MARKS].scale[project.drawsOn].scale).toBe(1);
  expect(project.history.version - version).toBe(1);
});

test('a plugin loaded again with other fields draws them in the open section', async () => {
  const { pinia } = await mount();
  const note = (id) => readScript({ default: { layerSettings: [{ id: 'note', name: 'Note', fields: [{ id, kind: 'text', name: id, default: '', most: 20 }] }] } }, 8).layerSettings;
  await onPlugin({ layerSettings: note('first') }, { pluginId: NOTES, hash: 'notes', pinia, manifest: { phosphor: 8, name: 'Notes' } });
  await nextTick();
  expect(section('Note').querySelector('input[type=text]').id).toContain('first');
  await onPlugin({ layerSettings: note('second') }, { pluginId: NOTES, hash: 'notes2', pinia, manifest: { phosphor: 8, name: 'Notes' } });
  await nextTick();
  expect(section('Note').querySelector('input[type=text]').id).toContain('second');
});
