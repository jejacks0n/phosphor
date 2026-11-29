// VECTOR reaches the shapes on the layer picked in LAYERS, and those alone: clicks, boxes, the right-click, the Node
// tool and Select all, and picking another layer lets go of what was selected. A shape on another vector layer, a copy
// lying right over it, say, is never taken in its place.
import { test, expect, onTestFinished } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createTestApp, loadImage } from '../support/app.js';
import { rectShape } from '@/document/shapes.js';
import { copyShapes, pasteShapes } from '@/composables/vectorClipboard.js';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts.js';
import vselect, { rightPick } from '@/tools/vselect.js';
import vnode from '@/tools/vnode.js';

const red = (...box) => ({ ...rectShape(...box), fill: '#ff0000' });
const key = (name) => new KeyboardEvent('keydown', { key: name });

// a and b on the first vector layer; a copy of a pasted onto a second one above, 2 grid pixels right and down of a.
// The first layer is picked, nothing selected.
async function drawing() {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const a = project.addShape(red(2, 2, 14, 14)), b = project.addShape(red(24, 2, 32, 10));
  workspace.editorTab = 'vector';
  const first = workspace.pickedLayer;
  workspace.setActiveTool('vselect');
  project.selectShapes([a]);
  copyShapes(project, workspace);
  const second = project.addLayer('vector', first);
  workspace.pickLayer(second);
  pasteShapes(project, workspace);
  const [copy] = workspace.vectorSelected;
  workspace.pickLayer(first);
  project.clearHistory();
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } };
  return { project, workspace, ctx, a, b, copy, first, second };
}

function press(tool, ctx, from, to = from) {
  tool.begin(ctx, from, {});
  if (to !== from) tool.move(ctx, from, to);
  tool.end(ctx);
}

function shortcuts(project, workspace) {
  const app = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  app.mount(document.createElement('div'));
  onTestFinished(() => app.unmount());
}

test('picking the layer copied from, Delete leaves the copy on the other layer alone', async () => {
  const { project, workspace, ctx, a, copy, first, second } = await drawing();
  expect(project.shapes.get(copy).layer).toBe(second);
  workspace.pickLayer(second);
  project.selectShapes([copy]);
  workspace.pickLayer(first);
  expect(workspace.vectorSelected).toEqual([]);
  vselect.keydown(ctx, key('Delete'));
  expect(project.shapes.has(copy)).toBe(true);
  press(vselect, ctx, { x: 8, y: 8 }); // where the two overlap, the copy on top
  expect(workspace.vectorSelected).toEqual([a]);
  expect(workspace.pickedLayer).toBe(first);
  vselect.keydown(ctx, key('Delete'));
  expect(project.shapes.has(a)).toBe(false);
  expect(project.shapes.has(copy)).toBe(true);
});

test('a click, a box and a right-click reach the picked layer\'s shapes alone', async () => {
  const { workspace, ctx, a, b, copy, first, second } = await drawing();
  workspace.pickLayer(second);
  press(vselect, ctx, { x: 28, y: 6 }); // on b, which is on the other layer
  expect(workspace.vectorSelected).toEqual([]);
  expect(workspace.pickedLayer).toBe(second);
  press(vselect, ctx, { x: 38, y: 38 }, { x: 0, y: 0 });
  expect(workspace.vectorSelected).toEqual([copy]);
  workspace.pickLayer(first);
  press(vselect, ctx, { x: 38, y: 38 }, { x: 0, y: 0 });
  expect(workspace.vectorSelected).toEqual([a, b]);
  vselect.keydown(ctx, key('Escape'));
  rightPick(ctx, { x: 8, y: 8 });
  expect(workspace.vectorSelected).toEqual([a]);
});

test('the Node tool reaches the picked layer\'s shapes alone', async () => {
  const { workspace, ctx, a } = await drawing();
  workspace.setActiveTool('vnode');
  press(vnode, ctx, { x: 8, y: 8 });
  expect(workspace.vectorPoints).toBe(a);
});

test('Select all takes the picked layer\'s shapes alone', async () => {
  const { project, workspace, a, b, copy, second } = await drawing();
  shortcuts(project, workspace);
  const all = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, cancelable: true }));
  all();
  expect(workspace.vectorSelected).toEqual([a, b]);
  workspace.pickLayer(second);
  all();
  expect(workspace.vectorSelected).toEqual([copy]);
});

test('undo that brings back a selection on another layer picks that layer', async () => {
  const { project, workspace, ctx, a, first, second } = await drawing();
  press(vselect, ctx, { x: 8, y: 8 });
  vselect.keydown(ctx, key('Delete'));
  workspace.pickLayer(second);
  project.undo();
  await nextTick();
  expect(workspace.vectorSelected).toEqual([a]);
  expect(workspace.pickedLayer).toBe(first);
});

test('a look at another tab comes back to the vector layer picked, its selection with it', async () => {
  const { project, workspace, a, first } = await drawing();
  project.selectShapes([a]);
  workspace.editorTab = 'output';
  workspace.editorTab = 'vector';
  expect(workspace.pickedLayer).toBe(first);
  expect(workspace.vectorSelected).toEqual([a]);
});
