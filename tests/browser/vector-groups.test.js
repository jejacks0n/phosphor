// Groups on VECTOR, as the store makes and unmakes them: Group and Ungroup as one undo step each, the rest of the vector
// layer's actions taking a group with everything in it, and both on every frame of an animation.
import { test, expect, afterEach, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { getActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle } from '../support/app.js';
import { MOST_SHAPES, apply, isShapeKey, makeShape, multiply, rectShape, rotation, stacked, transformed, translation } from '@/document/shapes.js';
import { groupBounds, isGroup, makeGroup, worldMatrixOf } from '@/document/groups.js';
import { MOST_ART_BYTES, artBytes, makeArt } from '@/document/artLayers.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { placedShapes } from '@/document/followers.js';
import { copyShapes, cutShapes, duplicateShapes, pasteShapes } from '@/composables/vectorClipboard.js';
import { newFromClipboard } from '@/composables/clipboard.js';
import { font8 } from '../support/blockFonts.js';
import { useVectorStyle } from '@/composables/useVectorStyle.js';
import { toastMessage } from '@/composables/useToast';
import { worldPoints } from '@/document/shapes.js';
import vselect, { boxHandles, selectionBox } from '@/tools/vselect.js';
import vnode from '@/tools/vnode.js';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import VectorOverlay from '@/components/VectorOverlay.vue';
import EditToolbar from '@/components/EditToolbar.vue';
import AnsiEditor from '@/components/AnsiEditor.vue';
import KeyValues from '@/components/KeyValues.vue';
import KeysPanel from '@/components/KeysPanel.vue';

async function drawing() {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project, workspace } = app;
  const keys = [rectShape(2, 2, 10, 10), rectShape(14, 2, 22, 10), rectShape(2, 30, 10, 38)].map((r) => project.addShape({ ...r, fill: '#ff0000' }));
  project.clearHistory();
  workspace.setActiveTool('vselect');
  return { ...app, keys };
}

// What each shape and art layer shows as, in grid pixels: key to m, in the order they're drawn (bottom first).
const shown = (project) => new Map(stacked(placedShapes(project)).map(([key, shape]) => [key, shape.m]));
const moveBy = (project, key, dx, dy = 0) => project.updateShapes([[key, transformed(project.shapes.get(key), translation(dx, dy))]]);
// Every frame's shapes as they show: [frame index, key to m].
function everyFrame(project) {
  return project.frames.map((_, at) => {
    project.showFrame(at);
    return shown(project);
  });
}
// The same shapes in the same order, each where the other has it.
const closeTo = (got, want) => {
  expect([...got.keys()]).toEqual([...want.keys()]);
  for (const [key, m] of want) m.forEach((v, i) => expect(got.get(key)[i]).toBeCloseTo(v, 3));
};

test('group and ungroup are one undo step each, with the selection', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  workspace.vectorSelected = [a, b];
  const records = new Map(project.shapes), before = shown(project);
  const g = project.groupShapes([a, b]);
  const group = project.shapes.get(g);
  expect(isGroup(group)).toBe(true);
  expect(group.z).toBe(records.get(b).z); // the topmost's place
  expect(group.in).toBeUndefined();
  expect([a, b].map((key) => [project.shapes.get(key).in, project.shapes.get(key).z])).toEqual([[g, 0], [g, 1]]);
  expect(project.shapes.get(c)).toBe(records.get(c));
  closeTo(shown(project), before); // nothing moved, nor restacked
  expect(workspace.vectorSelected).toEqual([g]);

  project.undo();
  expect(project.shapes).toEqual(records);
  expect(workspace.vectorSelected).toEqual([a, b]);
  project.redo();
  expect(workspace.vectorSelected).toEqual([g]);

  moveBy(project, g, 5);
  const moved = shown(project), grouped = new Map(project.shapes);
  expect(project.ungroupShapes([g])).toEqual([a, b]);
  expect(project.shapes.has(g)).toBe(false);
  expect([a, b, c].map((key) => [project.shapes.get(key).in, project.shapes.get(key).z])).toEqual([[undefined, 0], [undefined, 1], [undefined, 2]]);
  expect(project.shapes.get(a).m).toEqual(multiply(translation(5, 0), records.get(a).m));
  closeTo(shown(project), moved);
  expect(workspace.vectorSelected).toEqual([a, b]);
  project.undo();
  expect(project.shapes).toEqual(grouped);
  expect(workspace.vectorSelected).toEqual([g]);
});

test('ungroup slots the members in where the group was, among the records beside it', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([b, c]); // at c's place, over a
  expect(project.shapes.get(g).z).toBe(2);
  project.restackShapes([g], 'toBack');
  expect(project.ungroupShapes([g])).toEqual([b, c]);
  expect([b, c, a].map((key) => project.shapes.get(key).z)).toEqual([0, 1, 2]);
});

test('group refuses records on different layers or at different levels', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  const layer = project.addLayer('vector');
  workspace.pickLayer(layer);
  const d = project.addShape(rectShape(20, 20, 30, 30, { fill: '#00ff00' }));
  let records = new Map(project.shapes);
  toastMessage.value = null;
  expect(project.groupShapes([a, d])).toBeNull();
  expect(toastMessage.value).toBeTruthy();
  expect(project.shapes).toEqual(records);
  project.groupShapes([a, b]);
  records = new Map(project.shapes);
  toastMessage.value = null;
  expect(project.groupShapes([a, c])).toBeNull();
  expect(toastMessage.value).toBeTruthy();
  expect(project.shapes).toEqual(records);
  toastMessage.value = null;
  expect(project.groupShapes([])).toBeNull();
  expect(toastMessage.value).toBeTruthy();
});

test('a group of one is a group', async () => {
  const { project, keys: [a] } = await drawing();
  const g = project.groupShapes([a]);
  expect(project.shapes.get(a).in).toBe(g);
});

test('delete, duplicate, copy and paste take a group with everything in it', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  project.followPath(b, a);
  const g = project.groupShapes([a, b]);
  moveBy(project, g, 3, 1);
  const was = shown(project);

  project.deleteShapes([g]);
  expect([...project.shapes.keys()]).toEqual([c]);
  project.undo();
  closeTo(shown(project), was);

  const check = (copies) => {
    expect(copies).toHaveLength(3);
    expect(copies.some((key) => [a, b, c, g].includes(key))).toBe(false);
    const group = copies.find((key) => isGroup(project.shapes.get(key))), [ca, cb] = copies.filter((key) => key !== group);
    expect(project.shapes.get(group).in).toBeUndefined();
    expect([ca, cb].map((key) => project.shapes.get(key).in)).toEqual([group, group]);
    expect(project.shapes.get(cb).follow.key).toBe(ca);
    const now = shown(project);
    for (const [copy, from] of [[ca, a], [cb, b]]) closeTo(new Map([[copy, now.get(copy)]]), new Map([[copy, multiply(translation(2, 2), was.get(from))]]));
    expect(shown(project).get(a)).toEqual(was.get(a)); // the original where it was
    expect(workspace.vectorSelected).toEqual([group]);
    return group;
  };

  workspace.vectorSelected = [g];
  duplicateShapes(project, workspace);
  const dup = check([...project.shapes.keys()].filter((key) => !was.has(key) && key !== g));
  expect(project.shapes.get(dup).name).toBe(project.shapes.get(g).name); // a duplicate keeps its name
  project.undo();

  workspace.vectorSelected = [g];
  expect(copyShapes(project, workspace)).toBe(true);
  pasteShapes(project, workspace);
  check([...project.shapes.keys()].filter((key) => !was.has(key) && key !== g));
});

test('a vector layer duplicated copies its groups, what\'s in them in the copies', async () => {
  const { project, keys: [a, b] } = await drawing();
  const g = project.groupShapes([a, b]), id = project.duplicateLayer('vector');
  const copies = [...project.shapes].filter(([, shape]) => shape.layer === id), group = copies.find(([, shape]) => isGroup(shape));
  expect(copies).toHaveLength(4);
  expect(group[0]).not.toBe(g);
  expect(copies.filter(([, shape]) => shape.in).map(([, shape]) => shape.in)).toEqual([group[0], group[0]]);
});

test('restacking stays among siblings', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([b, c]);
  project.restackShapes([b], 'toFront');
  expect([b, c].map((key) => [project.shapes.get(key).in, project.shapes.get(key).z])).toEqual([[g, 1], [g, 0]]);
  expect([a, g].map((key) => project.shapes.get(key).z)).toEqual([0, 2]);
  project.restackShapes([a], 'forward'); // past the group, which it overlaps where the group's shapes show
  expect([g, a].map((key) => project.shapes.get(key).z)).toEqual([0, 1]);
  expect([b, c].map((key) => project.shapes.get(key).z)).toEqual([1, 0]);
});

test('a fill set with a group selected sets every shape in it', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  const inner = project.groupShapes([a, b]), outer = project.groupShapes([inner, c]);
  workspace.vectorSelected = [outer];
  const style = useVectorStyle();
  style.set('fill', '#00ff00');
  expect([a, b, c].map((key) => project.shapes.get(key).fill)).toEqual(['#00ff00', '#00ff00', '#00ff00']);
  expect([inner, outer].map((key) => project.shapes.get(key).fill)).toEqual([undefined, undefined]);
  expect(style.value('fill')).toBe('#00ff00');
});

test('Join, Add and Subtract are off with a group in the selection', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([a, b]), records = new Map(project.shapes);
  expect(project.joinShapes([g, c])).toBeNull();
  expect(project.combineShapes([g, c], 'add')).toBeNull();
  expect(project.combineShapes([g, c], 'subtract')).toBeNull();
  expect(project.shapes).toEqual(records);
});

test('new groups are named Group 1, Group 2…, and a deleted one\'s number isn\'t given again', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const g1 = project.groupShapes([a]), g2 = project.groupShapes([b]);
  expect([g1, g2].map((key) => project.shapes.get(key).name)).toEqual(['Group 1', 'Group 2']);
  project.deleteShapes([g1]);
  const g3 = project.groupShapes([c]);
  expect(project.shapes.get(g3).name).toBe('Group 3');
});

// A movie of four Blank frames: a and b on frame 0, a moved on frame 2.
async function movie() {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  project.setAnimate(true);
  const a = project.addShape(rectShape(2, 2, 8, 8, { fill: '#ff0000' })), b = project.addShape(rectShape(12, 2, 18, 8, { fill: '#00ff00' }));
  for (let i = 0; i < 3; i++) project.addFrame('blank');
  project.showFrame(2);
  moveBy(project, a, 0, 4);
  project.showFrame(0);
  return { project, workspace, a, b };
}

test('a keyed group tweens and carries its members', async () => {
  const { project, a, b } = await movie();
  project.showFrame(1);
  const g = project.groupShapes([a, b]);
  project.addKey(g, 'transform');
  project.showFrame(3);
  moveBy(project, g, 20);
  project.showFrame(1);
  project.setKeyEasing(g, [{ part: 'transform', at: 1 }], 'linear');
  project.setKeyEasing(a, [{ part: 'transform', at: 0 }], 'linear');
  project.showFrame(2);
  // a's own: 0 on frame 0, 4 down on frame 2 (its key there). The group's: 0 on frame 1, 20 across on frame 3.
  expect(placedShapes(project).get(a).m).toEqual(multiply(translation(10, 0), translation(0, 4)));
  project.showFrame(1);
  expect(placedShapes(project).get(a).m).toEqual(translation(0, 2));
});

test('in an animation, grouping makes the group live where its members do; delete ends it from the frame showing on; ungroup keeps every frame looking the same', async () => {
  const { project, workspace, a, b } = await movie();
  project.setKeyEasing(a, [{ part: 'transform', at: 0 }], 'linear');
  const looks = everyFrame(project);
  project.showFrame(1);
  workspace.vectorSelected = [a, b];
  const g = project.groupShapes([a, b]);
  expect(workspace.vectorSelected).toEqual([g]);
  for (let at = 0; at < 4; at++) {
    const cells = project.resolvedOf(at);
    expect(isGroup(cells.get(g)?.cell)).toBe(true);
    expect([a, b].map((key) => cells.get(key).cell.in)).toEqual([g, g]);
  }
  everyFrame(project).forEach((frame, at) => closeTo(frame, looks[at]));
  project.undo();
  expect(workspace.vectorSelected).toEqual([a, b]);
  for (let at = 0; at < 4; at++) expect(project.resolvedOf(at).has(g)).toBe(false);
  everyFrame(project).forEach((frame, at) => closeTo(frame, looks[at]));
  project.redo();
  expect(workspace.vectorSelected).toEqual([g]);

  project.showFrame(2);
  project.deleteShapes([g]);
  for (const at of [2, 3]) expect([g, a, b].some((key) => project.resolvedOf(at).get(key)?.cell)).toBe(false);
  for (const at of [0, 1]) expect([g, a, b].every((key) => project.resolvedOf(at).get(key)?.cell)).toBe(true);
  project.undo();

  // The group moves 12 across from frame 0 to frame 3; b has no keys of its own.
  project.showFrame(3);
  moveBy(project, g, 12);
  project.showFrame(0);
  project.setKeyEasing(g, [{ part: 'transform', at: 0 }], 'linear');
  const moving = everyFrame(project);
  closeTo(moving[2], new Map([[a, translation(8, 4)], [b, translation(8, 0)]]));
  project.showFrame(1);
  expect(project.ungroupShapes([g])).toEqual([a, b]);
  expect(workspace.vectorSelected).toEqual([a, b]);
  for (let at = 0; at < 4; at++) {
    const cells = project.resolvedOf(at);
    expect(cells.has(g)).toBe(false);
    expect([a, b].map((key) => cells.get(key).cell.in)).toEqual([undefined, undefined]);
  }
  everyFrame(project).forEach((frame, at) => closeTo(frame, moving[at]));
  project.undo();
  everyFrame(project).forEach((frame, at) => closeTo(frame, moving[at]));
  expect(project.resolvedOf(2).get(a).cell.in).toBe(g);

});

test('renaming a group is one undo step, on every frame', async () => {
  const { project, keys: [a, b] } = await drawing();
  const g = project.groupShapes([a, b]);
  project.setAnimate(true);
  project.addFrame('duplicate');
  project.addFrame('duplicate');
  const names = () => project.frames.map((_, at) => project.resolvedOf(at).get(g).cell.name);
  expect(names()).toEqual(['Group 1', 'Group 1', 'Group 1']);
  const version = project.history.version;
  expect(project.renameGroup(g, '  Arm ')).toBe(true);
  expect(names()).toEqual(['Arm', 'Arm', 'Arm']);
  expect(project.history.version).toBe(version + 1);
  project.undo();
  expect(names()).toEqual(['Group 1', 'Group 1', 'Group 1']);
  const undone = project.history.version;
  expect(project.renameGroup(g, '')).toBe(false);
  expect(project.renameGroup(g, 'Group 1')).toBe(false);
  expect(project.history.version).toBe(undone);
  expect(project.renameGroup(a, 'Arm')).toBe(false); // a shape has no name
});

test('ungrouping in an animation carries the group\'s keys to a member that ended before the frame showing', async () => {
  const { project, a, b } = await movie();
  const g = project.groupShapes([a, b]);
  project.showFrame(3);
  moveBy(project, g, 12);
  project.showFrame(0);
  project.setKeyEasing(g, [{ part: 'transform', at: 0 }], 'linear');
  project.showFrame(2);
  project.deleteShapes([b]);
  const moving = everyFrame(project);
  closeTo(new Map([[b, moving[1].get(b)]]), new Map([[b, translation(4, 0)]]));
  project.showFrame(3);
  expect(project.ungroupShapes([g])).toEqual([a]);
  everyFrame(project).forEach((frame, at) => closeTo(frame, moving[at]));
});

test('ungroup that would make a record no file keeps changes nothing', async () => {
  const { project, keys: [a, b] } = await drawing();
  const scaled = (key) => project.updateShapes([[key, transformed(project.shapes.get(key), [0.01, 0, 0, 0.01, 0, 0])]]);
  scaled(a);
  const g = project.groupShapes([a, b]);
  scaled(g);
  const records = new Map(project.shapes);
  expect(project.ungroupShapes([g])).toEqual([]);
  expect(project.shapes).toEqual(records);
});

test('someone inside an art layer that ungroup leaves alone doesn\'t refuse it in an animation', async () => {
  const { project, a, b } = await movie();
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 30, 30], art: { cols: 1, rows: 1, cells: [] } }));
  project.restackShapes([art], 'toBack'); // under the group, its place unchanged by ungrouping
  const g = project.groupShapes([a, b]);
  project._locks = { ann: { key: art, name: 'Ann' } };
  expect(project.ungroupShapes([g])).toEqual([a, b]);
});

test('a group that jumps inside a member\'s tween still looks the same ungrouped', async () => {
  const { project, a, b } = await movie();
  project.setKeyEasing(a, [{ part: 'transform', at: 0 }], 'linear'); // 4 down by frame 2
  const g = project.groupShapes([a, b]);
  project.showFrame(2);
  moveBy(project, g, 12); // no easing: the group holds, then jumps here
  const moving = everyFrame(project);
  closeTo(new Map([[a, moving[1].get(a)]]), new Map([[a, translation(0, 2)]]));
  project.ungroupShapes([g]);
  everyFrame(project).forEach((frame, at) => closeTo(frame, moving[at]));
});

test('group is refused when a frame it would live on already holds the most shapes', async () => {
  const { project, a, b } = await movie();
  project.showFrame(1);
  expect(project.addShapes(Array.from({ length: MOST_SHAPES - 2 }, () => rectShape(30, 30, 31, 31, { fill: '#0000ff' })))).toHaveLength(MOST_SHAPES - 2);
  project.showFrame(0);
  toastMessage.value = null;
  expect(project.groupShapes([a, b])).toBeNull();
  expect(toastMessage.value).toBeTruthy();
});

// Every frame's records hang together: none names a group the frame doesn't show, and every group it shows holds one.
function whole(project) {
  project.frames.forEach((_, at) => {
    const cells = project.resolvedOf(at);
    for (const [key, { cell }] of cells) {
      if (cell?.in) expect([at, key, !!cells.get(cell.in)?.cell]).toEqual([at, key, true]);
      if (isGroup(cell)) expect([at, key, [...cells.values()].some((each) => each.cell?.in === key)]).toEqual([at, key, true]);
    }
  });
}
const keyed = (project) => project.frames.map((frame) => [...frame.changes.keys()].sort());

test('a member that comes back on a later frame through its own key brings its groups back, as they last looked', async () => {
  const { project, a, b } = await movie(); // a has its own key on frame 2
  const g = project.groupShapes([a, b]), outer = project.groupShapes([g]);
  project.showFrame(3);
  moveBy(project, outer, 12);
  project.showFrame(0);
  project.setKeyEasing(outer, [{ part: 'transform', at: 0 }], 'linear');
  const before = everyFrame(project), records = keyed(project);
  project.showFrame(1);
  project.deleteShapes([outer]);
  whole(project);
  const after = everyFrame(project);
  expect(after[0]).toEqual(before[0]);
  expect([...after[1].keys()]).toEqual([]);
  for (const at of [2, 3]) {
    expect([...after[at].keys()]).toEqual([a]);
    expect(project.resolvedOf(at).get(a).cell.in).toBe(g);
    expect(project.resolvedOf(at).get(g).cell.in).toBe(outer);
  }
  closeTo(after[2], new Map([[a, before[2].get(a)]]));
  project.showFrame(3); // undone from a frame the group came back on
  project.undo();
  everyFrame(project).forEach((frame, at) => closeTo(frame, before[at]));
  expect(keyed(project)).toEqual(records); // each frame noted by now: no record left of the groups brought back
  project.showFrame(2);
  project.redo();
  whole(project);
  everyFrame(project).forEach((frame, at) => closeTo(frame, after[at]));
});

test('deleting every member of a group takes the group, and its group in turn', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([a, b]), outer = project.groupShapes([g]), records = new Map(project.shapes);
  project.deleteShapes([a]);
  expect([g, outer].every((key) => project.shapes.has(key))).toBe(true);
  project.deleteShapes([b]);
  expect([...project.shapes.keys()]).toEqual([c]);
  project.undo();
  project.undo();
  expect(project.shapes).toEqual(records);
});

test('deleting every member on a frame takes the group there, and a later frame where one comes back has it again', async () => {
  const { project, a, b } = await movie();
  const g = project.groupShapes([a, b]), before = everyFrame(project);
  project.showFrame(1);
  project.deleteShapes([a, b]);
  expect(project.shapes.has(g)).toBe(false);
  whole(project);
  const after = everyFrame(project);
  closeTo(after[2], new Map([[a, before[2].get(a)]]));
  expect(project.resolvedOf(3).get(a).cell.in).toBe(g);
});

// A movie as it shows: each frame's shapes, bottom first, by the names given (key to name), with where each is.
const film = (project, names) => everyFrame(project).map((frame) => [...frame].map(([key, m]) => `${names.get(key)}@${m[4]},${m[5]}`).join(' '));

test.each([
  ['the first frame deleted', (project) => project.deleteFrame()],
  ['the first frame moved to the end', (project) => project.moveFrame(0, 3)],
  ['a Wipe added after the first frame', (project) => project.addFrame('wipe')],
  ['a Blank frame added after the first', (project) => project.addFrame('blank')],
  ['the frame a member is keyed on moved first', (project) => project.moveFrame(2, 0)],
])('a group lives where its members do: %s', async (_, op) => {
  const run = async (grouped) => {
    const { project, a, b } = await movie(), names = new Map([[a, 'a'], [b, 'b']]);
    if (grouped) project.groupShapes([a, b]);
    const before = film(project, names);
    project.showFrame(0);
    op(project);
    whole(project);
    const after = film(project, names);
    project.undo();
    expect(film(project, names)).toEqual(before);
    project.redo();
    whole(project);
    expect(film(project, names)).toEqual(after);
    return after;
  };
  expect(await run(true)).toEqual(await run(false));
});

test('a group whose first key is moved on still covers the members before it, dragged or not', async () => {
  const { project, a, b } = await movie(), names = new Map([[a, 'a'], [b, 'b']]);
  const g = project.groupShapes([a, b]), before = film(project, names), start = [{ part: 'transform', at: 0 }];
  project.showFrame(0);
  project.moveKeys(g, start, 1);
  whole(project);
  expect(film(project, names)).toEqual(before);
  project.undo();
  const drag = {};
  project.moveKeys(g, start, 1, drag);
  project.moveKeys(g, start, 2, drag);
  whole(project);
  project.endKeyDrag(drag);
  expect(film(project, names)).toEqual(before);
  project.undo();
  expect(film(project, names)).toEqual(before);
});

test('a member whose first key is moved before its group starts brings the group with it', async () => {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  project.setAnimate(true);
  project.addFrame('blank');
  project.addFrame('blank');
  project.showFrame(1);
  const a = project.addShape(rectShape(2, 2, 8, 8, { fill: '#ff0000' })), b = project.addShape(rectShape(12, 2, 18, 8, { fill: '#00ff00' }));
  project.groupShapes([a, b]);
  project.moveKeys(a, [{ part: 'transform', at: 1 }], -1);
  whole(project);
  expect([...everyFrame(project)[0].keys()]).toEqual([a]);
});

// Four overlapping shapes a b c d on frame 0 and a Blank frame after it, where change restacks; then what's drawn on
// each frame, bottom first, by name.
async function restacked(n, prepare) {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project } = app, keys = Array.from({ length: n }, (_, i) => project.addShape(rectShape(2 + i, 2 + i, 20 + i, 20 + i, { fill: '#ff0000' })));
  const names = new Map(keys.map((key, i) => [key, 'abcd'[i]]));
  project.setAnimate(true);
  project.addFrame('blank');
  prepare?.(project, keys);
  project.showFrame(0);
  const order = () => everyFrame(project).map((frame) => [...frame.keys()].map((key) => names.get(key)).join(''));
  // No two records beside each other share a z on any frame: keys would decide between them.
  const untied = () => project.frames.forEach((_, at) => {
    const places = [...project.resolvedOf(at).values()].map(({ cell }) => `${cell.in ?? ''} ${cell.z}`);
    expect([at, new Set(places).size]).toEqual([at, places.length]);
  });
  return { project, keys, order, untied };
}

test.each([
  ['b and c, together on every frame', [1, 2], ['abc', 'bca']],
  ['a and b, apart on the second', [0, 1], ['abc', 'cba']],
])('grouping %s keeps every frame\'s drawing order, its members gathered at the topmost', async (_, pick, want) => {
  for (let run = 0; run < 6; run++) { // keys are random: a tie would show in some runs
    const { project, keys, order, untied } = await restacked(3, (project, [a]) => project.restackShapes([a], 'toFront'));
    expect(order()).toEqual(['abc', 'bca']);
    project.showFrame(0);
    project.groupShapes(pick.map((i) => keys[i]));
    expect(order()).toEqual(want);
    untied();
    project.undo();
    expect(order()).toEqual(['abc', 'bca']);
  }
});

test.each([
  ['d sent to the back', ['abcd', 'dabc'], (project, keys) => project.restackShapes([keys[3]], 'toBack')],
  ['the group brought to the front', ['abcd', 'adbc'], (project, keys) => project.restackShapes([project.shapes.get(keys[1]).in], 'toFront')],
])('ungrouping keeps every frame\'s drawing order: %s', async (_, want, change) => {
  let g;
  const { project, keys, order, untied } = await restacked(4, (project, keys) => {
    project.showFrame(0);
    g = project.groupShapes([keys[1], keys[2]]);
    project.showFrame(1);
    change(project, keys);
  });
  expect(order()).toEqual(want);
  project.showFrame(0);
  expect(project.ungroupShapes([g])).toEqual([keys[1], keys[2]]);
  expect(order()).toEqual(want);
  untied();
  project.undo();
  expect(order()).toEqual(want);
});

test('a group pasted is offset only from what its shapes would land on', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  const first = project.groupShapes([a]);
  project.groupShapes([b]); // another unmoved group: the same transform, not the same place
  const was = shown(project).get(a);
  workspace.vectorSelected = [first];
  cutShapes(project, workspace);
  pasteShapes(project, workspace);
  const [group] = workspace.vectorSelected, member = [...project.shapes].find(([, shape]) => shape.in === group)[0];
  expect(shown(project).get(member)).toEqual(was);
  pasteShapes(project, workspace); // again: now it would land on the one just pasted
  const again = [...project.shapes].find(([, shape]) => shape.in === workspace.vectorSelected[0])[0];
  closeTo(new Map([[a, shown(project).get(again)]]), new Map([[a, multiply(translation(2, 2), was)]]));
});

// What each frame holds, by the names given: '-' for none.
const holds = (project, names) => project.frames.map((_, at) => [...project.resolvedOf(at).keys()].map((key) => names.get(key)).sort().join('') || '-').join(' ');

// Blank frames, n of them in all, with shapes a and b (or a alone) drawn and grouped (g) on frame born.
async function grouped(n, born, both = true) {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project } = app;
  project.setAnimate(true);
  for (let i = 1; i < n; i++) project.addFrame('blank');
  project.showFrame(born);
  const a = project.addShape(rectShape(2, 2, 8, 8, { fill: '#ff0000' })), b = both ? project.addShape(rectShape(12, 2, 18, 8, { fill: '#00ff00' })) : null;
  const g = project.groupShapes(both ? [a, b] : [a]), names = new Map([[a, 'a'], [b, 'b'], [g, 'g']]);
  return { ...app, a, b, g, held: () => holds(project, names) };
}

// Everything each frame keeps of its shapes, copied out.
const kept = (project) => project.frames.map(({ changes, tweens, motions, parts, splits }) => ({
  changes: new Map(changes), tweens: new Map(tweens ?? []), motions: new Map(motions ?? []), parts: new Map(parts ?? []), splits: new Set(splits ?? []),
}));

// change, then the frames hold want, with nothing left to say otherwise; and it's one undo step, which puts every frame
// back as it kept it.
function changes(project, held, change, want) {
  const before = held(), was = kept(project);
  change();
  expect(held()).toBe(want);
  whole(project);
  const after = kept(project);
  project.undo();
  expect(held()).toBe(before);
  expect(kept(project)).toEqual(was);
  project.redo();
  expect(held()).toBe(want);
  expect(kept(project)).toEqual(after);
  whole(project);
}

test('a group ends where its members do: a frame moved before the one its other member ended on', async () => {
  const { project, a, b, held } = await grouped(4, 0);
  project.showFrame(1);
  project.deleteShapes([a]);
  project.showFrame(2);
  project.deleteShapes([b]);
  expect(held()).toBe('abg bg - -');
  changes(project, held, () => project.moveFrame(2, 1), 'abg ag - -');
});

test('a group ends where its members do: its first key moved before they begin, dragged or not', async () => {
  const { project, g, held } = await grouped(3, 1);
  const start = [{ part: 'transform', at: 1 }];
  expect(held()).toBe('- abg abg');
  changes(project, held, () => project.moveKeys(g, start, -1), '- abg abg');
  project.undo();
  const drag = {};
  project.moveKeys(g, start, -1, drag);
  expect(held()).toBe('- abg abg');
  project.endKeyDrag(drag);
  whole(project);
});

test('a group ends where its members do: a member\'s first key moved on', async () => {
  const { project, a, held } = await grouped(3, 1, false);
  expect(held()).toBe('- ag ag');
  changes(project, held, () => project.moveKeys(a, [{ part: 'transform', at: 1 }], 1), '- - ag');
});

test('a group ends where its members do: deleted before a key of its own', async () => {
  const { project, g, held } = await grouped(4, 0);
  project.showFrame(3);
  moveBy(project, g, 12);
  project.showFrame(1);
  expect(held()).toBe('abg abg abg abg');
  changes(project, held, () => project.deleteShapes([g]), 'abg - - -');
});

test('a group ends where its members do: a member deleted before the other\'s deletion', async () => {
  const { project, a, b, held } = await grouped(4, 0);
  project.showFrame(2);
  project.deleteShapes([a]);
  project.showFrame(1);
  expect(held()).toBe('abg abg bg bg');
  changes(project, held, () => project.deleteShapes([b]), 'abg ag - -');
});

// Picking and stepping.

let mounted = [];
afterEach(() => {
  for (const app of mounted) app.unmount();
  mounted = [];
});

async function mount(component, props = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(component, props) }).use(getActivePinia()).use(i18n);
  app.mount(host);
  mounted.push({ unmount: () => { app.unmount(); host.remove(); } });
  await nextTick();
  return host;
}

const contextOf = ({ project, workspace }) => ({ project, workspace, view: 'vector', unit: { x: 8, y: 8 } });
const key = (k) => new KeyboardEvent('keydown', { key: k });
const corner = (project, k) => worldPoints(placedShapes(project).get(k))[0];

// a and c in a group, which goes on top: b, ungrouped, is placed as a copy of its record (its z changes).
async function elsewhere() {
  const app = await drawing();
  const { project, workspace, keys: [a, b, c] } = app;
  project.groupShapes([a, c]);
  workspace.vectorSelected = [b];
  expect(placedShapes(project).get(b)).not.toBe(project.shapes.get(b));
  vselect.cancel({ workspace });
  return { ...app, a, b, c };
}

test('with a group elsewhere, a nudge and a drag move an ungrouped shape', async () => {
  const app = await elsewhere();
  const { project, b } = app, ctx = contextOf(app);
  vselect.keydown(ctx, key('ArrowRight'));
  expect(project.shapes.get(b).m.slice(4)).toEqual([1, 0]);
  vselect.begin(ctx, { x: 19, y: 6 }, {});
  vselect.move(ctx, { x: 19, y: 6 }, { x: 22, y: 8 });
  vselect.end(ctx);
  expect(project.shapes.get(b).m.slice(4)).toEqual([4, 2]);
});

test('with a group elsewhere, the Keys panel shows an ungrouped shape\'s X and Y, to be typed', async () => {
  const { b } = await elsewhere();
  const host = await mount(KeyValues, { part: 'transform', shapeKey: b });
  const [x, y] = host.querySelectorAll('input');
  expect([x.value, y.value, x.disabled]).toEqual(['18', '6', false]);
});

test('the Keys panel shows a shape in a group where it shows, and typing X moves it there', async () => {
  const { project, keys: [a] } = await drawing();
  const g = project.groupShapes([a]);
  project.updateShapes([[g, transformed(project.shapes.get(g), [2, 0, 0, 2, 0, 0])]]);
  const host = await mount(KeyValues, { part: 'transform', shapeKey: a });
  const [x] = host.querySelectorAll('input');
  expect(x.value).toBe('12');
  x.value = '20';
  x.dispatchEvent(new Event('change'));
  await nextTick();
  expect(corner(project, a)).toMatchObject({ x: 12, y: 4 });
  expect(x.value).toBe('20');
});

test('with a group elsewhere, an art layer drawn into past its corner stays where its cells are', async () => {
  const { project, keys: [a] } = await drawing();
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 20], art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  project.restackShapes([project.groupShapes([a, project.addShape(rectShape(30, 2, 34, 6, { fill: '#00ff00' }))])], 'toBack'); // the art layer is placed as a copy
  expect(placedShapes(project).get(art)).not.toBe(project.shapes.get(art));
  project.enterArt(art);
  project.typeAt(19, 9, 'B', { fg: '#00ff00' }); // up and to the left
  project.commitEdit();
  project.leaveArt();
  expect(project.shapes.get(art).m).toEqual([1, 0, 0, 1, 19, 18]);
});

test('an art layer in a moved group, drawn into past its corner, stays where its cells are', async () => {
  const { project } = await drawing();
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 20], art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  const g = project.groupShapes([art]);
  moveBy(project, g, 4, 2);
  project.enterArt(art);
  project.typeAt(23, 10, 'B', { fg: '#00ff00' });
  project.commitEdit();
  project.leaveArt();
  expect(placedShapes(project).get(art).m).toEqual([1, 0, 0, 1, 23, 20]);
  expect(project.shapes.get(art)).toMatchObject({ m: [1, 0, 0, 1, 19, 18], in: g });
});

test('a member copied on its own pastes where it showed, and into the group you\'re in', async () => {
  const app = await drawing();
  const { project, workspace, keys: [a, b, c] } = app;
  const g = project.groupShapes([a]);
  moveBy(project, g, 20, 20);
  const h2 = project.groupShapes([b]);
  moveBy(project, h2, 3, 3);
  project.stepIntoGroup(g);
  workspace.vectorSelected = [a];
  copyShapes(project, workspace);
  project.stepOutOfGroup();
  let had = new Set(project.shapes.keys());
  const pasted = () => {
    expect(pasteShapes(project, workspace)).toBe(true);
    const [made] = [...project.shapes.keys()].filter((k) => !had.has(k));
    had = new Set(project.shapes.keys());
    return made;
  };
  const top = pasted();
  expect(project.shapes.get(top).in).toBeUndefined();
  expect(corner(project, top)).toMatchObject({ x: 24, y: 24 }); // where a shows (22, 22), stepped off it
  project.stepIntoGroup(h2);
  const into = pasted();
  expect(project.shapes.get(into).in).toBe(h2);
  expect(corner(project, into)).toMatchObject({ x: 26, y: 26 }); // past the one just pasted
  expect(project.shapes.has(c)).toBe(true);
});

test('a group can\'t follow a path or be followed; a shape in a group can be the path, and follows where it shows', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  project.setAnimate(true);
  const line = project.addShape(makeShape({ points: [[0, 20, 0, 0, 0, 0, 0], [40, 20, 0, 0, 0, 0, 0]], closed: false, stroke: '#00ff00' }));
  const g = project.groupShapes([a]);
  moveBy(project, g, 20);
  const records = new Map(project.shapes);
  expect(project.followPath(b, g)).toBe(false);
  expect(project.followPath(g, line)).toBe(false);
  expect(project.shapes).toEqual(records);
  expect(project.followPath(a, line)).toBe(true); // a shows round (26, 6)
  expect(project.shapes.get(a).along).toBeCloseTo(0.65, 3);
  const [x, y] = placedShapes(project).get(a).m.slice(4); // on the line, its middle at (26, 20)
  expect(x).toBeCloseTo(20, 1);
  expect(y).toBeCloseTo(14, 1);
  const lines = project.groupShapes([line]);
  moveBy(project, lines, 4);
  expect(project.followPath(c, lines)).toBe(false);
  expect(project.followPath(c, line)).toBe(true); // c's middle (6, 34), the line from 4 to 44
  expect(project.shapes.get(c).along).toBeCloseTo(0.05, 3);
});

test('a lone drag of a follower whose path is gone moves it', async () => {
  const app = await elsewhere();
  const { project, b } = app, ctx = contextOf(app);
  project.updateShapes([[b, makeShape({ ...project.shapes.get(b), follow: { key: 'v:gone' } })]]);
  vselect.begin(ctx, { x: 18, y: 6 }, {});
  vselect.move(ctx, { x: 18, y: 6 }, { x: 21, y: 6 });
  vselect.end(ctx);
  vselect.keydown(ctx, key('ArrowRight'));
  expect(project.shapes.get(b).m.slice(4)).toEqual([4, 0]);
});

test('Select all on VECTOR takes what\'s at the level you\'re in', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  const g = project.groupShapes([a, b]);
  workspace.editorTab = 'vector';
  await mount({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  const all = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, cancelable: true }));
  all();
  expect(workspace.vectorSelected).toEqual([g, c]);
  project.stepIntoGroup(g);
  all();
  expect(workspace.vectorSelected).toEqual([a, b]);
});

test('the Node tool on a shape in another group steps into that group and picks it', async () => {
  const app = await drawing();
  const { project, workspace, keys: [a, b, c] } = app, ctx = contextOf(app);
  const inner = project.groupShapes([a]), outer = project.groupShapes([inner, b]);
  workspace.vectorSelected = [];
  workspace.setActiveTool('vnode');
  const click = (at) => {
    vnode.begin(ctx, at, {});
    vnode.end(ctx);
  };
  click({ x: 6, y: 6 });
  expect(workspace.vectorInside).toEqual([outer, inner]);
  expect([workspace.vectorPoints, workspace.vectorSelected]).toEqual([a, [a]]);
  click({ x: 6, y: 34 }); // c, at the top
  expect(workspace.vectorInside).toEqual([]);
  expect([workspace.vectorPoints, workspace.vectorSelected]).toEqual([c, [c]]);
  // A box over points with none edited steps in to the shape it takes.
  workspace.vectorPoints = null;
  vnode.begin(ctx, { x: 12, y: 0 }, {});
  vnode.move(ctx, { x: 12, y: 0 }, { x: 23, y: 11 });
  vnode.end(ctx);
  expect([workspace.vectorPoints, workspace.vectorInside]).toEqual([b, [outer]]);
});

test('the eyedropper with a group selected colors the shapes in it', async () => {
  const { project, workspace, keys: [a, b, c] } = await drawing();
  project.updateShapes([[c, { ...project.shapes.get(c), fill: '#00ff00' }]]);
  const g = project.groupShapes([a, b]);
  workspace.editorTab = 'vector';
  const host = await mount(AnsiEditor, { view: 'vector' });
  await settle(project);
  workspace.setActiveTool('picker');
  project.selectShapes([g]);
  await nextTick();
  const display = host.querySelector('.canvas-container').firstElementChild, r = display.getBoundingClientRect();
  const at = { clientX: r.left + (6 * r.width) / project.cols, clientY: r.top + (34 * r.height) / project.rows, bubbles: true, button: 0 };
  display.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse', pointerId: 1 }));
  window.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: 'mouse', pointerId: 1 }));
  expect([a, b].map((key) => project.shapes.get(key).fill)).toEqual(['#00ff00', '#00ff00']);
});

test('the group\'s name tag stays in view: above the frame, or inside it where there\'s no room above', async () => {
  const { project, workspace, keys: [a, , c] } = await drawing();
  workspace.editorTab = 'vector';
  const host = await mount(AnsiEditor, { view: 'vector' });
  host.style.cssText = 'display: flex; flex-direction: column; width: 360px; height: 240px'; // shorter than the art: none of it above the first row
  await settle(project);
  const view = () => host.querySelector('[data-art]');
  const measure = async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await nextTick();
    return {
      tag: host.querySelector('.group-tag button').getBoundingClientRect(),
      frame: host.querySelector('.group-frame').getBoundingClientRect(),
      seen: view().getBoundingClientRect(),
    };
  };
  const g = project.groupShapes([a, c]); // y 2 to 38, the top near the art's first row
  project.stepIntoGroup(g);
  view().scrollTop = 0;
  let { tag, frame, seen } = await measure();
  expect(frame.top - seen.top).toBeLessThan(tag.height); // no room above
  expect(Math.abs(tag.top - seen.top)).toBeLessThan(2);
  view().scrollTop = 40; // the frame's top out of view, the group not: the tag stays
  ({ tag, frame, seen } = await measure());
  expect(frame.top).toBeLessThan(seen.top);
  expect(Math.abs(tag.top - seen.top)).toBeLessThan(2);
  host.style.height = '700px'; // the art centered: room above it
  ({ tag, frame } = await measure());
  expect(Math.abs(tag.bottom - frame.top)).toBeLessThan(2);
});

test('inside a group, its frame and name tag show and nothing dims; the tag renames it', async () => {
  const app = await drawing();
  const { project, workspace, keys: [a, b] } = app;
  const g = project.groupShapes([a, b]);
  workspace.editorTab = 'vector';
  const overlay = await mount(VectorOverlay, { unit: { x: 10, y: 10 } });
  const options = await mount(EditToolbar);
  const frame = () => overlay.querySelector('.vector-overlay .group-frame');
  const tag = () => overlay.querySelector('.group-tag');
  const said = () => [...options.querySelectorAll('.option-label, button.text')].map((el) => el.textContent.trim());
  expect([frame(), tag()]).toEqual([null, null]);
  expect(overlay.querySelector('.vector-overlay .box')).not.toBeNull(); // the group selected: its box
  expect(said()).not.toContain('Editing group');

  project.stepIntoGroup(g);
  await nextTick();
  expect(frame().getAttribute('points')).toBe('20,20 220,20 220,100 20,100');
  expect(getComputedStyle(frame()).strokeDasharray).not.toBe('none');
  expect(tag().textContent.trim()).toBe('Group 1');
  expect(overlay.querySelectorAll('.carried, .dim')).toHaveLength(0);
  expect(said()).toEqual(expect.arrayContaining(['Editing group', 'Done']));
  // It looks as the art layer's Editing row does, and the row's own icon buttons keep their look.
  const label = [...options.querySelectorAll('.option-label')].find((el) => el.textContent.trim() === 'Editing group');
  expect(getComputedStyle(label).textTransform).toBe('uppercase');
  expect(getComputedStyle(options.querySelector('.vector-options button svg')).width).toBe('16px');

  const type = async (name, last) => {
    tag().querySelector('button').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await nextTick();
    const field = tag().querySelector('input');
    expect(field.maxLength).toBe(40);
    expect(document.activeElement).toBe(field);
    field.value = name;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: last, bubbles: true, cancelable: true }));
    await nextTick();
  };
  await type('Lens', 'Enter');
  expect(project.shapes.get(g).name).toBe('Lens');
  expect(tag().textContent.trim()).toBe('Lens');
  await type('Other', 'Escape');
  expect(project.shapes.get(g).name).toBe('Lens');
  expect(tag().querySelector('input')).toBeNull();
  expect(workspace.vectorInside).toEqual([g]); // the field's Escape didn't step out

  // A press on the tag isn't the art's.
  let reached = 0;
  for (const type of ['pointerdown', 'mousedown', 'touchstart']) overlay.addEventListener(type, () => reached++);
  for (const type of ['pointerdown', 'mousedown', 'touchstart']) tag().querySelector('button').dispatchEvent(new Event(type, { bubbles: true }));
  expect(reached).toBe(0);

  // Stepping out while typing keeps the name.
  tag().querySelector('button').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await nextTick();
  const field = tag().querySelector('input');
  field.value = 'Kept';
  field.dispatchEvent(new Event('input'));
  project.stepOutOfGroup();
  await nextTick();
  expect(project.shapes.get(g).name).toBe('Kept');
  expect([frame(), tag()]).toEqual([null, null]);

  project.stepIntoGroup(g);
  workspace.vectorSelected = [a];
  workspace.setActiveTool('vnode');
  workspace.vectorPoints = a;
  await nextTick();
  expect(said()).toContain('Editing group'); // with the Point row too
  [...options.querySelectorAll('button')].find((el) => el.textContent.trim() === 'Done').click();
  await nextTick();
  expect([workspace.vectorInside, workspace.vectorSelected, workspace.vectorPoints]).toEqual([[], [], null]);
  expect([frame(), tag()]).toEqual([null, null]);
});

test('a group on a Blank frame that carries it shows no outline of its own, and the overlay draws', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  project.setAnimate(true);
  project.groupShapes([a, b]);
  project.addFrame('blank');
  workspace.vectorSelected = [];
  workspace.editorTab = 'vector';
  const overlay = await mount(VectorOverlay, { unit: { x: 10, y: 10 } });
  expect(overlay.querySelectorAll('.vector-overlay path.carried').length).toBeGreaterThan(0);
});


// An art layer is on whole cells in its group and rounded again where it shows, so a group moved by half a cell (a
// nudge leaves one so) makes the place written for it matter.
const addArt = (project) => project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 18], art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));

test('ungrouping leaves an art layer where it shows, in groups moved by half a cell', async () => {
  const { project } = await drawing();
  const art = addArt(project), inner = project.groupShapes([art]), outer = project.groupShapes([inner]);
  const at = () => placedShapes(project).get(art).m;
  const move = (key, x, y) => project.updateShapes([[key, makeGroup({ ...project.shapes.get(key), m: translation(x, y) })]]);
  for (const [outerBy, innerBy] of [[[0, 1], [0, 1]], [[0.5, 1], [0.5, 0]], [[0, 0], [0, 1]], [[0, 1], [0, 2]]]) {
    move(outer, ...outerBy);
    move(inner, ...innerBy);
    const was = at();
    for (const group of [inner, outer]) {
      project.ungroupShapes([group]);
      expect([outerBy, innerBy, group === inner, at()]).toEqual([outerBy, innerBy, group === inner, was]);
      project.undo();
    }
  }
});

// Its own tween, its group's and the group's outside: every frame, those between keys too.
test('ungrouping in an animation leaves an art layer where it showed on every frame', async () => {
  const { project } = await movie();
  for (let i = 0; i < 3; i++) project.addFrame('blank');
  project.showFrame(0);
  const art = addArt(project), inner = project.groupShapes([art]), outer = project.groupShapes([inner]);
  moveBy(project, inner, 0, 1);
  project.showFrame(3);
  moveBy(project, outer, 0, 1);
  moveBy(project, inner, 3, 5);
  project.showFrame(6);
  moveBy(project, outer, 1, 6);
  moveBy(project, art, 4, 8);
  for (const key of [art, inner, outer]) project.setKeyEasing(key, [{ part: 'transform', at: 0 }, { part: 'transform', at: 3 }], 'linear');
  const everywhere = () => project.frames.map((_, frame) => {
    project.showFrame(frame);
    return placedShapes(project).get(art).m.slice(4);
  });
  const was = everywhere(), wasKept = kept(project);
  const eased = () => !!project.frames[0].tweens?.get(art)?.has('transform');
  expect(eased()).toBe(true);
  for (const group of [inner, outer]) {
    project.ungroupShapes([group]);
    expect([group === inner, everywhere()]).toEqual([group === inner, was]);
    // Out of the inner group the art steps from frame to frame; out of the outer one its tween still shows the same.
    expect(eased()).toBe(group === outer);
    project.undo();
    expect(everywhere()).toEqual(was);
    expect(kept(project)).toEqual(wasKept); // the easings Ungroup took and the keys it added
  }
});

// The art is in a group inside the one ungrouped, eased unlike it: that group carries its keys, and between them one
// tween can't follow both.
test('ungrouping a group in an animation leaves an art layer deeper in it where it showed on every frame', async () => {
  const { project } = await movie();
  for (let i = 0; i < 3; i++) project.addFrame('blank');
  project.showFrame(0);
  const art = addArt(project), sub = project.groupShapes([art]), group = project.groupShapes([sub]);
  project.showFrame(6);
  moveBy(project, sub, 12, 24);
  moveBy(project, group, 20, 2);
  project.setKeyEasing(sub, [{ part: 'transform', at: 0 }], 'easeIn');
  project.setKeyEasing(group, [{ part: 'transform', at: 0 }], 'linear');
  const everywhere = () => project.frames.map((_, frame) => {
    project.showFrame(frame);
    return placedShapes(project).get(art).m.slice(4);
  });
  const was = everywhere();
  project.ungroupShapes([group]);
  expect(everywhere()).toEqual(was);
});

// A whole cell a frame: the frames between show the same tweened as they did, so the art isn't keyed on each.
test('ungrouping keeps an art layer\'s tween when every frame shows as it did', async () => {
  const { project } = await movie();
  project.showFrame(0);
  const art = addArt(project), group = project.groupShapes([art]);
  project.showFrame(3);
  moveBy(project, group, 3, 6);
  project.setKeyEasing(group, [{ part: 'transform', at: 0 }], 'linear');
  project.ungroupShapes([group]);
  expect(project.frames[0].tweens.get(art).has('transform')).toBe(true);
  expect([1, 2].map((at) => !!project.frames[at].changes.get(art)?.cell)).toEqual([false, false]);
});

test('someone inside an art layer deeper in a group refuses ungrouping it in an animation, which may key the layer', async () => {
  const { project } = await movie();
  project.showFrame(0);
  const art = addArt(project), sub = project.groupShapes([art]), group = project.groupShapes([sub]);
  project._locks = { ann: { key: art, name: 'Ann' } };
  expect(project.ungroupShapes([group])).toEqual([]);
  expect(project.shapes.has(group)).toBe(true);
});

// The commands, the options row's buttons and the Keys panel.

const buttons = (host) => [...host.querySelectorAll('.secondary-row .vector-options > button')];
const label = (el) => (el.getAttribute('aria-label') || el.textContent).trim();
const named = (host, name) => buttons(host).find((el) => label(el) === name);

test('Group and Ungroup sit after Forward and Back; on a phone they stay in sight and Delete goes into ⋯', async () => {
  const { project, workspace, keys: [a, b] } = await drawing(); // the browser tests' window is a phone's width
  workspace.editorTab = 'vector';
  workspace.vectorSelected = [a, b];
  const host = await mount(EditToolbar);
  host.style.width = '320px'; // a small phone's
  const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await frames();
  await frames();
  const order = buttons(host).map(label);
  expect(order.slice(order.indexOf('Forward'))).toEqual(['Forward', 'Back', 'Group', 'Ungroup', 'Join', 'Separate', 'Add', 'Subtract', 'Delete']);
  const shown = buttons(host).filter((el) => el.offsetParent).map(label);
  expect(shown).toEqual(expect.arrayContaining(['Group', 'Ungroup']));
  expect(shown).not.toContain('Delete');
  host.querySelector('.options-more .dropdown-trigger').click();
  await frames();
  const folded = [...document.querySelectorAll('.options-more .dropdown-content button')].map((el) => el.textContent.trim());
  expect(folded).toContain('Delete');
  expect(folded).not.toContain('Group');
  expect(folded).not.toContain('Ungroup');

  expect([named(host, 'Ungroup').disabled, named(host, 'Ungroup').title]).toEqual([true, 'Select a group to ungroup']);
  expect(named(host, 'Ungroup').hasAttribute('data-off-reason')).toBe(true);
  named(host, 'Group').click();
  await nextTick();
  const [g] = workspace.vectorSelected;
  expect(isGroup(project.shapes.get(g))).toBe(true);
  workspace.vectorSelected = [g, project.addShape(rectShape(30, 30, 38, 38))];
  await nextTick();
  for (const name of ['Join', 'Add', 'Subtract']) {
    expect([named(host, name).disabled, named(host, name).title]).toEqual([true, `${name} combines shapes, not groups: step into the group to combine its shapes`]);
  }
  workspace.vectorSelected = [g];
  await nextTick();
  named(host, 'Ungroup').click();
  await nextTick();
  expect(project.shapes.has(g)).toBe(false);
});

test('a selected group shows Transform and Z, and Add key offers only those', async () => {
  const { project, workspace, keys: [a, b] } = await drawing();
  project.setAnimate(true);
  const g = project.groupShapes([a, b]);
  project.addFrame('blank');
  Object.assign(workspace, { editorTab: 'vector', vectorSelected: [g] });
  const host = await mount(KeysPanel);
  host.querySelector('.add-key .dropdown-trigger').click();
  await nextTick();
  expect([...document.querySelectorAll('.add-key .dropdown-content button')].map((el) => el.textContent.trim())).toEqual(['Transform', 'Stack']);
  project.addKey(g, 'transform');
  project.updateShapes([[g, transformed(project.shapes.get(g), translation(4, 2))]]);
  project.addKey(g, 'z');
  await nextTick();
  const rows = () => [...host.querySelectorAll('div.row[data-part]')].map((row) => row.dataset.part);
  expect(rows()).toEqual(['transform', 'z']);
  expect(host.querySelector('.guide')).toBeNull();

  const values = await mount(KeyValues, { part: 'transform', shapeKey: g });
  const read = () => [...values.querySelectorAll('input')].map((input) => input.value);
  expect(read()).toEqual(['16', '8', '0', '100', '100']); // the middle of what's in it (2..22 by 2..10), where it shows
  const type = async (i, value) => {
    const input = values.querySelectorAll('input')[i];
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await nextTick();
  };
  await type(0, '20');
  expect(project.shapes.get(g).m).toEqual([1, 0, 0, 1, 8, 2]);
  expect(project.shapes.get(a).m).toEqual([1, 0, 0, 1, 0, 0]);
  await type(2, '180');
  expect(read().slice(0, 3)).toEqual(['20', '8', '180']); // it turns about that middle
  expect(project.shapes.get(g).m[0]).toBeCloseTo(-1, 5);

  // Stack counts what's beside it: the group and the third shape.
  const stack = await mount(KeyValues, { part: 'z', shapeKey: g });
  expect(stack.textContent.trim()).toBe('1 of 2');
});

test('a nested group shows X and Y where it shows; one holding an art layer has X and Y alone, on whole cells', async () => {
  const { project, keys: [a, b, c] } = await drawing();
  const inner = project.groupShapes([a]), outer = project.groupShapes([inner, b]);
  project.updateShapes([[outer, transformed(project.shapes.get(outer), translation(10, 0))]]);
  const values = await mount(KeyValues, { part: 'transform', shapeKey: inner });
  const x = () => values.querySelector('input');
  expect(x().value).toBe('16'); // a's middle, 6, carried by the outer group
  x().value = '26';
  x().dispatchEvent(new Event('change'));
  await nextTick();
  expect(corner(project, a)).toMatchObject({ x: 22, y: 2 });
  expect(project.shapes.get(outer).m.slice(4)).toEqual([10, 0]);

  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 18], art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  const held = project.groupShapes([art, c]);
  const cells = await mount(KeyValues, { part: 'transform', shapeKey: held });
  const [cx, cy] = cells.querySelectorAll('input');
  expect(cells.querySelectorAll('input')).toHaveLength(2);
  const was = [Number(cx.value), Number(cy.value)];
  cy.value = String(was[1] + 3.2);
  cy.dispatchEvent(new Event('change'));
  await nextTick();
  expect(project.shapes.get(held).m.slice(4)).toEqual([0, 4]);
});

// moveKeys names where the keys went, which for a group can be a frame it can't live on; the panel keeps only live ones.
test('a group\'s key moved where nothing of it is doesn\'t stay selected in the Keys panel', async () => {
  const { project, workspace } = await drawing();
  project.setAnimate(true);
  project.addFrame('blank');
  const d = project.addShape(rectShape(30, 30, 38, 38));
  const g = project.groupShapes([d]);
  project.addFrame('blank');
  project.updateShapes([[g, transformed(project.shapes.get(g), translation(2, 0))]]); // keyed on frame 3: a Transform row
  project.showFrame(1);
  Object.assign(workspace, { editorTab: 'vector', vectorSelected: [g] });
  await mount(KeysPanel);
  for (const drag of [null, {}]) {
    workspace.selectedKeys = project.moveKeys(g, [{ part: 'transform', at: 1 }], -1, drag); // back to frame 1, where d isn't
    await nextTick();
    expect(project.frames[0].changes.has(g)).toBe(false);
    expect(workspace.selectedKeys).toEqual([]);
    if (drag) project.endKeyDrag(drag);
  }
});

// Whole-drawing transforms. a and b in a group scaled up and moved, b in a group of its own inside it, moved too; c and
// an art layer in a group moved by half a cell, c in a group of its own inside that.
async function scaledGroups() {
  const app = await drawing(), { project, keys: [a, b, c] } = app;
  const art = addArt(project), inner = project.groupShapes([b]), outer = project.groupShapes([a, inner]), deep = project.groupShapes([c]), held = project.groupShapes([deep, art]);
  moveBy(project, inner, 1, 2);
  project.updateShapes([[outer, transformed(project.shapes.get(outer), [1.5, 0, 0, 1.5, 3, 4])]]);
  moveBy(project, deep, 2, 0);
  moveBy(project, held, 0.5, 1);
  await settle(project);
  project.clearHistory();
  return { ...app, art, groups: [outer, inner, held, deep] };
}
const ungroupAll = (project, groups) => groups.forEach((key) => project.ungroupShapes([key]));
// What op leaves the grouped drawing showing, and the same drawing ungrouped first: [got, want, as it was].
async function bothWays(op) {
  const { project, groups, art } = await scaledGroups(), was = shown(project);
  await op(project);
  await settle(project);
  const got = shown(project);
  project.undo();
  await settle(project);
  closeTo(shown(project), was);
  ungroupAll(project, groups);
  await op(project);
  await settle(project);
  return { got, want: shown(project), was, art };
}

test('Crop moves what\'s in a group once, as it would ungrouped', async () => {
  const { got, want, was } = await bothWays((project) => project.cropTo({ c0: 2, r0: 1, c1: 37, r1: 19 }));
  for (const [key, m] of want) expect(m).not.toEqual(was.get(key));
  closeTo(got, want);
});

test('a font of another height moves what\'s in a group as it would ungrouped, an art layer in one keeping its cells', async () => {
  const { got, want, was, art } = await bothWays((project) => project.setDrawingFont(font8));
  expect([...want].filter(([key, m]) => String(m) !== String(was.get(key))).length).toBe(3); // the shapes moved
  expect(want.get(art)).toEqual(was.get(art));
  closeTo(got, want);
});

test('Crop moves what\'s in a group once on every frame, a member keyed on a frame its group isn\'t included', async () => {
  const { project, a, b } = await movie();
  project.showFrame(1);
  const g = project.groupShapes([a, b]);
  project.addKey(g, 'transform');
  project.showFrame(3);
  moveBy(project, g, 6);
  project.showFrame(2);
  expect([project.frames[2].changes.has(a), project.frames[2].changes.has(g)]).toEqual([true, false]);
  const looks = everyFrame(project);
  project.showFrame(0);
  project.cropTo({ c0: 1, r0: 1, c1: 30, r1: 18 });
  await settle(project);
  everyFrame(project).forEach((frame, at) => closeTo(frame, new Map([...looks[at]].map(([key, m]) => [key, multiply(translation(-1, -2), m)]))));
});

test('New from clipboard makes the same drawing of a group as of its shapes ungrouped', async () => {
  const made = async (ungroup) => {
    const { project, workspace, groups } = await scaledGroups();
    if (ungroup) ungroupAll(project, groups);
    workspace.editorTab = 'vector';
    project.selectShapes([...project.shapes.keys()].filter((key) => !project.shapes.get(key).in));
    copyShapes(project, workspace);
    project.markSaved();
    vi.spyOn(navigator.clipboard, 'read').mockRejectedValue(new DOMException('no', 'NotAllowedError')); // the tab's own copy
    expect(await newFromClipboard(project, workspace)).toBe(true);
    await settle(project);
    vi.restoreAllMocks();
    return [[project.cols, project.rows], [...shown(project).values()]];
  };
  const want = await made(true), got = await made(false);
  expect(got[0]).toEqual(want[0]);
  expect(got[1]).toHaveLength(4);
  got[1].forEach((m, i) => m.forEach((v, j) => expect(v).toBeCloseTo(want[1][i][j], 3)));
});

// The drawing saved and read back keeps every shape and frame: no record in it is one a file wouldn't keep.
async function keptByFile(project) {
  const parts = await readProject(new Blob([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })]));
  const keysOf = (frames) => (frames ?? []).map(({ changes }) => [...changes.keys()].filter(isShapeKey).sort());
  expect(parts.framesLost).toBe(false);
  expect([...parts.shapes.keys()].sort()).toEqual([...project.shapes.keys()].sort());
  expect(keysOf(parts.animation?.frames)).toEqual(keysOf(project.hasFrames ? project.frames : []));
}
// An art drawing that makes record (its art apart) bytes long as JSON.
function artFilling(record, bytes) {
  const cells = [], art = () => ({ cols: 100, rows: Math.max(1, Math.ceil(cells.length / 100)), cells }), size = () => artBytes({ ...record, art: art() });
  while (size() <= bytes - 40) cells.push([cells.length, 'x', '#123456', '#654321']);
  for (let i = 0; size() < bytes; i++) cells[i][1] = 'é'; // a byte more than 'x'
  expect(size()).toBe(bytes);
  return art();
}
const tinyArt = (m = [1, 0, 0, 1, 0, 0], z) => makeArt({ m, z, art: { cols: 1, rows: 1, cells: [[0, 'A', '#ff0000', null]] } });
const fill = (project, key, bytes) => expect(project.setArtContent(key, artFilling(project.shapes.get(key), bytes))).toBe(true);
const TOO_BIG = 'That would make the art layer too big, so nothing changed.';
const NO_FIT = 'That would put a shape out of range, so nothing changed.';

test('Group that an art layer has no room for is refused, and says so', async () => {
  const { project, keys: [a] } = await drawing();
  const art = project.addShape(tinyArt());
  fill(project, art, MOST_ART_BYTES - 8);
  const records = new Map(project.shapes), version = project.history.version;
  toastMessage.value = null;
  expect(project.groupShapes([a, art])).toBeNull();
  expect(toastMessage.value).toBe(TOO_BIG);
  expect(project.shapes).toEqual(records);
  expect(project.history.version).toBe(version);
  await keptByFile(project);
});

test('nothing comes into a group a file would not keep it in: drawn, pasted, duplicated or from an SVG', async () => {
  const { project, workspace, keys: [a] } = await drawing();
  const g = project.groupShapes([a]);
  project.updateShapes([[g, makeGroup({ ...project.shapes.get(g), m: [2000, 0, 0, 2000, 0, 0] })]]); // a shape's way back in is 1/2000: past it
  project.stepIntoGroup(g);
  const records = new Map(project.shapes), version = project.history.version;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
  const tries = [
    () => expect(project.addShape(rectShape(1, 1, 5, 5, { fill: '#00ff00' }))).toBeNull(),
    () => expect(project.addShapes([rectShape(1, 1, 5, 5, { fill: '#00ff00' })])).toEqual([]),
    () => { workspace.vectorSelected = [a]; workspace.vectorClipboard = [rectShape(1, 1, 5, 5, { fill: '#00ff00' })]; pasteShapes(project, workspace, workspace.vectorClipboard, null); },
    () => expect(project.addSvg(svg)).toEqual([]),
  ];
  for (const each of tries) {
    toastMessage.value = null;
    each();
    expect(toastMessage.value).toBe(NO_FIT);
    expect(project.shapes).toEqual(records);
  }
  expect(project.history.version).toBe(version);
  expect(workspace.groupPath).toEqual([g]);
  await keptByFile(project);
});

test('Make art layer in a group that leaves it no room is refused, and the cells stay', async () => {
  const { project, workspace } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 100, rows: 200 });
  await settle(project);
  const rect = project.addShape(rectShape(0, 0, 2, 2, { fill: '#0000ff' }));
  project.stepIntoGroup(project.groupShapes([rect]));
  const art = artFilling({ z: 1, m: [1, 0, 0, 1, 0, 0] }, MOST_ART_BYTES - 8); // fits until it names its group
  project.writeEditCells(art.cells.map(([i, char, bg, fg]) => ({ col: i % 100, row: Math.floor(i / 100), attrs: { char, fg, bg } })));
  project.commitEdit();
  const edits = project.editCells, version = project.history.version, records = new Map(project.shapes);
  workspace.selection = { c0: 0, r0: 0, c1: 99, r1: art.rows - 1 };
  toastMessage.value = null;
  expect(project.makeArtLayer()).toBeNull();
  expect(toastMessage.value).toBe('Selection is too large for an art layer. Please select a smaller area.');
  expect(project.editCells).toBe(edits);
  expect(project.shapes).toEqual(records);
  expect(project.history.version).toBe(version);
  await keptByFile(project);
});

test('a vector layer duplicated with an art layer its copy has no room for is refused', async () => {
  const { project } = await drawing();
  const art = project.addShape(tinyArt());
  project.groupShapes([art]);
  fill(project, art, MOST_ART_BYTES); // the copy names its layer
  const layers = project.layers.length, version = project.history.version;
  toastMessage.value = null;
  expect(project.duplicateLayer('vector')).toBeNull();
  expect(toastMessage.value).toBe(TOO_BIG);
  expect(project.layers).toHaveLength(layers);
  expect(project.history.version).toBe(version);
  await keptByFile(project);
});

test('ungrouping in an animation that restacks an art layer past its room is refused, every frame kept', async () => {
  const { project } = await movie();
  const rects = Array.from({ length: 8 }, () => project.addShape(rectShape(30, 30, 32, 32, { fill: '#0000ff' }))); // with a and b, 10
  const art = project.addShape(tinyArt());
  const inner = project.groupShapes([art]);
  const others = [...project.shapes.keys()].filter((key) => !isGroup(project.shapes.get(key)) && key !== art);
  expect(others).toHaveLength(10);
  expect(rects).toHaveLength(8);
  project.groupShapes([...others, inner]);
  expect(project.shapes.get(art).z).toBe(0);
  fill(project, art, MOST_ART_BYTES); // out of inner it's z 10, a digit more
  const records = new Map(project.shapes), version = project.history.version, held = project.frames.map(({ changes }) => new Map(changes));
  toastMessage.value = null;
  expect(project.ungroupShapes([inner])).toEqual([]);
  expect(toastMessage.value).toBe(TOO_BIG);
  expect(project.shapes).toEqual(records);
  expect(project.frames.map(({ changes }) => changes)).toEqual(held);
  expect(project.history.version).toBe(version);
  await keptByFile(project);
});

// Frame 1 holds one short of the most; frame 2 erases those and has a, in a group.
async function nearlyFull() {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  project.setAnimate(true);
  project.addFrame('blank');
  const many = project.addShapes(Array.from({ length: MOST_SHAPES - 1 }, () => rectShape(30, 30, 31, 31, { fill: '#0000ff' })));
  expect(many).toHaveLength(MOST_SHAPES - 1);
  project.addFrame('blank');
  project.deleteShapes(many);
  const a = project.addShape(rectShape(2, 2, 8, 8, { fill: '#ff0000' })), g = project.groupShapes([a]);
  return { project, a, g };
}

test.each([['moved', false], ['dragged', true]])('a member\'s key %s where its group would be one more than a frame holds is refused', async (how, dragged) => {
  const { project, a } = await nearlyFull();
  const version = project.history.version, refs = [{ part: 'transform', at: 2 }], drag = dragged ? {} : null;
  toastMessage.value = null;
  expect(project.moveKeys(a, refs, -1, drag)).toEqual(refs);
  if (drag) project.endKeyDrag(drag);
  expect(toastMessage.value).toBe(`A drawing can hold at most ${MOST_SHAPES} shapes.`);
  expect(project.history.version).toBe(version);
  expect(project.frames[1].changes.has(a)).toBe(false);
  await keptByFile(project);
});

test('a font of another height leaves a group it would squash past what a file keeps', async () => {
  const { project, keys: [a] } = await drawing();
  await project.setDrawingFont(font8);
  await settle(project);
  const g = project.groupShapes([a]), height = project.pixelAspect;
  project.updateShapes([[g, makeGroup({ ...project.shapes.get(g), m: [0.0011, 0, 0, 0.0011, 0, 0] })]]);
  await project.setDrawingFont(null); // a cell twice as tall: a grid pixel's y shrinks
  await settle(project);
  expect(project.pixelAspect).not.toBe(height);
  await keptByFile(project);
});

// The middle of what's in a group, where it shows.
function middleOf(project, g) {
  const { x0, y0, x1, y1 } = groupBounds(project.shapes, g, project.pixelAspect);
  return apply(worldMatrixOf(project.shapes, g), (x0 + x1) / 2, (y0 + y1) / 2);
}

test.each([
  ['turned', (c, aspect) => rotation(Math.PI, c.x, c.y, aspect)],
  ['scaled', (c) => [3, 0, 0, 3, -2 * c.x, -2 * c.y]],
])('a group %s between two keys does it in place, and ungrouped looks the same on the keys', async (how, about) => {
  const { project, a, b } = await movie();
  project.updateShapes([[a, transformed(project.shapes.get(a), translation(20, 10))], [b, transformed(project.shapes.get(b), translation(20, 10))]]);
  const g = project.groupShapes([a, b]), middle = middleOf(project, g);
  project.addKey(g, 'transform');
  project.showFrame(2);
  project.updateShapes([[g, transformed(project.shapes.get(g), about(middle, project.pixelAspect))]]);
  project.showFrame(0);
  project.setKeyEasing(g, [{ part: 'transform', at: 0 }], 'linear');
  project.showFrame(1);
  const halfway = middleOf(project, g);
  expect(halfway.x).toBeCloseTo(middle.x, 2);
  expect(halfway.y).toBeCloseTo(middle.y, 2);
  const keyed = () => [0, 2].map((at) => {
    project.showFrame(at);
    return shown(project);
  });
  const was = keyed();
  expect(project.ungroupShapes([g])).toEqual([a, b]);
  keyed().forEach((frame, i) => closeTo(frame, was[i]));
});

// The group turns from frame 1 to frame 3 while a member's own move, from frame 0, runs to frame 2: what the member
// shows on frame 1 hangs on its key on frame 2, so the group's middle mustn't.
test('a member moved on a frame between its group\'s keys stays where it\'s put, the group keyed nowhere', async () => {
  const { project, a, b } = await movie();
  project.setKeyEasing(a, [{ part: 'transform', at: 0 }], 'linear');
  project.showFrame(1);
  const g = project.groupShapes([a, b]);
  project.addKey(g, 'transform');
  project.showFrame(3);
  project.updateShapes([[g, transformed(project.shapes.get(g), rotation(Math.PI / 2, 10, 5, project.pixelAspect))]]);
  project.showFrame(1);
  project.setKeyEasing(g, [{ part: 'transform', at: 1 }], 'linear');
  project.showFrame(2);
  moveBy(project, a, 6);
  const put = shown(project).get(a);
  project.showFrame(0);
  project.showFrame(2);
  closeTo(new Map([[a, shown(project).get(a)]]), new Map([[a, put]]));
  expect(project.frames[2].changes.has(g)).toBe(false);
});

// A follower in a group that's moved, scaled and turned is turned and scaled as the same follower in no group.
test.each([['turned', 'knob'], ['scaled', 'corner']])('a follower in a group, %s by its handle, does as it would out of it', async (how, handle) => {
  const unit = { x: 8, y: 8 };
  const build = async (grouped) => {
    const app = await drawing(), { project, keys: [a, b] } = app;
    project.followPath(b, a);
    const m = multiply(translation(6, 3), multiply(rotation(Math.PI / 6, 10, 10, project.pixelAspect), [1.5, 0, 0, 1.5, 0, 0]));
    if (grouped) {
      const g = project.groupShapes([b]);
      project.updateShapes([[g, makeGroup({ ...project.shapes.get(g), m })]]);
      project.stepIntoGroup(g);
    } else project.updateShapes([[b, transformed(project.shapes.get(b), m)]]);
    app.workspace.vectorSelected = [b];
    const box = selectionBox(placedShapes(project), [b], project.shapes, project.pixelAspect), grips = boxHandles(box, unit);
    const from = handle === 'knob' ? grips.knob : grips.handles[2], context = contextOf(app);
    const before = shown(project).get(b);
    vselect.begin(context, from, {});
    vselect.move(context, from, { x: from.x + 5, y: from.y + 4 });
    vselect.end(context);
    expect(shown(project).get(b)).not.toEqual(before);
    return { project, b };
  };
  const inGroup = await build(true), got = shown(inGroup.project).get(inGroup.b);
  const out = await build(false), want = shown(out.project).get(out.b);
  want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 2));
});
