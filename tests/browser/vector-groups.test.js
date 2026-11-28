// Groups on VECTOR, as the store makes and unmakes them: Group and Ungroup as one undo step each, the rest of the vector
// layer's actions taking a group with everything in it, and both on every frame of an animation.
import { test, expect } from 'vitest';
import { createTestApp, loadImage } from '../support/app.js';
import { MOST_SHAPES, multiply, rectShape, stacked, transformed, translation } from '@/document/shapes.js';
import { isGroup } from '@/document/groups.js';
import { makeArt } from '@/document/artLayers.js';
import { placedShapes } from '@/document/followers.js';
import { copyShapes, cutShapes, duplicateShapes, pasteShapes } from '@/composables/vectorClipboard.js';
import { useVectorStyle } from '@/composables/useVectorStyle.js';
import { toastMessage } from '@/composables/useToast';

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
