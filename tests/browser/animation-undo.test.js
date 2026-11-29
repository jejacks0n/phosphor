// Undo across frames: scrubbing is how animations get drawn, so undo has to survive it. Each frame keeps its own
// ledger, and undo runs strictly newest first, so whatever changed what lies under a stroke undoes before it does.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import { cellIndex } from '@/lib/Cells.js';
import { rectShape, transformed, translation } from '@/document/shapes.js';
import { partKeys } from '@/document/keys.js';

const INK = { fg: '#ffee00', bg: '#0044aa' };

async function animated(frames = 1, { cols = 20, rows = 20 } = {}) {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols, rows });
  for (let i = 1; i < frames; i++) project.addFrame('blank');
  project.clearHistory();
  project.showFrame(0);
  return { project, workspace };
}
const charAt = (project, col, row) => project.cells[cellIndex(col, row, project.cols)].char;
const type = (project, col, row, char) => { project.typeAt(col, row, char, INK); project.commitEdit(); };
const paint = (project, x, y, color = '#ff3300') => { project.paintStroke([{ x, y, alpha: 1 }], color); project.commitEdit(); };
const paintAt = (project, x, y) => { const p = project.paintLayer.pixelAt(x, y); return p && [p.r, p.g, p.b]; };
const RED = [255, 51, 0], BLUE = [0, 0, 255];

test('undoing a frame 3 stroke from frame 7 jumps to frame 3 and restores it, cells and paint', async () => {
  const { project } = await animated(8);
  project.showFrame(3);
  const clean = cellsKey(project);
  project.beginEdit();
  project.writeEditCells([{ col: 1, row: 1, attrs: { char: 'A', ...INK } }]);
  project.paintEditPixels([{ x: 6, y: 6, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.showFrame(7);
  expect(charAt(project, 1, 1)).toBe('A');
  project.undo();
  expect(project.frame).toBe(3);
  expect(cellsKey(project)).toEqual(clean);
  expect(paintAt(project, 6, 6)).toBe(null);
  project.showFrame(7);
  expect(charAt(project, 1, 1)).not.toBe('A');
  expect(paintAt(project, 6, 6)).toBe(null);
});

test('undo from frame 7 undoes frame 7 strokes first, without jumping', async () => {
  const { project } = await animated(8);
  project.showFrame(3);
  type(project, 1, 1, 'A');
  project.showFrame(7);
  type(project, 2, 2, 'B');
  project.undo();
  expect(project.frame).toBe(7);
  expect(charAt(project, 2, 2)).not.toBe('B');
  expect(charAt(project, 1, 1)).toBe('A');
});

test('undo then redo across three frames ends exactly where it began', async () => {
  const { project } = await animated(3);
  type(project, 1, 1, 'A');
  paint(project, 6, 6);
  project.showFrame(1);
  type(project, 1, 1, 'B');
  paint(project, 6, 6, '#0000ff');
  project.showFrame(2);
  type(project, 2, 2, 'C');
  const shown = [0, 1, 2].map((i) => { project.showFrame(i); return cellsKey(project); });
  project.showFrame(2);

  for (let i = 0; i < 5; i++) project.undo();
  expect(project.frame).toBe(0);
  expect(project.canUndo).toBe(false);
  for (let i = 0; i < 5; i++) project.redo();
  expect(project.frame).toBe(2);
  expect([0, 1, 2].map((i) => { project.showFrame(i); return cellsKey(project); })).toEqual(shown);
});

test('a stroke on Wipe frame 7 undoes to empty, not to frame 3 at the same cell', async () => {
  const { project } = await animated(4);
  project.showFrame(3);
  type(project, 1, 1, 'A');
  paint(project, 6, 6);
  project.addFrame('wipe');
  const clean = cellsKey(project);
  type(project, 1, 1, 'W');
  paint(project, 6, 6, '#0000ff');
  project.undo();
  project.undo();
  expect(project.frame).toBe(4);
  expect(cellsKey(project)).toEqual(clean);
  expect(paintAt(project, 6, 6)).toBe(null);
});

test('undoing a delete brings the frame back with its own undo steps still working', async () => {
  const { project } = await animated(3);
  project.showFrame(1);
  type(project, 1, 1, 'A');
  paint(project, 6, 6);
  const drawn = cellsKey(project);
  project.deleteFrame();
  expect(project.frames).toHaveLength(2);
  project.undo();
  expect(project.frames).toHaveLength(3);
  expect(project.frame).toBe(1);
  expect(cellsKey(project)).toEqual(drawn);
  project.undo();
  expect(paintAt(project, 6, 6)).toBe(null);
  project.undo();
  expect(charAt(project, 1, 1)).not.toBe('A');
  project.redo();
  project.redo();
  expect(cellsKey(project)).toEqual(drawn);
});

test('steps on the frame after a deleted one still undo correctly', async () => {
  const { project } = await animated(3);
  project.showFrame(1);
  type(project, 1, 1, 'A');
  project.showFrame(2);
  type(project, 2, 2, 'B');
  project.showFrame(1);
  project.deleteFrame(); // the A goes with its frame
  expect(charAt(project, 1, 1)).not.toBe('A');
  expect(charAt(project, 2, 2)).toBe('B');
  type(project, 3, 3, 'C');
  project.undo(); // C
  expect(charAt(project, 3, 3)).not.toBe('C');
  expect(charAt(project, 1, 1)).not.toBe('A');
  expect(charAt(project, 2, 2)).toBe('B');
  project.undo(); // the delete
  expect(project.frames).toHaveLength(3);
  project.undo(); // B
  expect(project.frames[2]).toBe(project.currentFrame);
  expect(charAt(project, 2, 2)).not.toBe('B');
  expect(charAt(project, 1, 1)).toBe('A');
  project.undo(); // A
  expect(project.frame).toBe(1);
  expect(charAt(project, 1, 1)).not.toBe('A');
});

test('add and move undo and redo, and frames resolve the same afterward', async () => {
  const { project } = await animated(1);
  type(project, 1, 1, 'A');
  project.addFrame('blank');
  type(project, 2, 2, 'B');
  project.addFrame('wipe');
  type(project, 3, 3, 'C');
  const look = () => project.frames.map((_, i) => [...project.resolvedOf(i).keys()].sort());
  const before = look();
  project.moveFrame(2, 0);
  const moved = look();
  expect(moved).not.toEqual(before);
  project.undo();
  expect(look()).toEqual(before);
  project.redo();
  expect(look()).toEqual(moved);
  project.undo();
  project.undo(); // C
  project.undo(); // the Wipe
  expect(project.frames).toHaveLength(2);
  project.undo(); // B
  project.undo(); // the Blank
  expect(project.frames).toHaveLength(1);
  expect(project.frame).toBe(0);
  expect(charAt(project, 1, 1)).toBe('A');
  for (let i = 0; i < 4; i++) project.redo();
  expect(look()).toEqual(before);
});

test('a slider undo does not change frame', async () => {
  const { project } = await animated(3);
  project.showFrame(2);
  project.setSlider('brightness', 140);
  project.commitSliders();
  project.showFrame(1);
  project.undo();
  expect(project.brightness).toBe(100);
  expect(project.frame).toBe(1);
});

test('Clear edit layer undoes to the frame it was on, as it was', async () => {
  const { project } = await animated(2);
  project.showFrame(1);
  type(project, 1, 1, 'A');
  paint(project, 6, 6);
  const drawn = cellsKey(project);
  project.clearEditLayer();
  expect(project.editCells.size).toBe(0);
  project.showFrame(0);
  project.undo();
  expect(project.frame).toBe(1);
  expect(project.currentFrame.kind).toBe('blank');
  expect(cellsKey(project)).toEqual(drawn);
  project.undo(); // the strokes under the clear are back in reach
  expect(paintAt(project, 6, 6)).toBe(null);
  project.undo();
  expect(charAt(project, 1, 1)).not.toBe('A');
  project.redo();
  project.redo();
  project.redo();
  expect(project.frame).toBe(1);
  expect(project.editCells.size).toBe(0);
});

test('undo past the history limit stops cleanly, including a deleted frame whose steps dropped out', async () => {
  const { project } = await animated(2);
  project.showFrame(1);
  type(project, 1, 1, 'A');
  project.deleteFrame(); // its one step is now the oldest, and goes first
  const limit = project.history.limit;
  for (let i = 0; i < limit + 5; i++) type(project, i % 20, 5, String(i % 10));
  let undone = 0;
  while (project.canUndo && undone < limit * 2) { project.undo(); undone++; }
  expect(undone).toBe(limit);
  expect(project.canUndo).toBe(false);
  expect(() => project.undo()).not.toThrow();
  for (let i = 0; i < undone; i++) project.redo();
  expect(project.canRedo).toBe(false);
});

test('undo past the limit on frames that all still exist, jumping between them, stops cleanly', async () => {
  const { project } = await animated(3);
  const limit = project.history.limit;
  for (let i = 0; i < limit + 10; i++) {
    project.showFrame(i % 3);
    type(project, i % 20, i % 10, String(i % 10));
  }
  for (let i = 0; i < limit + 10; i++) project.undo();
  expect(project.canUndo).toBe(false);
  // What had dropped out became part of what's beneath: it stays, and nothing throws.
  project.showFrame(0);
  expect(charAt(project, 0, 0)).toBe('0');
});

// The ledger reads a whole tile the first time a stroke touches it. On a frame that's a problem a still doesn't
// have: a pixel in that tile it hasn't drawn on can change under it, by way of an earlier frame.
test('a stroke undoes to what an earlier frame put there since, even in a tile the frame has already drawn in', async () => {
  const { project } = await animated(2);
  project.showFrame(1);
  paint(project, 2, 2, '#00ff00'); // the frame's first stroke in this tile
  project.showFrame(0);
  paint(project, 3, 2); // carries into frame 1, at a pixel it hasn't drawn on
  project.showFrame(1);
  expect(paintAt(project, 3, 2)).toEqual(RED);
  paint(project, 3, 2, '#0000ff');
  expect(paintAt(project, 3, 2)).toEqual(BLUE);
  project.undo();
  expect(project.frame).toBe(1);
  expect(paintAt(project, 3, 2)).toEqual(RED);
});

test('and when that earlier change has itself been undone, the stroke undoes to what shows then', async () => {
  const { project } = await animated(2);
  project.showFrame(1);
  paint(project, 2, 2, '#00ff00');
  project.showFrame(0);
  paint(project, 3, 2);
  project.showFrame(1);
  expect(paintAt(project, 3, 2)).toEqual(RED); // the frame has seen it, and its ledger with it
  project.showFrame(0);
  project.undo(); // the earlier frame's stroke goes
  project.showFrame(1);
  expect(paintAt(project, 3, 2)).toBe(null);
  paint(project, 3, 2, '#0000ff');
  project.undo();
  expect(paintAt(project, 3, 2)).toBe(null);
});

test('after undoing on a frame, a later fix still carries through it', async () => {
  const { project } = await animated(3);
  paint(project, 2, 2);
  project.showFrame(1);
  paint(project, 2, 2, '#0000ff'); // frame 1 owns the cell
  project.undo();                  // and lets go of it
  project.showFrame(0);
  expect(project.frames[1].changes.size).toBe(0);
  paint(project, 2, 2, '#00ff00');
  project.showFrame(2);
  expect(paintAt(project, 2, 2)).toEqual([0, 255, 0]);
});

test('a frame scrubbed through keeps its look after undo and redo of strokes on either side', async () => {
  const { project } = await animated(3);
  type(project, 1, 1, 'A');
  project.showFrame(2);
  type(project, 2, 2, 'C');
  project.showFrame(1);
  const look = cellsKey(project);
  project.undo(); // C, on frame 2
  project.redo();
  await settle(project);
  project.showFrame(1);
  expect(cellsKey(project)).toEqual(look);
});

test('a deleted frame gives up what’s cached of it, and undoing the delete works it out again', async () => {
  const { project } = await animated();
  project.addFrame('wipe');
  project.paintStroke([{ x: 2, y: 2, alpha: 1 }], '#ff0000');
  project.commitEdit();
  const deleted = project.currentFrame;
  project.showFrame(0);
  project.resolvedOf(1);
  await project.builtFrame(1);
  expect(deleted.resolved && deleted.built).toBeTruthy();
  project.showFrame(1);
  project.deleteFrame();
  expect([deleted.resolved, deleted.built]).toEqual([null, null]);

  project.undo();
  expect(project.resolvedOf(1).has('2,1')).toBe(true);
  await project.builtFrame(1);
  project.redo(); // and again, on the way back out
  expect([deleted.resolved, deleted.built]).toEqual([null, null]);
});

test('each frame keeps each layer\'s changes', async () => {
  const { project, workspace } = await animated(2);
  const id = project.addLayer('cells', 'edit');
  type(project, 1, 1, 'a');
  workspace.pickLayer(id);
  type(project, 2, 2, 'x');
  project.showFrame(1);
  type(project, 2, 2, 'y');
  type(project, 3, 3, 'z');
  paint(project, 6, 6);
  workspace.pickLayer('edit');
  type(project, 1, 1, 'b');
  const chars = (cells) => Object.fromEntries([...cells].map(([key, { char }]) => [key, char]));
  const frame0 = () => {
    expect(chars(project.cellsOf(id))).toEqual({ '2,2': 'x' });
    expect(chars(project.cellsOf('edit'))).toEqual({ '1,1': 'a' });
    expect(project.paintOf(id).pixelAt(6, 6)).toBe(null);
  };
  const frame1 = () => {
    expect(chars(project.cellsOf(id))).toEqual({ '2,2': 'y', '3,3': 'z' });
    expect(chars(project.cellsOf('edit'))).toEqual({ '1,1': 'b' });
    expect(project.paintOf(id).pixelAt(6, 6)).not.toBe(null);
  };
  project.showFrame(0);
  frame0();
  project.showFrame(1);
  frame1();
  workspace.pickLayer(id);
  project.showFrame(0);
  frame0();
  project.showFrame(1);
  frame1();
  expect([...project.frames[1].changes.keys()].sort()).toEqual([`${id}:2,2`, `${id}:3,3`, `${id}:6,3`, '1,1'].sort()); // the paint at (6, 6) is cell 6,3
});

// A layer deleted or cleared on a movie: every frame at once, as one undo step.
const charsOf = (cells) => Object.fromEntries([...cells].map(([key, { char }]) => [key, char]));
// A vector layer with a shape tweened from frame 0 to frame 2 (moved down 8 there, eased linear): the shape's key.
function tweened(project, workspace, vector) {
  workspace.pickLayer(vector);
  const key = project.addShape(rectShape(2, 20, 6, 24, { fill: '#00ff00' }));
  project.showFrame(2);
  project.updateShapes([[key, transformed(project.shapes.get(key), translation(0, 8))]]);
  project.showFrame(0);
  project.setKeyEasing(key, [{ part: 'transform', at: 0 }], 'linear');
  return key;
}

test('undo across a deleted layer in an animation', async () => {
  const { project, workspace } = await animated(3);
  const vector = project.addLayer('vector', 'edit'), key = tweened(project, workspace, vector);
  const tween = () => JSON.stringify(project.frames.map((frame) => [frame.changes.get(key)?.cell ?? null, [...(frame.tweens?.get(key) ?? [])]]));
  const was = tween();
  expect(was).toContain('linear');
  const id = project.addLayer('cells', vector);
  workspace.pickLayer(id);
  for (const [at, char] of [[0, 'a'], [1, 'b'], [2, 'c']]) {
    project.showFrame(at);
    type(project, 1 + at, 1, char);
  }
  project.noteFrame();
  const onLayer = (frame) => [...frame.changes.keys()].filter((at) => at.startsWith(`${id}:`));
  const keysBefore = project.frames.map(onLayer), cellsBefore = [0, 1, 2].map((at) => { project.showFrame(at); return charsOf(project.cellsOf(id)); });
  expect(keysBefore.every((list) => list.length)).toBe(true);
  expect(project.deleteLayer(id)).toBe(true);
  expect(project.frames.every((frame) => !onLayer(frame).length)).toBe(true); // none left on any frame
  expect(project.layerById(id)).toBeUndefined();
  workspace.pickLayer('edit');
  type(project, 5, 5, 'e');
  project.undo();
  project.undo();
  expect(project.layerById(id)).toBeTruthy();
  expect(project.frames.map(onLayer)).toEqual(keysBefore);
  expect([0, 1, 2].map((at) => { project.showFrame(at); return charsOf(project.cellsOf(id)); })).toEqual(cellsBefore);
  expect(tween()).toBe(was);
  expect(project.cellsOf('edit').size).toBe(0);
  project.showFrame(2);
  project.undo(); // the layer's last stroke, on the frame showing
  expect(project.frame).toBe(2);
  expect(charsOf(project.cellsOf(id))).toEqual({ '1,1': 'a', '2,1': 'b' });
});

test('deleting a vector layer drops its shapes\' keys from every frame', async () => {
  const { project, workspace } = await animated(3);
  const vector = project.addLayer('vector', 'edit'), key = tweened(project, workspace, vector);
  const other = project.addLayer('vector', vector);
  workspace.pickLayer(other);
  const stays = project.addShape(rectShape(10, 2, 14, 6, { fill: '#0000ff' }));
  project.commitEdit();
  project.noteFrame();
  const shapes = new Set([key]);
  const held = (frame) => [...frame.changes.keys(), ...(frame.tweens?.keys() ?? []), ...(frame.parts?.keys() ?? []), ...(frame.motions?.keys() ?? [])];
  const before = JSON.stringify(project.frames.map((frame) => held(frame)));
  expect(project.deleteLayer(vector)).toBe(true);
  expect(project.frames.every((f) => ![...f.changes.keys()].some((k) => shapes.has(k)))).toBe(true);
  expect(project.frames.every((f) => !held(f).some((k) => shapes.has(k)))).toBe(true);
  expect([...project.shapes.keys()]).toEqual([stays]);
  project.showFrame(2);
  expect(project.shapes.has(key)).toBe(false);
  project.undo();
  expect(JSON.stringify(project.frames.map((frame) => held(frame)))).toBe(before);
  project.showFrame(1);
  expect(project.shapes.get(key).m[5]).toBe(4); // half way down its tween again
});

test('duplicating a layer in an animation copies its keys on every frame, a shape\'s tween under its copy\'s key', async () => {
  const { project, workspace } = await animated(3);
  const vector = project.addLayer('vector', 'edit'), key = tweened(project, workspace, vector);
  const id = project.addLayer('cells', vector);
  workspace.pickLayer(id);
  for (const [at, char] of [[0, 'a'], [2, 'c']]) {
    project.showFrame(at);
    type(project, 1 + at, 1, char);
  }
  const cells = project.duplicateLayer(id);
  const bare = (frame, on) => [...frame.changes.keys()].filter((at) => at.startsWith(`${on}:`)).map((at) => at.slice(on.length + 1));
  expect(project.frames.map((frame) => bare(frame, cells))).toEqual(project.frames.map((frame) => bare(frame, id)));
  project.showFrame(1);
  expect(charsOf(project.cellsOf(cells))).toEqual({ '1,1': 'a' });
  const shapes = project.duplicateLayer(vector);
  const [copy] = [...project.shapes].find(([, shape]) => shape.layer === shapes);
  expect(copy).not.toBe(key);
  expect(project.shapes.get(copy).m[5]).toBe(4); // half way down the copied tween
  expect(project.frames[0].tweens.get(copy)).toEqual(project.frames[0].tweens.get(key));
  project.undo();
  project.undo();
  expect(project.frames.every((frame) => !bare(frame, cells).length && !frame.changes.has(copy))).toBe(true);
});

test('a frame holds no keys of a layer the stack doesn\'t have', async () => {
  const { project } = await animated(2);
  project.showFrame(1);
  type(project, 1, 1, 'a');
  project.layers = project.layers.filter((l) => l.id !== 'edit'); // the layer in use gone, its fields kept
  project.noteFrame();
  expect([...project.frames[1].changes.keys()]).toEqual([]);
});

test('Clear edit layer on a movie clears only the picked layer, on the frame showing', async () => {
  const { project, workspace } = await animated(2);
  const id = project.addLayer('cells', 'edit');
  type(project, 1, 1, 'a');
  workspace.pickLayer(id);
  type(project, 2, 2, 'x');
  const key = project.addShape(rectShape(10, 2, 14, 6, { fill: '#0000ff' }));
  project.commitEdit();
  workspace.pickLayer(id);
  project.showFrame(1);
  type(project, 3, 3, 'y');
  workspace.pickLayer('edit');
  type(project, 4, 4, 'b');
  workspace.pickLayer(id);
  project.clearEditLayer();
  expect(charsOf(project.cellsOf(id))).toEqual({}); // what it inherited there too
  expect(charsOf(project.cellsOf('edit'))).toEqual({ '1,1': 'a', '4,4': 'b' });
  expect(project.shapes.has(key)).toBe(true);
  expect(project.currentFrame.kind).toBe('blank');
  project.showFrame(0);
  expect(charsOf(project.cellsOf(id))).toEqual({ '2,2': 'x' });
  project.undo();
  expect(project.frame).toBe(1);
  expect(charsOf(project.cellsOf(id))).toEqual({ '2,2': 'x', '3,3': 'y' });
});

test('undoing a layer added in a movie leaves no keys of it on any frame, and the file opens with its frames', async () => {
  const { project, workspace } = await animated();
  const { readProject, writeProject } = await import('@/document/projectIO.js');
  project.addLayer('cells', 'edit'); // L1 stays: the file is the stack form
  project.addFrame('blank');
  project.addFrame('blank');
  project.showFrame(0);
  const added = project.addLayer('cells', 'L1');
  workspace.pickLayer(added);
  project.showFrame(1);
  type(project, 1, 1, 'A');
  project.showFrame(2);
  type(project, 2, 2, 'B');
  project.showFrame(0);
  project.undo(); // B, on frame 2
  project.undo(); // A, on frame 1
  project.undo(); // the layer
  expect(project.layerById(added)).toBeUndefined();
  const file = await readProject(await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() }));
  expect(file.framesLost).toBe(false);
  expect(file.animation.frames.length).toBe(3);
});

// A grid change that resamples the layers holds them as they were, and they're shared by the frames, holding the one
// that shows: its undo goes back to the frame it was made on first, so every frame comes back as it was.
test('a resize that resamples, undone from another frame, puts every frame back', async () => {
  const { project } = await animated(2);
  paint(project, 3, 3);
  project.showFrame(1);
  paint(project, 6, 6, '#0000ff');
  type(project, 2, 1, 'B');
  await settle(project);
  const frames = async () => {
    const shown = [];
    for (const i of [0, 1]) {
      project.showFrame(i);
      await settle(project);
      shown.push([project.rows, cellsKey(project).slice(0, 200).join('|'), paintAt(project, 3, 3), paintAt(project, 6, 6)]);
    }
    return shown;
  };
  const before = await frames(), scale = project.paintLayer.scale;
  project.rows = 2000; // a layer 2,000 rows long can't keep the scale under MAX_LAYER_DIM
  await settle(project);
  expect(project.paintLayer.scale).toBeLessThan(scale);
  const after = await frames(); // and on frame 1 again
  project.showFrame(0);
  project.undo();
  await settle(project);
  expect(project.frame).toBe(1);
  expect(project.paintLayer.scale).toBe(scale);
  expect(await frames()).toEqual(before);
  project.redo();
  await settle(project);
  expect(await frames()).toEqual(after);
});

// What each frame shows of cells and shapes, as a movie plays it, or of a movie down to one frame, what's live.
function showing(project) {
  const sorted = (entries) => JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b)));
  if (!project.hasFrames) return [sorted(project.shapes), sorted(project.editCells)];
  project.noteFrame();
  return project.frames.map((_, at) => sorted([...project.resolvedOf(at)].filter(([, state]) => state.cell)));
}
const shapeCounts = (project) => showing(project).map((frame) => JSON.parse(frame).filter(([key]) => key.startsWith('v:')).length);
const charsAt = (project, col, row) => {
  project.noteFrame();
  return project.frames.map((_, at) => project.resolvedOf(at).get(`${col},${row}`)?.cell?.char ?? '.').join('');
};
const square = (x) => rectShape(x, 2, x + 6, 8, { fill: '#ff0000' });

// The erase on frame 4 has nothing left to erase once frame 1's goes too, and it's still a step that isn't undone.
test('a shape deleted on a later frame stays deleted there when a later delete on an earlier one is undone', async () => {
  const { project } = await animated(4);
  const shape = project.addShape(square(2));
  project.showFrame(3);
  project.deleteShapes([shape]);
  project.showFrame(0);
  project.deleteShapes([shape]);
  project.showFrame(3);
  project.addShape(square(12)); // a note of frame 4, with nothing for its delete to erase
  project.undo();
  project.undo();
  expect(shapeCounts(project)).toEqual([1, 1, 1, 0]);
});

test('a cell erased on a later frame stays erased there when a later erase on an earlier one is undone', async () => {
  const { project } = await animated(4);
  const erase = () => { project.clearEditCells([{ col: 2, row: 1 }]); project.commitEdit(); };
  type(project, 2, 1, 'X');
  project.showFrame(3);
  erase();
  project.showFrame(0);
  erase();
  project.showFrame(3);
  type(project, 5, 1, 'Y');
  project.undo();
  project.undo();
  expect(charsAt(project, 2, 1)).toBe('XXX.');
});

test('a frame keeps the cell it typed, though an earlier frame came to match it, through an undo on it', async () => {
  const { project } = await animated(3);
  project.showFrame(1);
  type(project, 2, 1, 'X');
  project.showFrame(0);
  type(project, 2, 1, 'X');
  project.showFrame(1);
  project.clearEditCells([{ col: 2, row: 1 }]);
  project.commitEdit();
  project.undo();
  project.undo(); // the first frame's typing: the second's, done before it, isn't undone
  expect(charsAt(project, 2, 1)).toBe('.XX');
});

// What a key action or Group did to a frame its ledger never heard of, down to one frame too.
async function downToOne(change) {
  const { project } = await animated(2);
  const shape = project.addShape(square(2));
  const made = change(project, shape);
  project.showFrame(1);
  project.deleteFrame();
  return { project, shape, made };
}

test('a movie down to one frame undoes a move to where a key moved there had put the shape', async () => {
  const { project, shape } = await downToOne((project, shape) => {
    project.showFrame(1);
    project.updateShapes([[shape, transformed(project.shapes.get(shape), translation(4, 0))]]);
    project.moveKeys(shape, [{ part: 'transform', at: 1 }], -1);
  });
  const x = () => project.shapes.get(shape).m[4];
  expect(x()).toBe(4);
  project.updateShapes([[shape, transformed(project.shapes.get(shape), translation(0, 2))]]);
  project.undo();
  expect(x()).toBe(4);
});

test('a movie down to one frame undoes a delete with the shape still in its group', async () => {
  const { project, shape, made: group } = await downToOne((project, shape) => project.groupShapes([shape]));
  project.deleteShapes([shape]);
  project.undo();
  expect(project.shapes.get(shape).in).toBe(group);
  expect(project.shapes.has(group)).toBe(true);
});

// Whole histories, undone to the start and redone to the end: every frame shows at each step what it did when that step
// was made. The seeds are ones that once didn't.
const SEEDS = [156, 253, 301, 541, 567, 1011, 1043];
test.each(SEEDS)('a whole history of frames, cells and shapes undoes and redoes as it went (seed %i)', async (seed) => {
  let state = seed * 7919;
  const below = (n) => { state = (state * 48271) % 2147483647; return state % n; };
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  project.setAnimate(true);
  for (let i = 0; i < 3; i++) project.addFrame(below(4) ? 'blank' : ['wipe', 'duplicate'][below(2)]);
  project.showFrame(0);
  const first = project.addShape(rectShape(2, 2, 8, 8));
  project.addShape(rectShape(12, 2, 18, 8));
  if (seed % 2) project.groupShapes([first]);
  const states = [showing(project)];
  for (let step = 0; step < 14; step++) {
    project.showFrame(below(project.frames.length));
    const keys = [...project.shapes.keys()], key = keys.length ? keys[below(keys.length)] : null;
    const op = ['add', 'delf', 'movef', 'del', 'move', 'keys', 'drag', 'del', 'type', 'erase', 'shape', 'ungroup'][below(12)];
    const version = project.history.version, col = below(3);
    if (op === 'add') project.addFrame(['blank', 'blank', 'wipe', 'duplicate'][below(4)]);
    else if (op === 'delf') project.deleteFrame();
    else if (op === 'movef') project.moveFrame(project.frame, below(project.frames.length));
    else if (op === 'type') { project.writeEditCells([{ col, row: 1, attrs: { char: 'XY'[below(2)], ...INK } }]); project.commitEdit(); }
    else if (op === 'erase') { project.clearEditCells([{ col, row: 1 }]); project.commitEdit(); }
    else if (op === 'shape') project.addShape(rectShape(2, 12, 8, 18));
    else if (!key) continue;
    else if (op === 'del') project.deleteShapes([key]);
    else if (op === 'move') project.updateShapes([[key, transformed(project.shapes.get(key), translation(below(9) - 4, 0))]]);
    else if (op === 'ungroup') project.ungroupShapes(keys);
    else {
      const row = partKeys(project.frames, key, project.frame)?.rows.get('transform');
      if (!row) continue;
      const refs = [{ part: 'transform', at: row[below(row.length)].at }], by = below(5) - 2;
      if (op === 'keys') project.moveKeys(key, refs, by);
      else {
        const drag = {};
        project.moveKeys(key, refs, below(5) - 2, drag);
        project.moveKeys(key, refs, by, drag);
        project.endKeyDrag(drag);
      }
    }
    if (project.history.version !== version) states.push(showing(project));
  }
  for (let i = states.length - 2; i >= 0; i--) {
    project.undo();
    expect(showing(project), `undone to step ${i}`).toEqual(states[i]);
  }
  for (let i = 1; i < states.length; i++) {
    project.redo();
    expect(showing(project), `redone to step ${i}`).toEqual(states[i]);
  }
});
