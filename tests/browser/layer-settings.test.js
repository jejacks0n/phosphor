// Layer settings in the drawing (the layerSettings setting, putLayerSetting in src/store/project/cellData.js): records a
// plugin keeps on a layer, going with it as cell data does (copied, deleted, dropped by a merge) minus the joining, each
// change an undo step, saved with the drawing whether or not the plugin is there, and never in a room; and what a kind's
// accepts says of a layer (acceptsLayer, pluginLayer in src/tools/pluginTool.js).
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { layerSettingFor, unregisterScript } from '@/plugins/solvers';
import { acceptsLayer, pluginLayer } from '@/tools/pluginTool.js';
import { toastMessage } from '@/composables/useToast';
import { t } from '@/i18n';
import { writeProject } from '@/document/projectIO.js';
import { missingPlugins } from '@/document/renderPlugins.js';
import { roomParts } from '@/store/project/shared.js';
import { usePluginStore } from '@/store/PluginStore';
import { makeShape, rectShape } from '@/document/shapes.js';

const PLUGIN = 'jane.marks', RESIZE = `plugin:${PLUGIN}/resize`;
const [KIND] = readScript({ default: { layerSettings: [{
  id: 'resize', name: 'Resize',
  fields: [{ id: 'mode', kind: 'choice', name: 'Mode', choices: ['Grow', 'Scale'], default: 0 }],
}] } }, 7).layerSettings;

afterEach(() => unregisterScript(PLUGIN));

async function drawing() {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  await settle(app.project);
  await onPlugin({ layerSettings: [KIND] }, { pluginId: PLUGIN, pinia: app.pinia, manifest: { phosphor: 7 } });
  return app;
}

const all = (project) => project.layerSettings[PLUGIN]?.resize ?? {};
const type = (project, id, col, row) => {
  project.useLayer(id);
  project.typeAt(col, row, 'x', { fg: '#ffffff' });
  project.commitPending();
};

test('a setting put on a layer, changed and removed is one undo step each; refused when it can\'t be, with no step', async () => {
  const { project } = await drawing();
  expect(project.putLayerSetting(RESIZE, 'edit', { mode: 1 })).toBe(true);
  expect(project.putLayerSetting(RESIZE, 'base', { mode: 0, extra: [1, { a: 'b' }] })).toBe(true);
  expect(Object.isFrozen(all(project).base.extra)).toBe(true);
  expect(project.putLayerSetting(RESIZE, 'base', null)).toBe(true);
  expect(project.layerSettings).toEqual({ [PLUGIN]: { resize: { edit: { mode: 1 } } } });
  expect(project.isDirty).toBe(true);

  const version = project.history.version, before = project.layerSettings;
  expect(project.putLayerSetting(RESIZE, 'edit', { mode: 1 })).toBe(false); // no change
  expect(project.putLayerSetting(RESIZE, 'base', null)).toBe(false);
  expect(project.putLayerSetting('plugin:nobody.x/resize', 'edit', { mode: 1 })).toBe(false); // no such kind
  expect(project.putLayerSetting(`plugin:${PLUGIN}/other`, 'edit', { mode: 1 })).toBe(false);
  for (const layer of ['L1', 'vector', 'nope', undefined]) expect(project.putLayerSetting(RESIZE, layer, { mode: 1 })).toBe(false); // a layer the stack hasn't
  for (const bad of [{ mode: NaN }, [1], 'x', undefined]) expect(project.putLayerSetting(RESIZE, 'edit', bad)).toBe(false); // not a record
  expect(project.history.version).toBe(version);
  expect(project.layerSettings).toBe(before);

  project.undo();
  expect(all(project)).toEqual({ edit: { mode: 1 }, base: { mode: 0, extra: [1, { a: 'b' }] } });
  project.undo();
  project.undo();
  expect(project.layerSettings).toEqual({});
  project.redo();
  expect(all(project)).toEqual({ edit: { mode: 1 } });

  project.startSharing({ send: () => {}, role: 'host', me: 'mine' }); // in a room nobody does
  try {
    expect(project.putLayerSetting(RESIZE, 'base', { mode: 1 })).toBe(false);
  } finally {
    project.stopSharing();
  }
});

test('a setting\'s step that removed no records leaves them alone: undone after a grid change dropped the record steps', async () => {
  const { project, pinia } = await drawing();
  await onPlugin({ cellData: readScript({ default: { cellData: [{ id: 'mark', name: 'Mark', draw() {}, fields: KIND.fields }] } }, 7).cellData }, { pluginId: 'jane.dots', pinia, manifest: { phosphor: 7 } });
  try {
    project.putLayerSetting(RESIZE, 'edit', { mode: 1 });
    project.putCellData('plugin:jane.dots/mark', 'edit', { '1,1': { mode: 0 } });
    const records = project.cellData;
    project.dropEdits(); // a room's grid change: the setting's step stays, the record's goes
    project.undo();
    expect(all(project)).toEqual({});
    expect(project.cellData).toBe(records);
  } finally {
    unregisterScript('jane.dots');
  }
});

test('a setting is no Dimensions change\'s reason to resize the canvas', async () => {
  const { project } = await drawing();
  project.clearHistory();
  project.putLayerSetting(RESIZE, 'edit', { mode: 1 });
  expect(project.resizesCanvas).toBe(false);
});

test('kept through save and reopen without the plugin, and by autosave\'s restore; a layer the drawing hasn\'t loses its', async () => {
  const { project } = await drawing();
  project.putLayerSetting(RESIZE, 'edit', { mode: 1 });
  project.putLayerSetting(RESIZE, 'base', { mode: 0 });
  const before = project.layerSettings;
  const file = await project.projectFile();
  unregisterScript(PLUGIN);
  await project.loadProject(new File([file], 'resize.pho'));
  await settle(project);
  expect(project.layerSettings).toEqual(before);
  expect(project.isDirty).toBe(false);

  expect(Object.keys(localStorage).some((key) => key.includes('layerSettings'))).toBe(false);
  const parts = await project.projectParts();
  const rest = await (await writeProject({ ...parts, settings: { ...parts.settings, layerSettings: { ...before, [PLUGIN]: { resize: { ...all(project), L7: { mode: 1 } } } } }, imageBuffer: new ArrayBuffer(0) })).arrayBuffer();
  const imageBuffer = project.imageBuffer;
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  expect(project.layerSettings).toEqual({}); // a new drawing starts with none
  await project.restoreDocument({ record: { rest, filename: 'back', savedToFile: false, dirty: false }, imageBuffer }, { documentId: 'restored' });
  await settle(project);
  expect(project.layerSettings).toEqual(before); // L7's went: the next new layer would have it
});

test('Duplicate copies a layer\'s settings onto the copy, in its undo step', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.putLayerSetting(RESIZE, top, { mode: 1 });
  const before = project.layerSettings, copy = project.duplicateLayer(top);
  expect(all(project)).toEqual({ [top]: { mode: 1 }, [copy]: { mode: 1 } });
  project.undo();
  expect(project.layerSettings).toEqual(before);
  project.redo();
  expect(all(project)[copy]).toEqual({ mode: 1 });
});

test('Delete takes a layer\'s settings with it and undo brings them back; a layer added in its place has none', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.putLayerSetting(RESIZE, top, { mode: 1 });
  project.putLayerSetting(RESIZE, 'edit', { mode: 0 });
  const before = project.layerSettings;
  expect(project.deleteLayer(top)).toBe(true);
  expect(all(project)).toEqual({ edit: { mode: 0 } });
  expect(project.addLayer('cells')).toBe(top); // its id used again
  expect(all(project)[top]).toBe(undefined);
  project.undo(); // the add
  project.undo(); // the delete
  expect(project.layerSettings).toEqual(before);
});

test('in a room, a setting step from before going live goes when a layer does, and the settings aren\'t sent', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  project.putLayerSetting(RESIZE, top, { mode: 1 });
  project.putLayerSetting(RESIZE, 'edit', { mode: 1 });
  project.putLayerSetting(RESIZE, top, { mode: 0 }); // a step whose undo would put one back, with the layer gone
  project.shareWholeDocument = vi.fn();
  project.startSharing({ send: () => {}, role: 'host', me: 'mine' });
  try {
    expect(roomParts(await project.projectParts()).settings).not.toHaveProperty('layerSettings');
    project.applyLayers({ stack: project.layers.filter(({ id }) => id !== top).map(({ id, kind, name }) => ({ id, kind, name })) });
    const after = project.layerSettings;
    expect(all(project)).toEqual({ edit: { mode: 1 } });
    project.undo(); // the setting steps went with the layer (dropRecordSteps): none puts its settings back on its id
    expect(project.layerSettings).toBe(after);
  } finally {
    project.stopSharing();
  }
  expect(all(project)[project.addLayer('cells')]).toBe(undefined);
});

test('Merge down keeps the lower layer\'s settings and drops the upper\'s, in its undo step; an upper layer left in the stack (a selection\'s merge, a guide) keeps its own', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  type(project, top, 1, 1);
  type(project, top, 5, 5);
  project.putLayerSetting(RESIZE, top, { mode: 1 });
  project.putLayerSetting(RESIZE, 'edit', { mode: 0 });
  const before = project.layerSettings;
  expect(project.mergeDown(top)).toBe(true);
  expect(all(project)).toEqual({ edit: { mode: 0 } });
  project.undo();
  expect(project.layerSettings).toEqual(before);
  project.redo();
  expect(all(project)).toEqual({ edit: { mode: 0 } });
  project.undo();

  expect(project.mergeDown(top, { c0: 0, r0: 0, c1: 2, r1: 2 })).toBe(true); // the layer stays, with (5,5) on it
  expect(project.layerById(top)).toBeTruthy();
  expect(project.layerSettings).toEqual(before);

  const vector = project.addLayer('vector'); // a whole merge its guide keeps in the stack: its settings stay with it
  project.useLayer(vector);
  project.addShape(rectShape(2, 2, 6, 6, { fill: '#ff0000' }));
  project.addShape(makeShape({ points: [[2, 10, 0, 0, 0, 0, 0], [18, 10, 0, 0, 0, 0, 0]], closed: false, stroke: '#00ff00', width: 1, guide: true }));
  project.putLayerSetting(RESIZE, vector, { mode: 1 });
  expect(project.mergeDown(vector)).toBe(true);
  expect(project.layerById(vector)).toBeTruthy();
  expect(all(project)[vector]).toEqual({ mode: 1 });
});

test('Into the image and Flatten keep the base\'s settings alone, and undo puts the rest back', async () => {
  const { project } = await drawing();
  const top = project.addLayer('cells');
  type(project, 'edit', 2, 2);
  project.putLayerSetting(RESIZE, 'base', { mode: 1 });
  project.putLayerSetting(RESIZE, 'edit', { mode: 0 });
  project.putLayerSetting(RESIZE, top, { mode: 1 });
  const before = project.layerSettings;
  await project.mergeIntoPicture();
  await settle(project);
  expect(all(project)).toEqual({ base: { mode: 1 }, [top]: { mode: 1 } });
  project.undo();
  await settle(project);
  expect(project.layerSettings).toEqual(before);

  for (const layer of ['edit', 'base']) { // with 'edit', a layer of that id is left, the flattened art on it: not its settings
    expect(await project.flattenDrawing({ layer })).toBe(true);
    expect(all(project)).toEqual({ base: { mode: 1 } });
    project.undo();
    await settle(project);
    expect(project.layerSettings).toEqual(before);
  }
});

test('a drawing with a plugin\'s settings uses it: missing when it isn\'t on or hasn\'t the kind', async () => {
  const { project, pinia } = await drawing();
  const plugins = usePluginStore(pinia);
  project.putLayerSetting(RESIZE, 'edit', { mode: 1 });
  expect(missingPlugins(project, plugins)).toEqual([]);
  unregisterScript(PLUGIN);
  expect(missingPlugins(project, plugins)).toEqual([PLUGIN]);
  const solver = { id: 'resize', name: 'Resize', styles: ['ansi'], reach: 0, chars: '-', solve: () => ({ char: '-', fg: 0, bg: 0 }) };
  plugins.useScript(PLUGIN, 'a-solver', readScript({ default: { solvers: [solver] } }, 7)); // a solver of the setting's id is no setting kind
  expect(missingPlugins(project, plugins)).toEqual([PLUGIN]);
});

test('accepts takes a layer, refuses it in the plugin\'s words, or fails: a throw or a bad answer, said once and kept on the plugin\'s row till its script is registered again', async () => {
  const { project, pinia } = await drawing();
  const plugins = usePluginStore(pinia), handed = [];
  let answer = true;
  const kinds = readScript({ default: { layerSettings: [
    { ...KIND, accepts: (layer) => { handed.push(layer); if (answer instanceof Error) throw answer; return answer; } },
    { id: 'plain', name: 'Plain', fields: KIND.fields }, // no accepts: every layer takes it
  ] } }, 7).layerSettings;
  const ask = (layerId = 'edit') => acceptsLayer('layerSettings', RESIZE, layerSettingFor(RESIZE), pluginLayer(project, plugins, PLUGIN, project.layerById(layerId)), plugins);
  const asked = (hash, layerId) => {
    plugins.useScript(PLUGIN, hash, { layerSettings: kinds });
    return ask(layerId);
  };
  project.putLayerSetting(RESIZE, 'edit', { mode: 1, extra: 'kept' });
  expect(asked('yes')).toBe(true);
  expect(handed[0]).toEqual({ id: 'edit', kind: 'cells', name: 'Layer 1', settings: { resize: { mode: 1, extra: 'kept' }, plain: { mode: 0 } } }); // a kind with no record, its defaults
  expect(Object.isFrozen(handed[0]) && Object.isFrozen(handed[0].settings) && Object.isFrozen(handed[0].settings.resize)).toBe(true);
  expect(asked('base', 'base')).toBe(true);
  expect(handed[1]).toMatchObject({ id: 'base', kind: 'base', name: 'Base', settings: { resize: { mode: 0 } } });
  const plain = `plugin:${PLUGIN}/plain`;
  expect(acceptsLayer('layerSettings', plain, layerSettingFor(plain), pluginLayer(project, plugins, PLUGIN, project.layerById('edit')), plugins)).toBe(true);
  answer = 'Not on this one';
  expect(asked('no')).toBe('Not on this one');
  expect(plugins.problems[PLUGIN]).toBeUndefined();

  const bad = [new Error('no layers today'), false, 1, '', 'two\nlines', 'x'.repeat(301), { words: 'no' }];
  for (const [i, each] of bad.entries()) {
    answer = each;
    delete plugins.problems[PLUGIN];
    expect(asked(`bad-${i}`)).toBe(null);
    const words = t('plugins.acceptsFailed', { name: 'Resize', message: each instanceof Error ? each.message : t('plugins.acceptsAnswer') });
    expect([toastMessage.value, plugins.problems[PLUGIN]]).toEqual([words, words]);
    const calls = handed.length;
    toastMessage.value = null;
    expect(ask()).toBe(null); // not asked again, nor said, till its script is registered again
    expect([handed.length, toastMessage.value]).toEqual([calls, null]);
  }
  // the same script registered again, as Reload and Follow file do (install's dropScript and useScript): asked again
  delete plugins.problems[PLUGIN];
  answer = true;
  plugins.dropScript(PLUGIN);
  expect(asked('bad-0')).toBe(true);
});
