// Stepping into an art layer: the usual drawing tools draw into the layer instead of the frame's drawing, which is
// kept aside, and each edit is one undo step that changes the layer on every frame it's on.
import { test, expect } from 'vitest';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import eraser from '@/tools/eraser';
import bucket from '@/tools/bucket';
import gradient from '@/tools/gradient';
import { makeArt } from '@/document/artLayers.js';
import { withShape, isShapeKey } from '@/document/shapes.js';
import { readProject, writeProject } from '@/document/projectIO.js';
import { usePlayback } from '@/composables/usePlayback.js';
import { toastMessage } from '@/composables/useToast';
import vselect from '@/tools/vselect';
import { cutShapes } from '@/composables/vectorClipboard.js';
import { createApp } from 'vue';
import EditToolbar from '@/components/EditToolbar.vue';
import { i18n } from '@/i18n';

const RED = '#ff0000', GREEN = '#00ff00';
const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const at = (project, col, row) => project.cells[row * project.cols + col];

async function blank() {
  const app = await createTestApp();
  await app.project.setBlankCanvas({ withLayer: true, cols: 20, rows: 20 });
  await settle(app.project);
  return app;
}

// A drawing (an X at (1, 1), paint at (0, 8)) and an art layer of one A at (4, 2), off the drawing.
async function withArt() {
  const app = await blank(), { project } = app;
  project.typeAt(1, 1, 'X', { fg: GREEN });
  project.commitEdit();
  project.paintEditPixels([{ x: 0, y: 16, ...rgb(GREEN), alpha: 1 }]);
  project.commitEdit();
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 4, 4], art: { cols: 1, rows: 1, cells: [[0, 'A', null, RED]] } }));
  return { ...app, key };
}

// What a .pho draws when it's printed in a terminal: its phCa chunk's bytes, as text (docs/pho.md, In a terminal).
const printedArt = async (blob) => {
  const file = new Uint8Array(await blob.arrayBuffer()), latin1 = (b) => String.fromCharCode(...b);
  const at = file.findIndex((_, i) => latin1(file.subarray(i + 4, i + 8)) === 'phCa');
  return at < 0 ? '' : latin1(file.subarray(at + 8, at + 8 + new DataView(file.buffer).getUint32(at)));
};
const exported = async (project) => {
  let text;
  await project.exportFile('utf8ans', { sauce: false, deliver: async (blob) => { text = String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())); } });
  return text;
};

test('saved inside an art layer, the .pho prints in a terminal as the export from there writes the drawing, and the layer stays stepped into', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  project.typeAt(0, 0, 'Z', { fg: GREEN });
  project.commitEdit();
  const art = await printedArt(await project.projectFile());
  expect(project.artInside).toBe(key);
  const text = await exported(project); // which steps out first
  expect(text).toContain('X');
  expect(text).toContain('Z');
  expect(art).toContain(text);
});

// The frames' drawings, without their shapes.
const drawings = (project) => project.frames.map((frame) => JSON.stringify([...frame.changes].filter(([key]) => !isShapeKey(key))));

test('typing inside an art layer changes the layer, not the drawing, on every frame; one undo step each', async () => {
  const { project } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  project.typeAt(1, 1, 'X', { fg: GREEN });
  project.commitEdit();
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 0, 0], art: { cols: 2, rows: 1, cells: [[0, 'A', RED, null]] } }));
  for (let i = 0; i < 6; i++) project.addFrame('blank');
  project.updateShapes([[key, withShape(project.shapes.get(key), { m: [1, 0, 0, 1, 8, 16] })]]); // keyed on 0 and 6
  project.showFrame(0);
  project.setKeyEasing(key, [{ part: 'transform', at: 0 }], 'linear');
  project.showFrame(3); // the layer's at (4, 4) here
  project.typeAt(2, 1, 'Q', { fg: GREEN }); // the frame's own drawing
  project.commitEdit();
  const places = project.frames.map((_, i) => project.resolvedOf(i).get(key).cell.m.slice(4));
  expect(places[3]).toEqual([4, 8]);
  const before = drawings(project), shown = at(project, 2, 1).char;

  expect(project.enterArt(key)).toBe(true);
  expect(project.artInside).toBe(key);
  expect(at(project, 4, 4).char).toBe('A');
  const version = project.history.version;
  project.typeAt(5, 4, 'Z', { fg: RED });
  project.noteFrame(); // as a ghost or a palette pick would, mid-stroke
  expect(drawings(project)).toEqual(before);
  project.commitEdit();
  expect(project.history.version).toBe(version + 1); // setArtContent's one step
  const art = { cols: 2, rows: 1, cells: [[0, 'A', RED, null], [1, 'Z', null, RED]] };
  expect(project.shapes.get(key).art).toEqual(art);
  expect(project.frames.map((_, i) => project.resolvedOf(i).get(key).cell.art)).toEqual(project.frames.map(() => art));
  expect(project.frames.map((_, i) => project.resolvedOf(i).get(key).cell.m.slice(4))).toEqual(places);
  expect(at(project, 5, 4).char).toBe('Z');
  expect(drawings(project)).toEqual(before); // nothing noted from the edit
  project.typeAt(4, 4, 'Y', { fg: RED }); // and the next edit, with a step taken since
  project.commitEdit();
  expect(project.history.version).toBe(version + 2);
  expect(project.shapes.get(key).art.cells[0]).toEqual([0, 'Y', RED, RED]);
  project.undo();
  expect(project.shapes.get(key).art).toEqual(art);
  expect(at(project, 4, 4).char).toBe('A');
  expect(drawings(project)).toEqual(before);

  project.leaveArt();
  expect(project.artInside).toBe(null);
  project.noteFrame();
  expect(drawings(project)).toEqual(before);
  expect(at(project, 2, 1).char).toBe(shown);
  expect(at(project, 5, 4).char).toBe('Z');
  for (const i of [0, 6, 3]) project.showFrame(i);
  expect(drawings(project)).toEqual(before);
});

test('drawing past the edge grows the layer, erasing an edge cell shrinks it, and the cells stay put', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  project.typeAt(3, 1, 'B', { fg: RED }); // up and to the left
  project.commitEdit();
  project.paintEditPixels([{ x: 6, y: 5, ...rgb(GREEN), alpha: 1 }]); // a bottom half, to the right
  project.commitEdit();
  const grown = project.shapes.get(key);
  expect(grown.m).toEqual([1, 0, 0, 1, 3, 2]);
  expect(grown.art).toEqual({ cols: 4, rows: 2, cells: [[0, 'B', null, RED], [5, 'A', null, RED], [7, '▄', null, GREEN]] });
  expect([at(project, 3, 1).char, at(project, 4, 2).char]).toEqual(['B', 'A']);

  project.clearEditCells([{ col: 3, row: 1 }]);
  project.commitEdit();
  project.eraseEditPixels([{ x: 6, y: 5 }]);
  project.commitEdit();
  const shrunk = project.shapes.get(key);
  expect(shrunk.m).toEqual([1, 0, 0, 1, 4, 4]);
  expect(shrunk.art).toEqual({ cols: 1, rows: 1, cells: [[0, 'A', null, RED]] });
  expect(at(project, 4, 2).char).toBe('A');
  project.leaveArt();
  expect(at(project, 4, 2).char).toBe('A');
  expect(at(project, 3, 1).char).not.toBe('B');
});

test('erasing all of it leaves an empty layer where it was, gone from view as it goes', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  project.clearEditCells([{ col: 4, row: 2 }]);
  expect(at(project, 4, 2).char).not.toBe('A'); // mid-edit: the shape layer doesn't draw the layer you're in
  project.leaveArt();
  expect(project.shapes.get(key).m).toEqual([1, 0, 0, 1, 4, 4]);
  expect(project.shapes.get(key).art).toEqual({ cols: 1, rows: 1, cells: [] });
  expect(at(project, 4, 2).char).not.toBe('A');
});

// What a cell shows, by its place: its character and colors.
const looks = (project, c0, r0, c1, r1) => {
  const out = [];
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
    const cell = at(project, col, row);
    out.push(`${col},${row} ${cell.char} ${cell.fg.hex} ${cell.bg.hex}`);
  }
  return out;
};

test('inside, the layer shows as it did outside, and paint drawn in it keeps the character it showed', async () => {
  const { project } = await blank(); // the converter's characters chosen at random (charChoice), from ░▒▓■▄
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 2, 2], art: { cols: 3, rows: 1, cells: [[0, '▄', RED, GREEN], [1, '▄', null, GREEN], [2, 'A', RED, GREEN]] } }));
  await settle(project);
  const outside = looks(project, 2, 1, 4, 1);
  expect(project.enterArt(key)).toBe(true);
  await settle(project);
  expect(looks(project, 2, 1, 4, 1)).toEqual(outside);

  const pixels = [];
  for (let x = 2; x < 12; x++) for (let y = 4; y < 8; y++) pixels.push({ x, y, ...rgb(x % 2 ? '#00ff00' : '#0000ff'), alpha: 1 });
  project.paintEditPixels(pixels);
  await settle(project);
  const painted = looks(project, 2, 2, 11, 3);
  expect(painted.some((look) => !/ ▄ /.test(look))).toBe(true); // some painted cell shows a character other than ▄
  project.commitEdit();
  await settle(project);
  expect(looks(project, 2, 2, 11, 3)).toEqual(painted);
  project.leaveArt();
  await settle(project);
  expect(looks(project, 2, 1, 11, 3).slice(0, 3)).toEqual(outside);
  expect(looks(project, 2, 2, 11, 3)).toEqual(painted);
});

test('undo inside stops at the step-in', async () => {
  const { project, key } = await withArt();
  expect(project.canUndo).toBe(true);
  project.enterArt(key);
  expect(project.canUndo).toBe(false);
  project.typeAt(5, 2, 'Z', { fg: RED });
  project.commitEdit();
  expect(project.canUndo).toBe(true);
  project.undo();
  expect(project.shapes.get(key).art.cells).toEqual([[0, 'A', null, RED]]);
  expect(project.editCells.has('5,2')).toBe(false);
  expect(at(project, 5, 2).char).not.toBe('Z');
  expect(project.canUndo).toBe(false);
  project.undo(); // nothing: the drawing's steps are out of reach
  expect(project.artInside).toBe(key);
  expect(project.canRedo).toBe(true);
  project.redo();
  expect(project.editCells.get('5,2')?.char).toBe('Z');
  expect(at(project, 5, 2).char).toBe('Z');
  project.undo();
  project.leaveArt();
  expect(project.canUndo).toBe(true);
});

test('leaving keeps the drawing as it was and shows the layer drawn again', async () => {
  const { project, key } = await withArt();
  const cells = cellsKey(project), editCells = project.editCells, paintLayer = project.paintLayer;
  project.enterArt(key);
  expect(project.editCells).not.toBe(editCells);
  expect(at(project, 1, 1).char).not.toBe('X'); // the drawing's kept aside
  expect(project.shownCells[1 * 20 + 1].char).toBe('X'); // and shown as it was, dimmed
  project.leaveArt();
  expect(project.editCells).toBe(editCells);
  expect(project.paintLayer).toBe(paintLayer);
  expect(cellsKey(project)).toEqual(cells);
});

test('the rest dims while inside: what the drawing showed outside the layer, and the layer as it is', async () => {
  const { project, key } = await withArt();
  const x = at(project, 1, 1);
  project.enterArt(key);
  const shown = project.shownCells;
  expect(shown[20 + 1].char).toBe('X');
  expect(shown[20 + 1].fg.hex).not.toBe(x.fg.hex); // dimmed
  expect(shown[2 * 20 + 4]).toBe(project.cells[2 * 20 + 4]); // the layer's own cell, as it is
  project.typeAt(9, 6, 'N', { fg: RED }); // a typing run, past the layer's box: it shows as typed
  expect(project.shownCells[6 * 20 + 9].char).toBe('N');
  project.leaveArt();
  expect(project.shownCells).toBe(project.cells);
});

test('the dimmed drawing is worked out once on stepping in: an edit inside reads nothing under it again, and keeps its cells', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  const before = project.shownCells, renderer = project.renderer, under = renderer.underCell;
  let reads = 0;
  renderer.underCell = (...args) => {
    reads++;
    return under.apply(renderer, args);
  };
  try {
    project.typeAt(4, 2, 'B', { fg: RED }); // inside the box
    project.commitEdit();
    reads = 0; // the edit's own redraw reads what's under the cells it changed
    const after = project.shownCells;
    expect(after).not.toBe(before);
    expect(after[2 * 20 + 4].char).toBe('B');
    expect(after[20 + 1]).toBe(before[20 + 1]); // the dimmed X, the same object
    expect(after.filter((cell, i) => i !== 2 * 20 + 4 && cell !== before[i])).toEqual([]);
    expect(reads).toBe(0);
  } finally {
    renderer.underCell = under;
  }
});

test('inside, Clear, Merge down and Bake are off, saying to step out first', async () => {
  const { project, workspace, key } = await withArt();
  workspace.editorTab = 'output';
  project.enterArt(key);
  workspace.setActiveTool('select');
  const host = document.createElement('div'), toolbar = createApp(EditToolbar).use(i18n);
  toolbar.mount(host);
  try {
    for (const selection of [null, { c0: 0, r0: 0, c1: 9, r1: 9 }]) {
      workspace.selection = selection;
      await settle(project);
      for (const name of ['Clear layer', 'Merge down', 'Bake', 'Flatten']) {
        const buttons = [...host.querySelectorAll(`button[aria-label="${name}"]`)];
        expect([name, buttons.length > 0]).toEqual([name, true]);
        for (const button of buttons) expect([name, button.disabled, button.title]).toEqual([name, true, 'Exit the art layer first: this action affects the entire drawing.']);
      }
    }
  } finally {
    toolbar.unmount();
  }
});

test('a slice inside sends none of the layer as drawing', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  project.typeAt(5, 2, 'Z', { fg: RED });
  const id = project._stroke.id;
  project.sendSlice(); // as a room's timer does mid-stroke
  expect(project._ledger.bytesOf(id)).toBe(0);
  project.commitEdit();
  expect(project.shapes.get(key).art.cells).toContainEqual([1, 'Z', null, RED]);
});

// A tab change, a canvas resize, Animate off, a frame change or an export steps out first, keeping the edits; opening a
// file or a new document too, the edits in the layer as it goes. A test each, as each is a drawing of its own: eight
// drawings in one test, each waiting for its renders, took 12 s of its 20 on a busy runner.
const typed = (project, key) => project.shapes.get(key)?.art.cells.some(([, char]) => char === 'Z');
const STEPS_OUT = {
  tab: async ({ workspace }) => { workspace.editorTab = 'vector'; },
  resize: async ({ project }) => {
    project.cols = 24;
    await settle(project);
  },
  animateOff: async ({ project }) => project.setAnimate(false),
  frame: async ({ project }) => project.showFrame(1),
  export: async ({ project }) => project.exportFile('ans'), // its cells are the drawing's, with the layer
};
for (const [name, act] of Object.entries(STEPS_OUT)) {
  test(`${name} steps out first, keeping the edits`, async () => {
    const app = await withArt(), { project, workspace, key } = app;
    if (name === 'animateOff') project.setAnimate(true);
    if (name === 'frame') {
      project.addFrame('blank');
      project.showFrame(0);
    }
    workspace.editorTab = 'output';
    expect(project.enterArt(key)).toBe(true);
    project.typeAt(5, 2, 'Z', { fg: RED }); // a typing run, still open
    await act(app);
    expect([project.artInside, typed(project, key)]).toEqual([null, true]);
    expect(project.editCells.get('1,1')?.char).toBe('X');
    expect(at(project, 5, 2).char).toBe('Z');
    if (name === 'frame') expect(project.resolvedOf(0).get(key).cell.art.cells).toContainEqual([1, 'Z', null, RED]);
  });
}

for (const name of ['open', 'newDocument']) {
  test(`${name} steps out first, the edits in the layer as it goes`, async () => {
    const other = name === 'open' && await withArt();
    const file = other && new File([await writeProject({ imageBuffer: other.project.imageBuffer, ...await other.project.projectParts() })], 'other.phosphor');
    const { project, key } = await withArt(), seen = [];
    project.$onAction(({ name: action, after }) => {
      if (action === 'leaveArt') after(() => seen.push(typed(project, key)));
    });
    project.enterArt(key);
    project.typeAt(5, 2, 'Z', { fg: RED });
    if (file) await project.openParts(await readProject(file), { filename: 'other' });
    else await project.clearImage();
    expect([seen, project.artInside]).toEqual([[true], null]);
  });
}

test('a whole-layer action steps out first, so undoing it after leaves the drawing as it was', async () => {
  const cases = {
    clear: (project) => project.clearEditLayer(),
    clearFrame: (project) => project.clearEditLayer(),
    mergeDown: (project) => project.mergeDown('vector'), // Layer 1 is over the vector layer, which merges down first
    mergeIntoPicture: (project) => project.mergeIntoPicture(), // with the vector layer moved on top: Layer 1 is on the base
    bake: (project) => project.bake(),
    bakeFrames: (project) => project.bake(),
    mergeShapes: (project) => project.mergeShapes(),
    makeArtLayer: (project, workspace) => {
      workspace.selection = { c0: 0, r0: 0, c1: 2, r1: 2 };
      project.makeArtLayer();
    },
    setFrameState: (project) => project.setFrameState({ ...project.currentFrame }),
    setAllFrames: (project) => project.setAllFrames(project.frames.map(({ kind, changes }) => ({ kind, changes }))),
  };
  for (const [name, act] of Object.entries(cases)) {
    const { project, workspace, key } = await withArt();
    if (['clearFrame', 'bakeFrames', 'setFrameState', 'setAllFrames'].includes(name)) {
      project.addFrame('blank');
      project.showFrame(0);
    }
    if (name.startsWith('bake')) project.brightness = 140; // something for Bake to bake
    if (name === 'mergeIntoPicture') {
      project.moveLayer('vector', project.layers.length - 1);
      project.clearHistory();
    }
    workspace.editorTab = 'output';
    project.enterArt(key);
    project.typeAt(5, 2, 'Z', { fg: RED });
    await act(project, workspace);
    await settle(project);
    const stayed = project.artInside;
    project.leaveArt();
    project.undo();
    await settle(project);
    if (project.hasFrames) project.showFrame(0);
    // The drawing as it was: none of the layer's cells or paint in it.
    const edits = project.cellsOf('edit'); // Layer 1's, in use or not (a merge that took it out leaves the base picked)
    expect([name, edits.get('1,1')?.char, edits.has('4,2'), edits.has('5,2')]).toEqual([name, 'X', false, false]);
    expect([name, !!project.paintOf('edit')?.pixelAt(0, 16)]).toEqual([name, true]);
    expect([name, stayed]).toEqual([name, null]); // stepped out by the action itself
  }
});

test('with the base picked, the Eraser or a Delete inside takes from the layer alone, and the base stays', async () => {
  const { project, workspace, key } = await withArt();
  workspace.editorTab = 'output';
  project.enterArt(key);
  const records = project.baseRecords, version = project.baseLayer.version;
  workspace.pickedLayer = 'base'; // set outright: inside an art layer the edit layer is what's acted on
  workspace.editEraserSize = 1;
  const ctx = { project, workspace, view: 'output' };
  eraser.begin(ctx, { x: 4.5, y: 4.5 });
  eraser.end(ctx);
  project.deleteSelection({ c0: 6, r0: 6, c1: 8, r1: 8 }, ['base', 'edit']);
  expect(project.shapes.get(key).art.cells).toEqual([]);
  expect(project.baseRecords).toBe(records);
  expect(project.baseLayer.version).toBe(version);
});

test('a paste inside of a block copied with Base lit draws in the layer alone, and the base stays', async () => {
  const { project, workspace, key } = await withArt();
  const block = project.copySelection({ c0: 0, r0: 0, c1: 2, r1: 2 }, ['base', 'edit']); // as the clipboard copies
  expect(block.base).toBeTruthy();
  workspace.editorTab = 'output';
  project.enterArt(key);
  const records = project.baseRecords, version = project.baseLayer.version;
  project.pasteSelection(block, 6, 6);
  project.commitPending();
  expect(project.shapes.get(key).art.cells.some(([, char]) => char === 'X')).toBe(true);
  expect(project.baseRecords).toBe(records);
  expect(project.baseLayer.version).toBe(version);
});

test('a whole-layer action that has nothing to do leaves you inside', async () => {
  const { project, workspace, key } = await withArt();
  project.addFrame('blank'); // in an animation these don't apply, and with no slider moved there's nothing to bake
  project.showFrame(0);
  workspace.editorTab = 'output';
  project.enterArt(key);
  workspace.selection = null;
  await project.bake();
  await project.mergeIntoPicture();
  project.mergeDown('edit');
  project.mergeShapes();
  project.makeArtLayer();
  expect(project.artInside).toBe(key);
});

test('in a room, a layer someone else is drawing in can be selected, not stepped into, moved or deleted', async () => {
  const { project, workspace, key } = await withArt();
  project.startSharing({ send: () => {}, role: 'host', me: 'me' });
  project._locks = { ann: { key, name: 'Ann' } }; // what ann's cursor says (DrawingStore)
  expect(project.lockedBy(key)).toBe('ann');
  const shape = project.shapes.get(key);
  expect(project.enterArt(key)).toBe(false);
  toastMessage.value = null;
  project.updateShapes([[key, withShape(shape, { m: [1, 0, 0, 1, 8, 4] })]]);
  expect(toastMessage.value).toBe('Ann is currently editing this layer');
  project.deleteShapes([key]);
  project.restackShapes([key], 'back');
  expect(project.shapes.get(key)).toBe(shape);
  project.selectShapes([key]);
  expect(project.history.last.selectionOnly).toBe(true);
  workspace.vectorSelected = [key];
  expect(vselect.keydown({ project, workspace }, { key: 'Delete' })).toBe(true);
  expect(project.shapes.get(key)).toBe(shape);
  expect(workspace.vectorSelected).toEqual([key]); // refused: still selected
  project._locks = { ann: { key } }; // no name to say: never the sub
  toastMessage.value = null;
  project.deleteShapes([key]);
  expect(toastMessage.value).toBe('Someone else is currently editing this layer');
  workspace.vectorSelected = [key];
  expect(cutShapes(project, workspace)).toBe(true);
  expect(project.shapes.get(key)).toBe(shape);
  expect(workspace.vectorSelected).toEqual([key]); // a refused Cut: still selected
  project._locks = { me: { key, name: 'Me' } }; // my own, heard back after I'd stepped out
  expect(project.lockedBy(key)).toBe(null);
  expect(project.enterArt(key)).toBe(true);
  expect(project.lockedBy(key)).toBe('me');
  project.leaveArt();
  project.stopSharing();
});

test('in a room, the host can\'t undo or redo a step that reaches a layer someone else is drawing in, nor take a whole-layer step', async () => {
  const { project, workspace } = await blank();
  project.startSharing({ send: () => {}, sendDocument: () => {}, role: 'host', me: 'me' });
  project.addLayer('vector', 'edit'); // in a room Make art layer needs one above
  project.typeAt(1, 1, 'X', { fg: GREEN });
  project.commitEdit();
  project.typeAt(4, 2, 'A', { fg: RED });
  project.commitEdit();
  workspace.selection = { c0: 4, r0: 2, c1: 4, r1: 2 };
  const key = project.makeArtLayer();
  project._locks = { ann: { key, name: 'Ann' } }; // ann's stepped in
  toastMessage.value = null;
  project.undo();
  expect(project.shapes.has(key)).toBe(true);
  expect(toastMessage.value).toBe('Ann is currently editing this layer');
  const grid = [project.cols, project.rows];
  for (const act of [() => project.clearEditLayer(), () => project.mergeShapes(), () => project.mergeDown('edit'), () => project.bake(), () => project.updateCols(30), () => project.updateRows(30)]) {
    toastMessage.value = null;
    act();
    expect(toastMessage.value).toBe('Ann is currently editing an art layer');
  }
  expect(project.shapes.has(key)).toBe(true);
  expect(project.editCellAt(1, 1)?.char).toBe('X');
  expect([project.cols, project.rows]).toEqual(grid);
  project._locks = {};
  project.undo();
  expect(project.shapes.has(key)).toBe(false);
  project._locks = { ann: { key, name: 'Ann' } };
  project.redo();
  expect(project.shapes.has(key)).toBe(false);
  project._locks = {};
  project.redo();
  expect(project.shapes.has(key)).toBe(true);
  project.stopSharing();
});

test('autosave writes the drawing kept aside, not the layer being edited', async () => {
  const { project, key } = await withArt();
  project.enterArt(key);
  project.typeAt(5, 2, 'Z', { fg: RED });
  project.paintEditPixels([{ x: 5, y: 6, ...rgb(RED), alpha: 1 }]);
  project.commitEdit();
  const read = async () => readProject(new Blob([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })]));
  const inside = await read();
  project.leaveArt();
  const outside = await read();
  expect([...inside.editCells]).toEqual([...outside.editCells]);
  expect(inside.editCells.get('1,1')?.char).toBe('X');
  expect(inside.editCells.has('5,2')).toBe(false);
  expect(inside.paintBuffer).not.toBe(null);
  expect(new Uint8Array(inside.paintBuffer)).toEqual(new Uint8Array(outside.paintBuffer));
  expect(inside.shapes.get(key).art).toEqual(outside.shapes.get(key).art);
});

test('stepping in while an animation plays pauses it first, so a later pause does not step out again; a refused step-in leaves it playing', async () => {
  const { project, workspace, key } = await withArt();
  const playback = usePlayback();
  project.setAnimate(true);
  project.addFrame('blank');
  project.addFrame('blank');
  project.setFps(60);
  project.showFrame(0);
  await playback.play();
  expect(workspace.playing).toBe(true);
  for (let i = 0; i < 400 && workspace.playFrame === 0; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(workspace.playFrame).not.toBe(0); // the frame showing is no longer the one edited

  // Refused (no art layer, someone else in it), it doesn't pause.
  project._locks = { ann: { key, name: 'Ann' } };
  expect(project.enterArt(key)).toBe(false);
  project._locks = {};
  expect(project.enterArt('v:nothing')).toBe(false);
  expect(workspace.playing).toBe(true);

  expect(project.enterArt(key)).toBe(true);
  expect(workspace.playing).toBe(false);
  expect(project.frame).not.toBe(0); // paused on the frame it was showing
  playback.pause(); // a canvas press or key would
  expect(project.artInside).toBe(key);
});

// Inside an art layer, a fill or a gradient started on the layer's own drawing stays in it: the dimmed picture around
// it is no part of the layer, however near its colors are, so it's a wall. Started off the layer, it reads the picture
// as ever, and grows the layer as far as it reaches.
async function fillInside() {
  const { project, workspace } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 20, rows: 20 });
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 4, 8], art: { cols: 2, rows: 1, cells: [[0, '▄', RED, RED], [1, '▄', RED, RED]] } }));
  expect(project.enterArt(key)).toBe(true);
  await settle(project);
  Object.assign(workspace, { editorTab: 'output', editFgColor: GREEN, editBgColor: '#0000ff', editFgNone: false, editBgNone: false, editFillTolerance: 100, editFillContiguous: true, selection: null });
  return { project, workspace, key, ctx: { project, workspace, view: 'output' } };
}
const ev = { stopPropagation() {} };
const fillsIn = (project, key, pick) => {
  const { art } = project.shapes.get(key);
  expect([art.cols, art.rows]).toEqual([2, 1]);
  expect(art.cells.map(pick)).toEqual([GREEN, GREEN]);
};

test('a fill on an art layer\'s own paint stays in it, at any Tolerance and with nothing selected', async () => {
  const { project, workspace, key, ctx } = await fillInside();
  workspace.bucketFillWith = 'normal';
  toastMessage.value = null;
  bucket.begin(ctx, { x: 4.5, y: 8.5 }, ev);
  await settle(project);
  expect(toastMessage.value).toBe(null);
  fillsIn(project, key, (cell) => cell[2]);
  expect(project.shapes.get(key).m.slice(4)).toEqual([4, 8]);
});

test('a Cells fill on an art layer\'s own cells stays in them', async () => {
  const { project, workspace, key, ctx } = await fillInside();
  Object.assign(workspace, { bucketFillWith: 'cells', bucketMatch: { fg: true, bg: true, char: false }, bucketSet: { fg: true, bg: false, char: false } });
  bucket.begin(ctx, { x: 5.5, y: 9.5 }, ev);
  await settle(project);
  fillsIn(project, key, (cell) => cell[3]);
});

test('a gradient dragged from an art layer\'s own paint stays in it', async () => {
  const { project, workspace, key, ctx } = await fillInside();
  workspace.bucketFillWith = 'normal';
  workspace.editFgColor = GREEN;
  workspace.editBgColor = GREEN; // one color, so each pixel's blend is known
  expect(gradient.begin(ctx, { x: 4.5, y: 8.5 }, ev)).toBe(true);
  gradient.move(ctx, { x: 4.5, y: 8.5 }, { x: 15.5, y: 18.5 });
  gradient.end(ctx);
  await settle(project);
  fillsIn(project, key, (cell) => cell[2]);
});

test('a fill started on the picture around an art layer still reads the picture, and the layer grows to hold it', async () => {
  const { project, workspace, key, ctx } = await fillInside();
  workspace.bucketFillWith = 'normal';
  bucket.begin(ctx, { x: 15.5, y: 18.5 }, ev);
  await settle(project);
  const { art } = project.shapes.get(key);
  expect(art.cols * art.rows).toBeGreaterThan(2);
});

test('an edit inside an art layer that would make it too big is refused, and says so in terms of the edit', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 200, rows: 80 });
  await settle(project);
  const key = project.addShape(makeArt({ m: [1, 0, 0, 1, 0, 0], art: { cols: 1, rows: 1, cells: [[0, 'A', RED, null]] } }));
  expect(project.enterArt(key)).toBe(true);
  const shape = project.shapes.get(key), version = project.history.version;
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const cells = [];
  for (let row = 0; row < 40; row++) for (let col = 0; col < 200; col++) cells.push({ col, row, attrs: { char: String.fromCharCode(0x4e00 + col), fg: hex(0x100000 + row * 200 + col), bg: hex(0x800000 + row * 200 + col) } });
  project.writeEditCells(cells);
  toastMessage.value = null;
  project.commitEdit();
  expect(toastMessage.value).toBe('That would make the art layer too big, so nothing changed.');
  expect(project.shapes.get(key)).toBe(shape);
  expect(project.history.version).toBe(version);
});
