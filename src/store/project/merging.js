// Moving things between the layers and into the image: Merge down (a layer into the one under it, exactly or into
// the image), Bake (the picture as it looks becomes the image) and Flatten (what shows becomes plain cells).
// Owns _baking and _merging (one at a time: a second call while one runs is ignored). Both wait on
// image encoding; anything changed meanwhile (an edit, a slider, an undo, the other one landing)
// and they start over from what shows then. An artist's change doesn't count as one, as starting over
// for those would never end under steady drawing. Bake reads the layers after it encodes, so what came
// meanwhile is in it; Into the image reads them before, so a host holds artists' changes until the project's gone.
import { t } from '@/i18n';
import { toast } from '@/composables/useToast';
import { EMPTY_BASE, isBackedPin, withPins, withoutPins } from '@/document/baseRecords.js';
import { cellState } from '@/document/frames.js';
import { makeArt, isArt } from '@/document/artLayers.js';
import { finerStops, isGradient, isShape, shapeFromStranger, stacked, withShape } from '@/document/shapes.js';
import { ancestorsOf, isGroup } from '@/document/groups.js';
import { cellKey, parseKey, bakeEditCells, bakeEntry, mergeEntry, mergeKind, isPaintBlock, isFrozen, isLaid, ownEntry, shownEntry } from '@/document/editCells.js';
import { loadImage } from '@/document/projectIO.js';
import { ctx2d, canvasPng } from '@/lib/Canvas.js';
import { ASCII_BG, cellIndex, charRowsOf, coverCell, halfColors, isWideChar, opensToPaint } from '@/lib/Cells.js';
import { drawGlyphCell } from '@/lib/glyphPicture.js';
import { coverageOf, loadReferenceFont } from '@/lib/GlyphCoverage.js';
import { rgb2hex, hex2rgb, sharedIndex } from '@/lib/ColorUtils.js';
import { findUniform, processedImage, workingScale, fittingScale } from '@/lib/ImageProcessor.js';
import { bakedCanvas, getEffectiveColor } from '@/lib/PixelTransforms.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { afterPress, copyOf, over, bytesHeld, dropRecordSteps, blackPicture, layerName, levelCells, paintFrom, putLayer, putSettings, putStack, readsOf, refusedHidden, stackState } from '@/store/project/shared.js';
import { layerChars, lowerGroup, sameChars } from '@/document/layerInfo.js';
import { placedShapes } from '@/document/followers.js';
import { overlapBounds } from '@/document/clips.js';
import { CHAR_KEYS, RESET_GROUPS, getSetting, groupDefaults } from '@/store/settings.js';
import { shallowRef, toRaw } from 'vue';
import { solverFor } from '@/plugins/solvers.js';
import { joinedCellData } from '@/document/cellData.js';
import { withLayerSettings } from '@/document/layerSettings.js';

const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// A shape with the color transforms burnt into its fill and stroke; a gradient's sampled finer first, since the
// sliders aren't straight between its stops.
const bakedPaint = (paint, params) => (isGradient(paint)
  ? { ...paint, stops: finerStops(paint.stops).map(([o, c]) => [o, getEffectiveColor(c, params)]) }
  : paint && getEffectiveColor(paint, params));
const bakedArt = (shape, params) => makeArt({
  ...shape, art: { ...shape.art, cells: shape.art.cells.map(([i, char, top, bottom]) => [i, char, top && getEffectiveColor(top, params), bottom && getEffectiveColor(bottom, params)]) },
});
// A group has no colors of its own: its record is kept as it is.
const bakedShape = (shape, params) => {
  if (isGroup(shape)) return shape;
  return isArt(shape) ? bakedArt(shape, params) : withShape(shape, { fill: bakedPaint(shape.fill, params), stroke: bakedPaint(shape.stroke, params) });
};
const bakedShapes = (shapes, params) => new Map([...shapes].map(([key, shape]) => [key, bakedShape(shape, params)]));

// A frame's changes with the color transforms burnt in, as Bake does to the edit layer: a stored color, then
// its paint's alpha back on it.
function bakedChanges(changes, params) {
  const baked = (rgba) => {
    if (!rgba) return 0;
    const { r, g, b } = hex2rgb(getEffectiveColor(rgb2hex({ r: rgba >>> 24, g: (rgba >>> 16) & 0xff, b: (rgba >>> 8) & 0xff }), params));
    return ((r << 24) | (g << 16) | (b << 8) | (rgba & 0xff)) >>> 0;
  };
  const entry = (cell) => cell && (isShape(cell) ? bakedShape(cell, params) : bakeEntry(cell, params));
  return new Map([...changes].map(([key, { cell, top, bottom }]) => [key, cellState(entry(cell), baked(top), baked(bottom))]));
}

// The clipboard with the color transforms burnt in, as Bake and Flatten leave it.
const bakedClipboard = (clip, params) => clip && {
  ...clip,
  ...(clip.cells && { cells: clip.cells.map(entry => entry && bakeEntry(entry, params)) }),
  ...(clip.looks && { looks: clip.looks.map(entry => bakeEntry(entry, params)) }),
  ...(clip.shown && { shown: clip.shown.map((entry) => entry && bakeEntry(entry, params)) }),
  ...(clip.paint && { paint: bakedCanvas(clip.paint, params) }),
  ...(clip.parts && { parts: clip.parts.map((part) => ({ ...part, cells: part.cells.map((entry) => entry && bakeEntry(entry, params)), ...(part.paint && { paint: bakedCanvas(part.paint, params) }) })) }),
  ...(clip.base && { base: { ...clip.base, pixels: bakedCanvas(clip.base.pixels, params), colors: bakedCanvas(clip.base.colors, params) } }),
};

// The settings Flatten puts back so nothing converts any more: the sliders, Dither, the character choice. The art style stays.
const FLATTENED = ['dither', 'charChoice', 'charChoiceAscii'];

// The stack (stackState's) with the layer with the id gone, or with its data replaced.
const without = ({ layers, data }, id) => ({ layers: layers.filter((layer) => layer.id !== id), data: new Map([...data].filter(([key]) => key !== id)) });
const withData = ({ layers, data }, id, own) => ({ layers, data: new Map(data).set(id, own) });
// The stack after a merge took what it could off the layer with the id, own (its data) being what's left: it leaves the
// stack when that's nothing and the whole layer merged (rect: a selection's didn't).
const leftOn = (project, stack, id, rect, own) => (!rect && !own.editCells.size && !own.hasPaint ? without(stack, id) : withData(stack, id, own));

// A merge's before or after (mergeStep's) put in place, with nothing drawn again.
function putState(project, state) {
  if ('base' in state) project.baseLayer.restore(state.base);
  if (state.baseRecords) project.setBaseRecords(state.baseRecords);
  if (state.shapes) project.shapes = state.shapes;
  putStack(project, state.stack);
}

// A merge's step, already worked out: before and after hold what it changes (base, a snapshot; baseRecords; shapes; stack,
// stackState's), put in place now. One whole-layer step that can change the stack (layerOp).
function mergeStep(project, before, after, bytes) {
  const apply = (state) => {
    putState(project, state);
    // Part of a layer merged into another can take the group you're in there, its layer no longer the one picked: out.
    const workspace = useWorkspaceStore(), { groupLayer, pickedLayer } = workspace;
    if (groupLayer && groupLayer !== pickedLayer && project.layerById(pickedLayer)?.kind === 'vector') workspace.stepInside([]);
    project.render();
  };
  apply(after);
  project.pushWholeLayer(() => apply(before), () => apply(after), bytes, { layerOp: true });
  return true;
}
const onLayerId = (id) => ([, shape]) => (shape.layer ?? 'vector') === id;

// The plugins' records on the layers ids (in order, the last winning a cell they share), inside rect when it's given,
// joined onto the layer to (joinedCellData), as part of the merge just made: in its step, the one recorded since version.
// Their settings on layers aren't joined: to keeps its own, and those of the others that left the stack go; one a merge
// left there (a selection's, a vector layer's guides) keeps its. With all, every other layer's go: Flatten's leaves an
// edit layer, which is new art, not the one it was. In a room a merge is no one's undo step, and the record steps from
// before going live go (dropRecordSteps). A layer that left the stack leaves none on its id, which the next new layer
// would have (newLayerId).
function joinRecords(project, version, ids, to, rect = null, all = false) {
  const before = { cellData: project.cellData, layerSettings: project.layerSettings };
  const gone = ids.filter((id) => id !== to && (all || !project.layerById(id)));
  const after = { cellData: joinedCellData(before.cellData, ids, to, rect), layerSettings: gone.reduce((settings, id) => withLayerSettings(settings, id, null), before.layerSettings) };
  const entry = project.history.version !== version && project.history.last;
  if (!entry) dropRecordSteps(project);
  if (after.cellData === before.cellData && after.layerSettings === before.layerSettings) return;
  const put = (state) => { // set, not patched: a patch would merge into the maps
    project.cellData = state.cellData;
    project.layerSettings = state.layerSettings;
  };
  put(after);
  if (!entry) return;
  const { undo, redo } = entry;
  entry.undo = () => {
    undo();
    put(before);
  };
  entry.redo = () => {
    put(after);
    redo();
  };
}

// Merge down of the cells layer with the id into the base layer's pixels exactly as it shows: each entry as its background
// (top) and foreground (bottom) pixels with its character pinned (a cell that showed a different character, ▄ for a solid
// one under paint, as its two half colors with the shown character pinned), then its paint over them, a grid pixel at a
// time as it shows. Paint over a pinned cell (an erased one's space) pins what it shows too. Nothing is resampled or put
// through the effects. A color's 256-color index goes with it (mergeCellOf's) where no paint is over that half. A cell
// that would show otherwise as base pixels (unlike: soft paint mixed in before the palette's snap rather than after, paint
// the converter picks again from the base's snapped pixels) is written as it showed instead, its stored colors as its two
// pixels and its character pinned (frozenCells), as Drawing on the base writes a cell (docs/model.md R3). Entries past
// the grid (after a canvas resize shrank it) or outside rect stay on the layer.
function onBase(project, id, rect) {
  const cells = project.cellsOf(id), paint = project.paintOf(id), rows = charRowsOf(project.rows);
  const inRect = (col, row) => !rect || (col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1);
  const level = levelCells(project, id), shownChar = (col, row) => level[cellIndex(col, row, project.cols)]?.char;
  const painted = (col, row) => !!(paint?.colorAt(col, 2 * row) || paint?.colorAt(col, 2 * row + 1));
  const merged = [];   // { col, row, top, bottom, char }: the entries, under the paint
  const kept = new Map(), reads = readsOf(project); // read, not written, till they're all merged
  for (const [key, entry] of cells) {
    const { col, row } = parseKey(key);
    if (col >= project.cols || row >= rows || !inRect(col, row)) kept.set(key, entry);
    // A ▄ that's a character (laid or typed, not a paint block or a frozen look) stays one in every style (R15).
    else if (shownEntry(entry, project.renderStyle)) merged.push({ ...reads.mergeCellOf(col, row, entry, shownChar(col, row), paint), glyph: entry.char === '▄' && !isPaintBlock(entry) && !isFrozen(entry) }); // a paint block outside ANSI is its paint, which comes down as pixels
  }
  if (rect && !merged.length && !paint?.hasPaintIn(rect)) return false; // nothing drawn inside: no empty undo step
  const paintedPins = [];
  for (const { col, row } of [...project.baseRecords.pins.keys()].map(parseKey)) {
    if (!inRect(col, row) || cells.has(cellKey(col, row)) || !painted(col, row)) continue;
    // A Color ASCII pin on black takes the paint into its ink, as an entry on black does (mergeCellOf): pixel by pixel,
    // its black top would take the paint's top half where the screen tints the ink in both (coverCell, R2).
    const pin = project.renderStyle === 'colorAscii' && reads.mergeCellOf(col, row, null, shownChar(col, row), paint);
    if (pin?.folded) merged.push(pin);
    else paintedPins.push({ col, row, char: shownChar(col, row) ?? '▄' });
  }

  // Every cell the merge writes in, as it shows now, for unlike.
  const { cols } = project, written = new Set(merged.map(({ col, row }) => row * cols + col));
  if (paint?.hasPaint) {
    const r = rect ?? project.gridRect();
    for (let row = r.r0; row <= r.r1; row++) for (let col = r.c0; col <= r.c1; col++) if (painted(col, row)) written.add(row * cols + col);
  }
  // And the cells beside the paint where it may show a line it traced (besideCells), on a whole layer's merge.
  if (!rect) for (const i of besideCells(project, id, (col, row) => !cells.has(cellKey(col, row)) && painted(col, row))) written.add(i);
  const indexes = [...written], was = indexes.length && levelCells(project, id, indexes), looks = frozenCells(project, id, indexes, was);

  const before = { base: project.baseLayer.snapshot(), baseRecords: project.baseRecords, stack: stackState(project) };
  const pixels = merged.flatMap(({ col, row, top, bottom, kept }) => [{ x: col, y: 2 * row, ...top, alpha: 1 }, { x: col, y: 2 * row + 1, ...bottom, alpha: 1 }].filter((_, half) => !kept?.[half]));
  project.baseLayer.erase(pixels);
  project.baseLayer.paint(pixels);
  // A frozen cell's paint under it is what its entry stands for: the entry's colors go in, not the paint's; a Color ASCII
  // cell on black has its paint folded into its ink already (mergeCellOf).
  const under = merged.filter(({ col, row, folded }) => folded || isFrozen(cells.get(cellKey(col, row)))).flatMap(({ col, row }) => halvesOf(col, row));
  const drawn = paint?.hasPaint && under.length ? paintFrom(paint, paint.snapshot()) : paint;
  if (under.length) drawn.erase(under);
  if (drawn?.hasPaint) project.baseLayer.drawOver(drawn, rect);
  const left = paint && paintFrom(paint, rect ? paint.snapshot() : null);
  if (rect) left?.clearCells(rect);
  const unpainted = (col, y, index) => (drawn?.colorAt(col, y) ? undefined : index);
  const pins = [...merged.map(({ col, row, char, fgIndex, bgIndex, glyph, backed }) => ({ col, row, char, glyph, backed, fgIndex: unpainted(col, 2 * row + 1, fgIndex), bgIndex: unpainted(col, 2 * row, bgIndex) })), ...paintedPins];
  const after = {
    base: project.baseLayer.snapshot(), baseRecords: withPins(before.baseRecords, pins),
    stack: leftOn(project, before.stack, id, rect, { editCells: kept, paintLayer: left, hasPaint: !!left?.hasPaint }),
  };
  const shifted = unlike(project, after, 'base', indexes, was).map((i) => {
    const col = i % cols, row = (i - col) / cols;
    return { col, row, ...looks.get(cellKey(col, row)) };
  });
  if (shifted.length) {
    const exact = shifted.flatMap(({ col, row, fg, bg }) => [{ x: col, y: 2 * row, ...hex2rgb(bg ?? fg), alpha: 1 }, { x: col, y: 2 * row + 1, ...hex2rgb(fg), alpha: 1 }]);
    project.baseLayer.erase(exact);
    project.baseLayer.paint(exact);
    // A ▄ character's mark kept (withPins); in Color ASCII one that showed a background is backed, its two colors maybe one (R8).
    const backed = project.renderStyle === 'colorAscii' ? (bg) => !!bg && bg.toLowerCase() !== ASCII_BG.hex.toLowerCase() : () => undefined;
    Object.assign(after, { base: project.baseLayer.snapshot(), baseRecords: withPins(after.baseRecords, shifted.map(({ col, row, char, bg }) => ({ col, row, char, backed: backed(bg) }))) });
  }
  return mergeStep(project, before, after, bytesHeld(before.base, after.base, left, kept));
}

// Merge down of the vector layer with the id on the bottom: its shapes (those touching rect where they show, or keys, or
// all), with those beneath on it that overlap them, pressed into the base layer's pixels, where they stop being shapes.
function pressLayer(project, id, rect, keys) {
  const area = rect && { x: rect.c0, y: 2 * rect.r0, w: rect.c1 - rect.c0 + 1, h: 2 * (rect.r1 - rect.r0 + 1) };
  const touched = (shape) => { const box = overlapBounds(shape, project.pixelAspect); return !!box && meets(box, area); }; // where it shows
  const named = keys ?? [...placedShapes(project)].filter(onLayerId(id)).filter(([, shape]) => !area || touched(shape)).map(([key]) => key);
  // The whole layer goes too, unless it has guides: they're never pressed, so the layer stays with them.
  const guided = [...project.shapes].some((entry) => onLayerId(id)(entry) && entry[1].guide);
  const pressed = project.pressedKeys(named, id), whole = !rect && !keys && !guided;
  if (!pressed.size && !whole) return false; // none, or guides alone with no followers: nothing to press, and no step
  const before = { base: project.baseLayer.snapshot(), shapes: project.shapes, baseRecords: project.baseRecords, stack: stackState(project) };
  const done = pressed.size ? project.pressShapes(pressed) : { base: before.base, shapes: project.shapes, baseRecords: project.baseRecords };
  if (!done) return false;
  const after = { ...done, stack: whole ? without(before.stack, id) : before.stack };
  return mergeStep(project, before, after, bytesHeld(before.base, after.base));
}

// Whether the layer with the id is on a plugin solver that reads past its own cell (reach, or a pass 2): its cells at
// the shapes' soft edge showed what it traced there, which paint read a cell at a time loses (docs/model.md R12).
const readsBeside = (project, id) => {
  const ref = project.layerParams.get(id)?.solver, def = ref && solverFor(ref)?.def;
  return !!def && (def.reach > 0 || !!def.refine);
};

// The cells beside what the layer with the id draws (drawn(col, row)), within its plugin solver's reach, that it doesn't
// draw in: where it may show a line it traced there (docs/model.md R12, the Renderer's #besideLine), which a merge keeps
// as it showed. None for a layer on no such solver.
function besideCells(project, id, drawn) {
  const ref = project.layerParams.get(id)?.solver, reach = (ref && solverFor(ref)?.def.reach) || 0;
  if (!reach) return [];
  const { cols } = project, rows = charRowsOf(project.rows), flags = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (!drawn(col, row)) continue;
      for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y++) {
        for (let x = Math.max(0, col - reach); x <= Math.min(cols - 1, col + reach); x++) if (!drawn(x, y)) flags[y * cols + x] = 1;
      }
    }
  }
  return flags.reduce((out, flag, i) => (flag ? [...out, i] : out), []);
}

// Merge down of the vector layer with the id, with character settings of its own, onto the bottom: its shapes can't be
// pressed in as they show (the base would convert them in its characters), so it's the two merges a person could make,
// in one undo step: the shapes as paint onto a cells layer put in its place (shapesOnCells: a cell that paint would show
// otherwise is frozen as it showed, an art layer's characters are written as cells), and that layer into the base exactly
// (onBase, which pins what it froze). The vector layer leaves the stack, or stays with its guides. Whether it merged.
function throughCells(project, id) {
  const start = { stack: stackState(project), shapes: project.shapes };
  const back = () => {
    putState(project, start);
    project.render();
  };
  const made = putLayer(project, 'cells', 'base', project.baseChars);
  if (!shapesOnCells(project, id, made.id, { step: false, soft: readsBeside(project, id) })) {
    back();
    return false;
  }
  // What shows now, as the second merge reads it (levelCells: the lower group's cells), made at once as unlike makes it:
  // a render would come a frame later, and the merge would read the vector layer's look over cells no layer holds now.
  project.composite();
  project.rebuildCells();
  const shapes = project.shapes; // without the layer's, as redo leaves them
  if (!onBase(project, made.id, null)) {
    back();
    return false;
  }
  const entry = project.history.last, { undo, redo } = entry; // the cells layer's merge: this step, with the shapes either side of it
  entry.undo = () => {
    undo();
    back();
  };
  entry.redo = () => {
    project.shapes = shapes;
    redo();
  };
  return true;
}

// The paint layer under a merged layer, a new one: its own paint (if any) with the cells merged in erased (they show what
// the layer above showed now) and the paint from above (from, if any) drawn over it, inside rect or all of it.
function mergedPaint(project, into, erased, from, rect, backs = []) {
  const paint = paintFrom(project.paintLayer, into?.hasPaint ? into.snapshot() : null);
  paint.erase(erased);
  if (backs.length) paint.put(backs);
  if (from?.hasPaint) paint.drawOver(from, rect);
  return paint;
}
const halvesOf = (col, row) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }];
// Whether two cells look the same: one character, and colors no more than ROUNDING apart on any channel. The same color
// reached two ways rounds a step or two apart (By shape works a shape's colors out from its finer samples, paint from
// its grid pixels), which shows the same; a real difference (a soft edge seen at half-cell scale) is more. Two cells that
// each show one color all over (a █, a space, or any character in its background's color: the inside of a shape, where
// By shape's choice between them is a tie it breaks one way above and another below) compare by that color alone.
const ROUNDING = 2;
const near = (a, b) => a === b || (!!a && !!b && Math.abs(a.r - b.r) <= ROUNDING && Math.abs(a.g - b.g) <= ROUNDING && Math.abs(a.b - b.b) <= ROUNDING);
const flatColor = (c) => {
  if (!c) return null;
  if (near(c.fg, c.bg)) return c.bg;
  const coverage = coverageOf(c.char);
  return coverage.every((v) => v === 0) ? c.bg : coverage.every((v) => v === 1) ? c.fg : null;
};
const sameLook = (a, b) => {
  const fa = flatColor(a), fb = flatColor(b);
  if (fa && fb) return near(fa, fb);
  return a?.char === b?.char && near(a?.fg, b?.fg) && near(a?.bg, b?.bg);
};

// The cells at indexes (row * cols + col) a merge into the cells layer with the id under would change, with its after
// (state, mergeStep's) put in place: each worked out as it shows up to that layer (through the pipeline for the lower
// group's or the base's, its pixels and paint composited again first) and set against was, levelCells' up to the merged
// layer before. What goes in as paint converts there once, which can show otherwise than converted under it and again
// over it (a palette's snap, Best match, By shape's finer samples, a layer's own settings): those cells are frozen
// instead (pinned, on the base). The state stays put, as the merge's step puts its after next.
function unlike(project, state, under, indexes, was) {
  if (!indexes.length) return [];
  putState(project, state);
  if (under === 'base' || project.lowerGroup.cells === under) {
    const { cols, rows } = project;
    project.composite();
    project.recompose(indexes.flatMap((i) => halvesOf(i % cols, Math.floor(i / cols))).filter(({ y }) => y < rows));
  }
  const now = levelCells(project, under, indexes);
  return indexes.filter((i) => !sameLook(now[i], was[i]));
}

// The cells at indexes as they show up to the upper layer with the id (level: levelCells', the renderer's upper walk
// stopped there), each written as an exact cell: the character that shows there, and the stored colors that show as it
// (storedLookAt up to the layer, or a shown color itself where it shows as itself, as at neutral sliders). A later palette
// or character setting doesn't convert it again (frozen). Maps 'col,row' to the cell.
function frozenCells(project, id, indexes, level = indexes.length && levelCells(project, id, indexes)) {
  const frozen = new Map();
  if (!indexes.length) return frozen;
  const reads = readsOf(project), params = reads.processParams, cols = reads.cols; // nothing changes till they're all read
  const as = (stored, target) => (target && reads.renderer.effective(target, params).hex.toLowerCase() === target.toLowerCase() ? target : stored);
  const batch = { indexes, levels: new Map() };
  for (const i of indexes) {
    const col = i % cols, row = (i - col) / cols, shown = level[i], look = reads.storedLookAt(col, row, { through: id, shown, batch });
    frozen.set(cellKey(col, row), { ...look, fg: as(look.fg, shown.fg?.hex), ...(look.bg !== undefined && { bg: as(look.bg, shown.bg?.hex) }) });
  }
  return frozen;
}

// Merge down of the cells layer with the id into the cells layer under it (inside rect, or all of it), so that what shows
// doesn't change: each entry completed against the look under it (completeAt) and written there, where that layer's paint
// is erased, and its paint drawn over the paint under it, so it stays paint (Blur and the rest work on it as on any). A
// paint block (Colors only's bare ▄) is paint, not an entry: it goes in as it is where the layer under has no cell of its
// own, and nothing under it is erased. A cell its paint lies over that it has no entry for, or a paint block, where that
// paint on paint shows otherwise (unlike) and covers the cell whole, goes in frozen as it showed (frozenCells) instead
// (freezeUnlike); at a soft edge it stays paint. Entries past the grid go in as they are.
function onCells(project, id, under, rect) {
  const cells = project.cellsOf(id), paint = project.paintOf(id), rows = charRowsOf(project.rows), { cols } = project;
  const inRect = (col, row) => !rect || (col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1);
  const next = new Map(project.cellsOf(under)), kept = new Map(), erased = [], blocks = [], backs = [];
  const underPaint = project.paintOf(under), reads = readsOf(project); // the looks under, read before any's written
  for (const [key, entry] of cells) {
    const { col, row } = parseKey(key);
    if (!inRect(col, row)) kept.set(key, entry);
    else if (col >= cols || row >= rows) next.set(key, entry);
    else if (isPaintBlock(entry)) { // paint, not a cell of its own: it stays one over the paint under it, or goes
      const below = next.get(key);
      if (!below || isPaintBlock(below)) next.set(key, entry);
      else if (project.renderStyle === 'ansi' && ownEntry(below, 'ansi')) {
        // In ANSI it showed in place of the character under it (blockOver, docs/model.md R5): it takes that place, as a
        // block written on that layer does (writeBlocks), the character's own background going into the paint under.
        next.set(key, entry);
        if (below.bg) {
          backs.push(...halvesOf(col, row).filter(({ y }) => y < project.rows).map(({ x, y }) => {
            const bg = hex2rgb(below.bg), paint = underPaint?.pixelAt(x, y);
            return { x, y, ...(paint ? over(bg, paint) : bg), a: 1 };
          }));
        }
      }
      blocks.push(row * cols + col);
    } else {
      next.set(key, reads.completeAt(col, row, entry, id));
      if (!isFrozen(entry)) erased.push(...halvesOf(col, row)); // a frozen cell's paint under it comes down with it
    }
  }
  const painted = [];
  if (paint?.hasPaint) {
    const r = rect ?? project.gridRect();
    for (let row = r.r0; row <= r.r1; row++) for (let col = r.c0; col <= r.c1; col++) {
      if (!cells.has(cellKey(col, row)) && (paint.colorAt(col, 2 * row) || paint.colorAt(col, 2 * row + 1))) painted.push(row * cols + col);
    }
  }
  painted.push(...blocks);
  if (rect && !erased.length && !painted.length) return false; // nothing drawn inside: no empty undo step
  const inside = (i) => inRect(i % cols, Math.floor(i / cols));
  const beside = rect ? [] : besideCells(project, id, (col, row) => !cells.has(cellKey(col, row)) && !!(paint?.colorAt(col, 2 * row) || paint?.colorAt(col, 2 * row + 1))).filter(inside);
  const checked = [...painted, ...beside], was = checked.length && levelCells(project, id, checked), frozen = frozenCells(project, id, checked, was);
  const before = { stack: stackState(project) };
  const into = mergedPaint(project, underPaint, erased, paint && paintFrom(paint, paint.snapshot()), rect, backs);
  const left = rect && paint ? paintFrom(paint, paint.snapshot()) : null;
  left?.clearCells(rect);
  const after = () => {
    const stack = withData(before.stack, under, { editCells: next, paintLayer: into, hasPaint: into.hasPaint });
    return { stack: rect ? withData(stack, id, { editCells: kept, paintLayer: left, hasPaint: !!left?.hasPaint }) : without(stack, id) };
  };
  freezeUnlike(project, after(), under, painted, was, frozen, next, into, [], false, beside);
  return mergeStep(project, before, after(), bytesHeld(into, next, left, kept));
}

// The cells at indexes that a merge's after (state) would show otherwise (unlike) written into next as they showed
// (frozen's), marked frozen (docs/model.md R3): the paint into has there stays under them (the Preview shows it, the
// layers above lay over it as they did, and paint written or erased there drops the mark), and the converter shows the
// mark instead of converting it. Only a cell into's paint covers whole: at a soft edge what showed held the colors under
// the paint (the picture's, or a hidden base's black), which a pin would keep after they changed, so it stays paint.
// Those at always (an art layer's characters, someone's own) are written unmarked, the paint there erased.
function freezeUnlike(project, state, under, indexes, was, frozen, next, into, always = [], soft = false, beside = []) {
  const { cols } = project;
  const write = (i, mark) => {
    const col = i % cols, row = (i - col) / cols, key = cellKey(col, row);
    next.set(key, mark ? Object.freeze({ ...frozen.get(key), frozen: true }) : frozen.get(key));
    if (!mark) into.erase(halvesOf(col, row));
  };
  for (const i of always) write(i, false);
  const covered = (i) => { const col = i % cols, row = (i - col) / cols; return halvesOf(col, row).every(({ x, y }) => into.pixelAt(x, y)?.a === 1); };
  // Beside what the layer drew (besideCells), a cell with no paint of into's under it goes in as a character of its own.
  const by = new Set(beside);
  for (const i of unlike(project, state, under, [...(soft ? indexes : indexes.filter(covered)), ...beside], was)) write(i, !by.has(i) || covered(i));
  into.recheckPaint();
}

// Merge down of the vector layer with the id into the cells layer under it: its shapes go in as paint (their stored
// colors at grid resolution, as the Eyedropper reads them) drawn over that layer's paint, so Blur and the rest work on them
// as on any paint, and the layer and its shapes go (its guides, which draw nothing, stay, and the layer with them). A cell
// an art layer gives a character, or one the shapes cover whole where the paint shows otherwise than they did (unlike), is
// written there instead, exactly as it showed (frozenCells; freezeUnlike): at the shapes' soft edge it stays paint.
// step: false puts it in place with no undo step and nothing drawn (mergeShapesIntoPicture's first half, whose step
// holds it). False, nothing changed, when a guide couldn't come out of its group (afterPress).
function shapesOnCells(project, id, under, { step = true, soft = false } = {}) {
  project.syncShapeLayers();
  const shapes = project._upperShapes.get(id), { cols } = project, reached = [];
  if (shapes?.drawsShapes) {
    for (let row = 0, rows = charRowsOf(project.rows); row < rows; row++) for (let col = 0; col < cols; col++) if (shapes.charAt(col, row) !== undefined) reached.push(row * cols + col);
  }
  const beside = shapes?.drawsShapes ? besideCells(project, id, (col, row) => shapes.charAt(col, row) === null) : [];
  const checked = [...reached, ...beside], was = checked.length && levelCells(project, id, checked), frozen = frozenCells(project, id, checked, was);
  const from = paintFrom(project.paintLayer), art = [], painted = [];
  for (const i of reached) {
    const col = i % cols, row = (i - col) / cols;
    if (shapes.charAt(col, row) !== null) { art.push(i); continue; } // a character paint can't hold
    painted.push(i);
  }
  // The shapes at their own detail (the base layer's scale, finer than the grid), not a grid pixel at a time, so By
  // shape samples the paint as it sampled the shapes above (docs/model.md R7) and little needs freezing; what an art
  // layer draws is erased under its characters (freezeUnlike).
  if (shapes?.drawsShapes) from.drawOver(shapes);
  const before = { stack: stackState(project), shapes: project.shapes };
  const into = mergedPaint(project, project.paintOf(under), [], from, null), next = new Map(project.cellsOf(under));
  // Guides draw nothing: they stay, out of any group pressed.
  const kept = afterPress(project.shapes, new Set([...project.shapes].filter((entry) => onLayerId(id)(entry) && !isGroup(entry[1])).map(([key]) => key)));
  if (!kept) return false;
  const guided = [...kept].some(onLayerId(id));
  const after = () => {
    const merged = withData(before.stack, under, { editCells: next, paintLayer: into, hasPaint: into.hasPaint });
    return { stack: guided ? merged : without(merged, id), shapes: kept };
  };
  freezeUnlike(project, after(), under, painted, was, frozen, next, into, art, soft, beside);
  if (step) return mergeStep(project, before, after(), bytesHeld(into, next));
  putState(project, after());
  return true;
}

// Merge down of the vector layer with the id into the vector layer under it: its shapes (only those with keys, when
// given: a key in a group brings its whole outermost group) move onto that layer and stay shapes, above the ones already
// there, as they showed. Every top-level record, a shape or a group, is numbered again in the order it's stacked (its
// layer's place, then z), so the moved ones' numbers are above that layer's own whatever order they were drawn in; what's
// in a group keeps its number among its siblings and moves with it. With no keys the layer leaves the stack, its guides
// moved with the rest. False, and no step, with nothing to move, or (with a toast) when an art layer has no room for its
// new number.
function shapesOnVector(project, id, under, keys) {
  const rank = (shape) => project.layers.findIndex((layer) => layer.id === (shape.layer ?? 'vector'));
  const topOf = (key) => ancestorsOf(project.shapes, key).at(-1) ?? key, chosen = keys && new Set(keys.map(topOf));
  const moves = ([key, shape]) => (shape.layer ?? 'vector') === id && (!chosen || chosen.has(topOf(key)));
  if (keys && ![...project.shapes].some(moves)) return false;
  const next = new Map(), to = under === 'vector' ? undefined : under; // a shape on the first vector layer names none
  const place = (entry, changes) => next.set(entry[0], withShape(entry[1], { ...changes, ...(moves(entry) && { layer: to }) }));
  stacked([...project.shapes].filter(([key]) => topOf(key) === key), rank).forEach((entry, z) => place(entry, { z }));
  for (const entry of project.shapes) if (!next.has(entry[0])) place(entry, {}); // what's in a group
  if (![...next.values()].every((shape) => shapeFromStranger(shape))) {
    toast(t('art.tooBig'));
    return false;
  }
  const before = { stack: stackState(project), shapes: project.shapes };
  return mergeStep(project, before, { stack: keys ? before.stack : without(before.stack, id), shapes: next }, 0);
}

export const mergingActions = {
  // Bake: the picture as it shows becomes the image and the Transform, Adjustment and Effect
  // sliders go back to neutral, with nothing on the canvas changing. The image is what the
  // preview is made from (the processed image at its processing size; the palette isn't baked,
  // it keeps applying). Under CGA/VGA that can tip a cell near a palette boundary (8-bit rounding);
  // lockPalette bakes the palette into the image instead, so nothing moves, but the picture keeps
  // only the palette's colors. Dithered, or with Best match or By shape, CGA/VGA snap on the grid (as other palettes do): exact either way. The color transforms also tint the drawing when it's shown, so they're
  // burnt into it (paint, the base's own pixels, edit cells) and into the color pair and the
  // clipboard; recent colors are shared across projects and stay. One undo step (slider moves after
  // it are steps of their own).
  async bake({ lockPalette = false } = {}) {
    // The vector layers on the bottom are pressed in: a hidden one's shapes would be lost, so it's refused (refusedHidden).
    if (!this.canBake || this._baking || refusedHidden(this, ['base', ...lowerGroup(this.layers, this.baseChars).vectors])) return;
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this._baking = true;
    let again = false;
    try {
      this.ensureLayer();
      this.commitPending();
      this.settle(); // the picture it reads as a full walk shows it
      this.noteFrame();
      const workspace = useWorkspaceStore();
      const params = this.processParams;
      const doc = this._document, version = this.history.version, frame = this.frame;

      const canvas = await processedImage(this.image, params, { snap: lockPalette });
      const blob = await canvasPng(canvas);
      const image = await loadImage(blob);
      const imageBuffer = await blob.arrayBuffer();
      findUniform(image, imageBuffer); // still one color (a blank canvas's): nothing for Smoothing or the image filters to work on (#200)
      // Meanwhile: another document is left alone; a change to this one (a stroke begun is closed
      // now, so its undo isn't recorded against the baked layers) means baking what shows now.
      if (this._document !== doc) return;
      this.commitPending();
      if (this.image !== params.image || this.history.version !== version || this.frame !== frame) {
        again = true;
        return;
      }

      // The plugin filters that ran are baked in and cleared; one that didn't (missing, off, failed) keeps its values.
      const running = new Set(params.pluginFilters.map(({ ref }) => ref));
      const defaults = { ...Object.assign({}, ...RESET_GROUPS.map(groupDefaults)), filterOptions: Object.fromEntries(Object.entries(params.filterOptions).filter(([ref]) => !running.has(ref))) };
      const sliders = (from = this) => Object.fromEntries(Object.keys(defaults).map(key => [key, from[key]]));
      const baked = (snapshot) => snapshot && { ...snapshot, canvas: bakedCanvas(snapshot.canvas, params) };
      const clip = toRaw(workspace.clipboard);
      const before = {
        image: this.image, imageBuffer: this.imageBuffer, workingCopy: this.imageIsWorkingCopy, sliders: sliders(params), // what it was baked with
        base: this.baseLayer.snapshot(), stack: stackState(this), shapes: this.shapes, baseRecords: this.baseRecords,
        fg: workspace.editFgColor, bg: workspace.editBgColor, clipboard: clip,
        frames: this.hasFrames && this.frames.map(({ kind, changes }) => ({ kind, changes })),
      };
      // A still's shapes on the vector layers on the bottom are pressed into the base (pressShapes takes only those); the
      // rest, and an animation's, stay shapes, in baked colors. Every cells layer's colors are baked.
      const pressed = !this.hasFrames && this.shapes.size ? this.pressShapes(new Set(this.shapes.keys())) : undefined;
      if (pressed === null) return; // a guide couldn't come out of its group (a toast says so)
      const bakedData = ({ editCells, paintLayer, hasPaint }) => ({
        editCells: bakeEditCells(editCells, params), hasPaint,
        paintLayer: paintLayer?.hasPaint ? paintFrom(paintLayer, baked(paintLayer.snapshot())) : paintLayer,
      });
      const after = {
        image, imageBuffer, workingCopy: true, sliders: defaults,
        base: baked(pressed?.base ?? before.base), stack: { data: new Map([...before.stack.data].map(([id, data]) => [id, bakedData(data)])) },
        shapes: bakedShapes(pressed ? pressed.shapes : this.shapes, params), baseRecords: pressed?.baseRecords ?? this.baseRecords,
        fg: getEffectiveColor(before.fg, params), bg: getEffectiveColor(before.bg, params),
        clipboard: bakedClipboard(clip, params),
        frames: before.frames && before.frames.map(({ kind, changes }) => ({ kind, changes: bakedChanges(changes, params) })),
      };

      // The color pair and the clipboard swap only while they hold what the other side left: a
      // color picked or a block copied since is kept.
      const apply = (state, from) => {
        putSettings(this, { image: shallowRef(state.image), imageBuffer: state.imageBuffer, imageIsWorkingCopy: state.workingCopy, ...state.sliders }); // the plugin filters' values replaced, not merged
        this.baseLayer.restore(state.base);
        putStack(this, state.stack);
        this.shapes = state.shapes;
        this.setBaseRecords(state.baseRecords);
        if (workspace.editFgColor === from.fg) workspace.editFgColor = state.fg;
        if (workspace.editBgColor === from.bg) workspace.editBgColor = state.bg;
        if (toRaw(workspace.clipboard) === from.clipboard) workspace.clipboard = state.clipboard;
        if (state.frames) this.setAllFrames(state.frames);
        this.render();
      };
      apply(after, before);
      const layersHeld = [...after.stack.data.values()].flatMap(({ editCells, paintLayer }) => [editCells, paintLayer?.hasPaint && paintLayer]);
      this.pushWholeLayer(() => apply(before, after), () => apply(after, before), bytesHeld(before.base, before.image, before.imageBuffer, after.base, after.image, after.imageBuffer, ...layersHeld, ...(after.frames || []).map(({ changes }) => changes)), { everyFrame: true });
    } catch (e) {
      console.error('Failed to bake', e);
      alert(t('document.bakeFailed'));
    } finally {
      this._baking = false;
      if (again) await this.bake({ lockPalette });
    }
  },

  // Flatten: everything the drawing shows (the picture as converted, every shown layer) becomes plain ANSI cells exactly
  // as they show, on a cells layer over a black base (layer 'edit', the layer with that id, made when there's none) or
  // stamped onto the base with every character pinned ('base'), and the image is a black picture. Every other layer goes,
  // hidden ones too (the dialog says so first), what's left shows, and its character settings are the base's. The
  // settings that convert go back (the sliders, the art style to ANSI, Dither, the character choice); a Number palette is
  // kept as its colors, so it isn't picked again from the black, and Color ASCII's in-between colors go full color.
  // Nothing on the canvas changes. Cells past a shrunk grid's edge stay, on the cells layer. Off with frames: the picture
  // is under every one. One undo step; true when it flattened.
  async flattenDrawing({ layer = 'edit' } = {}) {
    if (!this.canFlatten || this._flattening || this._baking || this._merging) return false;
    if (this._artInside) this.leaveArt();
    this._flattening = true;
    let again = false, base = null; // the base as it was, once this starts writing it
    try {
      this.ensureLayer();
      this.commitPending();
      this.settle(); // the picture it reads as a full walk shows it
      const workspace = useWorkspaceStore();
      const params = this.processParams;
      const doc = this._document, version = this.history.version, image = this.image;
      const picture = await blackPicture(this.cols, this.rows, this.baseLayer.scale); // the same processing scale
      if (this._document !== doc) return false;
      this.commitPending();
      if (this.image !== image || this.history.version !== version || !this.canFlatten) {
        again = true;
        return false;
      }

      const { cols } = this, rows = charRowsOf(this.rows);
      // { col, row, char, fg, bg, fgIndex?, bgIndex? }: each cell as it shows, a wide character's trail a space in its
      // colors, a 256-color index a lower one shares (16, 231) kept
      const grid = [], shownPalette = this.renderer.palette, colorAscii = this.renderStyle === 'colorAscii';
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const cell = this.cells[row * cols + col];
          const fgIndex = sharedIndex(cell.fg.c, shownPalette), bgIndex = sharedIndex(cell.bg.c, shownPalette);
          // In Color ASCII a cell that shows a background is backed, so it stays a box of one color (R8).
          const backed = colorAscii && cell.bg.hex.toLowerCase() !== ASCII_BG.hex.toLowerCase();
          grid.push({ col, row, char: cell.wide === 'trail' ? ' ' : cell.char, fg: cell.fg.hex, bg: cell.bg.hex, ...(fgIndex !== undefined && { fgIndex }), ...(bgIndex !== undefined && { bgIndex }), ...(backed && { backed }) });
        }
      }
      const stack = stackState(this);
      const past = this.layers.flatMap(({ id }) => [...stack.data.get(id)?.editCells ?? []]).filter(([key]) => { const { col, row } = parseKey(key); return col >= cols || row >= rows; });

      const defaults = { ...Object.assign({}, ...RESET_GROUPS.map(groupDefaults)), ...Object.fromEntries(FLATTENED.map((key) => [key, getSetting(key).default])) };
      const kept = (from) => ({ ...Object.fromEntries(Object.keys(defaults).map((key) => [key, from[key]])), quantize: from.quantize, palette: from.palette });
      const clip = toRaw(workspace.clipboard);
      const before = {
        image, imageBuffer: this.imageBuffer, workingCopy: this.imageIsWorkingCopy, fit: this.fit && { ...toRaw(this.fit) }, settings: kept(this),
        base: this.baseLayer.snapshot(), stack, shapes: this.shapes, baseRecords: this.baseRecords,
        fg: workspace.editFgColor, bg: workspace.editBgColor, clipboard: clip,
      };
      // The palette stays while it has every color the cells show (a Number palette as its colors, so it isn't picked
      // again from the black); a color off it (Monochrome ASCII's white, on a palette without it) and it'd snap: full color.
      const palette = this.renderer.palette ?? [], inPalette = new Set(palette.map((p) => p.hex.toLowerCase()));
      const offPalette = palette.length > 0 && grid.some(({ fg, bg }) => !inPalette.has(fg.toLowerCase()) || !inPalette.has(bg.toLowerCase()));
      const counted = this.quantize === 'count' && palette.length > 0;
      const settings = { ...defaults, quantize: offPalette ? 'none' : counted ? 'palette' : this.quantize, palette: counted && !offPalette ? palette.map((p) => p.hex.toUpperCase()).join(' ') : this.palette };

      // The layers left: the bottom, and for 'edit' the edit layer (as it was, or a new one), each shown, with the base's
      // character settings as they come out.
      const chars = Object.freeze(Object.fromEntries(CHAR_KEYS.map((key) => [key, key in settings ? settings[key] : this[key]])));
      const edit = this.layerById('edit') ?? { id: 'edit', kind: 'cells', n: 1, name: null };
      const layers = [Object.freeze({ ...this.layers[0], hidden: false }), ...(layer === 'edit' ? [Object.freeze({ ...edit, hidden: false, chars: layerChars('cells', chars) })] : [])];
      const editCells = new Map([...(layer === 'edit' ? grid.map(({ col, row, ...entry }) => [cellKey(col, row), entry]) : []), ...bakeEditCells(new Map(past), params)]);

      // The base: black for the edit layer's grid, or the grid's cells as Merge down writes them (writeBaseCells).
      base = before.base;
      this.baseLayer.restore(null);
      if (layer === 'base') this.baseLayer.paint(grid.flatMap(({ col, row, fg, bg }) => [{ x: col, y: 2 * row, ...hex2rgb(bg), alpha: 1 }, { x: col, y: 2 * row + 1, ...hex2rgb(fg), alpha: 1 }]));
      const after = {
        image: picture.image, imageBuffer: picture.imageBuffer, workingCopy: true, fit: { dx: 0, dy: 0, dw: cols, dh: this.rows }, settings,
        base: this.baseLayer.snapshot(), shapes: new Map(),
        stack: { layers, data: new Map(layer === 'edit' ? [['edit', { editCells, paintLayer: paintFrom(this.paintLayer), hasPaint: false }]] : []) },
        baseRecords: layer === 'base' ? withPins(EMPTY_BASE, grid) : EMPTY_BASE, // each character pinned with its indexes
        fg: getEffectiveColor(before.fg, params), bg: getEffectiveColor(before.bg, params), clipboard: bakedClipboard(clip, params),
      };

      // The color pair and the clipboard swap only while they hold what the other side left (as Bake's).
      const apply = (state, from) => {
        putSettings(this, { image: shallowRef(state.image), imageBuffer: state.imageBuffer, imageIsWorkingCopy: state.workingCopy, ...state.settings });
        this.fit = state.fit && { ...state.fit }; // set, not patched: a patch would merge into the object before holds
        this.baseLayer.restore(state.base);
        this.shapes = state.shapes;
        this.setBaseRecords(state.baseRecords);
        putStack(this, state.stack);
        if (workspace.editFgColor === from.fg) workspace.editFgColor = state.fg;
        if (workspace.editBgColor === from.bg) workspace.editBgColor = state.bg;
        if (toRaw(workspace.clipboard) === from.clipboard) workspace.clipboard = state.clipboard;
        this.render();
      };
      apply(after, before);
      workspace.pickLayer(layer); // the layer it's on now
      const step = this.history.version;
      this.pushWholeLayer(() => apply(before, after), () => apply(after, before), bytesHeld(before.base, before.image, before.imageBuffer, after.base, after.image, after.imageBuffer, editCells), { everyFrame: true, layerOp: true });
      joinRecords(this, step, stack.layers.map(({ id }) => id), 'base', null, true); // every layer's, the one left and a hidden one's too
      return true;
    } catch (e) {
      if (base) this.baseLayer.restore(base); // written before the step was recorded: the drawing stays as it was
      console.error('Failed to flatten', e);
      alert(t('document.flattenFailed'));
      return false;
    } finally {
      this._flattening = false;
      if (again) await this.flattenDrawing({ layer });
    }
  },

  // What merging a cell into the base shows: its two halves (top, bottom) under the paint, and
  // the character to pin. Color ASCII shows a converted cell's foreground on black and rebuilds it as the
  // halves' average; a cell showing another character than its own (▄ for a solid one under
  // paint) goes in as its two half colors. A cell going in as it shows keeps its colors' 256-color indexes (fgIndex,
  // bgIndex: an entry's own, or the base's under it).
  // entry: the cells layer's own there (the one in use's unless said); shown: the character it shows there, before the
  // wide layout, so a wide character's trail pins its own character, not its lead's (levelCells': what's over the layer
  // isn't in it).
  // paint: the layer's, laid over the cell (the caller draws it over the pixels it writes, half by half, as coverCell
  // tints the character); a Color ASCII cell on black folds it into its ink instead (folded: the caller draws none there).
  mergeCellOf(col, row, entry = this.editCellAt(col, row), shown = levelCells(this, this.editId)[cellIndex(col, row, this.cols)]?.char, paint = this.paintLayer) {
    const cell = entry ? mergeEntry(this.baseCellAt(col, row), entry) : this.baseCellAt(col, row);
    const char = shown ?? cell.char;
    // Color ASCII: a cell that shows a background (its own, or a pin's under it whose two pixels differ or that's backed)
    // goes in as its two colors, which a pin keeps showing (Cells.js pinnedCell, docs/model.md R8), backed where the
    // background isn't black, so one of the ink's own color stays a box of it. One on black shows one ink, the average of
    // its two halves, each the ink with the paint over it (coverCell, then buildCell), and goes in as that ink twice.
    const ascii = this.renderStyle === 'colorAscii', black = ASCII_BG.hex.toLowerCase();
    const pinTop = this.baseColorAt(col, 2 * row).toLowerCase(); // a pin's black top is no background (coverCell's backed)
    const pinBg = this.renderer.pinAt(col, row) !== undefined && pinTop !== black && (isBackedPin(this.baseRecords, cellKey(col, row)) || pinTop !== this.baseColorAt(col, 2 * row + 1).toLowerCase());
    const showsBg = ascii && (!!entry?.bg || pinBg);
    if (ascii && !showsBg) {
      const fg = hex2rgb(cell.fg), pTop = paint?.pixelAt(col, 2 * row), pBottom = paint?.pixelAt(col, 2 * row + 1);
      const ink = pTop || pBottom ? coverCell({ char, fg: { ...fg, hex: cell.fg }, bg: ASCII_BG }, pTop, pBottom, { renderStyle: 'colorAscii', palette: this.renderer.palette }).fg : fg;
      return { col, row, top: ink, bottom: { ...ink }, char, folded: !!(pTop || pBottom), backed: false };
    }
    const [top, bottom] = ascii ? [hex2rgb(cell.bg), hex2rgb(cell.fg)]
      : char === cell.char ? [hex2rgb(cell.bg), hex2rgb(cell.fg)]
        : halfColors({ char: cell.char, fg: hex2rgb(cell.fg), bg: hex2rgb(cell.bg) });
    const exact = !ascii && char === cell.char;
    // Backed (R8): a character of someone's own whose background (its own, or a pin's that shows one) isn't black, in any
    // style, so Color ASCII shows it then.
    const backed = (showsBg || (exact && (!!entry?.bg || pinBg))) && !isPaintBlock(entry) && !isFrozen(entry) && cell.bg.toLowerCase() !== black;
    // A half the entry leaves to the base (a typed letter's with no BG), with no paint over it, keeps the base's own pixels
    // (kept: [top, bottom]), which show as they showed. Written as a stored color instead, the base's snap of it (on the
    // graphics card) can land a palette step off (a tie broken the other way) or never make it at all (the picture's cell
    // can show a mix of its pixels' snaps, as under Posterize). docs/model.md R3.
    const leaves = (y) => exact && !paint?.pixelAt(col, y);
    const kept = [!entry?.bg && leaves(2 * row), !entry?.fg && leaves(2 * row + 1)];
    return { col, row, top, bottom, char, kept, backed, ...(exact && { fgIndex: cell.fgIndex, bgIndex: cell.bgIndex }) };
  },

  // Merge into the picture: the cells layer with the id (the one in use by default; another is picked first), inside rect
  // or all of it, directly on the bottom, becomes part of the image,
  // so every effect applies to it, live, like the photo. The image becomes the picture at its
  // working size (m processed pixels per grid pixel) with nothing applied, the layer's paint laid
  // over it at its own detail: the converter's own characters (a frozen cell's among them: its paint) keep the
  // picture's pixels under the paint (where the base's own pixels or an entry's colors show, those, as m x m blocks) and
  // come back from the picture; a character of someone's own (typed, opened, pasted, a line, a pin), a wide character and
  // anything outside the picture's area (the letterbox) merge exactly, pinned, so a letter stays a letter; a laid block
  // or a paint block goes in unpinned and is picked again: in ANSI a solid one as its two halves, any other drawn in as
  // its glyph (in the drawing's font) (mergeKind, docs/model.md R3). The sliders aren't touched. One undo step, and the layer leaves
  // the stack as Merge down's does.
  async mergeIntoPicture(rect = null, id = this.editId) {
    const below = this.layers[this.layers.findIndex((layer) => layer.id === id) - 1];
    if (!this.image || this._merging || this.hasFrames || !below || refusedHidden(this, [id, 'base'])) return;
    if (below.kind === 'vector') return void toast(t('toolbar.mergeOntoVector'));
    if (below.id !== 'base') return;
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    if (id !== this.editId) useWorkspaceStore().pickLayer(id); // what's read below is the layer in use's
    this._merging = true;
    const sharing = this._sharing;
    sharing?.hold?.();
    let again = false;
    try {
      this.ensureLayer();
      this.commitPending();
      this.settle(); // the picture it reads as a full walk shows it
      const params = this.processParams;
      const doc = this._document, version = this.history.version;
      const neutral = { ...params, ...Object.assign({}, ...RESET_GROUPS.map(groupDefaults)), pluginFilters: [] }; // the picture as it is: the sliders and filters stay, and apply to what it becomes
      const fitNow = params.fit ?? this.fitFor(this.cols, this.rows);
      const m = fittingScale(workingScale(this.image, params) ?? Math.max(2, Math.floor(400 / Math.max(this.cols, this.rows))), fitNow.dw, fitNow.dh);
      // A picture too long for the GPU at a pixel a grid pixel can't take the drawing in whole pixels:
      // it merges exactly instead.
      if (m < 1) {
        this.mergeDown(id, rect);
        return;
      }
      const width = this.image.naturalWidth || this.image.width, height = this.image.naturalHeight || this.image.height;
      // Already at its working size (after a Bake or an earlier merge): its own pixels, exactly; a
      // render through the pipeline would round them a level here and there.
      const atSize = width === fitNow.dw * m && height === fitNow.dh * m;
      const canvas = atSize ? copyOf(this.image, width, height) : await processedImage(this.image, neutral, { m });
      await loadReferenceFont(); // a glyph the drawing font lacks is drawn in it: a fallback font's would be baked in
      // Meanwhile: another document is left alone; a change to this one means merging what shows now.
      if (this._document !== doc) return;
      this.commitPending();
      if (this.image !== params.image || this.history.version !== version) {
        again = true;
        return;
      }

      const fit = params.fit ?? this.fitFor(this.cols, this.rows);
      const rows = charRowsOf(this.rows);
      const inRect = (col, row) => !rect || (col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1);
      const inPicture = (col, row) => col >= fit.dx && col < fit.dx + fit.dw && 2 * row >= fit.dy && 2 * row + 1 < fit.dy + fit.dh;

      // The paint at grid resolution: each grid pixel's block averaged, as the layer's own reads do (the Renderer draws it
      // this way before adjusting it). A nearest-pixel sample would drop the pixels of a soft edge a block holds.
      const paintIn = this.paintLayer.pixelsIn(0, 0, this.cols - 1, this.rows - 1);
      const paintAt = (x, y) => paintIn(x, y) ?? { r: 0, g: 0, b: 0, a: 0 };

      // The paint at its own detail (k pixels a grid pixel), laid over a cell's block of the picture (m a grid pixel): what By
      // shape sampled while it was the layer's, so the picture holds the strokes' shapes and not a flat color a half. Each
      // picture pixel takes the paint it covers weighted by area (its colors by their alpha, as PaintLayer.average reads
      // them), so a grid pixel's block holds the paint's average exactly, scaled up or down; the browser's smoothing
      // doesn't (6 levels off on a soft edge).
      const k = this.paintLayer.scale, fine = ctx2d(this.paintLayer.canvas).getImageData(0, 0, this.paintLayer.canvas.width, this.paintLayer.canvas.height);
      const paintFine = (col, row) => {
        const x0 = (col - fit.dx) * m, y0 = (2 * row - fit.dy) * m, block = ctx.getImageData(x0, y0, m, 2 * m), out = block.data, s = k / m;
        for (let ty = 0; ty < 2 * m; ty++) {
          const sy0 = 2 * row * k + ty * s, sy1 = sy0 + s;
          for (let tx = 0; tx < m; tx++) {
            const sx0 = col * k + tx * s, sx1 = sx0 + s;
            let r = 0, g = 0, b = 0, a = 0;
            for (let y = Math.floor(sy0); y < sy1 && y < fine.height; y++) {
              const wy = Math.min(y + 1, sy1) - Math.max(y, sy0);
              for (let x = Math.floor(sx0); x < sx1 && x < fine.width; x++) {
                const o = (y * fine.width + x) * 4, al = fine.data[o + 3] * wy * (Math.min(x + 1, sx1) - Math.max(x, sx0));
                if (!al) continue;
                r += fine.data[o] * al; g += fine.data[o + 1] * al; b += fine.data[o + 2] * al; a += al;
              }
            }
            if (!a) continue;
            const cover = a / (255 * s * s), o = (ty * m + tx) * 4;
            out[o] = Math.round(r / a * cover + out[o] * (1 - cover));
            out[o + 1] = Math.round(g / a * cover + out[o + 1] * (1 - cover));
            out[o + 2] = Math.round(b / a * cover + out[o + 2] * (1 - cover));
          }
        }
        ctx.putImageData(block, x0, y0);
      };

      // The covered cells: edit cells and cells with paint, in the grid (and the rect).
      const covered = new Map();
      for (const key of this.editCells.keys()) {
        const { col, row } = parseKey(key);
        if (col < this.cols && row < rows && inRect(col, row)) covered.set(key, { col, row });
      }
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < this.cols; col++) {
          if (inRect(col, row) && (paintAt(col, 2 * row).a || paintAt(col, 2 * row + 1).a)) covered.set(cellKey(col, row), { col, row });
        }
      }

      if (!covered.size) return; // nothing drawn (in the rect): no empty undo step
      const ctx = ctx2d(canvas), level = levelCells(this, id);
      const exactPixels = [], pictureCells = [], pins = [], unpins = [];
      const reads = readsOf(this); // the cells read, none written, till the picture's made
      const opensUnder = ({ char, fg, bg }) => opensToPaint({ char, fg: { hex: fg.toLowerCase() }, bg: { hex: bg.toLowerCase() } }, reads.renderStyle);
      for (const [key, { col, row }] of covered) {
        // A frozen cell is paint (R1): its pin goes and its paint goes into the picture, where Blur reaches it, as the
        // converter's own does. A paint block outside ANSI is its paint too: the converter's, into the picture.
        const held = reads.editCellAt(col, row), entry = isFrozen(held) ? undefined : held;
        const pin = reads.baseRecords.pins.get(key);
        const showing = shownEntry(entry, reads.renderStyle), char = showing?.char ?? pin;
        // Someone's own character (a pin's too) merges exactly, unless paint lies over it and it has no ink to tint, so it
        // shows the paint (R2: a pinned space under a stroke, a typed █): that's paint, into the picture. A block element
        // (hand-drawn blocks, a pin's too), a laid block or a paint block goes in to be picked again (mergeKind).
        const mine = showing ? !!ownEntry(entry, reads.renderStyle) && !isLaid(entry) : pin !== undefined;
        const own = mine && !((paintAt(col, 2 * row).a || paintAt(col, 2 * row + 1).a) && opensUnder(entry ? mergeEntry(reads.baseCellAt(col, row), entry) : reads.baseCellAt(col, row)));
        const kind = mergeKind({ char, renderStyle: reads.renderStyle, inPicture: inPicture(col, row), wide: char !== undefined && isWideChar(char), own });
        let top, bottom, folded = false, kept = [];
        const paintOver = (half, y) => (folded ? half : over(half, paintAt(col, y)));
        if (kind === 'exact') {
          const merged = reads.mergeCellOf(col, row, entry, level[cellIndex(col, row, reads.cols)]?.char);
          ({ top, bottom, folded = false, kept = [] } = merged); // none on black in Color ASCII: its ink goes in twice
          // its indexes as onBase keeps them, where no paint is over that half
          const fgIndex = paintAt(col, 2 * row + 1).a ? undefined : merged.fgIndex, bgIndex = paintAt(col, 2 * row).a ? undefined : merged.bgIndex;
          if (entry || pin) pins.push({ col, row, char: entry ? merged.char : level[cellIndex(col, row, reads.cols)]?.char ?? pin, fgIndex, bgIndex, backed: merged.backed });
        } else {
          const cell = entry ? mergeEntry(reads.baseCellAt(col, row), entry) : reads.baseCellAt(col, row);
          [top, bottom] = kind === 'picture' ? [hex2rgb(cell.bg), hex2rgb(cell.fg)]
            : halfColors({ char: cell.char, fg: hex2rgb(cell.fg), bg: hex2rgb(cell.bg) });
          unpins.push({ col, row });
          pictureCells.push({ col, row });
          if (kind === 'glyph') { // its glyph in its two colors, then the paint over it
            drawGlyphCell(ctx, { char, fg: cell.fg, bg: cell.bg }, (col - fit.dx) * m, (2 * row - fit.dy) * m, m, { font: reads.drawingFont });
            paintFine(col, row);
            continue;
          }
          if (kind === 'picture') { // the picture's own pixels, but where the base or an entry's colors show, then the paint over them
            [top, bottom].forEach(({ r, g, b }, half) => {
              if (!entry && !this.baseLayer.pixelAt(col, 2 * row + half)) return;
              ctx.fillStyle = rgb2hex({ r, g, b });
              ctx.fillRect((col - fit.dx) * m, (2 * row + half - fit.dy) * m, m, m);
            });
            paintFine(col, row);
            continue;
          }
        }
        const shown = [paintOver(top, 2 * row), paintOver(bottom, 2 * row + 1)];
        if (kind === 'exact') {
          exactPixels.push(...[{ x: col, y: 2 * row, ...shown[0], alpha: 1 }, { x: col, y: 2 * row + 1, ...shown[1], alpha: 1 }].filter((_, half) => !kept[half]));
        } else {
          shown.forEach(({ r, g, b }, half) => {
            ctx.fillStyle = rgb2hex({ r, g, b });
            ctx.fillRect((col - fit.dx) * m, (2 * row + half - fit.dy) * m, m, m);
          });
        }
      }
      const blob = await canvasPng(canvas);
      const image = await loadImage(blob);
      const imageBuffer = await blob.arrayBuffer();
      findUniform(image, imageBuffer); // still one color (a blank canvas's): nothing for Smoothing or the image filters to work on (#200)
      // What's merged was read before encoding: a change since (or an edit still open) means it's stale.
      if (this._document !== doc) return;
      this.commitPending();
      this.settle(); // the picture it reads as a full walk shows it
      if (this.image !== params.image || this.history.version !== version || this._sharing !== sharing || this.editId !== id) {
        again = true;
        return;
      }

      const before = {
        image: this.image, imageBuffer: this.imageBuffer, workingCopy: this.imageIsWorkingCopy,
        base: this.baseLayer.snapshot(), stack: stackState(this), baseRecords: this.baseRecords,
      };

      // The base: exact cells written as they show; picture cells' own pixels cleared (they're the
      // picture now). The layer keeps what's outside the rect (and past the grid).
      this.baseLayer.erase([...exactPixels, ...pictureCells.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }])]);
      this.baseLayer.paint(exactPixels);
      // Paint past a shrunk grid's edge isn't in the picture: it stays, for when the grid grows back.
      const left = paintFrom(this.paintLayer, this.paintLayer.snapshot());
      left.clearCells(rect ?? this.gridRect());
      const kept = new Map([...this.editCells].filter(([key]) => !covered.has(key)));
      const after = {
        image, imageBuffer, workingCopy: true,
        base: this.baseLayer.snapshot(), stack: leftOn(this, before.stack, id, rect, { editCells: kept, paintLayer: left, hasPaint: left.hasPaint }),
        baseRecords: withPins(withoutPins(this.baseRecords, unpins), pins),
      };
      const apply = (state) => {
        this.$patch({ image: shallowRef(state.image), imageBuffer: state.imageBuffer, imageIsWorkingCopy: state.workingCopy });
        this.baseLayer.restore(state.base);
        this.setBaseRecords(state.baseRecords);
        putStack(this, state.stack);
        this.render();
      };
      apply(after);
      const bytes = bytesHeld(before.base, before.image, before.imageBuffer, after.base, left, after.image, after.imageBuffer, kept), step = this.history.version;
      this.pushWholeLayer(() => apply(before), () => apply(after), bytes, { layerOp: true });
      joinRecords(this, step, ['base', id], 'base', rect);
    } catch (e) {
      console.error('Failed to merge into the image', e);
      alert(t('document.mergeIntoImageFailed'));
    } finally {
      sharing?.release?.();
      this._merging = false;
      if (again) await this.mergeIntoPicture(rect, id);
    }
  },

  // Blend into source image for the vector layer with the id, directly on the bottom: its shapes become part of the
  // picture, so the sliders and image filters apply to them, live. Done as the two merges it's made of, in one undo step:
  // the shapes go as paint, at their own detail, onto a cells layer put in the vector layer's place (shapesOnCells: a cell
  // that paint would show otherwise is frozen as it showed, an art layer's characters are written as cells), and that
  // layer goes into the picture (mergeIntoPicture, with its rules: docs/model.md R3). The vector layer leaves the stack,
  // or stays with its guides. With character settings of its own, its shapes are paint in the base's characters there, as a
  // cells layer's with its own is (the question says so). Whether it merged; false, nothing changed, where Merge down is
  // refused (above the bottom, frames, a hidden layer either side: with its toast), in a room, which keeps its
  // layers (Merge down presses there), and with nothing on it that draws. Shapes that reach no cell (all off the canvas)
  // are pressed instead, so the layer leaves as it would. While the picture is made the drawing is held (_paused: no
  // stroke, paste, shape, layer change, undo or redo), since the shapes are paint on a layer of this step's meanwhile; a
  // slider moved then is merged over, as mergeIntoPicture does, and another document opened is left alone.
  async mergeShapesIntoPicture(id) {
    const at = this.layers.findIndex((layer) => layer.id === id), layer = this.layers[at];
    if (layer?.kind !== 'vector' || this.layers[at - 1]?.id !== 'base' || !this.image || this._merging || this.hasFrames || this._sharing) return false;
    if (refusedHidden(this, [id, 'base'])) return false;
    if (![...this.shapes.values()].some((shape) => (shape.layer ?? 'vector') === id && !shape.guide)) return false;
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this.ensureLayer();
    this.commitPending();
    this.settle(); // the picture it reads as a full walk shows it
    const start = { stack: stackState(this), shapes: this.shapes }, last = this.history.last;
    const back = () => {
      putState(this, start);
      this.render();
    };
    const made = putLayer(this, 'cells', 'base', this.baseChars);
    if (!shapesOnCells(this, id, made.id, { step: false })) {
      back();
      return false;
    }
    if (!this.cellsOf(made.id).size && !this.paintOf(made.id)?.hasPaint) { // they reach no cell: nothing for the picture
      back();
      return this.mergeDown(id);
    }
    const shapes = this.shapes; // without the layer's, as redo leaves them
    const doc = this._document, paused = this._paused, step = this.history.version;
    this._paused = true;
    try {
      await this.mergeIntoPicture(null, made.id);
    } finally {
      this._paused = paused;
    }
    if (this._document !== doc) return false; // another document meanwhile: none of this one's goes into it
    const entry = this.history.last !== last && this.history.last;
    if (!entry || this.layerById(made.id)) { // nothing went in (the picture couldn't be made): as it was
      back();
      return false;
    }
    const { undo, redo } = entry; // the cells layer's merge: this step is that one, with the shapes either side of it
    entry.undo = () => {
      undo();
      back();
    };
    entry.redo = () => {
      this.shapes = shapes;
      redo();
    };
    joinRecords(this, step, ['base', id], 'base');
    return true;
  },

  // Merge down: the layer with the id into the one under it (docs/layers.md, "Moving things between layers"); whether it
  // merged. rect: only what's inside a cell rect (a selection's); keys: only those shapes of a vector layer (VECTOR's Merge
  // down of a selection); either way the layer stays with the rest. Off (false) for the bottom, with nothing under it, and
  // in an animation (the base is under every frame). Refused, with a toast saying why: a cells layer onto a vector layer
  // (Make art layer does that), a vector layer onto a vector layer whose character settings differ, a hidden layer either side, onto a layer above the bottom in a room (which keeps its layers),
  // part of a vector layer with its own character settings onto the bottom (its shapes can't be pressed in as they show),
  // and part of a vector layer onto a cells layer above the bottom. Into the bottom: a cells layer exactly as it shows
  // (onBase; the toolbar asks first, Into the image the other way), a vector layer's shapes pressed into the base's pixels
  // (pressLayer; the toolbar asks first for a whole one, mergeShapesIntoPicture the other way), or with its own character
  // settings, by way of a cells layer (throughCells).
  // Into another cells layer: each entry completed against what shows under it and written there, its paint staying paint
  // (onCells), and a vector layer's shapes going in as paint (shapesOnCells); a cell that paint would show otherwise is
  // frozen there exactly as it showed. Into another vector layer: its shapes (or only keys) move there, still shapes
  // (shapesOnVector). One whole-layer step; the merged layer leaves the stack when it's left with nothing
  // on it.
  mergeDown(id, rect = null, keys = null) {
    const at = this.layers.findIndex((layer) => layer.id === id), layer = this.layers[at], below = this.layers[at - 1];
    if (!(at > 0) || !this.image || this.hasFrames) return false;
    const refuse = (words) => {
      toast(words);
      return false;
    };
    if (refusedHidden(this, [id, below.id])) return false;
    const ontoVector = layer.kind === 'vector' && below.kind === 'vector';
    if (below.kind === 'vector' && !ontoVector) return refuse(t('toolbar.mergeOntoVector'));
    const ownOntoBase = layer.kind === 'vector' && below.id === 'base' && !sameChars(layer.chars, this.baseChars);
    if (ownOntoBase && (rect || keys)) return refuse(t('toolbar.mergeShapesOwnChars', { name: layerName(layer), below: layerName(below) }));
    if (ontoVector && !sameChars(this.charsOf(id), this.charsOf(below.id))) return refuse(t('toolbar.mergeOwnChars', { name: layerName(layer) })); // its shapes would convert otherwise there
    if (layer.kind === 'vector' && below.kind === 'cells' && below.id !== 'base' && (rect || keys)) return refuse(t('toolbar.mergeShapesWhole', { name: layerName(layer) }));
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this.ensureLayer();
    this.commitPending();
    this.settle(); // the picture it reads as a full walk shows it
    const step = this.history.version;
    const merged = ontoVector ? shapesOnVector(this, id, below.id, keys)
      : ownOntoBase ? throughCells(this, id)
        : layer.kind === 'vector' ? (below.id === 'base' ? pressLayer(this, id, rect, keys) : shapesOnCells(this, id, below.id))
          : below.id === 'base' ? onBase(this, id, rect) : onCells(this, id, below.id, rect);
    if (merged && !keys) joinRecords(this, step, [below.id, id], below.id, rect); // some of its shapes (keys): its records stay
    return merged;
  },
};
