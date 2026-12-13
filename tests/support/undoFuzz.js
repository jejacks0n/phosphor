// The undo fuzz of undo.test.js and undo-layers.test.js: a seeded run of random edits, each step's state kept, then
// undone and redone all the way, every state compared with the one kept for it (fuzz). Each test file calls
// loadBooleans() before its own.
import { createTestApp, settle, cellsKey } from './app.js';
import { drawnDocument } from './scenes.js';
import { ellipseShape, fillAs, isGradient, polygonShape, rectShape, rotation, transformed, translation, withShape } from '@/document/shapes.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = new WeakMap();
let nextId = 1;
const idOf = (o) => (o ? (ids.get(o) ?? (ids.set(o, nextId++), ids.get(o))) : 0);

// A layer's pixels where it has any, each with its place, and its scale: not its size, which a canvas resize undone
// leaves grown (what's past the grid's edge is kept), with nothing there.
function layerHash(layer) {
  if (!layer) return 'none';
  const c = layer.canvas;
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  let h = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const at = i / 4;
    h = (Math.imul(h, 31) + (at % c.width)) | 0;
    h = (Math.imul(h, 31) + Math.floor(at / c.width)) | 0;
    for (let k = 0; k < 4; k++) h = (Math.imul(h, 31) + d[i + k]) | 0;
  }
  return `@${layer.scale}:${h}:${layer.hasPaint}`;
}

// Every cells layer above the bottom, its cells and paint (an empty one is empty): adding a layer is an undo step, so an
// undo takes the layer away and a redo brings it back.
function everyLayer(project) {
  return project.layers.slice(1).filter((layer) => layer.kind === 'cells').map(({ id }) => [id, project.cellsOf(id), project.paintOf(id)])
    .map(([id, cells, paint]) => `${id}=${JSON.stringify([...cells].sort())}:${paint?.hasPaint ? layerHash(paint) : 0}`).join('|');
}

function docState(project, workspace) {
  return {
    layers: everyLayer(project),
    own: JSON.stringify(project.layers.slice(1).filter((layer) => layer.kind === 'cells').map((layer) => [layer.id, layer.chars ?? null]).sort()), // each cells layer's character settings
    baseOwn: `${project.charChoice}:${project.ditherStyle}:${project.dither}`, // the base's, the ones no settings change below touches
    editCells: JSON.stringify([...project.editCells].sort()),
    pins: JSON.stringify([...project.baseRecords.pins].sort()),
    shapes: JSON.stringify([...project.shapes].sort()),
    paint: layerHash(project.paintLayer),
    base: layerHash(project.baseLayer),
    sliders: JSON.stringify(project.sliderValues()),
    image: idOf(project.image),
    hasPaint: project.hasPaint,
    colors: `${workspace.editFgColor}/${workspace.editBgColor}`,
    grid: `${project.cols}x${project.rows}:${JSON.stringify(project.fit)}:${project.baseScale}`, // a resize is a step
  };
}

export async function snap(project, workspace, { forceRender = true } = {}) {
  await settle(project);
  const shown = cellsKey(project).join('|');
  // shown while a typing run was open under the Number palette, which holds still till the run ends (rendering.js:
  // composite). Read with shown: the run's pause (TYPING_PAUSE_MS) can end it during the full render below, on a slow
  // machine, and then shown is the held palette's and full the run's committed one.
  const held = !!project._stroke?.typing && project.quantize === 'count';
  let full = null;
  if (forceRender) {
    project.render();
    await settle(project);
    full = cellsKey(project).join('|');
  }
  // pick: the cells layer in use; with none left above the bottom, editId names no layer and its fields are empty (refusedNoCells)
  return { ...docState(project, workspace), pick: project.layerById(project.editId) ? project.editId : null, shown, held, full };
}

// Count the undoable depth by wrapping the history.
export function trackDepth(project) {
  const h = project.history;
  const t = { depth: 0, strokes: new Set() }; // strokes: the ids of the edits that became steps
  const push = h.push.bind(h), undo = h.undo.bind(h), redo = h.redo.bind(h), clear = h.clear.bind(h);
  h.push = (e) => { push(e); t.depth = Math.min(t.depth + 1, h.limit); if (e.stroke) t.strokes.add(e.stroke); };
  h.undo = () => { const ok = undo(); if (ok) t.depth--; return ok; };
  h.redo = () => { const ok = redo(); if (ok) t.depth++; return ok; };
  h.clear = () => { clear(); t.depth = 0; t.cleared = (t.cleared ?? 0) + 1; };
  return t;
}

const SLIDERS = [
  ['brightness', [60, 140, 180]], ['contrast', [70, 150]], ['saturation', [40, 160]], ['hue', [30, 200]],
  ['invert', [50, 100]], ['colorizeStrength', [40]], ['sharpen', [30]], ['edges', [2]], ['flatten', [3]], ['blur', [4]],
  ['levelsBlack', [40]], ['levelsWhite', [200]], ['levelsMid', [1.5]], ['posterize', [4]], ['threshold', [128]],
];
const CHARS = ['A', 'x', '█', '▀', ' ', '#', '漢'];
export const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffee00', '#ffffff', '#123456'];
const MODES = ['overwrite', 'insert', 'partial']; // typing's (workspace.typingMode)

export function makeActions(project, workspace, r, opts) {
  workspace.selectAllLayers = true; // selections reach every shown layer (off, only the picked one: far less for undo to get wrong)
  const pick = (a) => a[Math.floor(r() * a.length)];
  const int = (n) => Math.floor(r() * n);
  const rows = () => Math.floor(project.rows / 2);
  const rect = () => {
    const c0 = int(project.cols - 1), r0 = int(rows() - 1);
    return { c0, r0, c1: Math.min(project.cols - 1, c0 + 1 + int(8)), r1: Math.min(rows() - 1, r0 + 1 + int(6)) };
  };
  const layers = () => { // the shown cells layers (workspace.selectionIds), some of them, or the base alone
    const ids = workspace.selectionIds;
    return pick([ids, ids.filter(() => r() < 0.5), ['base']]);
  };
  const actions = {
    type: () => {
      const c = int(project.cols), rr = int(rows());
      for (let k = 0; k < 1 + int(4); k++) project.typeAt(Math.min(project.cols - 1, c + k), rr, pick(CHARS), { fg: pick(COLORS), bg: pick(COLORS) });
      project.commitEdit();
    },
    paint: () => {
      const x = int(project.cols), y = int(project.rows), color = pick(COLORS);
      const opacity = pick([100, 100, 50]);
      project.paintStroke(Array.from({ length: 1 + int(10) }, (_, k) => ({ x: x + k, y: y + (k % 3), alpha: pick([1, 1, 0.5]) })), color, { opacity });
      project.commitEdit();
    },
    erasePaint: () => {
      const x = int(project.cols), y = int(project.rows);
      project.eraseEditPixels(Array.from({ length: 1 + int(8) }, (_, k) => ({ x: x + k, y })).filter((p) => p.x < project.cols));
      project.commitEdit();
    },
    eraseBase: () => {
      const c = int(project.cols), rr = int(rows());
      project.beginEdit();
      project.eraseBase(Array.from({ length: 1 + int(4) }, (_, k) => ({ col: Math.min(project.cols - 1, c + k), row: rr })));
      project.commitEdit();
    },
    flip: () => {
      const c = int(project.cols), rr = int(rows());
      project.flipCell(c, rr); // on the layer in use
      project.commitEdit();
    },
    del: () => project.deleteSelection(rect(), layers()),
    copyPaste: () => {
      const block = project.copySelection(rect(), layers());
      project.pasteSelection(block, int(project.cols), int(rows()));
    },
    move: () => {
      const sel = rect(), ls = layers();
      let landed = sel;
      for (let k = 0; k < 1 + int(3) && landed; k++) landed = project.floatSelection(landed, ls, int(5) - 2, int(5) - 2);
    },
    mergeDown: () => project.mergeDown(workspace.pickedLayer, r() < 0.5 ? rect() : null), // the picked layer into the one under it
    makeArtLayer: () => { // the picked cells layer's drawing in a rect, into the vector layer above it (made there if missing)
      workspace.selection = rect();
      project.makeArtLayer();
    },
    mergeShapes: () => project.mergeShapes(r() < 0.5 ? [pick([...project.shapes.keys()])].filter(Boolean) : null),
    clearEdit: () => project.clearEditLayer(),
    slider: () => {
      const [key, values] = pick(SLIDERS);
      for (const v of values) project.setSlider(key, v);
      project.commitSliders(key);
    },
    typingRun: () => { // left open: the next edit, undo or the pause ends it
      const c = int(project.cols), rr = int(rows());
      let col = c;
      for (let k = 0; k < 1 + int(5); k++) {
        const op = int(6);
        if (op === 0) col -= project.backspaceAt(col, rr, { fg: '#aaaaaa', bg: '#000000' }, { mode: pick(MODES) });
        else if (op === 1) project.deleteAt(col, rr, { mode: pick(MODES) });
        else { const ch = pick(CHARS); if (project.typeAt(Math.min(col, project.cols - 1), rr, ch, { fg: pick(COLORS) }, { mode: pick(MODES) })) col = Math.min(project.cols - 1, col + (ch === '漢' ? 2 : 1)); }
      }
    },
    pasteFloat: () => { // the paste is a step and its moves another: the state between comes back
      const block = project.copySelection(rect(), layers());
      let landed = project.pasteSelection(block, int(project.cols), int(rows()));
      const between = docState(project, workspace);
      for (let k = 0; k < 1 + int(3) && landed; k++) landed = project.floatSelection(landed, layers(), int(5) - 2, int(5) - 2);
      return { between };
    },
    addShape: () => {
      const x = int(project.cols), y = int(project.rows), style = { fill: pick([...COLORS, null]), stroke: pick([null, ...COLORS]), width: pick([1, 2.5]) };
      const make = pick([rectShape, ellipseShape, (x0, y0, x1, y1, s) => polygonShape(x0, y0, x1, y1, 3 + int(5), s)]);
      project.addShape(make(x, y, x + 2 + int(12), y + 2 + int(10), style.fill || style.stroke ? style : { ...style, fill: '#ff0000' }));
    },
    moveShape: () => { // moved a few times in one edit: one step
      const key = pick([...project.shapes.keys()]);
      if (!key) return;
      const start = project.shapes.get(key), dx = r() * 8 - 4, dy = r() * 8 - 4;
      project.beginEdit();
      for (let k = 1; k <= 1 + int(3); k++) project.updateShapes([[key, transformed(start, r() < 0.7 ? translation(dx * k, dy * k) : rotation(0.3 * k, 10, 10))]]);
      project.commitEdit();
    },
    recolorShape: () => {
      const key = pick([...project.shapes.keys()]);
      if (key) project.updateShapes([[key, withShape(project.shapes.get(key), { fill: pick(COLORS) })]]);
    },
    gradient: () => { // a fill or stroke made a gradient, back, or a gradient's stop recolored
      const key = pick([...project.shapes.keys()]), shape = key && project.shapes.get(key);
      if (!shape) return;
      const slot = pick(['fill', 'stroke']), paint = shape[slot];
      const next = isGradient(paint) && r() < 0.5
        ? { ...paint, stops: paint.stops.map(([o, c], i) => [o, i === 0 ? pick(COLORS) : c]) }
        : fillAs(shape, pick(['solid', 'linear', 'radial']), { from: '#000000', to: pick(COLORS) }, slot);
      project.updateShapes([[key, withShape(shape, { [slot]: next })]]);
    },
    pasteShapes: () => { // copies of a few shapes, on top, as one step
      const shapes = [...project.shapes.values()].filter(() => r() < 0.5).slice(0, 3);
      if (shapes.length) project.addShapes(shapes);
    },
    pasteShapesAbove: () => { // a paste over a cells layer: copies on a vector layer of their own above it, as one step
      const shapes = [...project.shapes.values()].filter(() => r() < 0.5).slice(0, 2);
      if (shapes.length) project.addShapesAbove(shapes, null, project.editId);
    },
    deleteShape: () => {
      const keys = [...project.shapes.keys()];
      if (keys.length) project.deleteShapes(keys.filter(() => r() < 0.5).slice(0, 2));
    },
    joinShapes: () => {
      const keys = [...project.shapes.keys()];
      if (keys.length >= 2) project.joinShapes([pick(keys), pick(keys)]);
    },
    combineShapes: () => { // Add or Subtract
      const keys = [...project.shapes.keys()];
      if (keys.length >= 2) project.combineShapes([pick(keys), pick(keys)], pick(['add', 'subtract']));
    },
    separateShape: () => {
      const key = pick([...project.shapes].filter(([, s]) => s.more).map(([k]) => k));
      if (key) project.separateShape(key);
    },
    addSvg: () => { // a few shapes, one with a hole, as one step
      const x = Math.floor(r() * 20), y = Math.floor(r() * 20);
      project.addSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="${x}" y="${y}" width="12" height="8" fill="#ff0000"/>`
        + `<path d="M${x} ${y}h20v20h-20zM${x + 5} ${y + 5}h5v5h-5z" fill-rule="evenodd" stroke="#00ff00" stroke-linejoin="bevel"/></svg>`);
    },
    restackShape: () => { // a step, or to the front or back (ordered so a seed that once went forward still goes that way)
      const key = pick([...project.shapes.keys()]);
      if (key) project.restackShapes([key], pick(['forward', 'toFront', 'back', 'toBack']));
    },
    pen: () => { // a point at a time, some smooth, then closed, left open, ended by a commit, or taken back to none
      const x = int(project.cols - 10), y = int(project.rows - 10), n = 1 + int(5);
      for (let k = 0; k < n; k++) project.penPoint(x + r() * 10, y + r() * 10, r() < 0.4 ? { x: r() * 4 - 2, y: r() * 4 - 2 } : null);
      if (r() < 0.2) project.penBack();
      const end = int(4);
      if (end === 0) project.finishPen({ closed: true });
      else if (end === 1) project.finishPen({ closed: false });
      else if (end === 2) project.commitPending();
      else while (project._stroke?.pen) project.penBack();
    },
    line: () => { // Edit Mode's Alt+arrows on the layer in use (the base too): a line or column put in or taken out
      const row = int(rows()), col = int(project.cols);
      let between = null;
      if (r() < 0.4) { // first Insert typing at the row's last cell and then near it, pushing it past the edge, which the layer remembers
        project.commitPending();
        for (let k = 0; k < 2 + int(2); k++) project.typeAt(project.cols - 1 - (k && int(3)), row, pick(CHARS), { fg: pick(COLORS) }, { mode: 'insert' });
        between = docState(project, workspace); // the typing run, a step of its own once the line step ends it
      }
      const at = r() < 0.5 ? { row, col } : { row: int(rows()), col: int(project.cols) };
      pick([() => project.insertLine(at.row), () => project.deleteLine(at.row), () => project.insertColumn(at.col), () => project.deleteColumn(at.col)])();
      return { between };
    },
    reset: () => (r() < 0.5 ? project.resetSliders() : project.resetGroup(pick(['transform', 'adjust', 'effects']))),
    resize: () => { // Dimensions: a canvas resize (something's drawn), the lock on or off, now and then past MAX_LAYER_DIM
      project.setAspectLock(r() < 0.5);
      if (r() < 0.15) {
        project.setAspectLock(false);
        project.updateRows(2100); // past MAX_LAYER_DIM at the paint's scale (2): resampled, and undo puts its pixels back
      } else if (r() < 0.5) project.updateCols(pick([30, 40, 50, 56]));
      else project.updateRows(pick([30, 40, 50, 56]));
    },
    addLayer: () => { // a cells layer above the pick, up to two above the bottom
      if (cellsLayers(project).length < 2) project.addLayer('cells', workspace.pickedLayer);
    },
    pickLayer: () => cellsLayers(project).length && workspace.pickLayer(pick(cellsLayers(project))),
    pickBase: () => workspace.pickLayer('base'), // the tools draw on the base
    deleteLayer: () => { // a cells layer above the bottom, the last one too (then nothing draws on the edit layer's fields)
      if (cellsLayers(project).length) project.deleteLayer(pick(cellsLayers(project)));
    },
    duplicateLayer: () => { // up to three above the bottom; the copy is picked
      if (cellsLayers(project).length < 3) project.duplicateLayer(pick(cellsLayers(project)));
    },
  };
  if (opts.async) {
    actions.mergeIntoPicture = async () => project.mergeIntoPicture(r() < 0.5 ? rect() : null);
    actions.mergeShapesIntoPicture = async () => { // a vector layer on the bottom, its shapes into the picture
      const layer = project.layers[1];
      if (layer?.kind === 'vector') await project.mergeShapesIntoPicture(layer.id);
    };
    actions.bake = async () => {
      if (!project.canBake) { project.setSlider('brightness', 130); project.commitSliders('brightness'); return; }
      await project.bake();
    };
  }
  return actions;
}


const cellsLayers = (project) => project.layers.slice(1).filter((layer) => layer.kind === 'cells').map((layer) => layer.id);

// A state's pick back before it's compared: undo and redo don't change the pick, and a whole-layer step writes the layer in use.
export function pickOf(project, workspace, state) {
  if (state.pick && state.pick !== project.editId && project.layerById(state.pick)) workspace.pickLayer(state.pick);
}

// The stack of expected states, kept in step with the history. An open typing run is on the stack
// (provisionally) but not yet in the history; it becomes a step when committed, if it changed anything.
// between: the document's state between an action's two steps (a paste, then its moves; typing, then a line step), when
// it has two.
export function account(stack, s, d, project, acc, between, t) {
  const nowOpen = !!project._stroke?.typing;
  if (acc.open && !nowOpen) { // the run was committed by this step
    acc.open = false;
    if (t.strokes.has(acc.id)) d--; // its step
    else stack.pop(); // it changed nothing (a Backspace or Delete on an empty row): no step, whatever the action added
  }
  if (nowOpen && !acc.open) {
    if (d === 1) stack.push(s); // (cannot know the state between; rare)
    stack.push(s);
    acc.open = true;
    acc.id = project._stroke.id;
    return d > 1 ? `depth ${d}` : null;
  }
  if (nowOpen && acc.open && d === 0) { stack[stack.length - 1] = s; return null; }
  if (d === 2 && between) stack.push({ pick: s.pick, ...between }, s); // the pick the action ran on (a pickBase after it changes s's)
  else if (d === 1) stack.push(s);
  else if (d === 0) stack[stack.length - 1] = s; // a no-op (or a float run replacing its step)
  else return `depth changed by ${d}`;
  return null;
}
export function closeRun(stack, project, t, acc) {
  if (!acc.open) return;
  const before = t.depth;
  project.commitPending();
  if (t.depth === before) { const top = stack.pop(); stack[stack.length - 1] = top; }
  acc.open = false;
}

// The actions with a fuzz of their own, left out of the runs that draw from every action: one more name there changes
// what every seed draws, and the seeds that once failed would no longer replay what failed.
const OWN_RUNS = ['pickBase', 'resize', 'line', 'pasteShapesAbove', 'mergeShapesIntoPicture'];

// Run a seeded sequence; return a description of the first mismatch, or null.
export async function fuzz(seed, { quantize = 'none', renderStyle = 'ansi', steps = 20, async = true, forceRender = true, only = null } = {}) {
  const { project, workspace } = await createTestApp();
  await drawnDocument(project, workspace, { cols: 40, rows: 40, quantize });
  project.renderStyle = renderStyle;
  await settle(project);
  project.clearHistory();
  const t = trackDepth(project);
  const r = rng(seed);
  const actions = makeActions(project, workspace, r, { async });
  const names = only ?? Object.keys(actions).filter((name) => !OWN_RUNS.includes(name)); // the base picked: the layers fuzz's; Dimensions, lines and the vector layer steps: their own (a new action would change every seed's run)
  const stack = [await snap(project, workspace, { forceRender })];
  const log = [];
  const acc = { open: false };
  let redoBy = null; // the action that left the redo tail there is, if any
  for (let i = 0; i < steps; i++) {
    const name = names[Math.floor(r() * names.length)];
    const before = t.depth, hadRedo = project.canRedo;
    const done = await actions[name]();
    if (!project.canRedo) redoBy = null;
    else if (!hadRedo) redoBy = name;
    const s = await snap(project, workspace, { forceRender });
    let d = t.depth - before;
    log.push(`${name}(${d >= 0 ? '+' : ''}${d})`);
    if (globalThis.__debug) console.log(i, name, d, 'stroke', !!project._stroke, project._stroke?.typing, 'cells', JSON.stringify([...project.editCells.keys()]), 'strokeCells', project._stroke && JSON.stringify([...project._stroke.editCells.keys()]));
    if (t.cleared) return { seed, log, problem: 'history cleared mid-run' };
    const err = account(stack, s, d, project, acc, done?.between, t);
    if (err) return { seed, log, problem: err };
    // a shown state should match a full render of the same document; not when it was shown while a typing run was open
    // under the Number palette, which counts the characters typed but holds still through an open edit (rendering.js:
    // composite) and is picked when it ends (snap: held)
    if (forceRender && !s.held && s.shown !== s.full && realDiff(s.shown, s.full)) return { seed, log, problem: `step ${i} ${name}: shown cells differ from a full render`, diff: diffCells(s.shown, s.full) };
  }
  closeRun(stack, project, t, acc);
  // A move run that came back where it started undid its step and left it redoable (floatSelection): a redo tail a move
  // left, and still there after undoing and redoing everything. Any other action's is a failure.
  const tail = project.canRedo && redoBy === 'move';
  // a run still open on the last step (typing, held above) is checked once it's closed
  const end = await snap(project, workspace, { forceRender });
  if (forceRender && end.shown !== end.full && realDiff(end.shown, end.full)) return { seed, log, problem: 'after closeRun: shown cells differ from a full render', diff: diffCells(end.shown, end.full) };
  const compare = (a, b) => Object.keys(a).filter((k) => k !== 'shown' && k !== 'held' && a[k] !== b[k] && !(k === 'full' && !forceRender));
  // undo all the way
  for (let i = stack.length - 2; i >= 0; i--) {
    project.undo();
    pickOf(project, workspace, stack[i]);
    const s = await snap(project, workspace, { forceRender });
    const bad = compare(stack[i], s);
    if (bad.length) return { seed, log, problem: `undo to state ${i}: ${bad.join(',')} differ`, diff: bad.includes('full') ? diffCells(stack[i].full, s.full) : null, want: pickKeys(stack[i], bad), got: pickKeys(s, bad) };
  }
  if (project.canUndo) return { seed, log, problem: 'canUndo still true at the start' };
  for (let i = 1; i < stack.length; i++) {
    project.redo();
    pickOf(project, workspace, stack[i]);
    const s = await snap(project, workspace, { forceRender });
    const bad = compare(stack[i], s);
    if (bad.length) return { seed, log, problem: `redo to state ${i}: ${bad.join(',')} differ`, diff: bad.includes('full') ? diffCells(stack[i].full, s.full) : null, want: pickKeys(stack[i], bad), got: pickKeys(s, bad) };
  }
  if (project.canRedo !== tail) return { seed, log, problem: `canRedo ${project.canRedo} at the end` };
  return null;
}

// Differences other than a char on a cell whose fg and bg are one color (an erased cell's pin shows
// only after a full render: known, invisible).
function realDiff(a, b) {
  const x = a.split('|'), y = b.split('|');
  return x.some((c, i) => c !== y[i] && !(c.slice(-14) === y[i]?.slice(-14) && c.slice(-14, -7) === c.slice(-7)));
}
export const pickKeys = (o, keys) => Object.fromEntries(keys.filter((k) => k !== 'full').map((k) => [k, String(o[k]).slice(0, 300)]));
export function diffCells(a, b) {
  const x = a.split('|'), y = b.split('|');
  const out = [];
  for (let i = 0; i < Math.max(x.length, y.length) && out.length < 6; i++) if (x[i] !== y[i]) out.push(`#${i}(c${i % 40},r${Math.floor(i / 40)}): ${x[i]} vs ${y[i]}`);
  return `${out.length} shown: ${out.join('; ')}`;
}

// A few seeds by default, the ones that once failed (a removed pin kept showing: sync 18, 28, 29;
// bake+merge 7; a shape edit after a typing run left open, a base restored by undo drawn under a shape a
// shade apart: shapes 6; a gradient stroke drawn a shade apart from one render to the next: shapes 4; paint from
// before a typing run shown unsnapped: count 23; an art layer made while a typing run was open, its step recorded before
// the typing's: layers 19; a shape edit once the only cells layer was deleted, no step at all: sync 20; a typing run
// that changed nothing, ended by a paste, counted as a step: bake+merge 1; a resample's undo putting back the canvases
// it was made with, not the ones a canvas resize since had drawn them onto: Dimensions 12); VITE_FUZZ_SEEDS=n runs
// seeds 1..n (30 takes about nine minutes), VITE_FUZZ_ONLY=6,23 just those.
const FUZZ_SEEDS = Number(import.meta.env?.VITE_FUZZ_SEEDS ?? 0);
const ONLY_SEEDS = import.meta.env?.VITE_FUZZ_ONLY?.split(',').map(Number);
export const seeds = (failed) => ONLY_SEEDS ?? (FUZZ_SEEDS ? Array.from({ length: FUZZ_SEEDS }, (_, i) => i + 1) : failed);
