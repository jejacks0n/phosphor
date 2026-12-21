// The renderer with a plugin solver (docs/plugins.md): a layer on one is drawn by its passes in JavaScript, an edit
// recomputes only the cells within reach of it, through paint and on an upper layer it reads its neighbors as on the lower
// group, and a solver that throws stands in with By shape.
import { test, expect, afterEach, vi } from 'vitest';
import { nextTick } from 'vue';
import { createTestApp, loadImage, settle, cellsKey } from '../support/app.js';
import { onSolver as onSolverIn } from '../support/pluginSolvers.js';
import { readScript } from '@/plugins/script';
import { readManifest } from '@/plugins/manifest';
import { failureOf, unregisterScript } from '@/plugins/solvers';
import { makeShape, rectShape } from '@/document/shapes';
import { HANG_KEY } from '@/plugins/hangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { busyMessage } from '@/composables/useBusy';
import { t } from '@/i18n';
import midnight from '../../plugins/midnight/phosphor-plugin.json';
import outlines from '../../plugins/outlines/outlines.js';

// The test's own Pinia (createTestApp's): a store asked for after an await may be a test's that finished late.
let pinia = null;
const onSolver = (def, opts) => onSolverIn(def, { pinia, ...opts });
const IDS = ['phosphor.outlines', 'jane.hang', 'jane.theme'];
afterEach(() => {
  const plugins = usePluginStore(pinia);
  for (const id of IDS) plugins.dropScript(id);
  localStorage.removeItem(HANG_KEY);
});

const solver = (fields) => readScript({ default: { solvers: [{ id: 'edges', name: 'Edges', styles: ['ansi'], reach: 1, chars: '/', ...fields }] } }).solvers[0];
// A cell's mean brightness dx, dy away (every sample's channels).
const mean = (cell, dx, dy) => {
  let sum = 0;
  for (let i = 0; i < 32; i++) {
    const [r, g, b] = cell.sample(dx, dy, i);
    sum += r + g + b;
  }
  return sum / 96;
};
const SLASH = { char: '/', fg: { r: 255, g: 255, b: 255 }, bg: { r: 0, g: 0, b: 0 } };
const RED_SLASH = { ...SLASH, fg: { r: 255, g: 0, b: 0 } };

// A picture of stripes a cell wide (black, white, ...) as a 20 x 10 drawing: every cell's neighbors differ from it.
async function stripes({ cols = 20, rows = 10 } = {}) {
  const app = await createTestApp();
  ({ pinia } = app);
  const canvas = Object.assign(document.createElement('canvas'), { width: cols * 10, height: rows * 10 }), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  for (let col = 1; col < cols; col += 2) ctx.fillRect(col * 10, 0, 10, canvas.height);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  await app.project.setImageFromFile(new File([blob], 'stripes.png', { type: 'image/png' }), { withLayer: true });
  Object.assign(app.project, { aspectLock: false, cols, rows, smoothing: 0 });
  app.project.render();
  await settle(app.project);
  return app;
}

// The base (and Layer 1, so it stays in the lower group) on charChoice, rendered.
async function choose(project, charChoice, ids = ['base', 'edit']) {
  for (const id of ids) project.setLayerChars(id, { charChoice });
  await settle(project);
}

test('a reach-1 solver on the base draws its own characters where it chooses, By shape elsewhere', async () => {
  const { project } = await stripes();
  await choose(project, 'shape');
  const byShape = cellsKey(project);
  const chose = new Set();
  // A white cell with a black one to its right: '/'.
  const ref = await onSolver(solver({ solve(cell, look) {
    if (mean(cell, 0, 0) > 128 && mean(cell, 1, 0) < 128) {
      chose.add(cell.line * 20 + cell.col);
      return SLASH;
    }
    return look.byShape();
  } }));
  await choose(project, ref);
  expect(chose.size).toBe(5 * 9); // the white columns but the last, every line
  const now = cellsKey(project);
  now.forEach((cell, i) => (chose.has(i) ? expect(cell[0]).toBe('/') : expect(cell).toBe(byShape[i])));
});

test('a stroke recomputes only the grown area, and the result equals a whole resolve', async () => {
  const { project, workspace } = await stripes({ cols: 30, rows: 20 });
  const solved = [], refined = [];
  // Pass 1 picks '/' in a white cell; pass 2 reads its picks around it: a black cell with a '/' to its right is a red '/'.
  const ref = await onSolver(solver({
    solve(cell, look) {
      solved.push([cell.col, cell.line]);
      return mean(cell, 0, 0) > 128 ? SLASH : look.byShape();
    },
    refine(cell, look) {
      refined.push([cell.col, cell.line]);
      return cell.char(0, 0) === '/' ? SLASH : cell.char(1, 0) === '/' ? RED_SLASH : look.byShape();
    },
  }));
  await choose(project, ref);
  const red = cellsKey(project)[5 * 30 + 14];
  expect(red).toBe(cellsKey(project)[4 * 30 + 14]);
  expect(red[0]).toBe('/');
  workspace.pickLayer('base');
  project.paintStroke([{ x: 0, y: 0, alpha: 1 }], '#000000'); // the base's first pixels: its samples are made whole
  project.commitEdit();
  await settle(project);
  solved.length = refined.length = 0;
  project.paintStroke([{ x: 15, y: 10, alpha: 1 }, { x: 15, y: 11, alpha: 1 }], '#000000'); // a white cell made black
  project.commitEdit();
  await settle(project);
  const within = (calls, reach) => calls.every(([col, line]) => Math.abs(col - 15) <= reach && Math.abs(line - 5) <= reach);
  expect(solved.length).toBeGreaterThan(0);
  expect(within(solved, 1)).toBe(true);
  expect(within(refined, 2)).toBe(true);
  expect(cellsKey(project)[5 * 30 + 14]).not.toBe(red); // outside the stroke: no '/' to its right now
  expect(cellsKey(project)[4 * 30 + 14]).toBe(red);
  const afterStroke = cellsKey(project);
  await choose(project, 'shape');
  await choose(project, ref); // resolved whole
  expect(cellsKey(project)).toEqual(afterStroke);
});

test('R12: through paint, on the lower group or an upper cells layer, the solver reads its neighbors and their paint', async () => {
  const { project, workspace } = await stripes();
  // '/' in a cell with red paint to its right, By shape elsewhere.
  const red = (cell, dx) => { const [r, g] = cell.sample(dx, 0, 0); return r > 200 && g < 60; };
  const ref = await onSolver(solver({ solve: (cell, look) => (!red(cell, 0) && red(cell, 1) ? SLASH : look.byShape()) }));
  await choose(project, ref);
  workspace.pickLayer('edit');
  const paint = async (x, color = '#ff0000') => {
    project.paintStroke([{ x, y: 4, alpha: 1 }, { x, y: 5, alpha: 1 }], color); // a cell of line 2 painted
    project.commitEdit();
    await settle(project);
    return cellsKey(project);
  };
  // On the lower group's cells layer: the cell left of the paint, which has none of its own, traces it as the picture.
  const lower = await paint(5);
  expect(lower[2 * 20 + 4][0]).toBe('/');
  expect(lower[2 * 20 + 5][0]).not.toBe('/');
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(lower); // as a whole resolve draws it
  // On an upper cells layer: a painted cell reads the paint beside it, and a cell with none of the layer's takes only a line
  // of the solver's own beside it.
  project.setLayerChars('edit', { chars: '▄▀█ ' }); // its own: an upper layer
  await settle(project);
  expect(project.lowerGroup.upper).toEqual(['edit']);
  await paint(9, '#00ff00');
  const upper = await paint(10);
  expect(upper[2 * 20 + 9][0]).toBe('/');
  expect(upper[2 * 20 + 10][0]).not.toBe('/');
  expect(upper[2 * 20 + 4][0]).toBe('/'); // a line of the solver's own beside the layer's paint is the layer's (#besideLine)
  expect(upper[2 * 20 + 3]).toBe(lower[2 * 20 + 3]); // past it, the lower group's
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(upper);
});

test('R12: through paint, a solver with a pass 2 draws two strokes as a whole resolve does', async () => {
  const { project, workspace } = await stripes({ cols: 30, rows: 10 });
  // Pass 1: '/' in a cell with red paint to its right; pass 2: a red '/' left of a '/'.
  const red = (cell, dx) => { const [r, g] = cell.sample(dx, 0, 0); return r > 200 && g < 60; };
  const ref = await onSolver(solver({
    solve: (cell, look) => (!red(cell, 0) && red(cell, 1) ? SLASH : look.byShape()),
    refine: (cell) => (cell.char(0, 0) !== '/' && cell.char(1, 0) === '/' ? RED_SLASH : null),
  }));
  await choose(project, ref);
  workspace.pickLayer('edit');
  for (const x of [14, 10]) { // two strokes four cells apart: the second's pass 2 reaches a cell the first's paint decides
    project.paintStroke([{ x, y: 4, alpha: 1 }, { x, y: 5, alpha: 1 }], '#ff0000');
    project.commitEdit();
    await settle(project);
  }
  const strokes = cellsKey(project);
  expect([8, 9, 12, 13].map((col) => strokes[2 * 30 + col][0])).toEqual(['/', '/', '/', '/']);
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(cellsKey(project)).toEqual(strokes);
});

// R12: shapes on a vector layer (white, with black ones given) over the stripes, the layer in the lower group or above it
// with settings of its own, under a reach-1 solver with a pass 2: pass 1 puts '/' in a white cell with a black one to its
// right or below it, pass 2 a red '/' in a cell with a '/' to its right or below it. key: the first shape's.
async function vectorEdges(upper, black = []) {
  const app = await stripes({ cols: 30, rows: 12 }), { project, workspace } = app;
  const ref = await onSolver(solver({
    solve: (cell, look) => (mean(cell, 0, 0) > 128 && (mean(cell, 1, 0) < 128 || mean(cell, 0, 1) < 128) ? SLASH : look.byShape()),
    refine: (cell, look) => (cell.char(0, 0) === '/' ? SLASH : cell.char(1, 0) === '/' || cell.char(0, 1) === '/' ? RED_SLASH : look.byShape()),
  }));
  const id = project.addLayer('vector', 'base');
  await choose(project, ref, ['base', 'edit', id]);
  if (upper) project.setLayerChars(id, { seed: 'its own' }); // its own settings, the same but for a seed it doesn't use
  workspace.pickLayer(id);
  const key = project.addShape(rectShape(4, 4, 18, 16, { fill: '#ffffff' })); // cols 4 to 17, lines 2 to 7
  for (const box of black) project.addShape(rectShape(...box, { fill: '#000000' }));
  await settle(project);
  expect(project.lowerGroup.upper).toEqual(upper ? [id, 'edit'] : []);
  return { ...app, ref, key, id };
}

// The cells the square covers, which the layer converts wherever it is (a lower group's cell beside it is the picture's).
const square = (cells) => cells.filter((_, i) => i % 30 >= 4 && i % 30 < 18 && Math.floor(i / 30) >= 2 && Math.floor(i / 30) < 8);

test('R12: on an upper vector layer the solver reads its neighbors and pass 1\'s characters, as in the lower group', async () => {
  const lower = cellsKey((await vectorEdges(false)).project);
  usePluginStore(pinia).dropScript('phosphor.outlines');
  const upper = cellsKey((await vectorEdges(true)).project);
  expect(lower[3 * 30 + 17][0]).toBe('/'); // the square's last column, black to its right
  expect(lower[3 * 30 + 16]).toMatch(/^\/#ff0000/); // pass 2's, left of it
  expect(square(upper)).toEqual(square(lower));
});

test('R12: a shape moved on an upper vector layer redraws the cells within reach of it, as a whole walk would', async () => {
  const { project, key } = await vectorEdges(true, [[10, 8, 12, 10]]); // a black bar in the square: cols 10 and 11, line 4
  const bar = [...project.shapes.keys()].find((k) => k !== key);
  expect(cellsKey(project)[2 * 30 + 10]).toMatch(/^\/#ff0000/); // two lines up: a '/' below it, the bar below that
  project.setShapes(new Map(project.shapes).set(bar, rectShape(14, 8, 16, 10, { fill: '#000000', z: project.shapes.get(bar).z })));
  project.commitEdit();
  await settle(project);
  const moved = cellsKey(project);
  project.renderer.reset();
  project.render();
  await settle(project);
  expect(moved).toEqual(cellsKey(project));
  expect(moved[2 * 30 + 10]).not.toMatch(/^\//);
});

// R7 and R12: in ANSI an upper layer's character of its own under a vector layer is its look to the shapes, and to a solver
// that reads past its cell too, which solves the layer whole for the walk (#solveUpper): it read the picture under the
// character instead. The report (projects/euphio-blacktype.pho: a white ellipse over Euphio, a logo of characters with
// settings of its own, on a black picture) with the ellipse's layer on Outlines: its lines traced a white ring on black
// around the ellipse, and merging Euphio into the base changed 37 cells in ANSI, 37 in Color ASCII and 21 in Monochrome
// ASCII, where it converts over the colors Merge down writes for a character (R7).
for (const style of ['ansi', 'colorAscii', 'ascii']) test(`R12: on an upper vector layer the solver reads an upper cells layer's characters as they look (in ASCII, as they'll merge), so Merge down of that layer changes nothing, in ${style}`, async () => {
  const app = await createTestApp(), { project } = app;
  ({ pinia } = app);
  const ref = await onSolver(readScript({ default: outlines }).solvers[0]);
  await project.loadProject(new File([await (await fetch('/tests/fixtures/projects/euphio-blacktype.pho')).arrayBuffer()], 'x.pho'));
  project.renderStyle = style;
  project.setLayerChars('vector', { charChoice: ref, charChoiceAscii: ref });
  project.commitLayerChars();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual(['L6', 'edit', 'vector']);
  const before = cellsKey(project);
  expect(before.filter((cell) => '-|/\\'.includes(cell[0])).length).toBeGreaterThan(10); // Outlines drew its lines
  if (style === 'ansi') expect(before[6 * 80 + 33]).not.toMatch(/#000000$/); // the ellipse's soft edge over the logo: it was a black block
  expect(project.mergeDown('L6')).toBe(true);
  await settle(project);
  // R8's one cost: in Color ASCII a cell whose character is its own background's color (Euphio's spaces and ▄ with FG
  // and BG alike) merges as that color's ink on black.
  const box = (was, cell) => style === 'colorAscii' && was.slice(-7) === was.slice(-14, -7) && was.slice(-7) !== '#000000' && cell === `${was.slice(0, -7)}#000000`;
  expect(cellsKey(project).map((cell, i) => (box(before[i], cell) ? before[i] : cell))).toEqual(before);
});

test('R12: Merge down of an upper vector layer under a plugin solver keeps what its cells showed, their traced edges too', async () => {
  const { project, id } = await vectorEdges(true);
  const before = square(cellsKey(project));
  expect(cellsKey(project)[3 * 30 + 17][0]).toBe('/');
  expect(project.mergeDown(id)).toBe(true);
  await settle(project);
  expect(square(cellsKey(project))).toEqual(before);
});

// The report: a white star on a vector layer of its own over a picture, in Monochrome ASCII, the layer on Outlines.
test('R12: Outlines traces a star on its own vector layer in Monochrome ASCII, as on the base, and Merge down keeps every cell', async () => {
  const app = await createTestApp(), { project, workspace } = app;
  ({ pinia } = app);
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: 40, rows: 20 });
  project.renderStyle = 'ascii';
  const ref = await onSolver(readScript({ default: outlines }).solvers[0]);
  const id = project.addLayer('vector', 'base');
  project.setLayerChars(id, { charChoiceAscii: ref });
  workspace.pickLayer(id);
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 7 : 18, x = 20 + r * Math.cos(a), y = 20 + r * Math.sin(a);
    return [x, y, x, y, x, y];
  });
  project.addShape(makeShape({ points, closed: true, fill: '#ffffff' }));
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([id, 'edit']);
  const lines = cellsKey(project).filter((cell) => '-|/\\'.includes(cell[0]));
  expect(lines.length).toBeGreaterThan(10); // By shape alone, as it was, drew none
  const before = cellsKey(project);
  expect(project.mergeDown(id)).toBe(true);
  await settle(project);
  const after = cellsKey(project);
  expect(after.flatMap((cell, i) => (cell === before[i] ? [] : [[i % 40, Math.floor(i / 40), before[i], cell]]))).toEqual([]);
});

// The report: a white box painted on black, on a layer of its own on Outlines (and a white rect on a vector layer of its
// own). Its edges lie on cells' borders, where Outlines draws on the darker side: the black cells beside the box, which
// the layer draws its lines in (#besideLine).
for (const [style, kind] of [['ansi', 'cells'], ['colorAscii', 'cells'], ['ansi', 'vector']]) {
  test(`R12: Outlines traces a light ${kind === 'cells' ? 'paint' : 'shape'} on a layer of its own on every side, in ${style}, and Merge down keeps it`, async () => {
    const app = await createTestApp(), { project, workspace } = app;
    ({ pinia } = app);
    await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 24 });
    project.renderStyle = style;
    await settle(project);
    const ref = await onSolver(readScript({ default: outlines }).solvers[0]);
    const id = kind === 'cells' ? 'edit' : project.addLayer('vector', 'base');
    project.setLayerChars(id, { [style === 'ansi' ? 'charChoice' : 'charChoiceAscii']: ref });
    await settle(project);
    expect(project.lowerGroup.upper[0]).toBe(id);
    workspace.pickLayer(id);
    if (kind === 'vector') project.addShape(rectShape(6, 6, 14, 18, { fill: '#ffffff' })); // cols 6 to 13, lines 3 to 8
    else {
      const pixels = [];
      for (let y = 6; y < 18; y++) for (let x = 6; x < 14; x++) pixels.push({ x, y, r: 255, g: 255, b: 255, alpha: 1 });
      project.paintEditPixels(pixels);
      project.commitEdit();
    }
    await settle(project);
    const at = (col, line) => cellsKey(project)[line * 20 + col][0];
    const sides = { top: [7, 8, 9, 10, 11, 12].map((col) => at(col, 2)), bottom: [7, 8, 9, 10, 11, 12].map((col) => at(col, 9)), left: [4, 5, 6, 7].map((line) => at(5, line)), right: [4, 5, 6, 7].map((line) => at(14, line)) };
    expect(sides).toEqual({ top: Array(6).fill('-'), bottom: Array(6).fill('-'), left: Array(4).fill('|'), right: Array(4).fill('|') });
    const traced = cellsKey(project);
    project.renderer.reset();
    project.render();
    await settle(project);
    expect(cellsKey(project)).toEqual(traced);
    expect(project.mergeDown(id)).toBe(true);
    await settle(project);
    // As it looks: a cell one color in both (the box's inside) is that color whatever its character.
    const look = (cell) => { const [, fg, bg] = cell.split('#'); return fg === bg ? `#${fg}` : cell; };
    expect(cellsKey(project).flatMap((cell, i) => (look(cell) === look(traced[i]) ? [] : [[i % 20, Math.floor(i / 20), traced[i], cell]]))).toEqual([]);
  });
}

test('a solver that throws stands the layer in with By shape and reports the failure', async () => {
  const { project } = await stripes();
  await choose(project, 'shape');
  const byShape = cellsKey(project);
  let calls = 0;
  const ref = await onSolver(solver({ solve(cell, look) {
    calls++;
    if (cell.col === 3) throw new Error('boom');
    return look.byShape();
  } }));
  await choose(project, ref);
  expect(failureOf(ref)).toBe('boom');
  expect(usePluginStore(pinia).problems['phosphor.outlines']).toContain('boom');
  expect(project.processParams).toMatchObject({ solver: null, standIn: 'failed' });
  expect(cellsKey(project)).toEqual(byShape);
  const once = calls;
  project.brightness = 120; // a whole render again
  await settle(project);
  expect(calls).toBe(once);
});

test('a solver that throws on an upper layer stands it in with By shape', async () => {
  const { project, workspace } = await stripes();
  const ref = await onSolver(solver({ solve(cell, look) {
    if (cell.col === 4 && cell.line === 2) throw new Error('up'); // the painted cell, where it is
    return look.byShape();
  } }));
  project.setLayerChars('edit', { charChoice: 'shape', chars: '▄▀█ ' });
  workspace.pickLayer('edit');
  project.paintStroke([{ x: 4, y: 4, alpha: 1 }, { x: 4, y: 5, alpha: 1 }], '#ff0000');
  project.commitEdit();
  await settle(project);
  const byShape = cellsKey(project);
  project.setLayerChars('edit', { charChoice: ref });
  await settle(project);
  expect(failureOf(ref)).toBe('up');
  expect(project.layerParams.get('edit')).toMatchObject({ solver: null, standIn: 'failed' });
  expect(cellsKey(project)).toEqual(byShape);
});

// 'Z' isn't among its characters nor the set: the cell takes the set's first, and the row says so.
const OFF_SET = { char: 'Z', fg: { r: 255, g: 255, b: 255 }, bg: { r: 0, g: 0, b: 0 } };

test('a solver that returns a character it does not draw with is told on its row, and keeps drawing', async () => {
  const { project } = await stripes();
  let calls = 0;
  const ref = await onSolver(solver({ solve(cell, look) {
    calls++;
    return cell.col === 3 ? OFF_SET : look.byShape();
  } }));
  await choose(project, ref);
  expect(usePluginStore(pinia).problems['phosphor.outlines']).toBe(t('plugins.errors.solverFault', { name: 'Edges' }));
  expect(project.processParams).toMatchObject({ solver: ref, standIn: null });
  expect(calls).toBeGreaterThan(0);
});

test('on an upper layer, a character it does not draw with is told on its row; a failure\'s words are not replaced', async () => {
  const { project, workspace } = await stripes();
  let fails = false;
  const ref = await onSolver(solver({ solve(cell, look) {
    if (fails && cell.col === 8) throw new Error('later');
    return cell.col === 4 ? OFF_SET : look.byShape();
  } }));
  project.setLayerChars('edit', { charChoice: ref, chars: '▄▀█ ' }); // an upper layer of its own
  workspace.pickLayer('edit');
  project.paintStroke(RED_CELLS, '#ff0000');
  project.commitEdit();
  await settle(project);
  expect(usePluginStore(pinia).problems['phosphor.outlines']).toBe(t('plugins.errors.solverFault', { name: 'Edges' }));
  fails = true;
  project.brightness = 120; // the layer walked again: col 4 faults, then col 8 throws
  await settle(project);
  expect(usePluginStore(pinia).problems['phosphor.outlines']).toContain('later');
});

test('a movie\'s built frames are built again when only an upper layer\'s solver changes: a Reload, or its plugin gone', async () => {
  const { project, workspace } = await stripes();
  const def = solver({ solve: (cell, look) => (cell.col % 2 ? SLASH : look.byShape()) });
  const ref = await onSolver(def, { hash: 'first' });
  await choose(project, 'shape'); // the base isn't on it
  project.setLayerChars('edit', { charChoice: ref, chars: '▄▀█ ' }); // an upper layer of its own
  workspace.pickLayer('edit');
  project.paintStroke(RED_CELLS, '#ff0000');
  project.commitEdit();
  project.animate = true;
  project.addFrame('duplicate');
  await settle(project);
  const built = async () => (await project.builtFrame(1), project._builder);
  const first = await built();
  expect(await built()).toBe(first); // nothing changed: kept
  usePluginStore(pinia).useScript('phosphor.outlines', 'second', { solvers: [def] }); // a Reload: another script
  await settle(project);
  const second = await built();
  expect(second).not.toBe(first);
  usePluginStore(pinia).dropScript('phosphor.outlines'); // the layer stands in with By shape
  await settle(project);
  expect(await built()).not.toBe(second);
});

// R7: a solver keyed on where a cell is draws the same paint the same on an upper layer as in the lower group.
async function checkered(upper) {
  const { project, workspace } = await stripes();
  const ref = await onSolver(solver({ solve: (cell, look) => ((cell.col + cell.line) % 2 ? SLASH : look.byShape()) }));
  await choose(project, ref);
  if (upper) project.setLayerChars('edit', { seed: 'its own' }); // its own settings, the same but for a seed it doesn't use
  workspace.pickLayer('edit');
  const pixels = [];
  for (let y = 2; y < 8; y++) for (let x = 3; x < 9; x++) pixels.push({ x, y, r: 255, g: 0, b: 0, alpha: 1 });
  project.paintEditPixels(pixels);
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual(upper ? ['edit'] : []);
  const shown = cellsKey(project);
  usePluginStore(pinia).dropScript('phosphor.outlines');
  return shown;
}
test('a solver keyed on the cell\'s col and line draws an upper layer as it draws the lower group', async () => {
  const lower = await checkered(false), upper = await checkered(true);
  expect(lower.filter((cell) => cell[0] === '/').length).toBeGreaterThan(20);
  expect(upper).toEqual(lower);
});

test('the hang mark is set during the first whole resolve and cleared after', async () => {
  const { project } = await stripes();
  const during = new Set();
  const ref = await onSolver(solver({ solve(cell, look) {
    during.add(JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null);
    return look.byShape();
  } }), { pluginId: 'jane.hang' });
  await choose(project, ref);
  expect([...during]).toEqual(['jane.hang']);
  expect(localStorage.getItem(HANG_KEY)).toBeNull();
  during.clear();
  await choose(project, 'shape');
  await choose(project, ref); // another whole resolve, this visit: no mark
  expect([...during]).toEqual([null]);
});

test('the hang mark is set for the base\'s first whole resolve even after an upper layer ran the solver first', async () => {
  const { project, workspace } = await stripes();
  const during = [];
  const ref = await onSolver(solver({ solve(cell, look) {
    during.push(JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null);
    return look.byShape();
  } }), { pluginId: 'jane.hang', hash: 'another' }); // a script not yet run this visit (the mark's kept per page)
  project.setLayerChars('edit', { charChoice: ref, chars: '▄▀█ ' }); // an upper layer of its own
  workspace.pickLayer('edit');
  project.paintStroke([{ x: 4, y: 4, alpha: 1 }, { x: 4, y: 5, alpha: 1 }], '#ff0000');
  project.commitEdit();
  await settle(project);
  expect(during.length).toBeGreaterThan(0);
  during.length = 0;
  project.setLayerChars('base', { charChoice: ref });
  await settle(project);
  expect(during.slice(0, 100)).toEqual(Array(100).fill('jane.hang')); // the whole resolve, before the upper cell's laid again
  expect(localStorage.getItem(HANG_KEY)).toBeNull();
});

// Each call's mark, and whether the cell it was given is under red paint (its own samples red).
function marking(hash) {
  const calls = [];
  const def = solver({ solve(cell, look) {
    const [r, g] = cell.sample(0, 0, 0);
    calls.push({ red: r > 200 && g < 50, mark: JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null });
    return look.byShape();
  } });
  return { calls, ref: onSolver(def, { pluginId: 'jane.hang', hash }) };
}
const RED_CELLS = [4, 8, 12].flatMap((x) => [{ x, y: 4, alpha: 1 }, { x, y: 5, alpha: 1 }]); // three cells, apart

test('the hang mark is set while a solver first draws the cells under paint, after its whole resolve', async () => {
  const { project, workspace } = await stripes();
  const { calls, ref } = marking('under-paint');
  await choose(project, await ref);
  expect(calls.length).toBeGreaterThan(0);
  calls.length = 0;
  workspace.pickLayer('edit');
  project.paintStroke(RED_CELLS, '#ff0000');
  project.commitEdit();
  await settle(project);
  const red = calls.filter((call) => call.red);
  expect(red.length).toBeGreaterThanOrEqual(3);
  expect(red.slice(0, 3).map((call) => call.mark)).toEqual(Array(3).fill('jane.hang'));
  expect(localStorage.getItem(HANG_KEY)).toBeNull();
});

test('the hang mark is set over every cell of an upper layer\'s first walk, not only its first cell', async () => {
  const { project, workspace } = await stripes();
  const { calls, ref } = marking('upper-walk');
  project.setLayerChars('edit', { charChoice: await ref, chars: '▄▀█ ' }); // an upper layer of its own
  workspace.pickLayer('edit');
  project.paintStroke(RED_CELLS, '#ff0000');
  project.commitEdit();
  await settle(project);
  expect(calls.length).toBeGreaterThanOrEqual(3);
  expect(calls.slice(0, 3).map((call) => call.mark)).toEqual(Array(3).fill('jane.hang'));
  expect(localStorage.getItem(HANG_KEY)).toBeNull();
});

test('the hang mark is set over an upper layer\'s first walk even when the lower group\'s paint ran the solver first in that render', async () => {
  const { project, workspace } = await stripes();
  const calls = [];
  const ref = await onSolver(solver({ styles: ['ansi', 'ascii'], solve(cell, look) {
    const [r, g] = cell.sample(0, 0, 0);
    calls.push({ col: cell.col, red: r > 200 && g < 50, mark: JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null });
    return look.byShape();
  } }), { pluginId: 'jane.hang', hash: 'lower-then-upper' });
  project.renderStyle = 'ascii';
  workspace.pickLayer('edit');
  project.typeAt(2, 2, ' ', { fg: '#ffffff', bg: '#000000' }); // its own character, which paint opens in ASCII
  project.commitEdit();
  project.paintStroke([{ x: 2, y: 4, alpha: 1 }, { x: 2, y: 5, alpha: 1 }], '#ff0000');
  project.commitEdit();
  const upper = project.addLayer('cells', 'edit');
  project.setLayerChars(upper, { charsAscii: ' .:#' }); // its own settings: an upper layer
  workspace.pickLayer(upper);
  project.paintStroke(RED_CELLS, '#ff0000');
  project.commitEdit();
  await settle(project);
  expect(project.lowerGroup.upper).toEqual([upper]);
  calls.length = 0;
  for (const id of ['base', 'edit', upper]) project.setLayerChars(id, { charChoiceAscii: ref }); // one render: the lower group's, then the upper walk
  await settle(project);
  // Red at column 2: the lower group's (its paint over the base, then over the typed space); at 4, 8 and 12 the upper layer's.
  const up = calls.filter((call) => call.red && [4, 8, 12].includes(call.col));
  expect(calls.findIndex((call) => call.red && call.col === 2)).toBeLessThan(calls.indexOf(up[0]));
  expect(up.length).toBeGreaterThanOrEqual(3);
  expect(up.slice(0, 3).map((call) => call.mark)).toEqual(Array(3).fill('jane.hang'));
});

test('a solver gone between the params and the render is By shape there, and is not called', async () => {
  const { project } = await stripes();
  await choose(project, 'shape');
  const byShape = cellsKey(project);
  let calls = 0;
  const ref = await onSolver(solver({ solve: () => (calls++, SLASH) }));
  await choose(project, ref);
  expect(project.processParams.solver).toBe(ref);
  unregisterScript('phosphor.outlines'); // not through the store: the params still name it
  calls = 0;
  project.render();
  await settle(project);
  expect(project.processParams.solver).toBe(ref);
  expect(calls).toBe(0);
  expect(cellsKey(project)).toEqual(byShape);
});

test('changing an option recomputes, and the same option twice does not', async () => {
  const { project } = await stripes();
  let calls = 0;
  const ref = await onSolver(solver({
    options: [{ id: 'level', kind: 'slider', name: 'Level', min: 0, max: 255, step: 1, default: 128 }],
    solve(cell, look) {
      calls++;
      return mean(cell, 0, 0) > look.options.level ? SLASH : look.byShape();
    },
  }));
  await choose(project, ref, ['base']);
  expect(project.cells.filter((cell) => cell.char === '/').length).toBe(50);
  calls = 0;
  project.setLayerChars('base', { solverOptions: { [ref]: { level: 255 } } });
  await settle(project);
  expect(calls).toBe(100);
  expect(project.cells.some((cell) => cell.char === '/')).toBe(false);
  calls = 0;
  expect(project.setLayerChars('base', { solverOptions: { [ref]: { level: 255 } } })).toBe(false);
  await usePluginStore(pinia).install(readManifest(JSON.stringify({ ...midnight, id: 'jane.theme' }))); // params made again, the options the same
  await settle(project);
  expect(calls).toBe(0);
  await usePluginStore(pinia).uninstall('jane.theme');
});

test('choosing a plugin solver or changing its options puts the busy note up; other settings do not', async () => {
  const { project } = await stripes();
  const ref = await onSolver(solver({
    options: [{ id: 'level', kind: 'slider', name: 'Level', min: 0, max: 255, step: 1, default: 128 }],
    solve: (cell, look) => look.byShape(),
  }));
  const notes = [];
  const watching = setInterval(() => notes.push(busyMessage.value), 0);
  const noted = async (change) => {
    notes.length = 0;
    change();
    await nextTick();
    notes.push(busyMessage.value);
    await settle(project);
    expect(busyMessage.value).toBeNull();
    return notes.includes(t('busy.solving'));
  };
  try {
    expect(await noted(() => project.setLayerChars('base', { charChoice: ref }))).toBe(true);
    expect(await noted(() => project.setLayerChars('base', { solverOptions: { [ref]: { level: 9 } } }))).toBe(true);
    expect(await noted(() => { project.brightness = 120; })).toBe(false);
    expect(await noted(() => project.setLayerChars('base', { charChoice: 'shape' }))).toBe(false);
    expect(await noted(() => project.setLayerChars('edit', { charChoice: ref }))).toBe(true); // a layer's own
    expect(await noted(() => project.setLayerChars('edit', { solverOptions: { [ref]: { level: 3 } } }))).toBe(true);
  } finally {
    clearInterval(watching);
  }
});

test('under another busy note a solver chosen renders on the next frame, as any change does', async () => {
  const { project } = await stripes();
  const ref = await onSolver(solver({ solve: (cell, look) => look.byShape() }));
  const pipeline = vi.spyOn(project.renderer, 'render');
  busyMessage.value = 'Opening x…';
  try {
    project.setLayerChars('base', { charChoice: ref });
    await nextTick(); // the watcher has run
    expect(project._renderQueued).toBe(true);
    expect(pipeline).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(project._renderQueued || project._rendering).toBe(false)); // not settle: it waits for the note to go
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(busyMessage.value).toBe('Opening x…');
  } finally {
    busyMessage.value = null;
  }
});

test('a solver swapped while a layer uses it: the next render calls the new one; dropped, By shape, and the old one is never called again', async () => {
  const { project } = await stripes();
  await choose(project, 'shape');
  const byShape = cellsKey(project);
  let old = 0, now = 0;
  const ref = await onSolver(solver({ solve: (cell, look) => (old++, look.byShape()) }));
  await choose(project, ref);
  expect(old).toBeGreaterThan(0);
  const plugins = usePluginStore(pinia);
  plugins.useScript('phosphor.outlines', 'h2', { solvers: [solver({ solve: () => (now++, SLASH) })] }); // a Reload
  await settle(project);
  expect(now).toBe(100);
  expect(project.cells.every((cell) => cell.char === '/')).toBe(true);
  old = now = 0;
  plugins.dropScript('phosphor.outlines');
  await settle(project);
  expect(cellsKey(project)).toEqual(byShape);
  project.brightness = 120;
  await settle(project);
  expect([old, now]).toEqual([0, 0]);
});

test('toggling a theme-only plugin does not render a drawing with no plugin solver again', async () => {
  const { project } = await stripes();
  await choose(project, 'shape');
  const plugins = usePluginStore(pinia);
  const pipeline = vi.spyOn(project.renderer, 'render');
  await plugins.install(readManifest(JSON.stringify({ ...midnight, id: 'jane.theme' })));
  await settle(project);
  await plugins.setEnabled('jane.theme', false);
  await settle(project);
  expect(pipeline).not.toHaveBeenCalled();
  await plugins.uninstall('jane.theme');
});

// docs/model.md R12, as R3 for By shape: a white rect painted on Layer 1 over a black canvas, all on a solver that picks
// '/' in a white cell with a black one to its right. The solver reads through paint as through the picture, so the
// rect's right column shows '/' on the layer, and merged onto the base, the base's pixels, it converts the same: the
// canvas doesn't change and nothing needs pinning.
test('R12: Merge down under a plugin solver keeps what it showed', async () => {
  const { project, workspace, pinia: own } = await createTestApp();
  pinia = own;
  await project.setBlankCanvas({ withLayer: true, cols: 30, rows: 20 });
  await settle(project);
  const ref = await onSolver(solver({ solve(cell, look) {
    return mean(cell, 0, 0) > 128 && mean(cell, 1, 0) < 128 ? SLASH : look.byShape();
  } }));
  await choose(project, ref);
  workspace.pickLayer('edit');
  const pixels = [];
  for (let y = 4; y < 12; y++) for (let x = 6; x < 16; x++) pixels.push({ x, y, r: 255, g: 255, b: 255, alpha: 1 });
  project.paintEditPixels(pixels);
  project.commitEdit();
  await settle(project);
  const before = cellsKey(project);
  expect(before.flatMap((cell, i) => (cell[0] === '/' ? [i] : []))).toEqual([2, 3, 4, 5].map((line) => line * 30 + 15)); // the rect's right column
  expect(project.mergeDown('edit')).toBe(true);
  await settle(project);
  expect(cellsKey(project)).toEqual(before);
  expect([...project.baseRecords.pins.keys()]).toEqual([]);
});
