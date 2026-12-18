// Animation: the document's frames (document/frames.js). The current frame's resolved state is the normal
// editCells, shapes (its 'v:' keys, a shape as a state's cell) and paintLayer, swapped when the frame changes, because everything that edits only ever touches
// those two; each other cells layer's is its cells and paint where it waits (_layerData), its keys named by layer
// (layerInfo.js). A frame's changes are worked out from them on leaving it (noteFrame), so no tool knows about
// frames. Owns _arrived (what the frame held on arrival), _noted (what noteFrame last saw) and _builder (what
// builds frames for playing, and what it was prepared for).
import FrameBuilder from '@/document/FrameBuilder.js';
import { BASE, CUT, EMPTY_STATE, carriedInto, cellState, dropStrays, frameDiff, isEmptyState, newFrame, paintImage, passedOn, resolveOver, sameChanges, sameState, staysAt, withEases } from '@/document/frames.js';
import { pack } from '@/document/changes.js';
import { cellKey, parseKey } from '@/document/editCells.js';
import { cellIndex, charRowsOf } from '@/lib/Cells.js';
import { MOST_SHAPES, copyShapes, isShapeKey, newShapeKey, sameShape, withShape } from '@/document/shapes.js';
import { isArt } from '@/document/artLayers.js';
import { intoGroup, parentOf, worldMatrixOf } from '@/document/groups.js';
import { MOTIONS, lifeAt, setPartsAt, shapeAt, tweenReach, tweenedAt, workedOutAt } from '@/document/tweens.js';
import { changedParts, partsOf, samePart } from '@/document/parts.js';
import { addedKey, deletedKeys, moveRange, movedKeys, partKeys } from '@/document/keys.js';
import { MOST_LAYERS, keyLayer, layerKey } from '@/document/layerInfo.js';
import PaintLayer from '@/document/PaintLayer.js';
import { groupLooks, keepGroups, lockedAmong, newLedger, putLayer, recordsKept } from '@/store/project/shared.js';
import { t } from '@/i18n';
import { toast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { markRaw } from 'vue';

const NOTHING = new Map();
const MOST_HOLD = 60;
const MOST_FPS = 60;
const SETTLE_MS = 80; // how long the frame showing stays before buildGhost builds the frames near it

const clamped = (value, least, most) => Math.min(most, Math.max(least, value));

// Whether a frame near the one showing has anything for the ghost to picture (pictureCells): a frame after, anything
// it drew; a frame before, cells that stay.
const ghostFrame = (frame, after) => [...frame.changes].some(([key, state]) => !isShapeKey(key) && (after ? !isEmptyState(state) : state.stays));

// The cells layers frames hold, the one in use first: those in the stack, so a layer gone (deleted, or its add undone)
// leaves no keys behind, even with its fields still in use (a document without an edit layer still has them, empty). The
// bottom's cells and pixels are the document's, the same on every frame.
const frameLayers = (project) => {
  const ids = project.layers.slice(1).filter((layer) => layer.kind === 'cells').map((layer) => layer.id);
  return ids.includes(project.editId) ? [project.editId, ...ids.filter((id) => id !== project.editId)] : ids;
};
const layerData = (project, id) => (id === project.editId ? project : project._layerData.get(id));

// The frame showing, as states, each cells layer's under its keys (layerKey). Browsers read soft paint back a step off
// what was written (changes.js), so a half is compared with what it read on arrival, and one that hasn't changed keeps
// the value it arrived with: compared with that value directly, a frame would take ownership of every soft cell it
// inherited, and later fixes would silently stop carrying through it.
function liveStates(project) {
  const arrived = project._arrived, states = new Map();
  for (const id of frameLayers(project)) {
    const { editCells = NOTHING, paintLayer: layer } = layerData(project, id) ?? {}, before = arrived?.paint?.get(id);
    const halves = new Map();
    if (layer?.hasPaint || before) {
      const { data, width, height } = layer.gridPixels();
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const now = pack(data, (y * width + x) * 4);
          const was = before && x < before.width && y < before.height ? pack(before.data, (y * before.width + x) * 4) : 0;
          if (!now && !was) continue;
          const row = y >> 1, key = layerKey(id, cellKey(x, row));
          const held = now === was ? arrived.states.get(key) : null;
          const value = held ? (y & 1 ? held.bottom : held.top) : now;
          if (!value) continue;
          const half = halves.get(key);
          if (half) half[y & 1] = value;
          else halves.set(key, y & 1 ? [0, value] : [value, 0]);
        }
      }
    }
    for (const [at, cell] of editCells) {
      const key = layerKey(id, at), half = halves.get(key);
      states.set(key, cellState(cell, half?.[0] ?? 0, half?.[1] ?? 0));
    }
    for (const [key, [top, bottom]] of halves) if (!states.has(key)) states.set(key, cellState(null, top, bottom));
  }
  for (const [key, shape] of project.shapes) states.set(key, cellState(shape, 0, 0));
  return states;
}

// What the frame showing draws over: what the frame before passes on (its staying cells are the ghost, which is no
// part of this frame), but a layer it cuts.
function carried(project) {
  if (!project.frame || project.currentFrame.kind !== 'blank') return NOTHING;
  project.resolvedOf(project.frame - 1);
  return carriedInto(project.frames[project.frame - 1].passes, project.currentFrame);
}

// Frame i becomes the one showing: its state in editCells and the paint layer (each other cells layer's where it waits),
// its ledger in _ledger. Whatever
// was showing has been noted already, or is going away. leaving: the frame whose ledger is out, when the list
// has just changed under it.
function arrive(project, i, leaving = project.currentFrame, { draw = true } = {}) {
  project._frameSwaps++; // before editCells: autosave's told this isn't an edit
  const frame = project.frames[i], version = project.history.version;
  leaving.ledger = project._ledger;
  leaving.ledgerAt = version;
  project._ledger = frame.ledger ?? newLedger(() => project);
  frame.ledger = null;
  project.frame = i;
  project._sliderCheck = project.sliderFinding = null; // a finding about another frame's cells would mislead
  project._noted = markRaw({ frame, history: version, edit: project.editVersion });
  const resolved = project.resolvedOf(i);
  const shapes = new Map(), byLayer = new Map(), paint = new Map();
  for (const [key, state] of resolved) {
    if (isShapeKey(key)) {
      if (state.cell) shapes.set(key, state.cell);
      continue;
    }
    const { id, key: at } = keyLayer(key);
    (byLayer.get(id) ?? byLayer.set(id, new Map()).get(id)).set(at, state);
  }
  const { cols, rows, scale } = project.paintLayer;
  for (const id of frameLayers(project)) {
    const data = layerData(project, id), states = byLayer.get(id) ?? NOTHING;
    if (!data) continue;
    data.editCells = new Map([...states].filter(([, { cell }]) => cell).map(([at, { cell }]) => [at, cell]));
    const image = paintImage(states, cols, rows);
    if (!data.paintLayer && !image.data.some((value, at) => at % 4 === 3 && value)) continue; // no paint, none made
    data.paintLayer ??= markRaw(new PaintLayer({ cols, rows, scale }));
    data.paintLayer.loadGrid(image);
    data.hasPaint = data.paintLayer.hasPaint;
    paint.set(id, data.hasPaint ? data.paintLayer.gridPixels() : null);
  }
  project._frameSwaps++; // and before shapes: autosave hears each on its own
  project.shapes = shapes;
  if (shapes.size && !project.hasVectorLayer && project.layers.length < MOST_LAYERS) putLayer(project, 'vector', 'base'); // never one too many
  project.syncShapeLayers(); // drawn by the composite below
  project._arrived = markRaw({ paint, states: resolved });
  if (frame.ledgerAt !== version) project._ledger.refreshBases(); // an earlier frame may have changed what's under its strokes
  if (!draw) return;
  const output = project.renderer.outputCanvas;
  if (output?.width !== project.cols || output.height !== project.rows) project.render(); // a grid change's is on its way
  else if (!project.composite()) project.rebuildCells();
}

// What the frame showing would show of each shape if it didn't change that shape itself, worked out from the frames
// rather than the frame before's cache (which can hold a tween to this frame as it was): shapeOf(key), the shape or
// null. inherits(key, shape): showing shape there isn't the frame's own: it's what's inherited, though just where a
// tween puts it is the frame's own if the frame made it a key itself, other than by splitting that tween (splits). So
// visiting a frame between key frames doesn't make it a key frame, and undoing the edit that split a tween gives the
// shape back to it. tweened: the tweens across the frame, key to { shape, parts } (tweenedAt). unsetOf(key, shape): what
// the frame would show of the shape as a key frame for it (holding shape) that sets none of its parts, so none of its
// own easings count.
// motions (a frame's, shape key to motion, or null) with key's set to motion; smooth isn't kept.
function withMotion(motions, key, motion) {
  const next = new Map(motions ?? []);
  if (motion && motion !== 'smooth') next.set(key, motion);
  else next.delete(key);
  return next.size ? next : null;
}

function inheritance(project) {
  const at = project.frame, frame = project.currentFrame, bare = project.frames.slice();
  bare[at] = { ...frame, changes: new Map([...frame.changes].filter(([key]) => !isShapeKey(key))) };
  const aspect = project.pixelAspect, tweened = tweenedAt(bare, at, aspect);
  const shapeOf = (key) => shapeAt(bare, key, at, { aspect });
  const inherits = (key, shape) => sameShape(shape ?? undefined, shapeOf(key) ?? undefined)
    && (!tweened.has(key) || !frame.changes.has(key) || !!frame.splits?.has(key));
  const unsetOf = (key, shape) => {
    const none = project.frames.slice();
    none[at] = { ...frame, changes: new Map(frame.changes).set(key, cellState(shape, 0, 0)), parts: new Map([...(frame.parts ?? []), [key, new Set()]]) };
    return shapeAt(none, key, at, { aspect });
  };
  return { shapeOf, unsetOf, inherits, tweened };
}

// The parts the frame showing sets of a shape it owns, live as shape, or null for all of them: what it set before and
// this hasn't changed, and what's changed that isn't what the frame would have without setting it.
function setParts(project, key, shape, { shapeOf, unsetOf }) {
  const frame = project.currentFrame, inherited = shapeOf(key), had = frame.changes.get(key)?.cell;
  if (!inherited) { // the shape starts here: all of it, though what it set is kept for when what was before comes back
    const own = had && frame.parts?.get(key);
    return own ? new Set([...own, ...changedParts(had, shape)]) : null;
  }
  const before = had ? (frame.parts?.get(key) ?? new Set(partsOf(had))) : new Set(), edited = changedParts(had ?? inherited, shape);
  const unset = unsetOf(key, shape), set = new Set([...before].filter((name) => !edited.has(name)));
  for (const name of edited) if (!samePart(shape, unset, name)) set.add(name);
  return set;
}

// What the frame showing changed over previous (what the frame before shows): its cells, and its shapes by inheritance,
// with the parts it sets of those it doesn't set all of. A shape it would set no part of isn't its own; one with a part
// it set that's as it was stays its own, though the frames before have come to match it (a hold keyed by hand).
// ponytail: each shape walks the frames back to its key frame; per-shape spans worked out once if huge movies lag.
function ownChanges(project, previous) {
  const live = liveStates(project), own = frameDiff(previous, live), inherited = inheritance(project), parts = new Map();
  const frame = project.currentFrame; // a cell stays as the edit that last changed it was drawn (staysAt)
  if (frame.modes) for (const [key, state] of own) if (!isShapeKey(key) && staysAt(frame, key)) own.set(key, cellState(state.cell, state.top, state.bottom, true));
  const keys = new Set([...previous.keys(), ...project.shapes.keys(), ...project.currentFrame.changes.keys()].filter(isShapeKey));
  for (const key of keys) {
    const shape = project.shapes.get(key), had = project.currentFrame.changes.get(key)?.cell;
    const kept = had && shape && [...(project.currentFrame.parts?.get(key) ?? partsOf(had))].some((name) => samePart(had, shape, name));
    const inherits = !kept && inherited.inherits(key, shape);
    const set = shape && !inherits ? setParts(project, key, shape, inherited) : null;
    if (inherits || set?.size === 0) own.delete(key);
    else own.set(key, shape ? cellState(shape, 0, 0) : EMPTY_STATE);
    if (set?.size && set.size < partsOf(shape).length) parts.set(key, set);
  }
  // A change the frame made stays its own while the frame still shows it, though what carries in has come to match it,
  // or leaves nothing for an erase to erase: an Undo can change that again, and the frame must show what it did. A
  // shape's record is decided above (kept); only its erase is left. Edited to match, it shows otherwise and goes.
  const layers = new Set(frameLayers(project));
  for (const [key, state] of frame.changes) {
    if (own.has(key) || !(isShapeKey(key) ? isEmptyState(state) : layers.has(keyLayer(key).id))) continue;
    if (sameState(cellState(state.cell, state.top, state.bottom), live.get(key) ?? EMPTY_STATE)) own.set(key, state);
  }
  return { own, tweened: inherited.tweened, parts: parts.size ? parts : null };
}

const sameParts = (a, b) => (a?.size ?? 0) === (b?.size ?? 0) && [...(a ?? [])].every(([key, set]) => {
  const other = b.get(key);
  return other?.size === set.size && [...set].every((name) => other.has(name));
});

// After the frame showing's changes were set down: a shape it shows other than it now works out to (a part it doesn't
// set, fading differently now it's a key frame) is shown as worked out, so what shows is what the frame is.
function reshow(project) {
  if (project._stroke) return;
  const resolved = project.resolvedOf(project.frame), next = new Map(project.shapes);
  let changed = false;
  for (const [key, shape] of project.shapes) {
    const now = resolved.get(key)?.cell;
    if (now && !sameShape(now, shape)) {
      next.set(key, now);
      changed = true;
    }
  }
  if (!changed) return;
  project._frameSwaps++; // autosave: not an edit
  project.shapes = next;
  project.refreshShapes(); // which hands the layer the shapes, and draws what they changed
  project._ledger.refreshBases();
}

// Every key frame setting only some of a shape, but the one showing (whose own note keeps), has its whole shape as it
// shows now, for when what it carries from goes.
function keepShown(project) {
  if (!project.frames.some((frame) => frame.parts?.size)) return;
  project.frames.forEach((frame, at) => {
    if (at === project.frame || !frame.parts?.size) return;
    const shown = project.resolvedOf(at); // a frame after one that isn't Blank can be worked out while one before isn't
    const kept = [...frame.parts.keys()].map((key) => [key, shown.get(key)?.cell, frame.changes.get(key)?.cell])
      .filter(([, now, held]) => now && held && !sameShape(now, held));
    if (kept.length) frame.changes = new Map([...frame.changes, ...kept.map(([key, now]) => [key, cellState(now, 0, 0)])]);
  });
}

// The frame showing's changes, from what it shows now. Skipped when nothing's happened since the last time, and
// while you're inside an art layer: what shows then isn't the frame's drawing (noted on the way in).
function note(project) {
  const frame = project.currentFrame, noted = project._noted;
  if (project._artInside) return;
  if (!project._stroke && noted?.frame === frame && noted.history === project.history.version && noted.edit === project.editVersion) return;
  project._noted = markRaw({ frame, history: project.history.version, edit: project.editVersion });
  const { own: changes, tweened, parts } = ownChanges(project, carried(project));
  for (const [key, state] of frame.changes) if (keyLayer(key).key === CUT) changes.set(key, state); // drawn on, it's still cut off
  if (sameChanges(changes, frame.changes) && sameParts(parts, frame.parts)) return reshow(project);
  // A shape the frame stops having can leave later key frames with nothing to carry from: they keep how they look.
  if ([...frame.changes].some(([key, { cell }]) => isShapeKey(key) && cell && !changes.get(key)?.cell)) keepShown(project);
  const setBefore = (key) => (frame.changes.get(key)?.cell ? setPartsAt(project.frames, key, project.frame) : new Set());
  const before = new Map([...changes].filter(([key, { cell }]) => isShapeKey(key) && cell).map(([key]) => [key, setBefore(key)]));
  const reach = tweenReach(project.frames, project.frame); // the frames between that ended here, before and after
  frame.changes = changes;
  frame.parts = parts;
  // A part changed on a frame inside its tween makes this frame its key: the tween splits, both halves eased and moving
  // alike (splits: the shapes this made the frame a key for, not those it already was one for, which undo leaves as
  // keys). A part this frame starts setting anywhere else starts with no tween here.
  for (const [key, was] of before) {
    const now = setPartsAt(project.frames, key, project.frame), across = tweened.get(key)?.parts;
    const eases = new Map([...(frame.tweens?.get(key) ?? [])].filter(([name]) => now.has(name)));
    let motion = frame.motions?.get(key), split = false;
    for (const name of now) {
      if (was.has(name)) continue;
      const tween = across?.get(name);
      if (tween) eases.set(name, tween.easing);
      else eases.delete(name);
      if (name === 'transform') motion = tween?.motion;
      split ||= !!tween;
    }
    frame.tweens = withEases(frame.tweens, key, eases);
    frame.motions = withMotion(frame.motions, key, eases.has('transform') && motion);
    if (was.size) continue;
    frame.splits = new Set(frame.splits ?? []);
    frame.splits[split ? 'add' : 'delete'](key);
  }
  project.staleFrames(Math.min(reach, tweenReach(project.frames, project.frame)));
  project.staleFrames(project.frame);
  project.frames = [...project.frames]; // the bar's marks, and hasEdits
  reshow(project);
}

// Before anything that changes which frames there are: what's open is set down on the frame it was done on, and
// stepped into an art layer, you step out (but not with stay: the layer's own edit). keys: only a shape's keys are
// about to change, and what does that keeps its key frames as they show (keys.js).
function settleFrame(project, { keys = false, stay = false } = {}) {
  if (project._artInside && !stay) project.leaveArt();
  project.ensureLayer();
  project.commitPending();
  project._float = null;
  note(project);
  if (!keys) keepShown(project); // what's about to change which frames there are can cut a shape's key frames off
}

// Whether the frame showing has records of its own for an undo to keep up: in a movie, and in what was one, down to one
// frame (outside a room: what's shared has no frames).
const recorded = (project) => project.hasFrames || (!project._sharing && project.currentFrame.changes.size > 0);

// An edit on the frame showing undone (before: shapesBefore's): what the frame set of each shape it had of its own, as
// the edit found it, keys and easings, so a key the edit changed or took away comes back as it was, though the value it
// holds is what the frame would have without it (a hold), which a frame worked out from the shapes alone would drop.
// Its change is the shape just put back (before's, the live one), not the frame's record from then, so the note after
// finds the frame's change and what shows the same, and nothing edited.
function putKeysBack(project, before) {
  const back = before.filter(([, shape, held]) => shape && held);
  if (!back.length) return;
  const frame = project.currentFrame, reach = tweenReach(project.frames, project.frame);
  const changes = new Map(frame.changes), parts = new Map(frame.parts ?? []), splits = new Set(frame.splits ?? []);
  let { tweens, motions } = frame;
  for (const [key, shape, held] of back) {
    changes.set(key, cellState(shape, 0, 0));
    if (held.parts) parts.set(key, held.parts);
    else parts.delete(key);
    tweens = withEases(tweens, key, held.eases ?? NOTHING);
    motions = withMotion(motions, key, held.motion);
    splits[held.split ? 'add' : 'delete'](key);
  }
  Object.assign(frame, { changes, parts: parts.size ? parts : null, tweens, motions, splits });
  project.staleFrames(Math.min(reach, tweenReach(project.frames, project.frame)));
  project.staleFrames(project.frame);
  project.frames = [...project.frames]; // the bar's marks
}

// A frame's tweens, motions or parts (by shape key, or null) without keys' entries, or with keyMap (copyShapes') each
// entry of keys copied under its copy's key too.
function rekeyed(map, keys, keyMap) {
  if (!map || ![...map.keys()].some((key) => keys.has(key))) return map;
  const next = new Map(keyMap ? map : [...map].filter(([key]) => !keys.has(key)));
  if (keyMap) for (const [key, value] of map) if (keys.has(key)) next.set(keyMap.get(key), value);
  return next.size ? next : null;
}

const framesNow = (project) => ({ list: project.frames, states: project.frames.map(({ kind, changes, tweens, motions, parts, splits }) => ({ kind, changes, tweens, motions, parts, splits })), showing: project.currentFrame });
const sameFrames = (a, b) => a.list === b.list && a.states.every((state, at) => Object.keys(state).every((name) => state[name] === b.states[at][name]));

// After the list changed at index at (before: the list as it was): the frames between of a tween across there, before
// or after, go stale too, and with tweens anywhere, those after at as far as staleFrames reaches.
function staleTweens(project, before, at) {
  if (!project.frames.some((frame) => frame.tweens?.size) && !before.some((frame) => frame.tweens?.size)) return;
  project.staleFrames(Math.min(at, tweenReach(before, Math.min(at, before.length)), tweenReach(project.frames, Math.min(at, project.frames.length))));
  project.staleFrames(at); // a reach from before at stops at a frame that isn't Blank, which at can be
}

// The frames as a step of history left them. Frame objects are kept, so a deleted frame's ledger comes back with
// it. Holds aren't part of a step, and they live on the frame, so they stay.
function putFrames(project, { list, states, showing }, { draw = true } = {}) {
  const was = project.frames, leaving = project.currentFrame;
  for (const frame of was) if (!list.includes(frame)) frame.resolved = frame.built = null; // history holds it, and these are only worked out
  const differs = (frame, at) => frame !== was[at] || frame.kind !== states[at].kind || frame.changes !== states[at].changes || frame.tweens !== states[at].tweens || frame.motions !== states[at].motions || frame.parts !== states[at].parts;
  let first = list.findIndex(differs);
  if (first < 0 && list.length < was.length) first = list.length; // only frames off the end gone: a tween may have run to one
  const reach = first > 0 ? tweenReach(was, first) : first; // a tween across first, as it was
  list.forEach((frame, at) => Object.assign(frame, states[at]));
  const from = first > 0 ? Math.min(reach, tweenReach(list, first)) : first; // and as it is now
  if (first >= 0) for (let at = from; at < list.length; at++) list[at].resolved = list[at].built = null;
  project.frames = list;
  project._float = null;
  arrive(project, list.indexOf(showing), leaving, { draw });
}

// A patch of a shape's keys (keys.js) set on the frames: what it reaches redrawn. A frame a key action changes is the
// shape's key there on purpose, so it's no split. The patch already leaves each of the shape's key frames holding its
// whole shape as it shows, and the shape no easing without a tween; the other shapes are as they were.
function putKeys(project, key, patch) {
  if (!patch?.size) return;
  const reach = new Map([...patch.keys()].map((at) => [at, tweenReach(project.frames, at)])); // a tween across, before
  for (const [at, state] of patch) {
    const frame = project.frames[at];
    Object.assign(frame, state);
    if (frame.splits?.has(key)) frame.splits = new Set([...frame.splits].filter((each) => each !== key));
  }
  for (const [at, was] of reach) {
    project.staleFrames(Math.min(at, was, tweenReach(project.frames, at))); // and after
    project.staleFrames(at);
  }
  project.frames = [...project.frames];
}

// An art layer's drawing (art) put in every copy of its record the frames hold (each key frame keeps its own, and a
// Duplicate's is its own too): one piece, the same on every frame it's on, each copy moved by [dx, dy] (grid pixels,
// so the cells stay where they were as the drawing grows or shrinks). What it reaches redrawn; its keys, easings and
// splits as they were.
function putArt(project, key, art, [dx, dy]) {
  project.frames.forEach((frame, at) => {
    const cell = frame.changes.get(key)?.cell;
    if (!isArt(cell)) return;
    const [a, b, c, d, e, f] = cell.m;
    frame.changes = new Map(frame.changes).set(key, cellState(withShape(cell, { art, m: [a, b, c, d, e + dx, f + dy] }), 0, 0));
    project.staleFrames(at);
  });
  project.frames = [...project.frames];
}

// Records of shapes put in the frames' changes ([at, key, shape]). keyLike ({ part: like }): where a record's frame keys
// part like of the shape, it keys part too, eased as like is. Then the parts unkey names ([key, parts]) are keyed
// nowhere, their easings with them, and a Blank key frame past its life's start left keying none of the shape is no key
// frame of it. Every frame's look goes: a record can reach any frame its tweens cross.
function putRecords(project, records, unkey, keyLike) {
  const frames = project.frames;
  for (const [at, key, shape] of records) {
    const frame = frames[at], sets = setPartsAt(frames, key, at);
    frame.changes = new Map(frame.changes).set(key, cellState(shape, 0, 0));
    for (const [part, like] of Object.entries(keyLike)) {
      if (!sets.has(like)) continue;
      const set = frame.parts?.get(key), eases = new Map(frame.tweens?.get(key) ?? []), easing = eases.get(like);
      if (set && !set.has(part)) frame.parts = new Map(frame.parts).set(key, new Set([...set, part]));
      if (easing) eases.set(part, easing);
      else eases.delete(part);
      frame.tweens = withEases(frame.tweens, key, eases);
    }
  }
  frames.forEach((frame, at) => {
    for (const [key, names] of unkey) {
      const eases = frame.tweens?.get(key), set = frame.parts?.get(key);
      if (eases && names.some((name) => eases.has(name))) frame.tweens = withEases(frame.tweens, key, new Map([...eases].filter(([name]) => !names.includes(name))));
      if (!set || !names.some((name) => set.has(name))) continue;
      const left = new Set([...set].filter((name) => !names.includes(name))), parts = new Map(frame.parts);
      if (left.size) parts.set(key, left);
      else {
        parts.delete(key);
        if (frame.kind === 'blank' && lifeAt(frames, key, at)[0] !== at) {
          frame.changes = new Map(frame.changes);
          frame.changes.delete(key);
          frame.tweens = withEases(frame.tweens, key, NOTHING);
          if (frame.splits?.has(key)) frame.splits = new Set([...frame.splits].filter((each) => each !== key));
        }
      }
      frame.parts = parts.size ? parts : null;
    }
  });
  for (const frame of frames) frame.resolved = frame.built = null;
  project.frames = [...frames];
}

// changeEverywhere's carry ([[key, from]]): wherever from has a record keying its Transform, on a frame key shows
// on, key gets a key for it too, valued as it shows there and eased as its own tween across it (addedKey); and
// where from's Transform jumps there (holds, then changes), key is keyed on the frame before as well, so no tween of its
// own runs into the jump. Then where key's Transform holds while from's tweens, it takes from's easing and motion, as
// far as it holds still: to its next key, or the frame before that when it jumps there, or the last frame it shows on
// (keyed there). { frames, patch }: the frames as they'd be (each one changed a copy) and their new states, at to
// { changes, tweens, motions, parts }. For Ungroup: the frames between keys look as they did when both only move, with
// linear tweens or eased alike between keys on the same frames (a curve begun again at a key of key's own isn't the one
// it cuts, and a turn pivots about each one's own middle); elsewhere only the key frames do.
function carriedKeys(project, carry) {
  let frames = project.frames;
  const patch = new Map(), take = (more) => {
    if (!more?.size) return;
    frames = frames.map((frame, at) => (more.has(at) ? { ...frame, ...more.get(at) } : frame));
    for (const [at, state] of more) patch.set(at, { ...patch.get(at), ...state });
  };
  const add = (key, part, at) => take(addedKey(frames, key, part, at, project.pixelAspect));
  const jumps = (key, a, b) => !samePart(frames[a].changes.get(key).cell, frames[b].changes.get(key).cell, 'transform');
  for (const [key, from] of carry) {
    frames.forEach((_, at) => {
      if (!frames[at].changes.get(from)?.cell) return;
      if (!setPartsAt(frames, from, at).has('transform')) return;
      if (lifeAt(frames, key, at).length) add(key, 'transform', at);
      const before = partKeys(frames, from, at)?.rows.get('transform').findLast((k) => k.at < at);
      if (before && !before.easing && lifeAt(frames, key, at - 1).length && jumps(from, before.at, at)) add(key, 'transform', at - 1);
    });
    frames.forEach((_, at) => {
      if (!frames[at].changes.get(key)?.cell || frames[at].tweens?.get(key)?.has('transform')) return;
      const keys = partKeys(frames, key, at), own = keys?.rows.get('transform') ?? [], j = own.findIndex((k) => k.at === at);
      const theirs = j < 0 ? null : partKeys(frames, from, at)?.rows.get('transform').findLast((k) => k.at <= at);
      if (!theirs?.easing) return;
      const next = own[j + 1]?.at, stop = next === undefined ? keys.end : jumps(key, at, next) ? next - 1 : next;
      if (stop <= at) return; // no frame between to move on
      if (stop !== next) add(key, 'transform', stop);
      const frame = frames[at], eases = new Map(frame.tweens?.get(key) ?? []).set('transform', theirs.easing);
      take(new Map([[at, { tweens: withEases(frame.tweens, key, eases), motions: withMotion(frame.motions, key, theirs.motion) }]]));
    });
  }
  return { frames, patch };
}

// changeEverywhere's stack: on each frame each of keys shows on, its z what ranks says for that frame (none there: left
// as it is), keyed wherever it changes. Z only steps, so it's said outright, frame by frame, and its easings go.
function stackKeys(project, { keys, ranks }) {
  const aspect = project.pixelAspect;
  for (const key of keys) {
    project.frames.forEach((frame, at) => {
      const want = ranks[at].get(key);
      if (want === undefined || !lifeAt(project.frames, key, at).length) return;
      const eases = frame.tweens?.get(key);
      if (eases?.has('z')) frame.tweens = withEases(frame.tweens, key, new Map([...eases].filter(([name]) => name !== 'z')));
      if (!frame.changes.get(key)?.cell || !setPartsAt(project.frames, key, at).has('z')) {
        if (shapeAt(project.frames, key, at, { aspect }).z === want) return;
        for (const [i, state] of addedKey(project.frames, key, 'z', at, aspect)) Object.assign(project.frames[i], state);
      }
      const cell = frame.changes.get(key).cell;
      if (cell.z !== want) frame.changes = new Map(frame.changes).set(key, cellState(withShape(cell, { z: want }), 0, 0));
    });
  }
  for (const frame of project.frames) frame.resolved = frame.built = null;
}

// changeEverywhere's place: art layers that are to show where they did on every frame (key to, for each frame, the
// transform it showed with there, or null). One some frame would show elsewhere (a tween between keys rounds its own
// way, a group's carried keys can't follow two eased unlike, and what's right on whole cells in a group can change as
// that group moves) steps instead, as z does: its Transform's easings go, and it's keyed on each frame it must be.
function placeKeys(project, place) {
  const aspect = project.pixelAspect;
  // The art layer and the groups it's in, as the frames have them now.
  const chain = (key, at) => {
    const records = new Map();
    for (let k = key; k && !records.has(k) && lifeAt(project.frames, k, at).length; k = records.get(k).in) records.set(k, shapeAt(project.frames, k, at, { aspect }));
    return records;
  };
  for (const [key, wanted] of place) {
    const off = (at) => {
      const want = wanted[at], records = want && chain(key, at);
      if (!records?.has(key)) return false;
      const now = worldMatrixOf(records, key);
      return now[4] !== want[4] || now[5] !== want[5];
    };
    if (!project.frames.some((_, at) => off(at))) continue;
    for (const frame of project.frames) {
      const eases = frame.tweens?.get(key);
      if (eases?.has('transform')) frame.tweens = withEases(frame.tweens, key, new Map([...eases].filter(([name]) => name !== 'transform')));
    }
    project.frames.forEach((_, at) => {
      if (!off(at)) return;
      if (!project.frames[at].changes.get(key)?.cell || !setPartsAt(project.frames, key, at).has('transform')) {
        for (const [i, state] of addedKey(project.frames, key, 'transform', at, aspect)) Object.assign(project.frames[i], state);
      }
      const records = chain(key, at), up = parentOf(records, key), frame = project.frames[at];
      const { m } = up ? intoGroup(records, withShape(records.get(key), { m: wanted[at] }), up) : { m: wanted[at] };
      frame.changes = new Map(frame.changes).set(key, cellState(withShape(frame.changes.get(key).cell, { m }), 0, 0));
    });
  }
  for (const frame of project.frames) frame.resolved = frame.built = null;
}

// keys (a Set) taken off every frame: their records, keys, easings, motions and splits.
function dropKeys(project, keys) {
  for (const frame of project.frames) {
    if (![...keys].some((key) => frame.changes.has(key))) continue;
    frame.changes = new Map([...frame.changes].filter(([key]) => !keys.has(key)));
    frame.tweens = rekeyed(frame.tweens, keys);
    frame.motions = rekeyed(frame.motions, keys);
    frame.parts = rekeyed(frame.parts, keys);
    if (frame.splits?.size) frame.splits = new Set([...frame.splits].filter((key) => !keys.has(key)));
  }
}

// Whether a frame of states (frames, or framesNow's) shows more shapes than a file holds, counted as one is read
// (deserializeFrames): a Blank frame carries what's before it.
function overfull(states) {
  let shown = new Set();
  return states.some(({ kind, changes }) => {
    if (kind !== 'blank') shown = new Set();
    for (const [key, { cell }] of changes) if (isShapeKey(key)) shown[cell ? 'add' : 'delete'](key);
    return shown.size > MOST_SHAPES;
  });
}

// Whether the frames, changed since before (framesNow's), are ones a file wouldn't keep, with a toast saying why: a
// shape record changed into one it wouldn't, or (restored: keepGroups put records) a frame left showing too many.
function unkeepable(project, before, restored) {
  const was = new Map(before.list.map((frame, at) => [frame, before.states[at].changes]));
  const changed = project.frames.flatMap((frame) => {
    const held = was.get(frame);
    if (held === frame.changes) return []; // this runs at every move of a key drag
    return [...frame.changes].filter(([key, state]) => isShapeKey(key) && state.cell && held?.get(key) !== state).map(([, state]) => state.cell);
  });
  if (!recordsKept(changed)) return true;
  if (!restored.length || !overfull(project.frames) || overfull(before.states)) return false;
  toast(t('vector.tooMany', { count: MOST_SHAPES }));
  return true;
}

// One undo step setting patchOf(frames)'s keys of a shape (null or empty: nothing to do, and no step).
function keyStep(project, key, patchOf) {
  if (!project.image) return;
  settleFrame(project, { keys: true });
  const patch = patchOf(project.frames);
  if (!patch?.size) return;
  frameStep(project, () => {
    putKeys(project, key, patch);
    return project.currentFrame;
  });
}

// The patch changing each of a shape's keys refs name that has a next key of its part (row's key { at, easing, motion })
// and differs(part, key) says isn't as asked: change(entry, part) sets the frame's { eases, motion } for the shape.
function keyEntries(frames, key, refs, differs, change) {
  const keys = refs.length ? partKeys(frames, key, Math.min(...refs.map(({ at }) => at))) : null, patch = new Map();
  for (const { part, at } of refs) {
    const row = keys?.rows.get(part) ?? [], j = row.findIndex((k) => k.at === at);
    if (j < 0 || j === row.length - 1 || !differs(part, row[j])) continue;
    const frame = { ...frames[at], ...patch.get(at) }, entry = { eases: new Map(frame.tweens?.get(key) ?? []), motion: frame.motions?.get(key) };
    change(entry, part);
    const tweens = withEases(frame.tweens, key, entry.eases);
    patch.set(at, { changes: frame.changes, tweens, motions: withMotion(frame.motions, key, entry.eases.has('transform') && entry.motion), parts: frame.parts });
  }
  return patch;
}

// One undo step between two states of the frames (framesNow's); unselect: it moves keys, and a selected key names a
// frame, so once it's undone or redone none stays selected.
function pushFrames(project, before, after, unselect = false) {
  const put = (state) => () => {
    putFrames(project, state);
    if (unselect) useWorkspaceStore().selectedKeys = [];
  };
  project.pushEdit({ frameOp: true, undo: put(before), redo: put(after), bytes: 0 });
}

// One undo step around a change to the frames: change makes the new list and says which frame shows. Each frame is left
// showing a group exactly when it shows something inside it (keepGroups), and easings the change leaves no tween for go
// (dropStrays). False, and the frames as they were, for a change a file wouldn't keep (unkeepable).
function frameStep(project, change, unselect = false) {
  const looked = groupLooks(project), before = framesNow(project);
  const showing = change();
  const restored = keepGroups(project, looked);
  dropStrays(project.frames);
  if (unkeepable(project, before, restored)) {
    before.list.forEach((frame, at) => Object.assign(frame, before.states[at], { resolved: null, built: null }));
    project.frames = [...before.list];
    arrive(project, before.list.indexOf(before.showing), before.showing);
    return false;
  }
  const after = { ...framesNow(project), showing };
  pushFrames(project, before, after, unselect);
  arrive(project, project.frames.indexOf(showing), before.showing);
  project.pickPalette();
  return true;
}

// What every built frame depends on besides its own state: anything here changing means building them all again.
function buildKey(project) {
  const { image, ...params } = project.processParams;
  return {
    image, settings: JSON.stringify(params), baseLayer: project.baseLayer, baseVersion: project.baseLayer?.version, baseRecords: project.baseRecords,
    layers: JSON.stringify(project.layers.map(({ id, kind, hidden, chars }) => ({ id, kind, hidden, chars }))), // their order, eyes and own character settings: a name shows nowhere
    solvers: JSON.stringify([...project.layerParams].map(([id, p]) => [id, p.solver, p.solverHash, p.standIn])), // each layer's plugin solver as used: a Reload or a stand-in changes it
    font: project.fontBitmap + project.fontBlocks + project.fontWidth + project.letterSpacing9 + project.fontCharset, // a new drawing font, or its blocks, width or set (which blocks it finds), builds again
  };
}
const sameKey = (a, b) => !!a && !!b && Object.keys(a).every((name) => a[name] === b[name]);

// A builder prepared for the document as it is now. Everything built before that goes.
async function readyBuilder(project) {
  for (;;) {
    const key = buildKey(project), held = project._builder;
    if (sameKey(held?.key, key) && !held.preparing) return held.builder;
    if (sameKey(held?.key, key)) {
      await held.preparing;
      continue;
    }
    const builder = new FrameBuilder();
    const preparing = builder.prepare(key.image, project.processParams, { baseLayer: project.baseLayer, baseRecords: project.baseRecords, layers: project.layers, baseChars: project.baseChars, layerParams: project.layerParams, paintScale: project.paintLayer?.scale ?? null, font: project.drawingFont, aspect: project.pixelAspect });
    project._builder = markRaw({ key, builder, preparing });
    for (const frame of project.frames) frame.built = null;
    await preparing;
    if (project._builder?.builder === builder) {
      project._builder.preparing = null;
      // Only while it's wanted: a builder made for new settings (playing asks at once) comes before the render that
      // lets a movie's palette go, and would keep it, building CGA's frames in Color count's colors.
      builder.usePalette(moviePaletteWanted(project) ? project._moviePalette ?? null : null);
    }
  }
}

const samePalette = (a, b) => a?.length === b?.length && a?.every((color, i) => color.hex === b[i].hex);

const moviePaletteWanted = (project) => project.hasFrames && project.quantize === 'count';

// The movie's Number palette, for whatever's showing now. Between frames only with frames and Color count.
async function pick(project) {
  if (!moviePaletteWanted(project)) {
    if (!project._moviePalette) return;
    project._moviePalette = null;
    project.renderer.usePalette(null);
    project._builder?.builder.usePalette(null);
    if (project.renderer.outputCanvas && project.image && !project.composite()) project.rebuildCells();
    return;
  }
  if (project._stroke) return; // it comes when the stroke ends
  const builder = await readyBuilder(project);
  if (!project.hasFrames || project.quantize !== 'count' || project._stroke || !project.renderer.outputCanvas) return;
  const params = project.processParams;
  project.noteFrame(); // the frame showing's edits, which tweens can carry back to frames before it
  const next = builder.moviePalette(project.frames.map((_, i) => project.resolvedOf(i)), params);
  builder.usePalette(next);
  if (samePalette(next, project._moviePalette)) return;
  project._moviePalette = markRaw(next);
  project.renderer.usePalette(next);
  for (const frame of project.frames) frame.built = null;
  project.composite();
  project.rebuildCells();
}

export const animationActions = {
  // Moving the scrubber: what's open is set down on the frame it was done on. The selection and the text
  // cursor stay.
  showFrame(i) {
    if (i === this.frame || !this.frames[i] || !this.image) return;
    settleFrame(this);
    arrive(this, i);
  },

  // A still has no one to carry anything to, so it never works out changes.
  noteFrame() {
    if (this.hasFrames) note(this);
  },

  // What frame i shows, cached on the frame, with the shapes tweens put there. An earlier frame can't have changed
  // while another shows, but it can look different: a frame between key frames follows the later one.
  resolvedOf(i) {
    if (i >= this.frame) this.noteFrame();
    let from = i;
    while (from > 0 && !this.frames[from].resolved) from--;
    for (let at = from; at <= i; at++) {
      const frame = this.frames[at];
      if (frame.resolved) continue;
      const previous = at ? this.frames[at - 1].passes : NOTHING;
      frame.resolved = resolveOver(previous, frame);
      const kept = [];
      for (const [key, shape] of workedOutAt(this.frames, at, this.pixelAspect)) {
        frame.resolved.set(key, cellState(shape, 0, 0));
        // A key frame's whole shape is kept as it shows, for when what it carries from goes (the frame showing's is note's).
        const held = frame.changes.get(key)?.cell;
        if (at !== this.frame && held && frame.parts?.has(key) && !sameShape(held, shape)) kept.push([key, cellState(shape, 0, 0)]);
      }
      if (kept.length) frame.changes = new Map([...frame.changes, ...kept]);
      frame.passes = passedOn(previous, frame, frame.resolved);
    }
    return this.frames[i].resolved;
  },

  // One Number palette for the movie, so colors don't shift between frames: picked from every frame's output and
  // re-picked as a still's is, when an edit ends. A call while one runs waits for it, then runs again.
  pickPalette() {
    const running = this._palettePick ?? Promise.resolve();
    if (this._paletteAgain) return running;
    this._paletteAgain = true;
    const next = running.then(() => {
      this._paletteAgain = false;
      return pick(this);
    }).catch((error) => console.error('Failed to pick the palette', error)).finally(() => {
      if (this._palettePick === next) this._palettePick = null;
    });
    this._palettePick = next;
    return next;
  },

  // Frame i's cells for playing, built if they need to be (document/FrameBuilder.js). What's built stays until
  // something it depends on changes.
  async builtFrame(i) {
    this.ensureLayer();
    this.noteFrame(); // the frame showing's edits, which tweens can carry back to frames before it
    for (;;) {
      if (!this.frames[i] || !this.image) return null;
      if (this.hasFrames && this.quantize === 'count' && !this._moviePalette) await this.pickPalette();
      const builder = await readyBuilder(this);
      if (!sameKey(this._builder?.key, buildKey(this))) continue; // changed while waiting
      const frame = this.frames[i];
      if (!frame) return null;
      const resolved = this.resolvedOf(i); // the frame showing is noted by this, which can stale what's built
      frame.built ??= builder.build(resolved, this.processParams, this.frames[i - 1]?.built);
      return frame.built;
    }
  },

  // The frames near the one showing that have pictures to ghost (ghostFrame), as many as the Ghost box asks for, built
  // for shownCells: ghostFrames.
  async buildGhost() {
    if (!this.animate || this.currentFrame.kind !== 'blank') return; // on frame 0 there's nothing before, but the frames after are there
    const { before, after } = this.ghostReach, near = [];
    for (let at = -1; at >= -before && this.frame + at >= 0; at--) {
      near.push(at);
      if (this.frames[this.frame + at].kind !== 'blank') break; // a clean slate has nothing behind it
    }
    for (let at = 1; at <= after && this.frame + at < this.frames.length; at++) near.push(at);
    const showing = this.currentFrame, wanted = near.map((at) => this.frames[this.frame + at]).filter((frame, i) => ghostFrame(frame, near[i] > 0));
    const kept = new Map(this.ghostFrames.map((ghost) => [ghost.frame, ghost]));
    if (wanted.length === this.ghostFrames.length && wanted.every((frame) => kept.get(frame)?.built === frame.built)) return;
    // A frame to build first waits a moment: a scrubber dragged across the frames shows each for an instant, and
    // building the frames near every one it passes would hold the drag up.
    if (wanted.some((frame) => !frame.built)) await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    const ghosts = [];
    for (const frame of wanted) {
      if (this.currentFrame !== showing) return; // moved on meanwhile
      const i = this.frames.indexOf(frame), held = kept.get(frame);
      const built = held?.built === frame.built ? held.built : await this.builtFrame(i);
      if (this.currentFrame !== showing) return;
      if (built) ghosts.push({ frame, built, at: this.frames.indexOf(frame) - this.frame });
    }
    this.ghostFrames = markRaw(ghosts);
  },

  // The open stroke went over these pixels ({ x, y }), whether or not that changed them. Frame 0 inherits nothing.
  noteDrawn(pixels) {
    if (!this.frame || !this._stroke) return;
    const drawn = (this._stroke.drawn ??= new Set());
    for (const { x, y } of pixels) drawn.add(cellKey(x, y >> 1));
  },

  // Frame i's picture ghost, by index on the grid: what it drew itself (a frame before, only its cells that stay: the
  // others carry on, and show as inherited) where the frame showing shows nothing. Nothing of a layer cut between them.
  // shared: an object kept across calls for one look at the frame showing, so what it shows (its paint read back, which
  // is slow on a phone) is worked out once for all the frames near it.
  pictureCells(i = this.frame - 1, shared = {}) {
    const picture = new Set(), source = this.frames[i];
    if (this.currentFrame.kind !== 'blank' || !source || i === this.frame) return picture;
    const after = i > this.frame, { cols } = this, rows = charRowsOf(this.rows);
    let changes = source.changes;
    if (!after) for (let at = i + 1; at <= this.frame; at++) changes = carriedInto(changes, this.frames[at]);
    for (const [key, state] of changes) {
      if (!(after || state.stays) || isEmptyState(state) || isShapeKey(key) || (shared.live ??= liveStates(this)).has(key)) continue;
      const { col, row } = parseKey(keyLayer(key).key);
      if (col < cols && row < rows) picture.add(cellIndex(col, row, cols));
    }
    return picture;
  },

  // The shapes the frame showing shows only because a frame before it did (VECTOR dims their outlines).
  inheritedShapes() {
    const inherited = new Set();
    if (!this.frame || this.currentFrame.kind !== 'blank') return inherited;
    const previous = carried(this), { own } = ownChanges(this, previous);
    for (const key of previous.keys()) if (isShapeKey(key) && !own.has(key)) inherited.add(key);
    return inherited;
  },

  // What's cached of frame i onward goes, as far as a change there can reach: a frame that isn't Blank is cut
  // off from those before it.
  staleFrames(from = 0) {
    for (let at = from; at < this.frames.length; at++) {
      const frame = this.frames[at];
      if (at > from && frame.kind !== 'blank') break;
      frame.resolved = frame.built = null;
    }
  },

  // A new frame after the one showing, which it then shows. A Duplicate holds a full copy of what it
  // inherited, so later fixes on earlier frames can't reach it.
  addFrame(kind) {
    if (!this.image || !this.canAnimate || this.frames.length >= this.mostFrames) return; // a file couldn't keep them over the limit
    settleFrame(this);
    frameStep(this, () => {
      const at = this.frame + 1;
      const added = newFrame(kind, kind === 'duplicate' ? new Map(this.resolvedOf(this.frame)) : new Map());
      const staying = [...added.changes].filter(([, state]) => state.stays).map(([key]) => key); // its own copies stay too
      if (staying.length) added.modes = new Map([[BASE, { stays: true, keys: new Set(staying) }]]);
      const before = this.frames;
      this.frames = [...this.frames.slice(0, at), added, ...this.frames.slice(at)];
      this.staleFrames(at);
      staleTweens(this, before, at);
      return added;
    });
  },

  // The frame goes with what's drawn on it: the frames after it keep their own changes and kinds, and show what they
  // would if it had never been there. The only frame can't go.
  deleteFrame() {
    if (!this.hasFrames) return;
    settleFrame(this);
    frameStep(this, () => {
      const deleted = this.currentFrame, at = this.frame, before = this.frames;
      this.frames = this.frames.filter((frame) => frame !== deleted);
      deleted.resolved = deleted.built = null; // history holds it, and these are only worked out
      this.staleFrames(at);
      staleTweens(this, before, at);
      return this.frames[Math.min(at, this.frames.length - 1)];
    });
  },

  // A frame moves with its changes as they are, so its look can change with what now comes before it. The
  // frame showing stays the one showing, wherever that puts it.
  moveFrame(from, to) {
    if (from === to || !this.frames[from] || !this.frames[to]) return;
    settleFrame(this);
    frameStep(this, () => {
      const showing = this.currentFrame, frames = [...this.frames], first = Math.min(from, to);
      frames.splice(to, 0, ...frames.splice(from, 1));
      const reach = Math.min(first, tweenReach(this.frames, first), tweenReach(frames, first)); // a tween across, before or after
      for (let at = reach; at < frames.length; at++) frames[at].resolved = frames[at].built = null;
      this.frames = frames;
      return showing;
    });
  },

  // The tween leaving each of a shape's keys refs ({ part, at }) name gets easing, or with null none (and the Transform's
  // no motion): one undo step. A part's last key has no tween to ease.
  setKeyEasing(shapeKey, refs, easing) {
    keyStep(this, shapeKey, (frames) => keyEntries(frames, shapeKey, refs, (part, k) => k.easing !== easing, ({ eases }, part) => {
      if (easing) eases.set(part, easing);
      else eases.delete(part);
    }));
  },

  // How the tween leaving the Transform keys refs name moves (MOTIONS), where it's eased: one undo step. Not an art
  // layer's: it always moves by whole cells.
  setKeyMotion(shapeKey, refs, motion) {
    if (!MOTIONS.includes(motion) || isArt(this.shapes.get(shapeKey))) return;
    keyStep(this, shapeKey, (frames) => keyEntries(frames, shapeKey, refs, (part, k) => part === 'transform' && !!k.easing && k.motion !== motion, (entry) => {
      entry.motion = motion;
    }));
  },

  // An art layer's drawing set on every frame it's on, moved by by (putArt): one undo step. setArtContent's, with
  // frames.
  setFramesArt(shapeKey, art, by = [0, 0]) {
    settleFrame(this, { keys: true, stay: true });
    frameStep(this, () => {
      putArt(this, shapeKey, art, by);
      return this.currentFrame;
    });
  },

  // changes, [[key, change(shape, at)]]: every record of each shape changed wherever it's held, each frame's own (a key
  // frame's, a Duplicate's, at its index) or the still's (at undefined): one undo step, putRecords's with frames, else
  // updateShapes's. unkey: parts of those shapes keyed nowhere after it; keyLike: parts keyed where another is, eased as
  // it is (putRecords). With frames, three more, for Group and Ungroup: put() gives records put on frames as they are,
  // [[at, key, record]] (null: the key's life ends there), worked out once the frame showing is set down; carry,
  // [[key, from]]: key keyed first for its Transform wherever from keys it on a frame both are on (carriedKeys),
  // so its changes have records there; drop: keys taken off every frame; stack ({ keys, ranks }): each of keys' z on
  // every frame it shows on made what ranks (a Map of key to z for each frame) says there (stackKeys); place: art layers
  // made to show on every frame where it says (placeKeys). False, and no
  // step, when nothing changes, for an art layer someone else in the room is drawing in (a toast says who, as
  // setShapes's), or when a record it makes, at the end or on the way, is one a file wouldn't keep, or a frame would
  // show more shapes than one holds (frameStep's).
  changeEverywhere(changes, { unkey = [], keyLike = {}, put = null, carry = [], drop = [], stack = null, place = null } = {}) {
    const restacked = (stack?.keys ?? []).filter((key) => this.hasFrames && stack.ranks.some((ranks, i) => {
      const was = ranks.has(key) && this.resolvedOf(i).get(key)?.cell;
      return was && was.z !== ranks.get(key);
    }));
    const locked = lockedAmong(this, [...changes.map(([key]) => key), ...drop, ...restacked, ...(place?.keys() ?? [])]);
    if (locked) {
      toast(locked);
      return false;
    }
    if (!this.hasFrames) {
      const next = changes.filter(([key]) => this.shapes.has(key)).map(([key, change]) => [key, change(this.shapes.get(key))]);
      if (!recordsKept(next.map(([, shape]) => shape))) return false;
      const before = this.shapes;
      this.updateShapes(next);
      return this.shapes !== before;
    }
    if (!this.image) return false;
    settleFrame(this, { keys: true });
    const { frames, patch } = carriedKeys(this, carry);
    const records = [], unkeyed = unkey.length ? changes.map(([key]) => [key, unkey]) : [];
    frames.forEach((frame, at) => {
      for (const [key, change] of changes) {
        const cell = frame.changes.get(key)?.cell, next = cell && change(cell, at);
        if (cell && !sameShape(next, cell)) records.push([at, key, next]);
      }
    });
    records.push(...(put?.() ?? []));
    const keyedThere = (frame, key, name) => frame.parts?.get(key)?.has(name) || frame.tweens?.get(key)?.has(name);
    if (!records.length && !patch.size && !drop.length && !restacked.length && !this.frames.some((frame) => unkeyed.some(([key, names]) => names.some((name) => keyedThere(frame, key, name))))) return false;
    if (!recordsKept(records.map(([, , shape]) => shape).filter(Boolean))) return false;
    return frameStep(this, () => { // which checks again: carried keys, stack and place write after
      for (const [at, state] of patch) Object.assign(this.frames[at], state);
      if (drop.length) dropKeys(this, new Set(drop));
      putRecords(this, records, unkeyed, keyLike);
      if (stack) stackKeys(this, stack);
      if (place) placeKeys(this, place);
      return this.currentFrame;
    });
  },

  // The keys refs name go, but the shape's first and fixed ones (deletedKeys): one undo step.
  deleteKeys(shapeKey, refs) {
    keyStep(this, shapeKey, (frames) => deletedKeys(frames, shapeKey, refs, this.pixelAspect));
  },

  // A key for part on the frame showing, with the value it has there (addedKey): one undo step.
  addKey(shapeKey, part) {
    keyStep(this, shapeKey, (frames) => addedKey(frames, shapeKey, part, this.frame, this.pixelAspect));
  },

  // The keys refs name moved by `by` frames, as far as they can go (moveRange): one undo step, or with drag (the
  // gesture's own object) none until endKeyDrag, each move made from where the drag began. Returns the refs where they
  // landed, or as they were for a move a file wouldn't keep (unkeepable).
  moveKeys(shapeKey, refs, by, drag = null) {
    if (!this.image) return refs;
    if (drag?.before) putFrames(this, drag.before, { draw: false });
    else settleFrame(this, { keys: true });
    const looked = drag && groupLooks(this); // the frames as the drag began, before they're noted for undo
    if (drag) drag.before ??= framesNow(this);
    const { least, most } = moveRange(this.frames, shapeKey, refs), step = clamped(by, least, most);
    const start = drag && refs.length ? partKeys(this.frames, shapeKey, refs[0].at)?.start : undefined;
    const moved = movedKeys(this.frames, shapeKey, refs, step, this.pixelAspect);
    if (drag) {
      putKeys(this, shapeKey, moved.patch);
      const restored = keepGroups(this, looked);
      if (restored.length) dropStrays(this.frames);
      if (unkeepable(this, drag.before, restored)) {
        putFrames(this, drag.before);
        return refs;
      }
      // The shape's start dragged past the frame showing: the frame it now begins on shows, so it stays in view.
      arrive(this, refs.some(({ at }) => at === start) ? Math.max(this.frame, start + step) : this.frame);
    } else if (moved.patch.size) {
      const taken = frameStep(this, () => {
        putKeys(this, shapeKey, moved.patch);
        return this.currentFrame;
      }, true);
      if (!taken) return refs;
    }
    return moved.refs;
  },

  // A drag's moves, one undo step, when it's left anything moved.
  endKeyDrag(drag) {
    const before = drag?.before, after = before && framesNow(this);
    if (!before) return;
    drag.before = null;
    if (sameFrames(before, after)) return;
    pushFrames(this, before, after, true);
    this.pickPalette();
  },

  // A drag given up: the frames as it found them.
  cancelKeyDrag(drag) {
    if (!drag?.before) return;
    putFrames(this, drag.before);
    drag.before = null;
  },

  // An edit's shapes on the frame showing, as they were before it: [key, shape | null] for those the frame had of its
  // own (null: none), [key] for those it only inherited, which it inherits again as they are by now (a tween, or a
  // frame folded in, can have changed them since). start: the frame's state as the edit began (beginEdit's); a shape
  // it had of its own then is [key, shape, held], held what it set of it, for putShapesBack. Nothing on a still: the
  // ledger's values are right there.
  shapesBefore(keys, shapes, start) {
    if (!recorded(this)) return [];
    const { inherits } = inheritance(this);
    return keys.map((key) => {
      if (start?.changes.get(key)?.cell) {
        const { parts, tweens, motions, splits } = start;
        return [key, shapes.get(key), { parts: parts?.get(key) ?? null, eases: tweens?.get(key), motion: motions?.get(key), split: !!splits?.has(key) }];
      }
      return inherits(key, shapes.get(key)) ? [key] : [key, shapes.get(key) ?? null];
    });
  },

  // Undoing or redoing an edit on a frame: its shapes as shapesBefore said, or as the edit left them, whatever the ledger
  // kept from the frame's earlier strokes, which a frame change since can have left behind. Undoing, the cells the edit
  // changed that the frame had of its own (owned) are handed back to it, and the note keeps those it still shows.
  putShapesBack(before, owned = []) {
    if (!recorded(this)) return;
    if (before.length) {
      const { shapeOf } = inheritance(this), next = new Map(this.shapes);
      for (const [key, shape] of before) {
        const now = shape === undefined ? shapeOf(key) : shape;
        if (now) next.set(key, now);
        else next.delete(key);
      }
      this.shapes = next;
      putKeysBack(this, before);
      this.refreshShapes();
    }
    if (!owned.length) return;
    this.currentFrame.changes = new Map([...this.currentFrame.changes, ...owned]);
    this.staleFrames(this.frame);
    this._noted = null;
    note(this);
  },

  // A frame's kind, changes and parts set from outside (a Clear, and its undo), and shown as the frame now resolves.
  // Easings this leaves no tween for go (dropStrays), or with eases ([frame, tweens, motions] for every frame, from
  // before) they come back.
  setFrameState({ kind, changes, parts = null, eases = null }) {
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    keepShown(this);
    const frame = this.currentFrame, reach = tweenReach(this.frames, this.frame); // the frames between of a tween ending here
    Object.assign(frame, { kind, changes, parts });
    if (eases) for (const [each, tweens, motions] of eases) Object.assign(each, { tweens, motions });
    else dropStrays(this.frames);
    this.staleFrames(Math.min(reach, tweenReach(this.frames, this.frame)));
    this.staleFrames(this.frame);
    this.frames = [...this.frames];
    arrive(this, this.frame, frame);
  },

  // The next or previous frame, wrapping as playback does.
  stepFrame(by) {
    this.showFrame((this.frame + by + this.frames.length) % this.frames.length);
  },

  setHold(i, seconds) {
    if (!this.frames[i]) return;
    this.frames[i].hold = clamped(Number(seconds) || 0, 0, MOST_HOLD);
    this.frames = [...this.frames];
    this.editVersion++;
  },

  setFps(n) {
    this.fps = clamped(Math.round(Number(n)) || 1, 1, MOST_FPS);
    this.editVersion++;
  },

  // Off steps out of an art layer first.
  setAnimate(on) {
    if (!on && this._artInside) this.leaveArt();
    this.animate = !!on && this.canAnimate;
  },

  // The frames a file held (deserializeFrames), over the document just opened from it: the frame it was on shows,
  // from its own state, and Animate's on. The render that opens the document draws it.
  openFrames({ frames, frame, fps }) {
    const leaving = this.currentFrame;
    this.ensureLayer();
    let cols = 0, rows = 0;
    for (const { changes } of frames) {
      for (const [key, { top, bottom }] of changes) {
        if (!top && !bottom) continue;
        const at = parseKey(keyLayer(key).key);
        cols = Math.max(cols, at.col + 1);
        rows = Math.max(rows, 2 * (at.row + 1));
      }
    }
    this.paintLayer.extend(cols, rows);
    this.baseLayer.extend(this.paintLayer.cols, this.paintLayer.rows); // together, as ever
    this.frames = frames;
    this.fps = fps;
    arrive(this, frame, leaving, { draw: false });
    this.setAnimate(true);
  },

  // A fresh document's one frame, with Animate off: the switch follows the document (#206), off for a new one or a
  // still, and on again for a file that has frames (openFrames, after this). Autosave doesn't count this one, or a
  // frame's swap, as editing.
  resetFrames() {
    this.frames = [newFrame('blank')];
    this.frame = 0;
    this.fps = 8;
    this.animate = false;
    this._arrived = this._noted = this._moviePalette = null;
    this.renderer.usePalette(null);
  },

  // Every frame's states (kind, changes, and its shapes' tweens, motions, parts and splits) as they are (before) and with
  // layer id's keys gone, or with to, copied under the layer with that id (after), for setAllFrames: a cells layer's cells
  // and paint, a vector layer's shapes with all they hold, under keyMap's new keys (copyShapes': every shape the layer has
  // showing or on any frame, so a follower follows its path's copy). For a still the states are null: its drawing is
  // the layers' own. The frame showing is noted first; nothing changes.
  layerFrames(id, to = null) {
    const vector = this.layerById(id)?.kind === 'vector', shapes = new Set(), onLayer = (key, cell) => cell && (cell.layer ?? 'vector') === id && shapes.add(key);
    if (vector) {
      for (const [key, shape] of this.shapes) onLayer(key, shape);
      for (const frame of this.frames) for (const [key, { cell }] of frame.changes) if (isShapeKey(key)) onLayer(key, cell);
    }
    const keyMap = to && vector ? new Map([...shapes].map((key) => [key, newShapeKey()])) : null;
    if (!this.hasFrames) return { before: null, after: null, keyMap };
    this.noteFrame();
    const mine = (key) => (isShapeKey(key) ? shapes.has(key) : !vector && keyLayer(key).id === id);
    const before = framesNow(this).states;
    const after = before.map(({ kind, changes, tweens, motions, parts, splits }) => {
      const next = new Map([...changes].filter(([key]) => to || !mine(key)));
      if (to) {
        const held = [...changes].filter(([key]) => mine(key));
        const copies = keyMap && copyShapes(new Map(held.filter(([key, { cell }]) => isShapeKey(key) && cell).map(([key, { cell }]) => [key, cell])), to, keyMap).shapes;
        for (const [key, state] of held) {
          if (!isShapeKey(key)) next.set(layerKey(to, keyLayer(key).key), state);
          else next.set(keyMap.get(key), state.cell ? cellState(copies.get(keyMap.get(key)), state.top, state.bottom, state.stays) : state);
        }
      }
      const split = splits && [...splits].some((key) => shapes.has(key)) ? new Set(to ? [...splits, ...[...splits].filter((key) => shapes.has(key)).map((key) => keyMap.get(key))] : [...splits].filter((key) => !shapes.has(key))) : splits;
      return { kind, changes: next, tweens: rekeyed(tweens, shapes, keyMap), motions: rekeyed(motions, shapes, keyMap), parts: rekeyed(parts, shapes, keyMap), splits: split };
    });
    return { before, after, keyMap };
  },

  // Bake's before and after: every frame's kind and changes, set, and the frame showing shown from them.
  setAllFrames(states) {
    if (this._artInside) this.leaveArt(); // a whole-layer step: on the drawing, not the art layer you're in
    this.frames.forEach((frame, at) => {
      Object.assign(frame, states[at]);
      frame.resolved = frame.built = null;
    });
    arrive(this, this.frame);
  },
};
