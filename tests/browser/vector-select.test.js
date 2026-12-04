// Selecting on VECTOR: each change of which shapes are selected (a click, Shift-click, Esc, a box dragged over
// empty canvas) is an undo step of its own, and undoing an edit brings back the selection it started with.
import { test, expect, vi, onTestFinished } from 'vitest';
import { createTestApp, loadImage } from '../support/app.js';
import { makeShape, rectShape } from '@/document/shapes.js';
import { makeArt } from '@/document/artLayers.js';
import { centerOf, placedShapes } from '@/document/followers.js';
import vselect, { boxHandles, selectionBox } from '@/tools/vselect.js';
import { DOUBLE_MS } from '@/tools/handlePick.js';
import vshape from '@/tools/vshape.js';
import pen from '@/tools/pen.js';
import { transformed, translation, worldPoints } from '@/document/shapes.js';

async function drawing() {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project, workspace } = app;
  const keys = [rectShape(2, 2, 10, 10), rectShape(14, 2, 22, 10), rectShape(2, 30, 10, 38)].map((r) => project.addShape({ ...r, fill: '#ff0000' }));
  project.clearHistory();
  workspace.setActiveTool('vselect');
  return { ...app, keys, ctx: { project, workspace, view: 'vector', unit: { x: 8, y: 8 } } };
}

// A press, a drag through the points given, and a let-go.
function press(ctx, from, through = [], event = {}) {
  vselect.begin(ctx, from, event);
  let at = from;
  for (const to of through) {
    vselect.move(ctx, at, to);
    at = to;
  }
  vselect.end(ctx);
}

test('a click, a Shift-click and Esc each change the selection as an undo step; a click changing nothing is none', async () => {
  const { project, workspace, keys: [a, b], ctx } = await drawing();
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Escape' })); // nothing selected: nothing changes
  expect(project.canUndo).toBe(false);
  press(ctx, { x: 6, y: 6 });
  expect(workspace.vectorSelected).toEqual([a]);
  press(ctx, { x: 18, y: 6 }, [], { shiftKey: true });
  expect(workspace.vectorSelected).toEqual([a, b]);
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(workspace.vectorSelected).toEqual([]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([a, b]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([a]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([]);
  expect(project.canUndo).toBe(false);
  project.redo();
  project.redo();
  expect(workspace.vectorSelected).toEqual([a, b]);
});

test('undoing a delete brings its shapes back selected', async () => {
  const { project, workspace, keys: [a, b], ctx } = await drawing();
  press(ctx, { x: 6, y: 6 });
  press(ctx, { x: 18, y: 6 }, [], { shiftKey: true });
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Delete' }));
  expect(project.shapes.size).toBe(1);
  expect(workspace.vectorSelected).toEqual([]);
  project.undo();
  expect(project.shapes.size).toBe(3);
  expect(workspace.vectorSelected).toEqual([a, b]);
});

test('a box dragged over empty canvas selects every shape it touches, as one step; Shift adds; a click there deselects', async () => {
  const { project, workspace, keys: [a, b, c], ctx } = await drawing();
  const version = project.history.version;
  vselect.begin(ctx, { x: 0, y: 12 }, {});
  vselect.move(ctx, { x: 0, y: 12 }, { x: 16, y: 8 }); // up over a's corner and the edge of b
  expect(workspace.vectorMarquee).toEqual({ x0: 0, y0: 8, x1: 16, y1: 12 });
  vselect.end(ctx);
  expect(workspace.vectorMarquee).toBe(null);
  expect(workspace.vectorSelected).toEqual([a, b]);
  expect(project.history.version).toBe(version + 1);
  press(ctx, { x: 0, y: 39 }, [{ x: 4, y: 36 }], { shiftKey: true });
  expect(workspace.vectorSelected).toEqual([a, b, c]);
  press(ctx, { x: 30, y: 30 }, [{ x: 38, y: 38 }]); // touching nothing: nothing
  expect(workspace.vectorSelected).toEqual([]);
  press(ctx, { x: 6, y: 6 });
  press(ctx, { x: 30, y: 20 }); // a click on empty canvas
  expect(workspace.vectorSelected).toEqual([]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([a]);
  expect(project.shapes.size).toBe(3); // selecting never changed a shape
});

// A straight 20-long line across the picture with a Blank frame after it, showing: End keyed on that frame.
async function trimmedLine(parts = ['end']) {
  const { project, workspace, ctx } = await drawing();
  project.setAnimate(true);
  const key = project.addShape(makeShape({ points: [[10, 20, 0, 0, 0, 0, 0], [30, 20, 0, 0, 0, 0, 0]], closed: false, stroke: '#ff0000', width: 2 }));
  project.addFrame('blank');
  for (const part of parts) project.addKey(key, part);
  workspace.vectorSelected = [key];
  project.clearHistory();
  return { project, workspace, ctx, key };
}

test('dragging the End handle along a line sets End to the share under the pointer on the frame showing, as one undo step', async () => {
  const { project, workspace, ctx, key } = await trimmedLine();
  const version = project.history.version;
  vselect.begin(ctx, { x: 30, y: 20 }, {});
  vselect.move(ctx, { x: 30, y: 20 }, { x: 25, y: 20 });
  vselect.move(ctx, { x: 25, y: 20 }, { x: 20, y: 20.5 });
  expect(workspace.vectorTrim.part).toBe('end');
  expect(workspace.vectorTrim.share).toBeCloseTo(0.5, 2);
  vselect.end(ctx);
  expect(workspace.vectorTrim).toBe(null);
  expect(project.shapes.get(key).end).toBeCloseTo(0.5, 2);
  expect(project.frame).toBe(1);
  expect(project.frames[1].parts.get(key).has('end')).toBe(true);
  expect(project.history.version).toBe(version + 1);
  project.undo();
  expect(project.shapes.get(key).end).toBeUndefined();
  expect(project.canUndo).toBe(false);
});

test('a trim handle is held to the outline: past its far end it stops at 100%', async () => {
  const { project, ctx, key } = await trimmedLine(['start']);
  press(ctx, { x: 10, y: 20 }, [{ x: 40, y: 20 }]);
  expect(project.shapes.get(key).start).toBe(1);
});

test('with no row for End, its corner is the box\'s handle and scales the line', async () => {
  const { project, ctx, key } = await trimmedLine(['start']);
  press(ctx, { x: 30, y: 20 }, [{ x: 20, y: 20 }]);
  expect(project.shapes.get(key).end).toBeUndefined();
  expect(project.shapes.get(key).m).not.toEqual([1, 0, 0, 1, 0, 0]);
});

// Follow a path…: the first rectangle picking, with a line across at y = 20 and an art layer, Animate on.
async function picking() {
  const { project, workspace, ctx, keys: [a] } = await drawing();
  project.setAnimate(true);
  const line = project.addShape(makeShape({ points: [[4, 20, 0, 0, 0, 0, 0], [36, 20, 0, 0, 0, 0, 0]], closed: false, stroke: '#00ff00', width: 1 }));
  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 30, 24], art: { cols: 4, rows: 2, cells: [[0, 'A', '#ff0000', null]] } }));
  workspace.vectorSelected = [a];
  workspace.pickingPath = a;
  project.clearHistory();
  return { project, workspace, ctx, a, line, art };
}

test('picking a path: a click on the line links the picker to it as one history entry, and ends picking', async () => {
  const { project, workspace, ctx, a, line } = await picking();
  const version = project.history.version;
  press(ctx, { x: 20, y: 20.5 });
  expect(project.shapes.get(a).follow).toEqual({ key: line });
  expect(workspace.pickingPath).toBe(null);
  expect(workspace.vectorSelected).toEqual([a]);
  expect(project.history.version).toBe(version + 1);
});

test('picking a path: Esc, or a click on empty canvas, ends it with no history entry; a click on an art layer does nothing', async () => {
  const { project, workspace, ctx, a } = await picking();
  const version = project.history.version;
  press(ctx, { x: 32, y: 26 }); // the art layer
  expect(workspace.pickingPath).toBe(a);
  expect(vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
  expect(workspace.pickingPath).toBe(null);
  expect(workspace.vectorSelected).toEqual([a]); // Esc ended the pick, and deselected nothing
  workspace.pickingPath = a;
  press(ctx, { x: 38, y: 36 }); // empty canvas
  expect(workspace.pickingPath).toBe(null);
  expect(workspace.vectorSelected).toEqual([a]);
  expect(project.shapes.get(a)).not.toHaveProperty('follow');
  expect(project.history.version).toBe(version);
});

test('picking a path: a rectangle sitting on the line picks it by a click where the two overlap', async () => {
  const { project, workspace, ctx, line } = await picking();
  const dot = project.addShape({ ...rectShape(14, 16, 22, 24), fill: '#ff0000' }); // above the line, over it
  project.addShape(makeArt({ m: [1, 0, 0, 1, 16, 18], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ff0000', null]] } })); // and an art layer over both
  workspace.vectorSelected = [dot];
  workspace.pickingPath = dot;
  press(ctx, { x: 17, y: 20 });
  expect(project.shapes.get(dot).follow).toEqual({ key: line });
  expect(workspace.pickingPath).toBe(null);
});

// The first rectangle (its middle at (6, 6)) following the line across at y = 20, so at (6, 20), selected.
async function onLine() {
  const { project, workspace, ctx, keys: [a] } = await drawing();
  const line = project.addShape(makeShape({ points: [[4, 20, 0, 0, 0, 0, 0], [36, 20, 0, 0, 0, 0, 0]], closed: false, stroke: '#00ff00', width: 1 }));
  project.followPath(a, line);
  workspace.vectorSelected = [a];
  project.clearHistory();
  return { project, workspace, ctx, a, line };
}

test('a follower dragged toward its path\'s far end slides along it to the end, as one undo step', async () => {
  const { project, ctx, a } = await onLine();
  const before = project.shapes.get(a), version = project.history.version;
  expect(before.along).toBe(0.0625);
  press(ctx, { x: 6, y: 20 }, [{ x: 20, y: 17 }, { x: 40, y: 18 }]);
  expect(project.shapes.get(a).along).toBe(1);
  expect(project.shapes.get(a).m).toEqual(before.m);
  expect(centerOf(placedShapes(project).get(a))).toEqual({ x: 36, y: 20 });
  expect(project.history.version).toBe(version + 1);
  project.undo();
  expect(project.shapes.get(a)).toEqual(before);
});

test('a follower pressed off its middle and dragged a little moves a little, without jumping to the pointer', async () => {
  const { project, ctx, a } = await onLine();
  press(ctx, { x: 9, y: 23 }, [{ x: 9.32, y: 23 }]); // its middle at (6, 20): moved 0.32 along
  expect(project.shapes.get(a).along).toBe(0.0725);
});

test('an arrow key steps a follower along its path by 1% (Shift: 10%, Alt: 0.1%), held to its ends', async () => {
  const { project, ctx, a } = await onLine();
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(project.shapes.get(a).along).toBe(0.0725);
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }));
  expect(project.shapes.get(a).along).toBe(0.0735);
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true }));
  expect(project.shapes.get(a)).not.toHaveProperty('along'); // 0, the default
  expect(project.shapes.get(a).m).toEqual([1, 0, 0, 1, 0, 0]);
});

test('moving with the line\'s end, a follower dragged or nudged stays put', async () => {
  const { project, ctx, a } = await onLine();
  project.setFollow([a], { ride: 'end' });
  const before = project.shapes.get(a);
  press(ctx, { x: 36, y: 20 }, [{ x: 20, y: 20 }]);
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  expect(project.shapes.get(a)).toEqual(before);
});

// Clicking down through stacked shapes. performance.now moved past a double-click's window by each call of what it
// returns: a click after that is a click again, not a double-click.
function doubleClickClock() {
  let skew = 0;
  const now = performance.now.bind(performance), spy = vi.spyOn(performance, 'now').mockImplementation(() => now() + skew);
  onTestFinished(() => spy.mockRestore());
  return () => { skew += DOUBLE_MS; };
}

// Three squares one on another, the biggest at the bottom: bottom, middle and top. Their middle, (16, 16), is far
// from every one's handles.
async function stacked(under = null) {
  const app = await createTestApp();
  await loadImage(app.project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  const { project, workspace } = app;
  if (under) project.addShape(under);
  const [bottom, middle, top] = [rectShape(2, 2, 30, 30), rectShape(6, 6, 26, 26), rectShape(10, 10, 22, 22)].map((r) => project.addShape({ ...r, fill: '#ff0000' }));
  project.clearHistory();
  workspace.setActiveTool('vselect');
  vselect.cancel({ workspace }); // no click from an earlier test
  return { project, workspace, bottom, middle, top, apart: doubleClickClock(), ctx: { project, workspace, view: 'vector', unit: { x: 8, y: 8 } } };
}

test('clicks a moment apart in one place select the top shape, the one under it, the bottom, then the top again, each an undo step', async () => {
  const { project, workspace, bottom, middle, top, apart, ctx } = await stacked();
  const picked = [];
  for (let i = 0; i < 4; i++) {
    const version = project.history.version;
    press(ctx, { x: 16, y: 16 });
    expect(project.history.version).toBe(version + 1);
    picked.push(...workspace.vectorSelected);
    apart();
  }
  expect(picked).toEqual([top, middle, bottom, top]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([bottom]);
  expect(project.shapes.size).toBe(3);
});

test('a double-click after a click again edits the points of the shape it picked', async () => {
  const { workspace, middle, apart, ctx } = await stacked();
  press(ctx, { x: 16, y: 16 });
  apart();
  press(ctx, { x: 16, y: 16 }); // the middle
  press(ctx, { x: 16, y: 16 }); // at once: a double-click
  expect(workspace.activeTool).toBe('vnode');
  expect(workspace.vectorPoints).toBe(middle);
  expect(workspace.vectorSelected).toEqual([middle]);
});

test('a drag after a click again moves the shape it picked', async () => {
  const { project, workspace, top, middle, apart, ctx } = await stacked();
  const [topBefore, middleBefore] = [project.shapes.get(top).m, project.shapes.get(middle).m];
  press(ctx, { x: 16, y: 16 });
  apart();
  press(ctx, { x: 16, y: 16 });
  apart();
  press(ctx, { x: 16, y: 16 }, [{ x: 18, y: 16 }, { x: 20, y: 16 }]);
  expect(workspace.vectorSelected).toEqual([middle]);
  expect(project.shapes.get(middle).m[4]).toBeCloseTo(middleBefore[4] + 4);
  expect(project.shapes.get(top).m).toEqual(topBefore);
});

test('a click elsewhere, inside the selected shape\'s box too, starts over from the top shape there', async () => {
  const { workspace, bottom, middle, top, apart, ctx } = await stacked();
  for (let i = 0; i < 3; i++) {
    press(ctx, { x: 16, y: 16 });
    apart();
  }
  expect(workspace.vectorSelected).toEqual([bottom]);
  press(ctx, { x: 12, y: 13 }); // on the top one, in the bottom one's box
  expect(workspace.vectorSelected).toEqual([top]);
  apart();
  press(ctx, { x: 12, y: 13 });
  expect(workspace.vectorSelected).toEqual([middle]);
  apart();
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Escape' }));
  press(ctx, { x: 12, y: 13 }); // nothing selected: the top again
  expect(workspace.vectorSelected).toEqual([top]);
});

test('a click on a shape already selected keeps the selection, with no undo step; on another inside the box, selects only that one', async () => {
  const { project, workspace, bottom, middle, top, apart, ctx } = await stacked();
  workspace.vectorSelected = [bottom, top]; // their box is the bottom one's
  const version = project.history.version;
  press(ctx, { x: 16, y: 16 }); // the top one, selected
  expect(workspace.vectorSelected).toEqual([bottom, top]);
  expect(project.history.version).toBe(version);
  apart();
  press(ctx, { x: 8, y: 8 }); // the middle one, not selected, inside the box
  expect(workspace.vectorSelected).toEqual([middle]);
  expect(project.history.version).toBe(version + 1);
  apart();
  press(ctx, { x: 3, y: 3 }); // where only the bottom one is
  const after = project.history.version;
  apart();
  press(ctx, { x: 3, y: 3 }); // a click again there: the one shape there, still
  expect(workspace.vectorSelected).toEqual([bottom]);
  expect(project.history.version).toBe(after);
});

test('Shift-click still adds or takes away the top shape, wherever the clicks were', async () => {
  const { workspace, middle, top, apart, ctx } = await stacked();
  press(ctx, { x: 16, y: 16 });
  apart();
  press(ctx, { x: 16, y: 16 });
  expect(workspace.vectorSelected).toEqual([middle]);
  apart();
  press(ctx, { x: 16, y: 16 }, [], { shiftKey: true });
  expect(workspace.vectorSelected).toEqual([middle, top]);
  apart();
  press(ctx, { x: 16, y: 16 }, [], { shiftKey: true });
  expect(workspace.vectorSelected).toEqual([middle]);
});

test('a click again reaches an art layer under a shape, a double-click then steps into it, and one someone else is in is selected but not moved', async () => {
  const { project, workspace, top, apart, ctx } = await stacked(makeArt({ m: [1, 0, 0, 1, 12, 12], art: { cols: 4, rows: 4, cells: [[0, 'A', '#ff0000', null]] } }));
  const [art] = project.shapes.keys(); // under the three
  const order = [];
  for (let i = 0; i < 4; i++) {
    press(ctx, { x: 16, y: 16 });
    order.push(...workspace.vectorSelected);
    apart();
  }
  expect(order[0]).toBe(top);
  expect(order[3]).toBe(art);
  const m = project.shapes.get(art).m;
  project._locks = { someone: { key: art, name: 'Ana' } };
  press(ctx, { x: 16, y: 16 }, [{ x: 20, y: 16 }, { x: 24, y: 16 }]); // someone else is in it: refused
  expect(workspace.vectorSelected).toEqual([art]);
  expect(project.shapes.get(art).m).toEqual(m);
  project._locks = {};
  for (let i = 0; i < 4; i++) {
    apart();
    press(ctx, { x: 16, y: 16 });
  }
  expect(workspace.vectorSelected).toEqual([art]);
  press(ctx, { x: 16, y: 16 }); // at once: a double-click on the art layer picked
  expect(project._artInside?.key).toBe(art);
  expect(workspace.editorTab).toBe('output');
});

// Groups. The two squares at the top (a, b) and the one at the bottom (c): x 2..22, y 2..38 between them.
const esc = (ctx) => vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'Escape' }));

async function groups() {
  const app = await drawing();
  vselect.cancel(app.ctx); // no click from an earlier test
  return { ...app, apart: doubleClickClock() };
}

// inner: a and b; outer: inner and c.
async function nested() {
  const app = await groups();
  const { project, workspace, keys: [a, b, c] } = app;
  const inner = project.groupShapes([a, b]), outer = project.groupShapes([inner, c]);
  workspace.vectorSelected = [];
  project.clearHistory();
  return { ...app, a, b, c, inner, outer };
}

test('a click on a grouped shape selects its outermost group; a double-click steps in and a click then selects inside', async () => {
  const { project, workspace, ctx, apart, a, inner, outer } = await nested();
  press(ctx, { x: 6, y: 6 });
  expect(workspace.vectorSelected).toEqual([outer]);
  const version = project.history.version;
  press(ctx, { x: 6, y: 6 }); // at once: a double-click
  expect(workspace.vectorInside).toEqual([outer]);
  expect(workspace.vectorSelected).toEqual([]);
  expect(project.history.version).toBe(version); // stepping is no undo step
  press(ctx, { x: 6, y: 6 });
  expect(workspace.vectorSelected).toEqual([inner]);
  press(ctx, { x: 6, y: 6 });
  expect(workspace.vectorInside).toEqual([outer, inner]);
  apart();
  press(ctx, { x: 6, y: 6 });
  expect(workspace.vectorSelected).toEqual([a]);
  press(ctx, { x: 6, y: 6 }); // and a shape's double-click still edits its points
  expect(workspace.activeTool).toBe('vnode');
  expect(workspace.vectorPoints).toBe(a);
});

test('Esc deselects first, then steps out one level; a click on empty canvas outside the group steps out to the top', async () => {
  const { project, workspace, ctx, apart, a, b, c, inner, outer } = await nested();
  const stepTo = () => {
    expect(project.stepIntoGroup(inner)).toBe(true);
    expect(workspace.vectorInside).toEqual([outer, inner]);
  };
  stepTo();
  project.selectShapes([a]);
  expect(esc(ctx)).toBe(true);
  expect([workspace.vectorSelected, workspace.vectorInside]).toEqual([[], [outer, inner]]);
  expect(esc(ctx)).toBe(true);
  expect(workspace.vectorInside).toEqual([outer]);
  expect(esc(ctx)).toBe(true);
  expect(workspace.vectorInside).toEqual([]);
  expect(esc(ctx)).toBe(false);
  expect(project.stepOutOfGroup()).toBe(false);
  expect(project.stepIntoGroup(a)).toBe(false); // no group

  stepTo();
  press(ctx, { x: 6, y: 6 });
  press(ctx, { x: 12, y: 6 }); // between a and b, inside the group's box: still inside
  expect([workspace.vectorSelected, workspace.vectorInside]).toEqual([[], [outer, inner]]);
  apart();
  press(ctx, { x: 6, y: 6 });
  press(ctx, { x: 30, y: 20 }); // empty canvas, outside
  expect([workspace.vectorSelected, workspace.vectorInside]).toEqual([[], []]);
  project.undo();
  expect(workspace.vectorSelected).toEqual([a]);

  workspace.vectorSelected = [];
  stepTo();
  press(ctx, { x: 30, y: 20 }, [{ x: 4, y: 4 }]); // a box dragged from outside selects inside
  expect([workspace.vectorSelected, workspace.vectorInside]).toEqual([[a, b], [outer, inner]]);
  workspace.vectorSelected = [];
  apart();
  press(ctx, { x: 6, y: 34 }); // c, outside the group stepped into: out, and what's there at the top
  expect([workspace.vectorSelected, workspace.vectorInside]).toEqual([[outer], []]);
  expect(project.shapes.has(c)).toBe(true);
});

test('Shift-click adds and takes away at the level you\'re in', async () => {
  const { workspace, project, ctx, a, b, inner } = await nested();
  project.stepIntoGroup(inner);
  press(ctx, { x: 6, y: 6 });
  press(ctx, { x: 18, y: 6 }, [], { shiftKey: true });
  expect(workspace.vectorSelected).toEqual([a, b]);
  press(ctx, { x: 6, y: 34 }, [], { shiftKey: true }); // outside the level: nothing
  expect(workspace.vectorSelected).toEqual([a, b]);
  expect(workspace.vectorInside.at(-1)).toBe(inner);
});

test('dragging a group moves only its record', async () => {
  const { project, workspace, ctx, keys: [a, b] } = await groups();
  const g = project.groupShapes([a, b]), was = project.shapes.get(g).m;
  workspace.vectorSelected = [];
  const records = new Map(project.shapes);
  press(ctx, { x: 6, y: 6 }, [{ x: 9, y: 10 }]);
  expect(workspace.vectorSelected).toEqual([g]);
  expect(project.shapes.get(g).m).toEqual([was[0], was[1], was[2], was[3], was[4] + 3, was[5] + 4]);
  for (const key of [a, b]) expect(project.shapes.get(key)).toBe(records.get(key));
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(project.shapes.get(g).m.slice(4)).toEqual([4, 4]);
  for (const key of [a, b]) expect(project.shapes.get(key)).toBe(records.get(key));
  // Alt: a tenth, each its own undo step, and ten of them a whole pixel, exactly.
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true }));
  expect(project.shapes.get(g).m.slice(4)).toEqual([4, 4.1]);
  for (let i = 0; i < 10; i++) vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }));
  expect(project.shapes.get(g).m.slice(4)).toEqual([3, 4.1]);
  project.undo();
  expect(project.shapes.get(g).m.slice(4)).toEqual([3.1, 4.1]);
});

test('a shape inside a moved group drags and nudges by what the pointer does', async () => {
  const { project, workspace, ctx, keys: [a, b] } = await groups();
  const g = project.groupShapes([a, b]);
  project.updateShapes([[g, transformed(project.shapes.get(g), [2, 0, 0, 2, 0, 0])]]);
  workspace.vectorSelected = [];
  project.stepIntoGroup(g);
  const corner = () => worldPoints(placedShapes(project).get(a))[0];
  const was = corner();
  press(ctx, { x: 12, y: 12 }, [{ x: 16, y: 14 }]);
  expect(workspace.vectorSelected).toEqual([a]);
  expect(corner()).toMatchObject({ x: was.x + 4, y: was.y + 2 });
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(corner()).toMatchObject({ x: was.x + 5, y: was.y + 2 });
});

test('scaling and turning a group change its m about its box; a group with an art layer in it only moves', async () => {
  const { project, workspace, ctx, keys: [a, b, c] } = await groups();
  const g = project.groupShapes([a, b]);
  const unit = ctx.unit, box = () => selectionBox(placedShapes(project), [g], project.shapes, project.pixelAspect);
  expect(box().corners).toEqual([{ x: 2, y: 2 }, { x: 22, y: 2 }, { x: 22, y: 10 }, { x: 2, y: 10 }]);
  const records = new Map(project.shapes);
  press(ctx, boxHandles(box(), unit).handles[2], [{ x: 42, y: 18 }]);
  expect(project.shapes.get(g).m).toEqual([2, 0, 0, 2, -2, -2]);
  expect(box().corners[2]).toEqual({ x: 42, y: 18 });
  const { knob } = boxHandles(box(), unit), { center } = box();
  press(ctx, knob, [{ x: center.x + 10, y: center.y }]); // a quarter turn
  expect(project.shapes.get(g).m[1]).toBeCloseTo(2);
  expect(box().center.x).toBeCloseTo(center.x);
  for (const key of [a, b]) expect(project.shapes.get(key)).toBe(records.get(key));

  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 30, 20], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  const mixed = project.groupShapes([c, art]);
  workspace.vectorSelected = [mixed];
  const own = selectionBox(placedShapes(project), [mixed], project.shapes, project.pixelAspect);
  expect(boxHandles(own, unit)).toMatchObject({ handles: [], knob: null });
  press(ctx, { x: 6, y: 34 }, [{ x: 7.4, y: 34 }]); // whole cells
  expect(project.shapes.get(mixed).m).toEqual([1, 0, 0, 1, 1, 0]);
  vselect.keydown(ctx, new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(project.shapes.get(mixed).m).toEqual([1, 0, 0, 1, 1, 2]);
});

test('a marquee selects at the level you\'re in', async () => {
  const { project, workspace, ctx, keys: [a, b, c] } = await groups();
  const g = project.groupShapes([a, b]);
  workspace.vectorSelected = [];
  press(ctx, { x: 0, y: 0 }, [{ x: 39, y: 39 }]);
  expect(workspace.vectorSelected).toEqual([g, c]);
  workspace.vectorSelected = [];
  project.stepIntoGroup(g);
  press(ctx, { x: 0, y: 0 }, [{ x: 39, y: 39 }]);
  expect(workspace.vectorSelected).toEqual([a, b]);
});

test('click again in the same place cycles down at the level you\'re in', async () => {
  const { project, workspace, bottom, middle, top, apart, ctx } = await stacked();
  const sub = project.groupShapes([middle, top]), outer = project.groupShapes([bottom, sub]);
  workspace.vectorSelected = [];
  project.stepIntoGroup(outer);
  const picked = [];
  for (let i = 0; i < 3; i++) {
    press(ctx, { x: 16, y: 16 });
    picked.push(...workspace.vectorSelected);
    apart();
  }
  expect(picked).toEqual([sub, bottom, sub]);
});

test('a group gone drops out of the path stepped into', async () => {
  const { project, workspace, inner, outer, a, b } = await nested();
  project.stepIntoGroup(inner);
  project.deleteShapes([a, b]);
  expect(workspace.groupPath).toEqual([outer]);
  project.undo();
  project.deleteShapes([outer]);
  expect(workspace.groupPath).toEqual([]);
});

test('a shape drawn while inside a group goes into it, where it\'s drawn', async () => {
  const { project, workspace, ctx, keys: [a] } = await groups();
  const g = project.groupShapes([a]);
  project.updateShapes([[g, transformed(project.shapes.get(g), translation(20, 0))]]);
  project.stepIntoGroup(g);
  const where = (key) => worldPoints(placedShapes(project).get(key)).map(({ x, y }) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  const added = project.addShape({ ...rectShape(10, 20, 14, 24), fill: '#00ff00' });
  expect(project.shapes.get(added).in).toBe(g);
  expect(where(added)[0]).toEqual([10, 20]);

  let had = new Set(project.shapes.keys());
  const made = () => [...project.shapes.keys()].filter((key) => !had.has(key));
  workspace.setActiveTool('vshape');
  workspace.vectorShapeKind = 'rect';
  workspace.vectorSelected = [];
  vshape.begin(ctx, { x: 10, y: 26 });
  vshape.move(ctx, { x: 10, y: 26 }, { x: 12, y: 28 });
  vshape.move(ctx, { x: 12, y: 28 }, { x: 16, y: 30 }); // a second move, of the record there
  vshape.end(ctx);
  const [drawn] = made();
  expect(project.shapes.get(drawn).in).toBe(g);
  expect(where(drawn)).toContainEqual([10, 26]);
  expect(where(drawn)).toContainEqual([16, 30]);

  had = new Set(project.shapes.keys());
  workspace.setActiveTool('pen');
  workspace.vectorSelected = [];
  const click = (at, to = at) => {
    pen.begin(ctx, at);
    if (to !== at) pen.move(ctx, at, to);
    pen.end(ctx);
  };
  click({ x: 30, y: 30 });
  click({ x: 36, y: 30 }, { x: 38, y: 30 }); // a smooth point
  click({ x: 36, y: 36 });
  click({ x: 30, y: 30 }); // its first point, where it shows: closed
  const [penned] = made();
  expect(project.shapes.get(penned)).toMatchObject({ in: g, closed: true });
  expect(where(penned)).toEqual([[30, 30], [36, 30], [36, 36]]);

  const pasted = project.addShapes([makeShape({ ...rectShape(1, 1, 3, 3), fill: '#00ff00' })]);
  expect(project.shapes.get(pasted[0]).in).toBe(g);
  expect(project.shapes.get(pasted[0]).layer).toBeUndefined();
  expect(where(pasted[0])[0]).toEqual([1, 1]);
  expect(workspace.vectorSelected).toEqual(pasted);
});


// What's drawn goes where LAYERS says, so the layer picked and the group you're in never differ.
test('picking a layer that isn\'t the group\'s steps out of every group; its own keeps you in', async () => {
  const { project, workspace, inner, outer } = await nested();
  const other = project.addLayer('vector');
  for (const pick of [other, 'edit', 'base']) {
    workspace.pickLayer('vector');
    project.stepIntoGroup(inner);
    workspace.pickLayer('vector');
    expect(workspace.groupPath).toEqual([outer, inner]);
    workspace.pickLayer(pick);
    expect([pick, workspace.vectorInside]).toEqual([pick, []]);
  }
  workspace.pickLayer(other);
  const drawn = project.addShape(rectShape(1, 1, 3, 3, { fill: '#00ff00' }));
  expect(project.shapes.get(drawn)).toMatchObject({ layer: other });
  expect(project.shapes.get(drawn).in).toBeUndefined();
});

test('stepping in picks the group\'s layer, and VECTOR comes back from an art layer to it, inside', async () => {
  const { project, workspace, inner, outer } = await nested();
  const other = project.addLayer('vector'); // above the group's
  workspace.pickLayer(other);
  project.stepIntoGroup(inner);
  expect(workspace.pickedLayer).toBe('vector');

  const art = project.addShape(makeArt({ m: [1, 0, 0, 1, 20, 20], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ff0000', null]] } }));
  expect(project.enterArt(art)).toBe(true);
  workspace.editorTab = 'output';
  expect(workspace.groupPath).toEqual([outer, inner]); // the cells pick that comes with the art layer
  project.leaveArt();
  workspace.editorTab = 'vector';
  expect([workspace.pickedLayer, workspace.groupPath, workspace.vectorSelected]).toEqual(['vector', [outer, inner], [art]]);

  // From inside the art layer, another layer picked: out of the groups, with what holds the art selected at the top.
  for (const pick of [other, 'edit']) {
    workspace.pickLayer('vector');
    project.stepIntoGroup(inner);
    project.enterArt(art);
    workspace.editorTab = 'output';
    workspace.pickLayer(pick);
    expect([pick, project.artInside, workspace.vectorInside, workspace.vectorSelected]).toEqual([pick, null, [], [outer]]);
  }
});

// A layer deleted from the art tabs moves the pick by itself, not through pickLayer.
test('the pick landing on another vector layer by itself steps out too', async () => {
  const { project, workspace } = await nested();
  const below = project.addLayer('vector', 'base'), cells = project.addLayer('cells', below), above = project.addLayer('vector', cells);
  workspace.pickLayer(cells); // the art tabs' pick from here on
  workspace.pickLayer(above);
  const group = project.groupShapes([project.addShape(rectShape(1, 1, 3, 3, { fill: '#00ff00' }))]);
  project.stepIntoGroup(group);
  workspace.editorTab = 'output';
  expect([workspace.pickedLayer, workspace.groupPath]).toEqual([cells, [group]]); // a look at the art tabs keeps you in
  project.deleteLayer(cells);
  expect([workspace.pickedLayer, workspace.editorTab, workspace.vectorInside]).toEqual([below, 'vector', []]);
});

// Its outline shows from the drag's first move (the overlay outlines what's selected), so a shape in the background's
// color is seen as it's drawn.
test('a shape the Shape tool draws is selected from the drag\'s first move, and undo puts the selection before it back', async () => {
  const { project, workspace, keys: [a], ctx } = await drawing();
  workspace.vectorSelected = [a];
  workspace.setActiveTool('vshape');
  workspace.vectorShapeKind = 'rect';
  const had = new Set(project.shapes.keys());
  vshape.begin(ctx, { x: 26, y: 20 }, {});
  expect(workspace.vectorSelected).toEqual([a]); // a press alone draws nothing yet
  vshape.move(ctx, { x: 26, y: 20 }, { x: 30, y: 24 });
  const [drawn] = [...project.shapes.keys()].filter((key) => !had.has(key));
  expect(workspace.vectorSelected).toEqual([drawn]);
  vshape.move(ctx, { x: 30, y: 24 }, { x: 34, y: 28 });
  expect(workspace.vectorSelected).toEqual([drawn]);
  vshape.end(ctx);
  expect(workspace.vectorSelected).toEqual([drawn]);
  project.undo();
  expect(project.shapes.has(drawn)).toBe(false);
  expect(workspace.vectorSelected).toEqual([a]);
});
