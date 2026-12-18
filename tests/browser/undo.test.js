// Undo and redo bring back every state exactly: a seeded fuzz of random edits (tests/support/undoFuzz.js: typing, paint,
// erase, selections, merges, Bake, sliders, settings) undone and redone step by step, plus the cases it found: Bake and
// Merge into the image racing other changes, slider steps surviving a grid resize, and a removed pin no longer showing its
// character; and the keys that undo and redo. The runs that make, take and pick layers, and Dimensions, lines and
// columns, are undo-layers.test.js's.
import { test, expect, beforeAll } from 'vitest';
import { createApp } from 'vue';
import { createTestApp, settle, cellsKey } from '../support/app.js';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import { drawnDocument } from '../support/scenes.js';
import { loadBooleans } from '@/lib/shapeBooleans.js';
import { rng, snap, trackDepth, COLORS, makeActions, pickOf, account, closeRun, fuzz, pickKeys, diffCells, seeds } from '../support/undoFuzz.js';

beforeAll(() => loadBooleans());

for (const quantize of ['none', 'count']) {
  test(`fuzz: sync actions, quantize ${quantize}`, async () => {
    const failures = [];
    for (const seed of seeds(quantize === 'count' ? [18, 20, 23, 28] : [18, 20, 28])) {
      const f = await fuzz(seed, { quantize, async: false, steps: 20 });
      if (f) failures.push(f);
    }
    expect(failures).toEqual([]);
  }, 300_000);
}

test('fuzz: shapes among typing, paint, selections and merges', async () => {
  const failures = [];
  const only = ['addShape', 'addShape', 'moveShape', 'recolorShape', 'gradient', 'pasteShapes', 'deleteShape', 'restackShape', 'pen', 'mergeShapes', 'combineShapes', 'type', 'paint', 'eraseBase', 'move', 'mergeDown', 'clearEdit', 'slider', 'typingRun'];
  for (const seed of seeds([1, 2, 3, 4, 6])) {
    const f = await fuzz(seed, { async: false, steps: 20, only });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 300_000);

test('fuzz: with bake and merge into the picture', async () => {
  const failures = [];
  for (const seed of seeds([1, 7])) {
    const f = await fuzz(seed, { async: true, steps: 15 });
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 300_000);


const dragSlider = (project, key, values) => { for (const v of values) project.setSlider(key, v); project.commitSliders(key); };

test('race: a slider moved while Bake runs: the move is kept, and undoing the bake goes back to it', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  dragSlider(project, 'brightness', [150]);
  await settle(project);
  const baking = project.bake();
  dragSlider(project, 'contrast', [170]); // moved while the bake encodes
  await settle(project);
  const shownBefore = cellsKey(project).join('|');
  await baking;
  await settle(project);
  const shownAfter = cellsKey(project).join('|');
  const changed = shownAfter.split('|').filter((c, i) => c !== shownBefore.split('|')[i]).length;
  project.undo();
  await settle(project);
  expect(changed).toBe(0); // Bake changes nothing on the canvas
  expect({ brightness: project.brightness, contrast: project.contrast }).toEqual({ brightness: 150, contrast: 170 });
});

test('race: Undo pressed while Bake runs (undoing a slider move) is kept', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  dragSlider(project, 'brightness', [150]);
  dragSlider(project, 'contrast', [170]);
  await settle(project);
  const baking = project.bake();
  project.undo(); // contrast back to 100
  await settle(project);
  await baking;
  await settle(project);
  project.undo();
  await settle(project);
  expect({ brightness: project.brightness, contrast: project.contrast }).toEqual({ brightness: 150, contrast: 100 });
});

for (const what of ['paint', 'slider', 'undo']) {
  test(`race: ${what} while Merge into the image runs: the merge still happens (or says why not)`, async () => {
    const { project, workspace } = await createTestApp();
    await drawnDocument(project, workspace, { cols: 40, rows: 40 });
    dragSlider(project, 'brightness', [130]);
    await settle(project);
    const image = project.image;
    const merging = project.mergeIntoPicture();
    await new Promise((r) => setTimeout(r, 0));
    if (what === 'paint') { project.paintStroke([{ x: 2, y: 2, alpha: 1 }], '#ff00ff'); project.commitEdit(); }
    if (what === 'slider') dragSlider(project, 'contrast', [150]);
    if (what === 'undo') project.undo();
    await merging;
    await settle(project);
    expect(project.image).not.toBe(image);
  });
}

test('race: Bake and Merge into the image at once: both happen', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  dragSlider(project, 'brightness', [130]);
  await settle(project);
  const a = project.bake(), b = project.mergeIntoPicture();
  await Promise.all([a, b]);
  await settle(project);
  expect({ baked: project.brightness === 100, merged: !project.hasEdits }).toEqual({ baked: true, merged: true });
});

test('the history cap: undo stops at the 50th step back, exactly there', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  project.clearHistory();
  const states = [await snap(project, workspace)];
  for (let i = 0; i < 60; i++) {
    if (i % 7 === 3) dragSlider(project, 'hue', [10 * i]);
    else if (i % 11 === 5) project.mergeDown('edit', { c0: 0, r0: 0, c1: 20, r1: 10 });
    else { project.paintStroke([{ x: i % 40, y: (3 * i) % 40, alpha: 1 }, { x: (i + 1) % 40, y: (3 * i) % 40, alpha: 1 }], COLORS[i % COLORS.length]); project.commitEdit(); }
    states.push(await snap(project, workspace));
  }
  const n = states.length - 1;
  let undone = 0;
  while (project.canUndo) { project.undo(); undone++; }
  const s = await snap(project, workspace);
  expect(undone).toBe(50);
  for (const k of ['editCells', 'pins', 'paint', 'base', 'sliders', 'full']) expect(s[k], k).toBe(states[n - 50][k]);
}, 60_000); // 61 full renders: 5 s alone, but the software WebGL is one for every file running at once (past 20 s in a full run)

test('a canvas resize (with edits) is a step, and undo goes on past it to Merge into the image and Bake', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  dragSlider(project, 'brightness', [150]);
  await settle(project);
  const s0 = await snap(project, workspace);
  await project.bake();
  await settle(project);
  await project.mergeIntoPicture({ c0: 10, r0: 6, c1: 13, r1: 12 });
  await settle(project);
  project.cols = 48;
  project.rows = 46;
  await settle(project);
  expect(project.canUndo).toBe(true);
  project.undo(); // the resize
  project.undo();
  project.undo();
  await settle(project);
  expect([project.cols, project.rows]).toEqual([40, 40]);
  const s = await snap(project, workspace);
  for (const k of ['editCells', 'pins', 'sliders', 'image', 'full']) expect(s[k], k).toBe(s0[k]);
});

test('a shrink undone and the step under it (a layer added, a stroke) undone at once, before the render follows the grid', async () => {
  for (const step of ['addLayer', 'paint']) {
    const { project, workspace } = await createTestApp();
    await drawnDocument(project, workspace, { cols: 40, rows: 40 });
    await settle(project);
    const s0 = await snap(project, workspace);
    if (step === 'addLayer') project.addLayer('cells', workspace.pickedLayer);
    else { project.paintStroke([{ x: 3, y: 3, alpha: 1 }, { x: 4, y: 3, alpha: 1 }], '#ff00ff'); project.commitEdit(); }
    await settle(project);
    project.setAspectLock(true);
    project.updateCols(30); // a canvas resize to 30 by 30 (something's drawn)
    await settle(project);
    expect([project.cols, project.rows], step).toEqual([30, 30]);
    project.undo(); // the size: 40 by 40 again, the render to come
    project.undo(); // then the step under it, the output still 30 by 30
    await settle(project);
    const s = await snap(project, workspace);
    for (const k of ['layers', 'editCells', 'paint', 'grid', 'full']) expect(s[k], `${step}: ${k}`).toBe(s0[k]);
  }
});

test('a slider move survives a grid resize on an undrawn picture (undo still has it)', async () => {
  const { project } = await createTestApp();
  const { loadImage } = await import('../support/app.js');
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 40 });
  dragSlider(project, 'brightness', [150]);
  await settle(project);
  project.cols = 50;
  await settle(project);
  expect(project.canUndo).toBe(true);
});

// Settings that aren't undo steps (seed, characters, palette, art style) changed between edits: the
// document's own state replays exactly, and with the settings put back, so does the picture.
async function fuzzSettings(seed, { steps = 20, forceRender = false } = {}) {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  const vector = project.addLayer('vector', 'edit'); // a vector layer above Layer 1, whose own Dither counts
  await settle(project);
  project.clearHistory();
  const initial = { seed: project.seed, chars: project.chars, quantize: project.quantize, renderStyle: project.renderStyle };
  const snapOwn = async (...args) => ({ ...await snap(...args), vectorOwn: JSON.stringify(project.layerById(vector)?.chars ?? null) });
  const t = trackDepth(project);
  const r = rng(seed);
  const actions = makeActions(project, workspace, r, { async: true });
  actions.settings = () => {
    const k = Math.floor(r() * 4);
    if (k === 0) project.seed = `s${Math.floor(r() * 1000)}`;
    if (k === 1) project.chars = ['░▒▓█', '.:*%#', '▄▀█ '][Math.floor(r() * 3)];
    if (k === 2) project.quantize = ['none', 'count', 'cga', 'vga'][Math.floor(r() * 4)];
    if (k === 3) project.renderStyle = ['ansi', 'colorAscii', 'ansi'][Math.floor(r() * 3)];
  };
  // A layer's character setting changed from the left column: an undo step, Base's, Layer 1's or the vector layer's.
  actions.layerChars = () => {
    const k = Math.floor(r() * 4), id = ['base', 'edit', vector][Math.floor(r() * 3)];
    if (k === 0) project.setLayerChars(id, { charChoice: ['random', 'best', 'shape'][Math.floor(r() * 3)] });
    if (k === 1) project.setLayerChars(id, { chars: ['░▒▓█', '.:*%#', '▄▀█ '][Math.floor(r() * 3)] });
    if (k === 2) project.setLayerChars(id, { seed: `l${Math.floor(r() * 1000)}` });
    if (k === 3) project.setLayerChars(id, { dither: [0, 50, 100][Math.floor(r() * 3)], ditherStyle: r() < 0.5 ? 'floyd' : 'bayer' }); // none on Layer 1
    project.commitLayerChars();
  };
  const names = [...Object.keys(actions).filter((name) => !['pasteShapesAbove', 'mergeShapesIntoPicture'].includes(name)), 'settings', 'settings']; // (those two: their own fuzz, so this one's seeds draw what they drew)
  const start = await snapOwn(project, workspace, { forceRender: true });
  const stack = [start];
  const acc = { open: false };
  const log = [];
  for (let i = 0; i < steps; i++) {
    const name = names[Math.floor(r() * names.length)];
    const before = t.depth;
    const done = await actions[name]();
    const s = await snapOwn(project, workspace, { forceRender });
    const d = t.depth - before;
    log.push(`${name}(${d})`);
    if (t.cleared) return { seed, log, problem: 'history cleared' };
    if (done?.between) done.between.vectorOwn ??= s.vectorOwn; // a state within the action (docState's): its chars are the same
    const err = account(stack, s, d, project, acc, done?.between, t);
    if (err) return { seed, log, problem: err };
  }
  closeRun(stack, project, t, acc);
  const keys = ['layers', 'own', 'baseOwn', 'vectorOwn', 'editCells', 'pins', 'paint', 'base', 'sliders', 'image', 'hasPaint', 'colors'];
  const cmp = (a, b) => keys.filter((k) => a[k] !== b[k]);
  for (let i = stack.length - 2; i >= 0; i--) {
    project.undo();
    pickOf(project, workspace, stack[i]);
    const s = await snapOwn(project, workspace, { forceRender });
    const bad = cmp(stack[i], s);
    if (bad.length) return { seed, log, problem: `undo to ${i}: ${bad}`, want: pickKeys(stack[i], bad), got: pickKeys(s, bad) };
  }
  for (let i = 1; i < stack.length; i++) {
    project.redo();
    pickOf(project, workspace, stack[i]);
    const s = await snapOwn(project, workspace, { forceRender });
    const bad = cmp(stack[i], s);
    if (bad.length) return { seed, log, problem: `redo to ${i}: ${bad}`, want: pickKeys(stack[i], bad), got: pickKeys(s, bad) };
  }
  while (project.canUndo) project.undo();
  Object.assign(project, initial);
  const s = await snapOwn(project, workspace, { forceRender: true });
  if (s.full !== start.full) return { seed, log, problem: 'with the settings put back, the start state differs', diff: diffCells(start.full, s.full) };
  return null;
}

test('fuzz: settings changes between edits, no forced renders', async () => {
  const failures = [];
  for (const seed of seeds([1])) {
    const f = await fuzzSettings(seed + 100);
    if (f) failures.push(f);
  }
  expect(failures).toEqual([]);
}, 400_000);

test('seed 18, four steps: a pin removed by a paste stops showing', async () => {
  const f = await fuzz(18, { quantize: 'none', async: false, steps: 4 });
  expect(f).toBe(null);
}, 120_000);

test('stale pin: pasting base content over an erased cell shows the converter character (not the old pinned space)', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 }); // (15, 9) is erased: black, pinned space
  const at = 9 * 40 + 15;
  dragSlider(project, 'brightness', [101]); project.undo(); await settle(project); // a full render, as after any slider move
  expect(project.cells[at].char).toBe(' ');
  const block = project.copySelection({ c0: 30, r0: 9, c1: 30, r1: 9 }, ['base']);
  project.pasteSelection(block, 15, 9);
  await settle(project);
  const shown = project.cells[at];
  project.render();
  await settle(project);
  const full = project.cells[at];
  expect(`${shown.char}${shown.fg.hex}${shown.bg.hex}`).toBe(`${full.char}${full.fg.hex}${full.bg.hex}`);
});

test('stale pin: moving a typed-and-merged-down letter away leaves it showing at both places', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 }); // 'A' typed at (14, 8)
  project.mergeDown('edit'); // Exactly: A pinned on the base
  await settle(project);
  // Select (13..14, 8) on the Base layer and drag it two cells down; then a block from elsewhere over (14, 8)
  project.floatSelection({ c0: 14, r0: 8, c1: 14, r1: 8 }, ['base'], 0, 2);
  const block = project.copySelection({ c0: 30, r0: 3, c1: 30, r1: 3 }, ['base']);
  project.pasteSelection(block, 14, 8);
  await settle(project);
  expect(project.cells[8 * 40 + 14].char).not.toBe('A');
});


test('cancelEdit takes back the open stroke (paint, base pixels and pins) and records nothing; a typing run stays', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40 });
  project.paintStroke([{ x: 3, y: 3, alpha: 1 }, { x: 4, y: 3, alpha: 1 }], '#ff00ff');
  project.commitEdit();
  const drawn = await snap(project, workspace), version = project.history.version;
  project.paintStroke([{ x: 20, y: 20, alpha: 1 }], '#00ff00');
  project.eraseBase([{ col: 2, row: 2 }]);
  project.cancelEdit();
  expect((await snap(project, workspace)).full).toBe(drawn.full);
  expect(project.history.version).toBe(version);

  project.typeAt(5, 5, 'Z', { fg: '#ffffff', bg: '#000000' });
  project.cancelEdit();
  expect(project.editCellAt(5, 5)?.char).toBe('Z');
});

test('undo keeps steps up to its byte budget: a stroke counts its tiles, a merge its layer copies', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace);
  project.paintStroke([{ x: 3, y: 3, alpha: 1 }], '#ff0000');
  project.commitEdit();
  const stroke = project.history.bytes;
  expect(stroke).toBeGreaterThan(0);
  project.mergeDown('edit');
  const merge = project.history.bytes - stroke;
  const layer = (l) => l.canvas.width * l.canvas.height * 4;
  expect(merge).toBeGreaterThanOrEqual(2 * layer(project.baseLayer) + layer(project.paintLayer)); // the base before and after, the paint before
  project.history.maxBytes = merge; // the merge alone fills it: with one more step, nothing older fits
  project.paintStroke([{ x: 4, y: 4, alpha: 1 }], '#00ff00');
  project.commitEdit();
  let steps = 0;
  while (project.history.undo()) steps++;
  expect(steps).toBe(1);
});

// Shift makes the key 'Z', which redo must still see.
test('Cmd/Ctrl+Z undoes, and Control+Shift+Z and Meta+Shift+Z redo what was undone', async () => {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace);
  workspace.editorTab = 'output';
  const app = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  app.mount(document.createElement('div'));
  const key = (k, extra) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true, ...extra }));
  try {
    project.paintStroke([{ x: 3, y: 3, alpha: 1 }], '#ff0000');
    project.commitEdit();
    for (const held of [{ ctrlKey: true }, { metaKey: true }]) {
      key('z', held);
      expect(project.canRedo).toBe(true);
      key('Z', { ...held, shiftKey: true });
      expect(project.canRedo).toBe(false);
    }
  } finally {
    app.unmount();
  }
});
