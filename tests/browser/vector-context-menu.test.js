// VECTOR's right-click menu, through the art itself (AnsiEditor's viewport): a right-click picks what's under it as a
// click would, or keeps the selection, and opens a menu at the pointer listing every command for shapes and groups, the
// ones that can't run off with their reason.
import { test, expect, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createApp, h, nextTick } from 'vue';
import { getActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { rectShape } from '@/document/shapes.js';
import { isGroup } from '@/document/groups.js';
import { keyLabel } from '@/lib/keymap';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import AnsiEditor from '@/components/AnsiEditor.vue';

let mounted = null, host = null;
afterEach(() => {
  mounted?.unmount();
  host?.remove();
  mounted = host = null;
});

// Three squares on a 40 by 40 grid, a and b along the top, c lower down; the VECTOR view mounted.
async function drawing(view = 'vector') {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project, workspace } = app;
  const keys = [rectShape(2, 2, 10, 10), rectShape(14, 2, 22, 10), rectShape(2, 30, 10, 38)].map((r) => project.addShape({ ...r, fill: '#ff0000' }));
  project.clearHistory();
  workspace.editorTab = view;
  workspace.setActiveTool('vselect');
  host = document.createElement('div');
  document.body.append(host);
  mounted = createApp({
    setup() {
      useKeyboardShortcuts(project, workspace);
      return () => h(AnsiEditor, { view });
    },
  }).use(getActivePinia()).use(i18n);
  mounted.mount(host);
  await settle(project);
  return { ...app, keys };
}

const display = () => host.querySelector('.canvas-container').firstElementChild;
// The page position of grid pixel (x, y).
function point(project, x, y) {
  const r = display().getBoundingClientRect();
  return { clientX: r.left + (x * r.width) / project.cols, clientY: r.top + (y * r.height) / project.rows };
}
async function rightClick(project, x, y, more = {}) {
  const init = { ...point(project, x, y), bubbles: true, cancelable: true, button: 2, pointerType: 'mouse', ...more };
  display().dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerId: 1 }));
  const event = new PointerEvent('contextmenu', init);
  display().dispatchEvent(event);
  await nextTick();
  await nextTick();
  return event;
}
const menu = () => document.querySelector('.vector-context .dropdown-content');
const items = () => [...menu()?.querySelectorAll('button') ?? []];
const name = (el) => el.querySelector('.name').textContent.trim();
const item = (words) => items().find((el) => name(el) === words);
const focused = () => {
  const el = document.activeElement;
  return el.closest('.vector-context .dropdown-content') ? name(el) : el;
};
const trigger = () => document.querySelector('.vector-context .dropdown-trigger');
const ORDER = ['Group', 'Ungroup', 'Make clip', 'Release clip', 'Step into group', 'Step out', 'Duplicate', 'To front', 'To back', 'Delete', 'Join', 'Add', 'Subtract'];

test('a right-click on a shape not selected selects it (its outermost group) and opens the menu at the pointer', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([a, b]);
  project.selectShapes([c]);
  const event = await rightClick(project, 6, 6);
  expect(event.defaultPrevented).toBe(true);
  expect(workspace.vectorSelected).toEqual([g]);
  const at = point(project, 6, 6), box = menu().getBoundingClientRect();
  expect(Math.abs(box.left - at.clientX)).toBeLessThan(8);
  expect(Math.abs(box.top - at.clientY)).toBeLessThan(10);
  project.undo(); // the selection changed as a step, as a click's does
  expect(workspace.vectorSelected).toEqual([c]);
});

test('the menu lists every item in the same order whatever is selected', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [];
  await rightClick(project, 30, 20); // empty canvas
  expect(items().map(name)).toEqual(ORDER);
  expect(menu().querySelectorAll('.divider')).toHaveLength(3);
  expect(items().every((el) => el.disabled)).toBe(true);
  expect(menu().querySelector('svg')).toBeNull(); // no icons
  workspace.vectorSelected = [a, b];
  await rightClick(project, 6, 6);
  expect(items().map(name)).toEqual(ORDER);
  const keys = (words) => item(words).querySelector('.keys')?.textContent ?? '';
  expect(['Group', 'Ungroup', 'Step into group', 'Step out', 'Duplicate'].map(keys))
    .toEqual([keyLabel('Mod+KeyG'), keyLabel('Shift+Mod+KeyG'), 'Double-click', 'Esc', '']);
});

test('on what\'s selected, and on empty canvas, it keeps the selection', async () => {
  const { project, workspace, keys: [a, , c] } = await drawing();
  workspace.vectorSelected = [a, c];
  await rightClick(project, 6, 6);
  expect(workspace.vectorSelected).toEqual([a, c]);
  await rightClick(project, 30, 20);
  expect(workspace.vectorSelected).toEqual([a, c]);
  expect(menu()).not.toBeNull();
});

test('on a point where any selected shape is, though another covers it, it keeps the selection', async () => {
  const { project, workspace, keys: [a, , c] } = await drawing();
  const over = project.addShape({ ...rectShape(2, 2, 10, 10), fill: '#00ff00' });
  for (const selected of [[a], [a, c]]) {
    workspace.vectorSelected = selected;
    await rightClick(project, 6, 6);
    expect(workspace.vectorSelected).toEqual(selected);
  }
  workspace.vectorSelected = [c];
  await rightClick(project, 6, 6);
  expect(workspace.vectorSelected).toEqual([over]); // none selected there: the one on top
});

test('an item that doesn\'t apply is off with its reason', async () => {
  const { project, keys: [a, b] } = await drawing();
  await rightClick(project, 6, 6);
  expect([item('Ungroup').disabled, item('Ungroup').title]).toEqual([true, 'Select a group to ungroup']);
  expect([item('Group').disabled, item('Group').title]).toEqual([false, '']);
  expect([item('Release clip').disabled, item('Release clip').title]).toEqual([true, 'Select a clip to release']);
  expect([item('Make clip').disabled, item('Make clip').title]).toEqual([true, 'Select the shapes to clip, with the clip shape on top.']);
  const g = project.groupShapes([a]);
  project.selectShapes([g]);
  await rightClick(project, 6, 6);
  expect([item('Group').disabled, item('Group').title]).toEqual([true, 'This is already a group.']);
  project.selectShapes([g, b]);
  await rightClick(project, 6, 6);
  expect(item('Group').disabled).toBe(false);
  expect([item('Add').disabled, item('Add').title]).toEqual([true, 'Add combines shapes, not groups: step into the group to combine its shapes']);
});

test('choosing Group groups the selection, the press on the item never reaching the art', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [a, b];
  await rightClick(project, 6, 6);
  await userEvent.click(item('Group'));
  await nextTick();
  expect(menu()).toBeNull();
  expect(workspace.isPainting).toBe(false);
  expect(workspace.vectorSelected).toHaveLength(1);
  expect(isGroup(project.shapes.get(workspace.vectorSelected[0]))).toBe(true);
  expect(project.shapes.get(a).in).toBe(workspace.vectorSelected[0]);
});

test('Make clip and Release clip from the menu, neither with a key', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [a, b];
  await rightClick(project, 6, 6);
  expect([item('Make clip'), item('Release clip')].map((el) => el.querySelector('.keys').textContent)).toEqual(['', '']);
  await userEvent.click(item('Make clip'));
  const [g] = workspace.vectorSelected;
  expect(project.shapes.get(b)).toMatchObject({ clip: true, in: g });
  await rightClick(project, 6, 6);
  await userEvent.click(item('Release clip'));
  expect('clip' in project.shapes.get(b)).toBe(false);
});

test('inside a group, a right-click outside it steps out to the top and takes what\'s there', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([a, b]);
  project.stepIntoGroup(g);
  await rightClick(project, 6, 6);
  expect([workspace.vectorInside, workspace.vectorSelected]).toEqual([[g], [a]]);
  await rightClick(project, 6, 34);
  expect([workspace.vectorInside, workspace.vectorSelected]).toEqual([[], [c]]);
});

test('no menu mid-gesture, under a finger, or off VECTOR', async () => {
  const { project, workspace } = await drawing();
  workspace.vectorSelected = [];
  for (const busy of [{ isPainting: true }, { vectorPen: 'v:pen' }]) {
    Object.assign(workspace, busy);
    expect((await rightClick(project, 6, 6)).defaultPrevented).toBe(true);
    expect([menu(), workspace.vectorSelected]).toEqual([null, []]);
    Object.assign(workspace, { isPainting: false, vectorPen: null });
  }
  await rightClick(project, 6, 6, { pointerType: 'touch' });
  expect([menu(), workspace.vectorSelected]).toEqual([null, []]);
  mounted.unmount();
  host.remove();
  const ansi = await drawing('output');
  expect((await rightClick(ansi.project, 6, 6)).defaultPrevented).toBe(true);
  expect(menu()).toBeNull();
});

test('shut by Escape or a choice, the menu keeps no focus, so Space doesn\'t open it again', async () => {
  const { project } = await drawing();
  for (const shut of [() => userEvent.keyboard('{Escape}'), () => userEvent.click(item('Duplicate'))]) {
    await rightClick(project, 6, 6);
    await shut();
    await nextTick();
    expect([menu(), document.activeElement]).toEqual([null, document.body]);
    await userEvent.keyboard(' ');
    await nextTick();
    expect(menu()).toBeNull();
  }
  expect(trigger().tabIndex).toBe(-1);
});

test('before any right-click, the menu\'s button is no stop for Tab', async () => {
  await drawing();
  expect(trigger().tabIndex).toBe(-1);
  await userEvent.tab({ shift: true }); // back from the page's start: to its last stop
  expect(document.activeElement.closest('.vector-context')).toBeNull();
});

test('open, the arrows stay in its items, no key reaches the shapes, and Enter picks', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [a, b];
  await rightClick(project, 6, 6);
  const on = items().filter((el) => !el.disabled).map(name), walked = [];
  await userEvent.keyboard('{ArrowUp}{ArrowUp}');
  expect(focused()).toBe(on[0]);
  for (let i = 0; i < on.length + 2; i++) {
    walked.push(focused());
    await userEvent.keyboard('{ArrowDown}');
  }
  expect(walked).toEqual([...on, on.at(-1), on.at(-1)]); // stops at the end, as the app's other menus do
  const before = project.shapes;
  await userEvent.keyboard('{ArrowLeft}{ArrowRight}{Home}{End}{PageDown}{Delete}{Backspace}{Shift>}{ArrowRight}{/Shift}');
  expect([focused(), project.shapes === before, menu() !== null]).toEqual([on.at(-1), true, true]);
  // A press on an off item or the padding takes no focus from the menu.
  await userEvent.click(item('Ungroup'), { force: true });
  await userEvent.click(menu().querySelector('.divider'), { force: true });
  await userEvent.keyboard('{Delete}');
  expect([menu().contains(document.activeElement), project.shapes === before]).toEqual([true, true]);
  while (focused() !== 'Group') await userEvent.keyboard('{ArrowUp}');
  await userEvent.keyboard('{Enter}');
  await nextTick();
  expect(menu()).toBeNull();
  expect(isGroup(project.shapes.get(workspace.vectorSelected[0]))).toBe(true);
  // Shut, the keys are the shapes' again.
  const grouped = project.shapes;
  await userEvent.keyboard('{ArrowRight}');
  expect(project.shapes).not.toBe(grouped);
});

test('open, a Cmd or Ctrl shortcut does nothing: no cut, undo, delete or paste', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [a, b];
  project.addShape(rectShape(14, 30, 22, 38)); // a step to undo
  project.selectShapes([a, b]);
  await rightClick(project, 6, 6);
  const before = project.shapes;
  for (const mod of ['Meta', 'Control']) {
    for (const key of ['x', '{Backspace}', '{Delete}', 'z', 'v', 'a']) await userEvent.keyboard(`{${mod}>}${key}{/${mod}}`);
  }
  expect([project.shapes === before, workspace.vectorSelected, menu() !== null]).toEqual([true, [a, b], true]);
  // Each comes out spent, so neither the browser (Find again, zoom, Save Page) nor the desktop app's menu bar runs it.
  const left = [];
  for (const mod of ['metaKey', 'ctrlKey']) {
    for (const key of ['s', 'z', 'Z', 'g', 'k', '+']) {
      const event = new KeyboardEvent('keydown', { key, [mod]: true, bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(event);
      if (!event.defaultPrevented) left.push(`${mod} ${key}`);
    }
  }
  expect(left).toEqual([]);
});

test('Tab shuts the menu', async () => {
  const { project, keys: [a] } = await drawing();
  await rightClick(project, 6, 6);
  await userEvent.keyboard('{Tab}');
  await nextTick();
  expect([menu(), document.activeElement, project.shapes.has(a)]).toEqual([null, document.body, true]);
});

test('with the color box open, the menu\'s Group still groups', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  workspace.vectorSelected = [a, b];
  workspace.colorBox = 'bg';
  await rightClick(project, 6, 6);
  await userEvent.click(item('Group'));
  expect(isGroup(project.shapes.get(workspace.vectorSelected[0]))).toBe(true);
});
