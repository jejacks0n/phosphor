// The grid and what's drawn on it: the grid's size (rescale or canvas resize), the paint and base
// layers following it, full renders and partial recomposites, and the cells the views show. Owns
// _renderQueued and _rendering (a render on its way, which tests wait on), _rendered (the params it used), _layerGrid
// (the grid the layers were last sized to) and _gridRun (the grid step a change a moment later extends).
// The renderer's pipeline converts the lower group (ProjectStore.lowerGroup) into lowerCells, and every layer above it is
// laid over those cell by cell (Renderer.composeUpper): an edit on an upper layer touches only its cells (recomposeUpper),
// and never runs the pipeline.
import PaintLayer, { resizeTransform } from '@/document/PaintLayer.js';
import ShapeLayer from '@/document/ShapeLayer.js';
import { remapBaseRecords, remapPins, scaledPins, trailFollows } from '@/document/baseRecords.js';
import { croppedCellData, layerRecords, withLayerRecords } from '@/document/cellData.js';
import { shownShapes } from '@/document/followers.js';
import { hasArtWithin, isGroup, parentOf } from '@/document/groups.js';
import { isArt } from '@/document/artLayers.js';
import { lowerGroup } from '@/document/layerInfo.js';
import { cellKey, isFrozen, isPaintBlock, parseKey } from '@/document/editCells.js';
import { isShapeKey, transformed, translation } from '@/document/shapes.js';
import { fitCells } from '@/lib/BitmapFont.js';
import { ctx2d, fitRect } from '@/lib/Canvas.js';
import { charRowsOf, isWideChar, layoutWide, layoutWideRows, gridFits, lockedGrid, maxColsBeside, maxRowsBeside, MAX_COLS } from '@/lib/Cells.js';
import { isUniform, workingScale } from '@/lib/ImageProcessor.js';
import { baseParams } from '@/store/settings.js';
import { NUDGE_MS, boundsOf, bytesHeld, checkSlider, fitHeld, layerBox, lowerEdits, lowerPaint, putStack, stackState, useBase, recordsKept } from '@/store/project/shared.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { toast } from '@/composables/useToast.js';
import { busyMessage, busyWhile } from '@/composables/useBusy.js';
import { t } from '@/i18n';
import { markRaw, toRaw, watch } from 'vue';

// The renderer's upper layers, as the stack is now: each upper cells layer's cells and paint, each upper vector layer's
// own ShapeLayer (none yet while it never had a shape), each with its own params (layerParams: its character settings).
function upperOf(project) {
  const own = project.layerParams;
  return project.lowerGroup.upper.map((id) => (project.layerById(id).kind === 'vector'
    ? { id, kind: 'vector', layer: project._upperShapes.get(id) ?? null, params: own.get(id) }
    : { id, kind: 'cells', cells: project.cellsOf(id), paint: project.paintOf(id), params: own.get(id) }));
}

// What the Number palette counts over the picture (Renderer.everyLayer): the stack as it would show with every eye open,
// so showing or hiding a layer never changes the palette. The layers that show are handed over as they're drawn; a
// hidden vector layer (or the base's shapes with something under them hidden) is drawn by a scratch ShapeLayer made only
// here. None (the output alone) for other palettes, while everything shows and nothing is above the lower group, and
// inside an art layer, where the edit layer's fields aren't its own.
// ponytail: a scratch ShapeLayer draws its shapes whole on every recount; keep them per layer if that's slow.
function countedLayers(project) {
  const { layers } = project;
  if (project.quantize !== 'count' || !project._shapeLayer || project._artInside) return [];
  const all = lowerGroup(layers, project.baseChars), shown = project.lowerGroup;
  // Characters, on a layer or pinned on the base, count only the colors that show, which the output doesn't know
  if (!all.upper.length && !layers.some((layer) => layer.hidden) && !(all.cells && project.cellsOf(all.cells).size) && !project.baseRecords.pins.size) return [];
  let byLayer = null; // the shapes each vector layer draws, made when a scratch layer needs them
  const shapesOn = (ids) => {
    byLayer ??= [...shownShapes(project.shapes, project.pixelAspect)];
    return new Map(byLayer.filter(([, shape]) => ids.includes(shape.layer ?? 'vector')));
  };
  let lower = project._shapeLayer;
  if (project.layerHidden('base') || shown.vectors.join() !== all.vectors.join()) {
    lower = new ShapeLayer(project.baseLayer);
    lower.set(shapesOn(all.vectors), (shape) => layers.findIndex((layer) => layer.id === (shape.layer ?? 'vector')), project.pixelAspect);
  }
  const counted = [{ layer: lower.drawsShapes ? lower : project.baseLayer }];
  if (all.cells) counted.push({ paint: project.paintOf(all.cells), cells: project.cellsOf(all.cells) });
  for (const id of all.upper) {
    if (project.layerById(id).kind === 'cells') counted.push({ paint: project.paintOf(id), cells: project.cellsOf(id) });
    else if (shown.upper.includes(id)) counted.push({ layer: project._upperShapes.get(id) });
    else {
      const alone = new ShapeLayer(null);
      alone.grid(project.cols, project.rows, project.paintLayer.scale); // as syncShapeLayers grids an upper vector layer
      alone.set(shapesOn([id]), null, project.pixelAspect);
      counted.push({ layer: alone });
    }
  }
  return counted;
}

// The cells under grid pixels, each once, as indexes into the cells.
// rows with those of the cells the last compose laid over again past the ones it was asked for: an upper layer's own
// Floyd–Steinberg worked out again (Renderer.settled).
function settledRows(project, rows) {
  for (const i of project.renderer.settled ?? []) rows.add(Math.floor(i / project.cols));
  return rows;
}

// Floyd–Steinberg owed its settling after an edit: the base's under By shape (Renderer.settleBase), then an upper layer's
// own (Renderer.owed), each worked out again over every cell it reaches once edits pause for SETTLE_PAUSE, a slice of
// SETTLE_SLICE ms at a time so the page keeps answering, and laid when it's done. Another walk or composite coming between
// drops it, and the pause starts again. _settling says one is still to come (tests wait on it, as on a render).
const SETTLE_PAUSE = 250, SETTLE_SLICE = 8;
function settleLater(project) {
  clearTimeout(project._settleTimer);
  project._settling = true;
  project._settleTimer = setTimeout(() => settleOwed(project), SETTLE_PAUSE);
}
function settleOwed(project) {
  const { renderer } = project, lower = project.lowerCells, composed = project.composedCells;
  if (project._stroke) return settleLater(project); // an edit's open: its end composes, and owes again
  const base = renderer.settleBase();
  if (base) {
    const slice = () => {
      const changed = base.step(SETTLE_SLICE);
      if (changed === undefined) return void (project._settleTimer = setTimeout(slice, 0));
      if (changed) layBase(project, changed);
      clearTimeout(project._settleTimer); // its laying may have owed an upper layer's (overLower), worked out now
      settleOwed(project); // the upper layers' now, or the base's again after what came between
    };
    return slice();
  }
  const steps = lower.length && lower.length === composed.length && renderer.settleOwed(lower, renderer.palette, composed);
  if (!steps) return void (project._settling = false);
  const slice = () => {
    const cells = project.lowerCells === lower && project.composedCells === composed ? steps.step(SETTLE_SLICE) : steps.cancel();
    if (cells === undefined) return void (project._settleTimer = setTimeout(slice, 0));
    if (cells) project.setCells(cells, settledRows(project, new Set()));
    if (renderer.owed.size) settleLater(project);
    else project._settling = false;
  };
  slice();
}

// The base's settled cells (Renderer.settleBase) laid: those that came out otherwise, with what's over them.
function layBase(project, changed) {
  const { cols } = project;
  if (changed.length) project.recompose(changed.map((i) => ({ x: i % cols, y: 2 * Math.floor(i / cols) })));
}

// Settings changes render again (EditWorkspace.vue, and the tests' app): the drawing's params, or a layer's own character
// settings (a layer added or gone draws itself, and a rename keeps its params). Not to params the same as those the render
// on its way, or the last, used (_rendered): its ensureLayer can move the base's scale (a first render, a restore, a resize
// past MAX_LAYER_DIM), which makes processParams and every layer's params anew. A plugin solver's options are made anew
// with them, so they're compared by value. Choosing a plugin solver, or changing one of its options, resolves the layer
// whole, which can take a while, as a new character set or font does on a large drawing (half a second at the limit):
// the busy note goes up first (solving). Returns what stops it.
// The plugin filters that run are made anew too, and compared by what changes their passes: each one's ref, script and values.
const filtersKey = (list) => JSON.stringify(list.map(({ ref, hash, values }) => [ref, hash, values]));
const sameValue = (key, a, b) => a === b || (key === 'solverOptions' && JSON.stringify(a) === JSON.stringify(b)) || (key === 'pluginFilters' && filtersKey(a) === filtersKey(b));
const sameParams = (a, b) => !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((key) => sameValue(key, a[key], b[key]));
const solving = (now, rendered) => !!rendered && (now.chars !== rendered.chars || now.font !== rendered.font
  || (!!now.solver && (now.solver !== rendered.solver || !sameValue('solverOptions', now.solverOptions, rendered.solverOptions))));
export function followParams(project) {
  const render = (busy) => project.render(busy ? { busy: t('busy.solving') } : undefined);
  const stops = [
    watch(() => project.processParams, (now, was) => {
      const rendered = project._rendered?.params;
      if (now === was || !sameParams(now, rendered)) render(solving(now, rendered)); // the same object: changed inside
    }, { deep: true }),
    watch(() => project.layerParams, (now, was) => {
      const rendered = project._rendered?.layers, changed = [...now].filter(([id, params]) => was.has(id) && was.get(id) !== params && !sameParams(params, rendered?.get(id)));
      if (changed.length) render(changed.some(([id, params]) => solving(params, rendered?.get(id))));
    }),
  ];
  return () => {
    stops.forEach((stop) => stop());
    clearTimeout(project._settleTimer); // a settling owed goes with the app it was owed in
    project._settling = false;
  };
}

// Every layer a grid change reaches: each cells layer's paint (the one in use's, and those waiting in _layerData) and the base's.
const gridPaints = (project) => [...new Set([project.paintLayer, project.baseLayer, ...[...project._layerData.values()].map((data) => data.paintLayer)])].filter(Boolean);

// The grid step a change now extends (ensureLayer): the last step, made a moment ago on this frame, with nothing since.
function gridRun(project) {
  const run = project._gridRun;
  return run && run.entry === project.history.last && run.version === project.history.version && run.frame === toRaw(project.currentFrame) && Date.now() - run.at < NUDGE_MS ? run : null;
}

// The grid's size as a grid step's side has it: set with _layerGrid, so ensureLayer has nothing to follow.
function putGridSize(project, { cols, rows }) {
  project.cols = cols;
  project.rows = rows;
  project._layerGrid = { cols, rows };
}

// What a grid change that resamples or rescales replaces, and what it leaves: the grid, the fit, the base's scale and
// records, and each layer's canvas (by the layer: its object stays, whichever layer is in use).
const paintStates = (project) => new Map(gridPaints(project).map((paint) => [paint, paint.gridState()]));
function gridState(project, grid) {
  return { ...grid, fit: project.fit && { ...project.fit }, baseScale: project.baseScale, records: project.baseRecords, scale: project.paintLayer.scale, paints: paintStates(project) };
}

// gridState's state put back. A layer's paint made since (picked with none, or its first paint) is empty, and follows.
function putGridState(project, state) {
  const fit = project.fit;
  putGridSize(project, state);
  for (const paint of gridPaints(project)) {
    const held = state.paints.get(paint);
    if (held) paint.putGrid(held);
    else paint.resize(state.cols, state.rows, fit, state.fit, state.scale);
  }
  project.fit = state.fit && { ...state.fit };
  project.baseScale = state.baseScale;
  project.setBaseRecords(state.records);
}

// The cells under grid pixels, each once in the order the pixels first reach it, and their rows (rows, when given, gets
// them). A byte a cell marks those seen: a fill comes with a million pixels.
function cellsUnder(pixels, cols, rows = null) {
  let most = 0;
  for (const { x, y } of pixels) most = Math.max(most, (y >> 1) * cols + x, y >> 1);
  const indexes = [], seen = new Uint8Array(most + 1), lines = new Uint8Array(most + 1);
  for (const { x, y } of pixels) {
    const row = y >> 1, i = row * cols + x;
    if (rows && !lines[row]) { lines[row] = 1; rows.add(row); }
    if (!seen[i]) { seen[i] = 1; indexes.push(i); }
  }
  return indexes;
}

// Whether the aspect lock holds a size change, with the grid's shape kept first (aspectRatio): the one it kept before
// while the grid still has it, the picture's own while the grid is at that (neither rounded to whole cells), or the
// grid's own when it's left both (unlocked, animation on, an older file). It holds after drawing too: a canvas resize
// keeps the shape as a rescale does. Not with animation on. Shapes in grid pixels (gridRatio: the picture's in the
// drawing's cells). A side effect: it writes aspectRatio (0, or cols / rows) when the grid has left the kept shape.
function locked(project) {
  if (!project.aspectLock || !project.image || project.hasFrames) return false;
  const fits = (ratio) => { const at = lockedGrid(project.cols, ratio); return at.cols === project.cols && at.rows === project.rows; };
  if (!fits(project.lockRatio)) project.aspectRatio = fits(project.gridRatio) ? 0 : project.cols / project.rows;
  return true;
}

// A size the lock held smaller than the grid could be without it: a toast says why, or the field only snaps back.
const heldByLock = (project) => toast(t('panel.sizeLocked', { cols: project.cols, rows: project.rows }));

// Crop's parts. Cells keyed 'col,row' moved dc, dr, and those that leave a cols x lines grid gone; a frame's changes hold
// shapes too (by their keys), moved by m. Every shape in no group moves, a follower too (it's placed on its path, which
// moves with it), and every group in none: what's in a group is in its space (records: the frame's, as it shows), so it
// comes along.
function croppedCells(cells, dc, dr, cols, lines, m, records) {
  const out = new Map();
  for (const [key, value] of cells) {
    if (isShapeKey(key)) {
      out.set(key, value.cell && !parentOf(records, key) ? { ...value, cell: transformed(value.cell, m) } : value);
      continue;
    }
    const { col, row } = parseKey(key), c = col + dc, r = row + dr;
    if (c >= 0 && r >= 0 && c < cols && r < lines) out.set(cellKey(c, r), value);
  }
  return out;
}
// remapLayers' vector layers with a box: the shapes, each vector layer's records in no group moved from its box as drawn
// (drawn, its layerBox) to the box answered (both as pixels, a fit in grid pixels), by a scale on each axis and a move;
// a group's members come along in its space, and a follower scaled with the rest, its place still its path's (as a
// crop moves one). A layer with an art layer in it
// only moves, by whole cells, to the box's corner, as the Select tool moves one (its size isn't taken). Stroke widths
// stay as they are, as they do when shapes are scaled. null when no vector layer has a box.
function vectorsBoxed(project, drawn, answerOf, pixels) {
  const records = project.shapes, layers = project.layers.filter(({ id, kind }) => kind === 'vector' && answerOf(id)?.scale && drawn.get(id));
  if (!layers.length) return null;
  const next = new Map(records);
  for (const { id } of layers) {
    const from = pixels(drawn.get(id)), to = pixels(answerOf(id).scale);
    const mine = [...records].filter(([key, record]) => (record.layer ?? 'vector') === id && !parentOf(records, key));
    const cells = mine.some(([key, record]) => isArt(record) || (isGroup(record) && hasArtWithin(records, key)));
    const sx = to.dw / from.dw, sy = to.dh / from.dh;
    const w = cells ? translation(to.dx - from.dx, 2 * Math.round((to.dy - from.dy) / 2) + 0)
      : [sx, 0, 0, sy, to.dx - from.dx * sx + 0, to.dy - from.dy * sy + 0];
    for (const [key, record] of mine) next.set(key, transformed(record, w));
  }
  return next;
}
const croppedShapes = (shapes, m) => new Map([...shapes].map(([key, shape]) => [key, parentOf(shapes, key) ? shape : transformed(shape, m)]));

// The picture's fit after a crop that starts at grid pixel (x, y), onto cols x rows: a one-color picture (a blank
// canvas's) fills the new grid; another stays whole, moved by whole grid pixels, so every cell in the crop keeps its
// colors (the pipeline reads a fit in whole grid pixels). What's outside the crop is kept, past the edge, so a later
// change of size or font holds the grid rather than refitting the picture (fitHeld).
const croppedFit = (project, x, y, cols, rows) => (isUniform(project.image) ? project.fitFor(cols, rows) : { ...project.fit, dx: project.fit.dx - x, dy: project.fit.dy - y });

// The rulers' guides and zero after a crop that moved the drawing dc columns and dr rows onto cols x lines cells: the
// guides off it gone, and a zero on or past its edge back to 0 (for mirror mode, the middle).
function croppedGuides({ guides, rulerZero }, dc, dr, cols, lines) {
  const kept = guides.map((g) => ({ ...g, pos: g.pos + (g.axis === 'v' ? dc : dr) })).filter((g) => g.pos >= 0 && g.pos <= (g.axis === 'v' ? cols : lines));
  const zero = (pos, d, most) => (pos && pos + d > 0 && pos + d < most ? pos + d : 0);
  return { guides: kept, zero: { x: zero(rulerZero.x, dc, cols), y: zero(rulerZero.y, dr, lines) } };
}

// remapLayers' parts. A map gives each cell of a cols-wide grid the drawn cell (row × drawnCols + col) it copies, or -1.
// A cells layer's entries moved by it: a wide character's lead its trail doesn't follow (trailFollows) is a space, as it
// can't show whole.
function remappedCells(cells, map, drawnCols, cols) {
  const out = new Map();
  map.forEach((from, i) => {
    const entry = from < 0 ? null : cells.get(cellKey(from % drawnCols, Math.floor(from / drawnCols)));
    if (!entry) return;
    const whole = !entry.char || !isWideChar(entry.char) || trailFollows(map, i, drawnCols, cols);
    out.set(cellKey(i % cols, Math.floor(i / cols)), whole ? entry : Object.freeze({ ...entry, char: ' ' }));
  });
  return out;
}

// A scaled cells layer's entries (remapLayers' box: its paint refit from from into to, grid pixels as fits) on a cols x
// lines grid. A character of someone's own stays in its cell; paint's (docs/model.md R1) go as Resize's (selection.js
// scaleBlock): a frozen cell's pin drops with the paint it stood over, and a paint block goes to each cell of the box
// whose pixels under their middles come from its cell, where the paint shows (paint, already refit).
function scaledCells(cells, from, to, paint, cols, lines) {
  const out = new Map([...cells].filter(([, entry]) => !isPaintBlock(entry) && !isFrozen(entry)));
  if (out.size === cells.size) return cells;
  const sx = (X) => from.dx + Math.min(from.dw - 1, Math.floor(((X - to.dx + 0.5) * from.dw) / to.dw));
  const sy = (Y) => from.dy + Math.min(from.dh - 1, Math.floor(((Y - to.dy + 0.5) * from.dh) / to.dh));
  for (let row = Math.max(0, Math.floor(to.dy / 2)); row < Math.min(lines, Math.ceil((to.dy + to.dh) / 2)); row++) {
    for (let col = Math.max(0, to.dx); col < Math.min(cols, to.dx + to.dw); col++) {
      const key = cellKey(col, row);
      if (out.has(key) || !(paint.pixelAt(col, 2 * row) || paint.pixelAt(col, 2 * row + 1))) continue;
      const entry = [2 * row, 2 * row + 1].filter((Y) => Y >= to.dy && Y < to.dy + to.dh).map((Y) => cells.get(cellKey(sx(col), Math.floor(sy(Y) / 2)))).find(Boolean);
      if (isPaintBlock(entry)) out.set(key, entry);
    }
  }
  return out;
}

// A layer's state (putGrid's) on grid, at scale k: each cell's k x 2k pixels copied from source's (a canvas holding the
// drawn grid at k) cell its map names, read once and written once. A -1 is clear, or black when opaque (the base's).
function remappedGrid(source, k, map, drawnCols, { cols, rows }, opaque) {
  const sw = source.width, from = ctx2d(source).getImageData(0, 0, sw, source.height).data;
  const w = cols * k, out = new ImageData(w, rows * k), to = out.data, run = 4 * k;
  if (opaque) for (let i = 3; i < to.length; i += 4) to[i] = 255;
  map.forEach((cell, i) => {
    if (cell < 0) return;
    const sx = (cell % drawnCols) * k, sy = Math.floor(cell / drawnCols) * 2 * k, tx = (i % cols) * k, ty = Math.floor(i / cols) * 2 * k;
    for (let y = 0; y < 2 * k; y++) {
      const at = 4 * ((sy + y) * sw + sx);
      to.set(from.subarray(at, at + run), 4 * ((ty + y) * w + tx));
    }
  });
  let hasPaint = opaque;
  for (let i = 3; i < to.length && !hasPaint; i += 4) hasPaint = to[i] > 0;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: out.height });
  ctx2d(canvas).putImageData(out, 0, 0);
  return { cols, rows, scale: k, canvas, hasPaint };
}

export const renderingActions = {
  updateCols(val) {
    let num = parseInt(val);
    if (num < 1) return void toast(t('panel.sizeMin'));
    if (isNaN(num)) return;

    if (locked(this)) {
      const unlocked = Math.min(num, maxColsBeside(this.rows));
      this.$patch(lockedGrid(num, this.lockRatio));
      if (this.cols < unlocked) heldByLock(this);
    } else {
      this.cols = Math.min(num, this.hasFrames ? this.maxCols : maxColsBeside(this.rows));
    }
  },

  // Both sides in one change (rows in pixel rows): the render service's size (renderRequest). One side at a time would
  // hold the columns to what the old rows leave room for. Rows are held to what the columns allow; with the aspect lock
  // on, it keeps the new shape (locked).
  updateSize(cols, rows) {
    if (!(cols >= 1 && rows >= 1)) return void toast(t('panel.sizeMin'));
    this.cols = Math.min(Math.floor(cols), MAX_COLS);
    this.rows = Math.min(Math.floor(rows), this.hasFrames ? this.maxRows : maxRowsBeside(this.cols));
    locked(this);
  },

  // The aspect lock on or off. Turned on, it keeps the shape the grid has now (locked).
  setAspectLock(on) {
    this.aspectLock = on;
    locked(this);
  },

  updateRows(val) {
    let num = parseInt(val);
    if (num < 1) return void toast(t('panel.sizeMin'));
    if (isNaN(num)) return;

    if (locked(this)) {
      const cols = Math.max(1, Math.round(num * this.lockRatio)), unlocked = Math.min(num, maxRowsBeside(this.cols));
      this.$patch(gridFits(cols, num) ? { cols, rows: num } : lockedGrid(cols, this.lockRatio));
      if (this.rows < unlocked) heldByLock(this);
    } else {
      this.rows = Math.min(num, this.hasFrames ? this.maxRows : maxRowsBeside(this.cols));
    }
  },

  // Create the paint and base pixel layers on first use, and follow grid changes. With anything drawn (on a layer, or the
  // base's pins and own pixels), a step to undo that's tied to where things are (resizesCanvas), or a picture that runs past
  // the edge (a crop's: fitHeld), a grid change is a canvas resize:
  // the image and every layer stay where they are, and the grid gains or loses cells at the right and bottom (what's
  // past the edge is kept, for when it grows back), so every undo step still fits. Otherwise it rescales: the image
  // refits the grid, and the base's own pixels (hard-edged) and pins move with it. The base layer is at the pipeline's processing scale
  // (the new grid's, on a rescale), and the pipeline keeps that scale while it exists.
  // The change is one undo step (gridOp), and the steps before it stay. A canvas resize that keeps every layer's scale
  // only adds room, so its undo puts the grid back and leaves the layers as they are. One that resamples them (past
  // MAX_LAYER_DIM), or a rescale, holds each layer's canvas as it was (PaintLayer.gridState) to put back whole, never
  // resized back; it's a whole-layer step, since the strokes before it don't fit the new layers. In a room the new grid
  // goes to everyone as the whole document and isn't a step (drawing/host.js), so the steps it no longer fits go.
  ensureLayer() {
    if (!this.image) return;
    const { cols, rows } = this;
    if (!this.paintLayer) {
      this.fit ??= this.fitFor(cols, rows);
      useBase(this, markRaw(new PaintLayer({ cols, rows, scale: this.baseScale ?? this.processingScale(), smooth: false })));
      // A new drawing paints at the base's scale, so every layer is the same pixels (docs/model.md R7); a file keeps its own.
      this.paintLayer = markRaw(new PaintLayer({ cols, rows, scale: this.paintScale ?? this.baseLayer.scale }));
      this.syncShapeLayers();
      this.baseScale = this.baseLayer.scale;
      this._layerGrid = { cols, rows };
      return;
    }
    if (this._layerGrid.cols === cols && this._layerGrid.rows === rows) return;
    const was = this._layerGrid, cropped = fitHeld(this, was.cols, was.rows); // a crop's picture: the grid holds, as with something drawn
    this._layerGrid = { cols, rows };
    if (this._artInside) this.leaveArt(); // stepped into an art layer: out first, its edits kept (on the old layers)
    this.commitPending(); // an open edit (a typing run) was recorded on the old layers
    // A run of changes a moment apart with nothing between (the stepper's arrows, held) is one step, as a run of nudges on
    // a slider is (sliders.js): its after goes as far as the last. One that only adds room joins either kind; one that
    // holds the layers, only a step that holds them.
    const paints = gridPaints(this), room = !!this._sharing, run = room ? null : gridRun(this), now = Date.now(), held = this.resizesCanvas || cropped;
    if (held && paints.every((paint) => paint.keepsScale(cols, rows)) && run?.kind !== 'whole') {
      for (const paint of paints) paint.extend(cols, rows);
      if (room) return;
      const grid = (at) => () => {
        putGridSize(this, at);
        for (const paint of gridPaints(this)) paint.extend(at.cols, at.rows); // only grows: undone, the layers stay as they are
        this.render();
      };
      if (run) {
        run.at = now;
        run.entry.redo = grid({ cols, rows });
        this.editVersion++;
        return;
      }
      this.pushEdit({ gridOp: true, bytes: 0, undo: grid(was), redo: grid({ cols, rows }) });
      this._gridRun = markRaw({ kind: 'grid', entry: this.history.last, version: this.history.version, frame: toRaw(this.currentFrame), at: now });
      return;
    }
    const joins = run?.kind === 'whole' ? run : null, before = joins?.before ?? gridState(this, was);
    if (held) {
      for (const paint of paints) paint.extend(cols, rows);
    } else {
      // Nothing to undo is tied to the old layout (resizesCanvas): the layers follow the picture's new fit.
      const oldFit = this.fit, newFit = this.fitFor(cols, rows);
      const scale = this.processingScale({ fit: newFit }); // the base's, and the paint's with it (docs/model.md R7)
      for (const paint of paints) paint.resize(cols, rows, oldFit, newFit, scale);
      this.setBaseRecords(remapBaseRecords(this.baseRecords, resizeTransform(oldFit, newFit), cols, rows));
      this.fit = newFit;
    }
    this.baseScale = this.baseLayer.scale;
    if (room) return void this.dropEdits();
    const after = Object.assign(joins?.after ?? {}, gridState(this, { cols, rows })), frame = this.currentFrame;
    const bytes = bytesHeld(...[...before.paints].filter(([paint, { canvas }]) => after.paints.get(paint)?.canvas !== canvas).map(([, state]) => state));
    if (joins) { // its undo and redo hold after: what the changes between made is let go
      joins.at = now;
      joins.entry.bytes = bytes;
      this.editVersion++;
      return;
    }
    // The layers are shared by the frames, holding the one that shows: undone or redone on the frame it was made on. The
    // side left is held as the layers are then, not as they were made: a canvas resize since has drawn them onto new
    // canvases, and the steps after it were undone there.
    const put = (from, to) => () => {
      if (this.frames.includes(frame)) this.showFrame(this.frames.indexOf(frame));
      from.paints = paintStates(this);
      putGridState(this, to);
      this.render();
    };
    this.pushWholeLayer(put(after, before), put(before, after), bytes, { everyFrame: true, layerOp: true }); // layerOp: put back by the layers themselves, whichever is in use
    this.history.last.gridOp = true;
    this._gridRun = markRaw({ kind: 'whole', entry: this.history.last, version: this.history.version, frame: toRaw(frame), at: now, before, after });
  },

  // A grid change in a room: forget the open edit and every step but slider and settings moves (they don't depend on
  // the grid). A rescale has only those and selection steps to drop; a canvas resize whose paint had to be resampled,
  // everything else too.
  dropEdits() {
    this._stroke = null;
    this._ledger.reset(); // first: what History drops next has nothing left to forget
    for (const frame of this.frames) frame.ledger = null;
    this.history.retain(entry => entry.settingsOnly);
    this.historyVersion = this.history.version;
  },

  // Crop (the Select tool's): the drawing cut to rect's cells (the selection's bounds), them moved up and left to the
  // corner: every layer's cells and paint, the base's pixels and pins, the shapes and art layers on every frame, the
  // plugins' records (cellData), the picture (croppedFit), and the rulers' guides and zero. The layers' cells and paint
  // and the records cut off go, what was past the edge too. One undo step, every frame's, that brings it all back. In a
  // room the host's crop goes to everyone as the whole document and isn't a step, as a change of Dimensions isn't (the
  // steps before it, which no longer fit, go).
  cropTo(rect) {
    if (!this.image || !rect) return;
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this.ensureLayer();
    this.commitPending();
    this.noteFrame();
    const lines = charRowsOf(this.rows);
    const c0 = Math.max(0, rect.c0), r0 = Math.max(0, rect.r0), c1 = Math.min(this.cols - 1, rect.c1), r1 = Math.min(lines - 1, rect.r1);
    if (c1 < c0 || r1 < r0) return;
    const cols = c1 - c0 + 1, rows = Math.min(2 * (r1 - r0 + 1), this.rows - 2 * r0), x = c0, y = 2 * r0;
    if (cols === this.cols && rows === this.rows) return; // all of it: nothing to cut

    const workspace = useWorkspaceStore(), m = translation(-x, -y), newLines = charRowsOf(rows);
    const cells = (map, records) => croppedCells(map, -c0, -r0, cols, newLines, m, records);
    // A frame's changes can hold a member without its group, carried from an earlier one: what it shows has both.
    const records = (at) => new Map([...this.resolvedOf(at)].map(([key, { cell }]) => [key, cell]));
    const stack = stackState(this);
    const before = {
      grid: gridState(this, { cols: this.cols, rows: this.rows }), stack: { data: stack.data }, shapes: this.shapes,
      frames: this.hasFrames && this.frames.map(({ kind, changes }) => ({ kind, changes })),
      guides: { guides: workspace.guides.map((g) => ({ ...g })), zero: { ...workspace.rulerZero } },
      cellData: this.cellData,
    };
    const paints = new Map(gridPaints(this).map((paint) => [paint, paint.croppedState(x, y, cols, rows)]));
    const after = {
      grid: { cols, rows, fit: croppedFit(this, x, y, cols, rows), baseScale: this.baseScale, scale: this.paintLayer.scale, paints,
        records: remapBaseRecords(this.baseRecords, { offsetX: -x, offsetY: -y, scaleX: 1, scaleY: 1 }, cols, rows) },
      stack: { data: new Map([...stack.data].map(([id, data]) => [id, { ...data, editCells: cells(data.editCells), hasPaint: data.paintLayer ? paints.get(data.paintLayer)?.hasPaint ?? false : data.hasPaint }])) },
      shapes: croppedShapes(this.shapes, m),
      frames: before.frames && before.frames.map(({ kind, changes }, at) => ({ kind, changes: cells(changes, records(at)) })),
      guides: croppedGuides(workspace, -c0, -r0, cols, newLines),
      cellData: croppedCellData(this.cellData, -c0, -r0, cols, newLines),
    };
    // Moved, a shape can be one no file keeps (an art layer taken past its bytes by longer numbers), and with it every
    // shape is lost on reopening: nothing's cut then.
    const moved = [...after.shapes.values(), ...(after.frames || []).flatMap(({ changes }) => [...changes].filter(([key, { cell }]) => cell && isShapeKey(key)).map(([, { cell }]) => cell))];
    if (!recordsKept(moved)) return;
    // The guides and zero swap back only while they're as the other side left them: one moved since stays.
    const apply = (state, from) => {
      putGridState(this, state.grid);
      putStack(this, state.stack);
      this.shapes = state.shapes;
      this.cellData = state.cellData;
      if (state.frames) this.setAllFrames(state.frames);
      if (JSON.stringify({ guides: workspace.guides, zero: workspace.rulerZero }) === JSON.stringify(from.guides)) {
        workspace.guides = state.guides.guides.map((g) => ({ ...g }));
        workspace.rulerZero = { ...state.guides.zero };
        workspace.persistGuides();
      }
      workspace.selection = null;
      this.syncShapeLayers();
      this.render();
    };
    apply(after, before);
    if (this._sharing) this.dropEdits();
    const bytes = bytesHeld(...before.grid.paints.values(), ...paints.values(), ...[...after.stack.data.values()].map(({ editCells }) => editCells), ...(after.frames || []).map(({ changes }) => changes));
    this.pushWholeLayer(() => apply(before, after), () => apply(after, before), bytes, { everyFrame: true, layerOp: true }); // layerOp: put back by the layers themselves
  },

  // The render service's layout (a format's write.layout, checked by formatLayout): the grid set to cols x rows (rows in
  // lines) and each layer maps names (by String(id)) moved onto it, a base or cells layer by its map or to its box, a
  // vector layer to its box. By a map,
  // each cell copies the drawn cell its map gives (row × drawn cols + col), or nothing for -1: a cells layer's entry and
  // paint block copy exactly (a wide lead its trail doesn't follow is a space: remappedCells), a -1 left empty; the
  // base's pixels as they show (basePixelsOf, so after a render at the drawn size) copy as its own, opaque, with their
  // pins and indexes, a -1 black and unpinned. To a box ({ scale: { col, row, cols, rows } }, in cells, rows in lines,
  // whole grid pixels, with smooth if the format said how paint resamples), the layer's picture as drawn (layerBox, what the
  // format was handed) is scaled into it: the base's
  // fit becomes the box, so the caller's render converts the picture again there, its own pixels scaled with it
  // hard-edged, and its ▄ pins that are pixels with them (scaledPins); a cells layer's paint is resampled, its paint
  // blocks and frozen cells going as paint (scaledCells); characters of someone's own, the base's too, and records stay
  // in their cells; a vector layer's shapes are moved into it (vectorsBoxed). Every other layer
  // stays as drawn, extended as a canvas resize extends it, and on a smaller grid cut at
  // its right and bottom, its records too (a mapped layer's stay as drawn, as its map points into them); the picture's
  // fit is left alone but for a box. No undo step, and the history goes, so nothing undoes onto moved layers. False,
  // with nothing moved, with no picture, with frames or in a room. The caller renders.
  remapLayers(cols, rows, maps) {
    if (!this.image || this.hasFrames || this._sharing) return false;
    if (this._artInside) this.leaveArt();
    this.ensureLayer();
    this.commitPending();
    const drawnCols = this.cols, drawnLines = charRowsOf(this.rows), grid = { cols, rows: 2 * rows };
    const answerOf = (id) => (Object.hasOwn(maps, String(id)) ? maps[String(id)] : null);
    const mapOf = (id) => (answerOf(id)?.scale ? null : answerOf(id));
    const pixels = ({ col, row, cols: w, rows: h }) => ({ dx: col, dy: 2 * row, dw: w, dh: 2 * h }); // a box in grid pixels, as a fit
    const smaller = cols < drawnCols || rows < drawnLines; // what's left as drawn is cut to the grid
    const cut = (paint) => paint.putGrid(paint.croppedState(0, 0, grid.cols, grid.rows));
    const boxes = new Map(this.layers.filter(({ id }) => answerOf(id)?.scale).map(({ id }) => [id, layerBox(this, id)])); // before anything moves
    for (const paint of gridPaints(this)) paint.extend(grid.cols, grid.rows); // the scale drops here, past MAX_LAYER_DIM
    const base = answerOf('base');
    if (base?.scale) {
      const fit = pixels(base.scale), drawn = pixels(boxes.get('base'));
      this.baseLayer.resize(grid.cols, grid.rows, drawn, fit, undefined, base.smooth);
      this.setBaseRecords(scaledPins(this.baseRecords, resizeTransform(drawn, fit), cols, grid.rows));
      this.fit = fit;
    } else if (base) {
      const shown = this.basePixelsOf({ c0: 0, r0: 0, c1: drawnCols - 1, r1: drawnLines - 1 });
      this.baseLayer.putGrid(remappedGrid(shown, this.baseLayer.scale, base, drawnCols, grid, true));
      this.setBaseRecords(remapPins(this.baseRecords, base, drawnCols, cols));
    } else if (smaller) cut(this.baseLayer);
    if (smaller && !mapOf('base')) this.setBaseRecords(remapBaseRecords(this.baseRecords, { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 }, cols, grid.rows));
    const { data } = stackState(this);
    for (const [id, { editCells, paintLayer, hasPaint }] of data) {
      const map = mapOf(id), box = answerOf(id)?.scale, drawn = boxes.get(id);
      if (map) {
        if (paintLayer) paintLayer.putGrid(remappedGrid(paintLayer.canvas, paintLayer.scale, map, drawnCols, grid, false));
        data.set(id, { editCells: remappedCells(editCells, map, drawnCols, cols), paintLayer, hasPaint: paintLayer ? paintLayer.hasPaint : hasPaint });
        continue;
      }
      if (!box && !smaller) continue;
      if (paintLayer && box && drawn) paintLayer.refit(grid.cols, grid.rows, pixels(drawn), pixels(box), answerOf(id).smooth);
      else if (paintLayer && smaller) cut(paintLayer);
      let cells = paintLayer && box && drawn ? scaledCells(editCells, pixels(drawn), pixels(box), paintLayer, cols, rows) : editCells;
      if (smaller) cells = croppedCells(cells, 0, 0, cols, rows, translation(0, 0), this.shapes);
      data.set(id, { editCells: cells, paintLayer, hasPaint: paintLayer ? paintLayer.hasPaint : hasPaint });
    }
    if (smaller) {
      const kept = this.cellData, mapped = Object.keys(maps).filter((id) => !maps[id].scale);
      this.cellData = mapped.reduce((cellData, id) => withLayerRecords(cellData, id, layerRecords(kept, id)), croppedCellData(kept, 0, 0, cols, rows));
    }
    const shapes = vectorsBoxed(this, boxes, answerOf, pixels);
    putGridSize(this, grid);
    putStack(this, { data });
    if (shapes) {
      this.shapes = shapes;
      this.syncShapeLayers();
    }
    this.baseScale = this.baseLayer.scale;
    this._pastEdge = null;
    useWorkspaceStore().selection = null;
    this.clearHistory();
    return true;
  },

  // The pipeline's own processing scale for the grid (not the base layer's), or 1 when the image is
  // smaller than the grid (processed at its native size).
  processingScale(params = {}) {
    return workingScale(this.image, { ...this.processParams, ...params, workScale: null }) ?? 1;
  },

  // Where the image fits a cols x rows grid, its pixels aspect (a grid pixel's height over width) each. A one-color
  // picture (a blank canvas) has no shape to keep: it fills the grid, as the pipeline draws it (processImage), so
  // Into the image takes every cell into it, none as the letterbox's (#297).
  fitFor(cols, rows) {
    if (isUniform(this.image)) return { dx: 0, dy: 0, dw: cols, dh: rows };
    return fitRect(this.image.naturalWidth || this.image.width, this.image.naturalHeight || this.image.height, cols, rows, this.fitAspect);
  },

  // Full re-render on the next frame (calls in the same frame coalesce), once the one under way has ended: two at once
  // share the renderer, and the one before, ending last, would leave its cells (a picture opened mid-render showing the
  // last one's). _renderQueued and _rendering say whether one is still to come (tests wait on them). busy: words for the
  // busy note, up from now until the render ends (it waits for a frame with the note in it).
  render({ busy = null } = {}) {
    if (this._renderQueued) return;
    this._renderQueued = true;
    const run = async () => {
      while (this._rendering) await new Promise((resolve) => { requestAnimationFrame(resolve); }); // still queued, under its note
      this._renderQueued = false;
      if (!this.image) return void (this._sliderCheck = null); // no document: nothing to compare (its cells let go)
      this._rendering = true;
      if (!this._sliderCheck) this.sliderFinding = null; // the picture changed by something other than a slider's move
      let done = false;
      try {
        this.ensureLayer();
        if (this._moviePalette && (this.quantize !== 'count' || !this.hasFrames)) { // Color count left: the palette goes with it
          this._moviePalette = null;
          this.renderer.usePalette(null);
        }
        this.renderer.useFont(this.drawingFont); // Best match and By shape measure glyphs in it
        this.renderer.hideBase = this.layerHidden('base');
        if (this._shapeLayer) this._shapeLayer.hideBase = this.renderer.hideBase;
        this.syncShapeLayers();
        this.renderer.everyLayer = countedLayers(this);
        this.renderer.upper = upperOf(this); // a layer's own Best match or By shape waits for the reference font too
        const params = this.processParams;
        this._rendered = markRaw({ params, layers: this.layerParams }); // what followParams needn't render again
        const records = this.baseRecords;
        this.renderedCells = await this.renderer.render(this.image, params, lowerPaint(this), baseParams(params));
        this._renderedRecords = records; // the pins they were made with (sliders.js: a slider's finding compares them)
        this.activePalette = this.renderer.palette;
        this.applyEditCells();
        if (this._moviePalette || (this.hasFrames && this.quantize === 'count')) this.pickPalette(); // settings changed: a whole movie's palette follows
        done = true;
      } finally {
        this._rendering = false;
        // A slider's move waiting for this render (waits on for one queued since); one that failed drew nothing to compare.
        if (done) checkSlider(this);
        else this._sliderCheck = null;
      }
    };
    if (busy && !busyMessage.value) busyWhile(busy, run); // under another note (a file opening), on the next frame as ever
    else requestAnimationFrame(run);
  },

  // New composed cells: laid out with their wide characters as what the views show and export.
  // rows: the only rows that need laying out again (an edit's, or the only ones that can hold a wide
  // character), and laid: the layout the other rows keep.
  // With a drawing font, a character it lacks is swapped for its stand-in (BitmapFont.fitCells); the edit cells keep it.
  setCells(composed, rows = null, laid = this.cells) {
    if (this.drawingFont) { // ponytail: fits every cell each edit; fit only `rows` if 500k-cell drawings feel it
      const fitted = fitCells(composed, this.drawingFont);
      if (laid === composed) laid = fitted; // layUpper's rows kept as composed: fitted too
      composed = fitted;
    }
    const partial = rows && laid.length === composed.length;
    this.composedCells = composed;
    this.cells = partial ? layoutWideRows(composed, this.cols, laid, rows) : layoutWide(composed, this.cols);
  },

  // Rebuild the cells under grid pixels (an edit's) from the output as it is, the upper layers over them, and their
  // rows' layout.
  recompose(pixels) {
    // The grid changed and its render is on its way (a font of another height, a Bake): it draws this edit too.
    if (this.lowerCells.length !== this.cols * charRowsOf(this.rows)) return void this.render();
    const rows = new Set(), under = cellsUnder(pixels, this.cols, rows);
    this.lowerCells = this.renderer.updateCells(this.lowerCells, pixels, this.processParams, lowerEdits(this), this.renderedCells);
    this.setCells(this.overLower(under), settledRows(this, rows));
  },

  // The cells under grid pixels (an upper layer's edit) laid over again from the lower group's cells as they are: the
  // pipeline and its cells aren't touched. Every cell with null, for a change past where pixels are worth listing: not
  // applyEditCells, whose lower cells are the last render's, without the paint drawn on the lower group since.
  recomposeUpper(pixels = null) {
    if (!this.lowerCells.length || this.lowerCells.length !== this.composedCells.length) return; // a render's on its way
    if (!pixels) return layUpper(this);
    const rows = new Set(), under = cellsUnder(pixels, this.cols, rows);
    this.setCells(this.overLower(under), settledRows(this, rows));
  },

  // The settling still owed (settleLater), the base's and then an upper layer's, worked out at once, for what reads the
  // picture as done: Save and the exports, a merge, Bake, Flatten, a copy, an art layer entered. Nothing when nothing's
  // owed; an upper layer's stays owed while a render is on its way (it walks every cell).
  settle() {
    this.settleBase();
    if (this.renderer.owed.size) this.recomposeUpper();
    if (this.renderer.baseOwed || this.renderer.owed.size) return;
    clearTimeout(this._settleTimer);
    this._settling = false;
  },

  // The base's settling still owed worked out at once: for settle, and as an edit begins (beginEdit), which may keep the
  // looks it reads (a character painted over, a typed one's colors, Retouch's).
  settleBase() {
    const base = this.renderer.settleBase();
    if (base) layBase(this, base.step(Infinity));
  },

  // The base's settling owed after an edit (commitEdit) worked out once edits pause (settleLater).
  settleSoon() {
    settleLater(this);
  },

  // lowerCells with the upper layers over it (Renderer.composeUpper), the cells at indexes again (every cell with null)
  // and the rest as last composed; lowerCells itself while there's no upper layer, as before layers. An upper layer's own
  // Floyd–Steinberg holds still through an edit and settles once edits pause (settleLater).
  overLower(indexes = null) {
    this.renderer.upper = upperOf(this);
    if (!this.renderer.upper.length) return this.lowerCells;
    if (this.renderer.needsFont) this.render(); // a layer added, shown or moved without one, with its own Best match or By shape
    const cells = this.renderer.composeUpper(this.lowerCells, indexes, this.renderer.palette, this.composedCells, { open: !!this._stroke });
    if (this.renderer.owed.size && !this._stroke) settleLater(this);
    return cells;
  },

  // The edit layer's fields changed under pixels: drawn again the way their layer is, through the pipeline for the
  // lower group's cells layer (composited: its paint changed too, so the output is first), or over the group's cells
  // for an upper one.
  recomposeEdit(pixels, { composited = false } = {}) {
    if (this.editIsUpper) return this.recomposeUpper(pixels);
    if (composited) this.composite({ rect: boundsOf(pixels) });
    this.recompose(pixels);
  },

  // After the edit layer's paint changed under pixels: refreshCells, or an upper layer's cells alone.
  refreshEdit(pixels) {
    if (this.editIsUpper) this.recomposeUpper(pixels);
    else this.refreshCells(pixels);
  },

  // Recomposite the output after the paint or base pixels changed. When that rebalanced the Number
  // palette, every cell's colors can change: the cells are rebuilt from the output (as a full render
  // would, without rerunning the pipeline). While an edit is open (a stroke, a shape) the Number
  // palette holds still and the paint shows in its own colors, and Best match with Floyd–Steinberg
  // carries a change to the base no further than the edit's cells; commitEdit catches up. True when
  // every cell was rebuilt. rect: the grid pixels that changed ({ x, y, w, h }), when an edit knows them.
  composite({ rect = null } = {}) {
    const hold = !!this._stroke && this.quantize === 'count';
    this.renderer.everyLayer = hold ? [] : countedLayers(this); // held: not counted till the edit ends
    const changed = this.renderer.composite(lowerPaint(this), this.processParams, { hold, rect, open: !!this._stroke });
    if (changed) this.rebuildCells();
    return changed;
  },

  // Every cell again from the output as it is: a full render's cells, without the pipeline. An output of another size is
  // one the grid has left before its render (a size undone, then a layer step under it, at once): that render, queued
  // with the grid's change, makes every cell.
  rebuildCells() {
    const output = this.renderer.outputCanvas;
    if (output && (output.width !== this.cols || output.height !== this.rows)) return void this.render();
    this.activePalette = this.renderer.palette;
    this.renderedCells = this.renderer.cellsFromOutput(this.processParams);
    this._renderedRecords = this.baseRecords;
    this.applyEditCells();
  },

  // After the paint or base pixels changed under `pixels`: recomposite and rebuild just those cells.
  refreshCells(pixels) {
    this.composite({ rect: boundsOf(pixels) });
    this.recompose(pixels);
  },

  applyEditCells() {
    if (!this.renderedCells.length) return;
    // A render that landed after the grid changed under it (a file of another size opened while it ran): its cells are
    // the old grid's, and the render the change queued composes the new one's (as recompose does).
    if (this.renderedCells.length !== this.cols * charRowsOf(this.rows)) return void this.render();
    this.lowerCells = this.renderer.composeAll(this.renderedCells, lowerEdits(this), this.processParams);
    layUpper(this);
  },
};

// Every upper layer laid over lowerCells as they are, and the cells the views show laid out.
function layUpper(project) {
  const composed = project.overLower();
  // The converter's characters are one column wide (Cells.glyphsOf), so only a row with a wide character in a cell of a
  // cells layer or a pin, or with an art layer's character, can hold one: the rest are laid out as they are (composed
  // anew, so a row whose wide character went has nothing to lay out). Keys are parsed only for those: at 500k cells,
  // parsing every one took 300 ms a redraw.
  const rows = new Set();
  for (const layer of project.shownLayers) if (layer.id !== 'base' && layer.kind === 'cells') for (const [key, { char }] of project.cellsOf(layer.id)) if (char && isWideChar(char)) rows.add(parseKey(key).row);
  if (!project.renderer.hideBase) for (const [key, char] of project.baseRecords.pins) if (char && isWideChar(char)) rows.add(parseKey(key).row);
  for (const shapes of [project.renderer.shapes, ...project.renderer.upper.map((u) => u.layer)]) if (shapes?.hasArt) for (const key of shapes.artCells()) rows.add(parseKey(key).row);
  project.setCells(composed, rows, composed);
}
