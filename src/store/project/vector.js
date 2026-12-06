// The vector layer: shapes (document/shapes.js) drawn, changed, restacked and deleted, each change part of the
// edit that's open, or one of its own. this.shapes is copy-on-write, like editCells; the history, the ledger and
// rooms take a shape as a cell under its 'v:' key (sendSlice, applyChange, readCell). refreshShapes shows a
// change: only the cells the shapes covered before and after it are drawn again. The Pen's shape is one edit,
// marked _stroke.pen, from its first point until finishPen: any commit finishes it (commitEdit).
import { markRaw, watch } from 'vue';
import ShapeLayer from '@/document/ShapeLayer.js';
import { t } from '@/i18n';
import { toast } from '@/composables/useToast';
import { usePlayback } from '@/composables/usePlayback.js';
import { useWorkspaceStore } from '@/store/WorkspaceStore.js';
import { IDENTITY, MOST_POINTS, MOST_SHAPES, allClosed, apply, isGradient, isShapeKey, joined, multiply, makeShape, nearestOnOutline, newShapeKey, sameShape, separated, shapeBounds, shapeFromStranger, stacked, styleColors, translation, withShape } from '@/document/shapes.js';
import { artBounds, artCellOf, artFromStranger, isArt, onCells } from '@/document/artLayers.js';
import { MOST_GROUP_DEPTH, ancestorsOf, descendantsOf, intoGroup, isGroup, makeGroup, movedBy, outermostBelow, parentOf, resolveGroups, worldMatrixOf } from '@/document/groups.js';
import { cellKey, parseKey } from '@/document/editCells.js';
import { MOST_LAYERS, goodLayerName, lowerGroup, newLayerId } from '@/document/layerInfo.js';
import PaintLayer from '@/document/PaintLayer.js';
import { cellIndex, charRowsOf } from '@/lib/Cells.js';
import { withPins, withoutPins } from '@/document/baseRecords.js';
import { ctx2d } from '@/lib/Canvas.js';
import { hex2rgb, rgb2hex } from '@/lib/ColorUtils.js';
import { afterPress, everyRecord, bytesHeld, groupLooks, keepGroups, layerName, levelCells, lockedAmong, paintFrom, putLayer, putStack, putStates, reached, recordsKept, shapesOfStack, stackState } from '@/store/project/shared.js';
import { centerOf, pathOf, placeFollowers, placedShapes } from '@/document/followers.js';
import { clipGroupOf, isClip, overlapBounds } from '@/document/clips.js';
import { makeClipOff, topmost } from '@/lib/offReasons.js';
import { setPartsAt } from '@/document/tweens.js';
import { measure } from '@/document/pathLength.js';
import { fitSvg, readSvgFile, svgLeftOut, svgRefusal } from '@/lib/SvgFile.js';
import { combined } from '@/lib/shapeBooleans.js';
import { unitsOf, wandIn } from '@/lib/MagicWand.js';

// What the document holds is what a file, a project or a room takes back: one check for both.
const keeps = (shape) => !!shapeFromStranger(shape);

// The shapes that can press into the base: those on the shown vector layers directly on the bottom with its character
// settings, placed (followers.js), or only those on the layer with the id. Directly on it in the whole stack, not only
// among the shown layers: a hidden cells layer between still covers them once it's shown. A hidden vector layer's aren't
// drawn on the shape layer, so they'd be lost: Bake and Merge down refuse it (refusedHidden).
const pressable = (project, id = null) => {
  const shown = project.lowerGroup.vectors, onBottom = lowerGroup(project.layers, project.baseChars).vectors;
  const can = (layer) => (!id || layer === id) && shown.includes(layer) && onBottom.includes(layer);
  return new Map([...placedShapes(project)].filter(([, shape]) => can(shape.layer ?? 'vector')));
};
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// The vector layer a new shape goes on: the one picked, as its layer field (none for 'vector', the first one's id, which a
// shape without the field is on), else none.
function pickedVector(project) {
  const id = useWorkspaceStore().pickedLayer;
  return id !== 'vector' && project.layerById(id)?.kind === 'vector' ? id : undefined;
}

// Whether a first shape is refused because the vector layer it brings would be one more than a drawing holds, with a
// toast saying so.
function bringsTooMany(project) {
  if (project.hasVectorLayer || project.layers.length < MOST_LAYERS) return false;
  toast(t('layers.full', { n: MOST_LAYERS }));
  return true;
}

export const vectorActions = {
  // The shapes as they now are, part of the edit that's open (or one begun for them). Not while it changes what someone
  // else in the room is in (lockedBy: an art layer, or a group and what's in it), or puts a record there: that can be
  // selected, not moved, restacked or deleted, and a toast says who's in it. Nor a first shape when the vector layer it
  // brings would be one more than a drawing holds. Whether they're the shapes now.
  setShapes(next) {
    this.ensureLayer();
    if (!this.paintLayer) return false;
    if (next === this.shapes) return true;
    if (next.size && bringsTooMany(this)) return false;
    // With no one in anything there's nothing to compare: this runs at every move of a drag.
    const changed = Object.keys(this._locks).length
      ? [...new Set([...this.shapes.keys(), ...next.keys()])].filter((key) => next.get(key) !== this.shapes.get(key)) : [];
    const locked = lockedAmong(this, reached(changed.map((key) => [key, next.get(key)])));
    if (locked) {
      toast(locked);
      return false;
    }
    this.beginEdit();
    this.shapes = next;
    this.refreshShapes();
    return true;
  },

  // Draw what the shapes changed: the grid rect they covered before and after, on the lower group's shape layer and on
  // the upper vector layers' (redrawRects).
  refreshShapes() {
    if (this.shapes.size && !this.hasVectorLayer) {
      // Record layers before the auto-created vector layer, so commitEdit can undo it too.
      if (this._stroke && !this._stroke._layersBefore) this._stroke._layersBefore = this.layers;
      putLayer(this, 'vector', 'base'); // the first shape brings it
    }
    if (this._shapeLayer) redrawRects(this, this.syncShapeLayers());
  },

  // Each shape layer told the shapes it draws (shapesOfStack): the lower group's over the base, in the layers' order, and
  // one alone for each vector layer above the group, made here when it first has shapes and dropped when the layer
  // leaves the stack. Sized to the grid. { lower, upper }: the grid rect each side changed, or null.
  syncShapeLayers() {
    const rects = { lower: null, upper: null };
    if (!this._shapeLayer) return rects;
    const { lower, upper } = shapesOfStack(this), layers = this.layers;
    const rank = (shape) => layers.findIndex((layer) => layer.id === (shape.layer ?? 'vector'));
    rects.lower = this._shapeLayer.set(lower, rank, this.pixelAspect);
    for (const [id, shapes] of upper) {
      let layer = this._upperShapes.get(id);
      if (!layer) {
        if (!shapes.size) continue;
        this._upperShapes.set(id, layer = markRaw(new ShapeLayer(null)));
      }
      layer.grid(this.cols, this.rows, this.paintLayer.scale); // the paint's scale: Merge down draws its shapes into a cells layer's paint as they are, and By shape samples both alike (docs/model.md R7)
      const rect = layer.set(shapes, null, this.pixelAspect);
      if (rect) rects.upper = union(rects.upper, rect);
    }
    for (const id of [...this._upperShapes.keys()]) if (!this.layerById(id)) this._upperShapes.delete(id);
    return rects;
  },

  // A new shape on top of the rest, made where it shows, on the vector layer picked, or in the group you're in (on that
  // group's layer); its key, or null at the most a document holds, or for one a file wouldn't keep.
  addShape(shape) {
    this.ensureLayer();
    if (!this.paintLayer) return null;
    if (this.shapes.size >= MOST_SHAPES) {
      toast(t('vector.tooMany', { count: MOST_SHAPES }));
      return null;
    }
    const key = newShapeKey(), own = ownsEdit(this), up = useWorkspaceStore().groupPath.at(-1);
    const z = Math.max(0, ...[...this.shapes.values()].map((s) => s.z + 1)), made = withShape(shape, { z, layer: pickedVector(this) });
    const added = up ? intoGroup(this.shapes, made, up) : made;
    if (up ? !recordsKept([added]) : !keeps(added)) return null; // in a group it says why: the group's doing
    if (!this.setShapes(new Map(this.shapes).set(key, added))) return null;
    if (own) this.commitEdit();
    return key;
  },

  // Shapes on top, in their order (a paste's copies, an SVG's art), on the vector layer picked (layer: its id as a shape's
  // layer field holds it, undefined for 'vector'), as one step; selected,
  // with Vector select. One a file wouldn't keep is left out; past a frame's shapes none come in, and a toast says so. fromKeys: the keys they
  // were copied from, in their order, so a follower that comes in with its path follows the path's copy; one whose link
  // couldn't be made now (its path isn't here, is an art layer, follows one itself, or is the shape) follows none. When
  // one would only stop being keepable where it lands (in a group: the `in` it gains, its transform through the
  // group's), none come in, and a toast says why. A
  // record in a group copied with it is in the group's copy (siblings in their order, the group anywhere before or after
  // them), one whose group wasn't copied at the top; only those at the top are selected. Inside a group the top is that
  // group (and its layer), unless they're for another layer, which steps out. A clip stays one only with its group
  // among the copies. The keys.
  addShapes(shapes, fromKeys = null, layer) {
    if (this.shapes.size + shapes.length > MOST_SHAPES) {
      toast(t('vector.tooMany', { count: MOST_SHAPES }));
      return [];
    }
    this.ensureLayer();
    if (!this.paintLayer) return [];
    const own = ownsEdit(this), next = new Map(this.shapes), keys = [], workspace = useWorkspaceStore();
    let z = Math.max(0, ...[...this.shapes.values()].map((shape) => shape.z + 1));
    const copies = new Map(); // a key copied from to its copy's
    const inside = workspace.groupPath.at(-1);
    const up = inside && (layer === undefined || layer === workspace.groupLayer) ? inside : undefined;
    layer = up ? this.shapes.get(up).layer : layer ?? pickedVector(this);
    if (layer === 'vector') layer = undefined; // a shape on the first one has no layer field
    shapes.forEach((shape, i) => {
      const made = makeShape({ ...shape, z, layer });
      if (!keeps(made)) return;
      const key = newShapeKey();
      next.set(key, made);
      keys.push(key);
      if (fromKeys?.[i]) copies.set(fromKeys[i], key);
      z++;
    });
    for (const key of keys) {
      const shape = next.get(key), to = shape.follow && copies.get(shape.follow.key);
      if (to) next.set(key, withShape(shape, { follow: { ...shape.follow, key: to } }));
      // In its group's copy, or with none at the top, and then no clip.
      if (shape.in || shape.clip) next.set(key, copies.has(shape.in) ? withShape(next.get(key), { in: copies.get(shape.in) }) : unclipped(next.get(key), { in: undefined }));
      if (up && !next.get(key).in) next.set(key, intoGroup(this.shapes, next.get(key), up));
    }
    for (const key of keys) {
      const shape = next.get(key), path = shape.follow && next.get(shape.follow.key);
      if (shape.follow && (!path || isArt(path) || path.follow || shape.follow.key === key)) next.set(key, withShape(shape, { follow: undefined, along: undefined }));
    }
    if (!recordsKept(keys.map((key) => next.get(key)))) return [];
    if (keys.length && !this.setShapes(next)) return [];
    if (own) this.commitEdit();
    workspace.setActiveTool('vselect');
    if (inside && !up && keys.length) workspace.stepInside([]);
    workspace.vectorSelected = keys.filter((key) => next.get(key).in === up); // a copied group's, not what's in it
    return keys;
  },

  // Shapes (a paste's copies, as addShapes takes them) on a vector layer of their own, made directly above the layer with
  // the id above: the layer and its shapes are one step, which undo takes back together. The layer has the character
  // settings of the one it's above, as a layer added there does. The keys; none, with a toast, at the most layers, and none
  // (the layer gone again) when the shapes didn't come in.
  addShapesAbove(shapes, fromKeys = null, above = this.editId) {
    if (this.layers.length >= MOST_LAYERS) {
      toast(t('layers.full', { n: MOST_LAYERS }));
      return [];
    }
    if (this._artInside) this.leaveArt(); // on the drawing, not the art layer you're in
    this.commitPending(); // an edit still open is its own step, before this one
    const version = this.history.version, made = putLayer(this, 'vector', above, this.charsOf(above));
    const keys = this.addShapes(shapes, fromKeys, made.id);
    withLayerMade(this, made, above, version);
    return keys;
  },

  // An SVG file's art as shapes, on top, in the file's order (readSvgFile; it throws, with its userMessage, for a
  // file that isn't SVG). Art bigger than the grid (less 2 grid pixels each side) is scaled down into it,
  // proportions kept on screen; any is centered. Each shape has its whole transform baked into its points (points round to
  // 1/100, and letters drawn in font units would lose their shape under a kept one), its gradient's with them, and
  // its stroke width scaled with it, once (by s, in grid pixels: the fit's area less its stretch down). One step;
  // they're selected, with Vector select. Past a frame's shapes or a shape's points nothing comes in, and a toast
  // says by how much; what couldn't come in is said too. The file's groups come in as groups, all in one named for the file
  // (name, its extension off; it takes the place of a lone group's own), none for a file of one shape (fitSvg: groups
  // that wouldn't fit fold away); a clip path's shapes are their group's clips, outlines with no paint (readySvg first, for
  // one only its region can give). The keys.
  addSvg(text, name = null) {
    const up = useWorkspaceStore().groupPath.at(-1), space = MOST_SHAPES - this.shapes.size;
    const art = fitSvg(readSvgFile(text), space, up ? ancestorsOf(this.shapes, up).length + 1 : 0), left = new Set(art.left);
    const refusal = svgRefusal(art, space);
    if (refusal) {
      toast(refusal);
      return [];
    }
    if (art.items.length && bringsTooMany(this)) return []; // said as that, not as parts left out
    // Proportions kept on screen, where a grid pixel is pixelAspect as tall as it's wide: s across, s / aspect down.
    const room = (n) => Math.max(1, n - 4), aspect = this.pixelAspect;
    const s = Math.min(1, ...[[this.cols, art.width, 1], [this.rows, art.height, aspect]].filter(([, n]) => n > 0).map(([c, n, k]) => (room(c) * k) / n));
    const fit = [s, 0, 0, s / aspect, (this.cols - art.width * s) / 2, (this.rows - (art.height * s) / aspect) / 2];
    const minted = new Map(art.items.filter((item) => item.group).map((item) => [item.id, newShapeKey()]));
    const label = name?.replace(/\.[^./]+$/, '').trim();
    // One with no name of its own is named as Group and Make clip name theirs: "Group n", or "Clip n" for a clipped one.
    const next = { 'vector.groupName': nextGroupNumber(this), 'vector.clipName': nextGroupNumber(this, 'vector.clipName') };
    const shapes = art.items.map((item) => {
      if (item.group) {
        const own = item.file && label ? label : item.name, naming = item.clipped ? 'vector.clipName' : 'vector.groupName';
        return { group: true, name: goodLayerName(own) ? own : t(naming, { n: next[naming]++ }), ...(item.in && { in: minted.get(item.in) }) };
      }
      const m = multiply(fit, item.m), [a, b, c, d] = m;
      const bake = (points) => points.map(([x, y, ix, iy, ox, oy, smooth]) => {
        const p = apply(m, x, y);
        return [p.x, p.y, a * ix + c * iy, b * ix + d * iy, a * ox + c * oy, b * ox + d * oy, smooth];
      });
      const [first, ...rest] = item.outlines, baked = (paint) => (isGradient(paint) ? { ...paint, m: multiply(m, paint.m) } : paint);
      const outline = { closed: first.closed, points: bake(first.points), more: rest.map((o) => [o.closed, bake(o.points)]), m: IDENTITY };
      if (item.clip) return { ...outline, fill: null, stroke: null, rule: item.rule, clip: true, in: minted.get(item.in) }; // its outline only
      return {
        ...outline,
        fill: baked(item.fill), stroke: baked(item.stroke), width: Math.min(64, Math.max(0.5, item.width * Math.sqrt(Math.abs(a * d - b * c) * aspect))),
        rule: item.rule, cap: item.cap, join: item.join, miter: item.miter, ...(item.in && { in: minted.get(item.in) }),
      };
    });
    const keys = this.addShapes(shapes, art.items.map((item) => (item.group ? minted.get(item.id) : null)));
    if (!keys.length && shapes.length && useWorkspaceStore().groupPath.length) return keys; // refused in the group: addShapes said why
    if (keys.length < shapes.length) left.add('other');
    if (left.size) toast(svgLeftOut(left));
    return keys;
  },

  // [[key, Shape | null]]: each shape there replaced, or deleted with null. A key that's gone stays gone, one the
  // same as it was (an art layer given a Fill, which it hasn't) is no change, and a shape a file wouldn't keep
  // (squashed flat, past the limits) stays as it was: a drag stops there. An art layer with no room left for its
  // longer numbers (moved far, restacked high) says so. A group lives exactly where its members do: one whose last
  // member goes, goes with it (emptied), and in an animation every later frame follows (groupsReturning).
  updateShapes(changes) {
    const own = ownsEdit(this);
    let next = this.shapes;
    for (const [key, shape] of changes) {
      if (!this.shapes.has(key) || sameShape(this.shapes.get(key), shape)) continue;
      if (shape && !keeps(shape)) {
        if (isArt(shape)) toast(t('art.tooBigEdit'));
        continue;
      }
      if (next === this.shapes) next = new Map(this.shapes);
      if (shape) next.set(key, shape);
      else next.delete(key);
    }
    if (next === this.shapes) return;
    const gone = changes.map(([key]) => key).filter((key) => this.shapes.has(key) && !next.has(key));
    emptied(this.shapes, next, gone);
    const returning = own && this.hasFrames && gone.some((key) => this.shapes.get(key).in || isGroup(this.shapes.get(key)))
      ? groupsReturning(this) : null;
    this.setShapes(next);
    if (own) this.commitEdit();
    returning?.();
  },

  // An art layer's drawing (its art: cols, rows and cells) changed, and the layer moved by by ([dx, dy] grid pixels,
  // dy even: a drawing grown up or left keeps its cells where they were). It's one piece wherever the layer shows, so
  // with frames every frame it's on changes with it (setFramesArt). One step; false, and none, for a key that's no art
  // layer on the frame showing, or the drawing and place it has. Every copy of it (the frame showing's, and each frame's
  // own, at its own place and stacking) must be one a file would keep, or nothing changes and a toast says it's too big.
  setArtContent(key, art, [dx, dy] = [0, 0]) {
    const shape = this.shapes.get(key);
    if (!isArt(shape)) return false;
    const moved = ({ z, m, follow, along, layer, in: up }) => artFromStranger({ z, m: [m[0], m[1], m[2], m[3], m[4] + dx, m[5] + dy], art, ...(follow && { follow }), ...(along && { along }), ...(layer && { layer }), ...(up && { in: up }) }); // its link, vector layer and group kept
    const next = moved(shape);
    if (next && sameShape(next, shape)) return false;
    if (!next || (this.hasFrames && !this.frames.every(({ changes }) => !isArt(changes.get(key)?.cell) || moved(changes.get(key).cell)))) {
      toast(t('art.tooBigEdit'));
      return false;
    }
    if (this.hasFrames) this.setFramesArt(key, next.art, [dx, dy]);
    else this.updateShapes([[key, next]]);
    return true;
  },

  // Step into an art layer, to draw in it with the usual tools (as you'd edit a symbol in Flash): the drawing is kept
  // aside (_artInside: its edit cells and paint layer, hasPaint, and the cells as you stepped in),
  // and the layer's drawing is the edit cells and paint (loadArt), where it sits on the frame showing (a follower on its
  // path: placedShapes). Each edit is then one step changing the layer on every frame it's on (commitArt), and undo goes
  // back no further than here.
  // What's pending is committed first; the selection and any float go. Leaving the ANSI tab steps out. False for a key
  // that's no art layer, when you're inside one already, or for one someone else in the room is drawing in, or in a
  // group they're in (lockedBy): one person at a time, and while its vector layer is hidden (a toast says so). An animation playing is paused first (once none of those refuses), on the frame
  // showing, as a press would, which would otherwise step out again; false too if the layer isn't on that frame.
  enterArt(key) {
    if (!isArt(this.shapes.get(key)) || this._artInside || lockedAmong(this, [key])) return false;
    if (this.layerHidden(this.shapes.get(key).layer ?? 'vector')) { // its vector layer: inside, every stroke would be refused
      toast(t('layers.hiddenToast'));
      return false;
    }
    usePlayback().pause();
    this.ensureLayer();
    if (!isArt(this.shapes.get(key)) || !this.paintLayer) return false;
    this.commitPending();
    this.settleUpper(); // the drawing it dims around, as a full walk shows it
    this.noteFrame(); // the frame's drawing as it is, before it's put aside
    this._float = null;
    const workspace = useWorkspaceStore();
    workspace.selection = null;
    const inside = markRaw({
      key, editCells: this.editCells, paintLayer: this.paintLayer, hasPaint: this.hasPaint, snapshot: this.cells,
      entries: new WeakSet(), entered: [], dimmed: null, dimmedOver: null, writing: false, stop: null,
    });
    this._artInside = inside;
    this.paintLayer = markRaw(new PaintLayer({ cols: this.cols, rows: this.rows, scale: inside.paintLayer.scale }));
    this.loadArt();
    inside.entered = this.cells;
    inside.stop = watch(() => workspace.editorTab, (tab) => {
      if (tab !== 'output') this.leaveArt();
    }, { flush: 'sync' });
    return true;
  },

  // Step out: what's pending is committed, the drawing comes back, the layer's drawn with the shapes again, and it's
  // what's selected on VECTOR (or the group holding it, at the level you're in).
  leaveArt() {
    const inside = this._artInside;
    if (!inside) return;
    this.commitPending();
    inside.stop?.();
    this._float = null;
    this._frameSwaps++; // autosave: not an edit
    this.editCells = inside.editCells;
    this.paintLayer = inside.paintLayer;
    this.hasPaint = inside.hasPaint;
    this._artInside = null;
    redraw(this);
    const workspace = useWorkspaceStore();
    if (this.shapes.has(inside.key)) workspace.vectorSelected = [outermostBelow(this.shapes, inside.key, workspace.groupPath) ?? inside.key];
  },

  // The drawing's cells as a whole, with the art layer stepped into as it is now (cells are its own view inside it),
  // for a picture of the drawing: the drawing is laid back for the moment, as leaveArt does and without its other
  // effects (undo's reach, the selection and the layer's selection on VECTOR stay as they are), and the layer's
  // drawing is put back as it was. A copy: the next redraw doesn't change it. What's pending is committed first.
  // steady: as an export writes them (steadyCells: without iCE colors, paint as the ANSI view shows it).
  // ponytail: two whole redraws; draw only the layer's box if a large grid lags on Save inside an art layer.
  artDrawingCells({ steady = false } = {}) {
    this.settleUpper(); // what a save writes is the picture as a full walk shows it
    const inside = this._artInside;
    if (!inside) return steady ? this.steadyCells() : this.cells;
    this.commitPending();
    const { editCells, paintLayer, hasPaint } = this;
    this._frameSwaps++; // autosave: not an edit (before editCells changes, as leaveArt does)
    Object.assign(this, { editCells: inside.editCells, paintLayer: inside.paintLayer, hasPaint: inside.hasPaint, _artInside: null });
    try {
      redraw(this);
      return steady ? this.steadyCells().slice() : this.cells.slice();
    } finally {
      this._frameSwaps++;
      Object.assign(this, { editCells, paintLayer, hasPaint, _artInside: inside });
      redraw(this);
    }
  },

  // An edit inside an art layer, as commitEdit ends it: the edit cells and paint drawn on are read back into the
  // layer, trimmed to what's drawn (it grows past its edges and shrinks to its drawn cells, its cells staying where
  // they are; cells of it past the grid's edge are kept as they were), and that's setArtContent's one step. A follower
  // is drawn in where it shows on its path, and only its cells change: its own place stays (the path decides). The
  // stroke records nothing of its own: none of it went to the ledger (sendSlice), and its paint ends with no runs.
  // Too big for one layer, nothing changes and a toast says so.
  commitArt() {
    const inside = this._artInside, stroke = this._stroke, key = inside.key, shape = this.shapes.get(key);
    this._stroke = null;
    const layer = this.paintLayer, patch = layer.endStroke();
    this.baseLayer?.endStroke(); // nothing on it: the tools inside draw on the edit layer alone (layersFor)
    this.hasPaint = layer.hasPaint;
    if (!stroke || !isArt(shape)) return;
    // What can hold the layer's drawing now: where it was, the edit cells, and the paint this stroke touched.
    const shown = placedShapes(this).get(key) ?? shape, cols = layer.cols, rows = charRowsOf(layer.rows), k = layer.scale, box = artBounds(shown);
    const area = { c0: box.x, r0: box.y / 2, c1: box.x + box.w - 1, r1: box.y / 2 + box.h / 2 - 1 };
    const add = (col, row) => {
      area.c0 = Math.min(area.c0, col);
      area.r0 = Math.min(area.r0, row);
      area.c1 = Math.max(area.c1, col);
      area.r1 = Math.max(area.r1, row);
    };
    for (const at of this.editCells.keys()) {
      const { col, row } = parseKey(at);
      add(col, row);
    }
    for (const { x, y, w, h } of patch?.tiles ?? []) {
      add(Math.floor(x / k), Math.floor(y / k / 2));
      add(Math.ceil((x + w) / k) - 1, Math.ceil((y + h) / k / 2) - 1);
    }
    const onGrid = { c0: Math.max(0, area.c0), r0: Math.max(0, area.r0), c1: Math.min(cols - 1, area.c1), r1: Math.min(rows - 1, area.r1) };
    const drawn = onGrid.c0 <= onGrid.c1 && onGrid.r0 <= onGrid.r1 ? drawnIn(this, onGrid) : [];
    const c0 = shown.m[4], r0 = shown.m[5] / 2;
    for (const [i, ...cell] of shape.art.cells) {
      const col = c0 + i % shape.art.cols, row = r0 + Math.floor(i / shape.art.cols);
      if (col < 0 || row < 0 || col >= cols || row >= rows) drawn.push({ col, row, cell });
    }
    const made = drawn.length ? artOfCells(drawn) : { m: shown.m, art: { cols: 1, rows: 1, cells: [] } }; // all erased: an empty layer, where it was
    // In a group, the move is written back through it, held to the whole cells an art layer sits on.
    const moved = pathOf(placedShapes(this), key) ? shape.m : movedBy(this.shapes, key, translation(made.m[4] - shown.m[4], made.m[5] - shown.m[5]));
    const by = [Math.round(moved[4] - shape.m[4]), 2 * Math.round((moved[5] - shape.m[5]) / 2)];
    inside.writing = true;
    try {
      this.setArtContent(key, made.art, by); // too big: it says so
    } finally {
      inside.writing = false;
    }
    const now = placedShapes(this).get(key) ?? shown, changed = artBounds(now);
    this.loadArt(union({ x: onGrid.c0, y: 2 * onGrid.r0, w: Math.max(0, onGrid.c1 - onGrid.c0 + 1), h: Math.max(0, 2 * (onGrid.r1 - onGrid.r0 + 1)) }, changed));
  },

  // Inside an art layer: its drawing, as it is on the frame showing, made the edit cells and paint to draw on (a ▄
  // cell its paint halves under a ▄ that's there only to show them, as the Half-block tool leaves, so it shows as ▄
  // and not the character the converter would pick for paint, and erasing a half still takes it; any other an edit
  // cell of its character, its foreground the bottom half's color and its background the top's), and shown: area,
  // the grid pixels that can have changed ({ x, y, w, h }), or null for all.
  // ponytail: the whole grid's paint is reloaded for every edit, undo and redo inside; load only the layer's box if
  // large grids lag there.
  loadArt(area = null) {
    const inside = this._artInside, shape = placedShapes(this).get(inside?.key); // where it shows
    if (!isArt(shape)) return;
    const layer = this.paintLayer, image = new ImageData(layer.cols, layer.rows), cells = new Map();
    const put = (x, y, hex) => {
      if (!hex || y >= layer.rows) return;
      const { r, g, b } = hex2rgb(hex);
      image.data.set([r, g, b, 255], 4 * (y * layer.cols + x));
    };
    const { cols } = shape.art, c0 = shape.m[4], r0 = shape.m[5] / 2;
    for (const [i, char, top, bottom] of shape.art.cells) {
      const col = c0 + i % cols, row = r0 + Math.floor(i / cols);
      if (col < 0 || row < 0 || col >= layer.cols || 2 * row >= layer.rows) continue;
      if (char === '▄') {
        put(col, 2 * row, top);
        put(col, 2 * row + 1, bottom);
        cells.set(cellKey(col, row), { char }); // isPaintBlock: it shows the paint, as ▄
      } else if (char || top || bottom) cells.set(cellKey(col, row), { ...(char && { char }), ...(bottom && { fg: bottom }), ...(top && { bg: top }) });
    }
    this._frameSwaps++; // autosave: not an edit of the document's drawing
    this.editCells = cells;
    layer.loadGrid(image);
    this.hasPaint = layer.hasPaint;
    redraw(this, area);
  },

  // Step into a group: what's picked, drawn and pasted is then what's in it, until stepOutOfGroup. Not an undo step,
  // and the selection goes. False for a key that's no group on the frame showing, or for one someone else in the room is
  // in (lockedBy), and a toast says who.
  stepIntoGroup(key) {
    if (!isGroup(this.shapes.get(key))) return false;
    const locked = lockedAmong(this, [key]);
    if (locked) {
      toast(locked);
      return false;
    }
    useWorkspaceStore().stepInside([...ancestorsOf(this.shapes, key).reverse(), key]);
    return true;
  },

  // Out of the group you're in, a level up. False at the top.
  stepOutOfGroup() {
    const workspace = useWorkspaceStore(), path = workspace.groupPath;
    if (!path.length) return false;
    workspace.stepInside(path.slice(0, -1));
    return true;
  },

  // A group goes with everything in it.
  deleteShapes(keys) {
    const all = new Set(keys);
    for (const key of keys) if (isGroup(this.shapes.get(key))) for (const inside of descendantsOf(this.shapes, key)) all.add(inside);
    this.updateShapes([...all].map((key) => [key, null]));
  },

  // The Pen: a point on the shape it's drawing, or a shape begun with it, in workspace.vectorStyle's colors (one
  // with neither gets the foreground as its fill). out: a smooth point's out handle, its in handle opposite.
  // The shape's key, or null.
  penPoint(x, y, out = null) {
    const point = out ? [x, y, -out.x, -out.y, out.x, out.y, 1] : [x, y, 0, 0, 0, 0, 0];
    const key = this._stroke?.pen, shape = key && this.shapes.get(key);
    if (shape) {
      if (shape.points.length < MOST_POINTS) this.updateShapes([[key, withShape(shape, { points: [...shape.points, point] })]]);
      return key;
    }
    this.beginEdit();
    if (!this._stroke) return null;
    const workspace = useWorkspaceStore(), style = styleColors(workspace);
    if (!style.fill && !style.stroke) style.fill = workspace.editFgColor;
    const added = this.addShape(makeShape({ points: [point], closed: false, m: IDENTITY, ...style }));
    if (!added) return null;
    this._stroke.pen = added;
    workspace.vectorPen = added;
    return added;
  },

  // Backspace while the Pen draws: its last point goes, and with it the last, the shape.
  penBack() {
    const key = this._stroke?.pen, shape = key && this.shapes.get(key);
    if (!shape) return;
    if (shape.points.length > 1) this.updateShapes([[key, withShape(shape, { points: shape.points.slice(0, -1) })]]);
    else this.finishPen();
  },

  // The Pen's shape as it's left: closed, or an open curve, which strokes (its stroke, or the foreground color)
  // and doesn't fill, and selected, as the Shape tool's is. One under two points goes, with no undo step unless
  // some of it went out to a room, and the selection stays.
  finishPen({ closed = false } = {}) {
    const stroke = this._stroke, key = stroke?.pen;
    if (!key) return;
    stroke.pen = null;
    const workspace = useWorkspaceStore(), shape = this.shapes.get(key);
    workspace.vectorPen = null;
    if (!shape || shape.points.length < 2) {
      if (!stroke.sent) return this.cancelEdit();
      if (shape) this.deleteShapes([key]);
    } else if (closed) this.updateShapes([[key, withShape(shape, { closed: true })]]);
    else {
      const fg = workspace.editFgNone ? null : workspace.editFgColor;
      this.updateShapes([[key, withShape(shape, { fill: null, stroke: shape.stroke ?? fg ?? shape.fill })]]);
    }
    this.commitEdit();
    if (shape && shape.points.length >= 2 && this.shapes.has(key)) workspace.vectorSelected = [key];
  },

  // The shapes keys (a group's key: all that's in it), every shape beneath one of them whose bounds overlap it where it
  // shows, the followers of each pressed path or guide named in keys (which would leave it otherwise), the rest of the
  // outermost group of each one in a group, and so on: what a merge presses into the base together, so that nothing shown
  // changes and no group is left half pressed. Never a guide, which draws nothing and stays a shape. layer: only the
  // shapes on the vector layer with that id.
  // A shape under clips overlaps only where it shows, and a clip nothing; a clip named still brings its group.
  // ponytail: passes until nothing's added, each O(n²) over the shapes' bounds; a stacking-ordered sweep or a spatial
  // index if merges of many shapes lag.
  pressedKeys(keys, layer = null) {
    const placed = pressable(this, layer), order = stacked(placed).filter(([, shape]) => !shape.guide);
    const within = keys.flatMap((key) => (isGroup(this.shapes.get(key)) ? descendantsOf(this.shapes, key) : [key]));
    const named = new Set(within.filter((key) => placed.has(key))), pressed = new Set([...named].filter((key) => !placed.get(key).guide));
    const top = new Map(order.map(([key]) => [key, ancestorsOf(this.shapes, key).at(-1)]));
    const boxes = order.map(([, shape]) => overlapBounds(shape, this.pixelAspect));
    for (let size = -1; size !== pressed.size;) {
      size = pressed.size;
      for (const [key, shape] of order) if (shape.follow && (pressed.has(shape.follow.key) || named.has(shape.follow.key))) pressed.add(key);
      const groups = new Set([...pressed].map((key) => top.get(key)).filter(Boolean));
      for (const [key] of order) if (groups.has(top.get(key))) pressed.add(key);
      for (let i = order.length - 1; i >= 0; i--) { // top down: each one added is below, and looked at later
        if (!pressed.has(order[i][0]) || !boxes[i]) continue;
        for (let j = i - 1; j >= 0; j--) if (!pressed.has(order[j][0]) && boxes[j] && meets(boxes[i], boxes[j])) pressed.add(order[j][0]);
      }
    }
    return pressed;
  },

  // The layers with the shapes pressed (a Set, whole groups: pressedKeys') in the base, as they're drawn: { base (a
  // snapshot), shapes (the rest, and every guide, which draws nothing; no record of a pressed group: pressedOut),
  // baseRecords (without the pins they cover, since the shapes' pixels are what shows there, and with their art layers'
  // characters) }. Null, with a toast, when a guide couldn't come out of its group (afterPress).
  pressShapes(pressed) {
    this.syncShapeLayers();
    const lower = pressable(this);
    pressed = new Set([...pressed].filter((key) => lower.has(key)));
    const shapes = afterPress(this.shapes, pressed);
    if (!shapes) return null;
    const { canvas, covered, pins } = this._shapeLayer.pressed(pressed);
    return { base: { canvas, hasPaint: true }, shapes, baseRecords: withPins(withoutPins(this.baseRecords, covered), pins) };
  },

  // VECTOR's Merge down: the shapes keys, with those beneath on their layer that overlap them, pressed into the base
  // layer's pixels, where they stop being shapes, and their layer stays (onto a vector layer they move there, still
  // shapes); with none, the whole vector layer picked merges down (mergeDown, which says why when it can't). Whether it merged.
  mergeShapes(keys = null) {
    const picked = useWorkspaceStore().pickedLayer, first = keys?.length && this.shapes.get(keys[0]);
    const id = this.layerById(picked)?.kind === 'vector' ? picked : first ? first.layer ?? 'vector' : 'vector';
    return this.mergeDown(id, null, keys?.length ? keys : null);
  },

  // Make art layer: the drawing inside the selection (the Select tool's rectangle, or the Magic Wand's cells; the cells
  // layer in use's cells and paint, as copySelection reads them) becomes one art layer on top of the vector layer directly
  // above that cells layer, at the cells' place and trimmed to the ones that show something, and is taken out of the
  // drawing: one step, with the layer picked and selected on VECTOR. With no vector layer there, one is made there, in the
  // same step (in an animation, the edit's step, which carries a frame's shapes: withLayerMade). In a room it's the vector layer there is, and with none
  // it's off, with a toast saying to add one (that's a numbered stack change). A cell nothing was drawn on stays see-through. The key, or null (no step,
  // and a toast says why) with the cells layer or the vector layer above it hidden, in a room with no vector layer above it, with nothing drawn there, at the most shapes a frame holds, at the most layers when it would
  // make one, or a drawing too big or too wide for one layer. The record is checked as a file would be, at the stacking it gets, before anything is taken out.
  makeArtLayer() {
    const workspace = useWorkspaceStore();
    const box = workspace.selection, wand = box?.mask ? wandIn(box.mask, 'output', this.rows) : null; // a mask's cells, or the rectangle
    const picked = wand && unitsOf(wand.mask, wand.width).map(({ x, y }) => ({ col: x, row: y }));
    const rect = box && this.clipRect(box);
    if (!rect) return null;
    // What's hidden never goes into another layer unseen: neither the cells layer's drawing nor the art, onto a hidden
    // vector layer (in a room, its one). Refused before an art layer you're in is stepped out of (editId stays).
    const src = this.editId, above = this.layers[this.layers.findIndex((layer) => layer.id === src) + 1];
    if (this.layerHidden(src) || this.layerHidden(above?.kind === 'vector' && above.id)) {
      toast(t('layers.hiddenToast'));
      return null;
    }
    if (this._sharing && above?.kind !== 'vector') {
      toast(t('vector.artLayerNeedsVectorAbove', { name: layerName(this.layerById(src)) })); // adding one is a numbered stack change
      return null;
    }
    if (this._artInside) this.leaveArt(); // made from the drawing, not the art layer you're in
    this.commitPending(); // a typing run still open is its own step, before this one: the layer's step holds the drawing as it is now
    const drawn = drawnIn(this, rect, wand ? new Set(picked.map(({ col, row }) => cellKey(col, row))) : null);
    if (!drawn.length) {
      toast(t('art.nothingDrawn')); // the wand's button can't tell beforehand: it's on whenever anything's drawn
      return null;
    }
    if (this.shapes.size >= MOST_SHAPES) {
      toast(t('vector.tooMany', { count: MOST_SHAPES }));
      return null;
    }
    const z = Math.max(0, ...[...this.shapes.values()].map((s) => s.z + 1)); // as addShapes stacks it: its digits count
    const art = artFromStranger({ z, ...artOfCells(drawn) });
    if (!art) {
      toast(t('art.tooBig'));
      return null;
    }
    const adds = above?.kind !== 'vector';
    if (adds && this.layers.length >= MOST_LAYERS) {
      toast(t('layers.full', { n: MOST_LAYERS }));
      return null;
    }
    // And as it will land, its layer named and in the group you're in there, before anything is taken out.
    const target = adds ? newLayerId(this.layers, 'vector') : above.id, up = target === workspace.groupLayer ? workspace.groupPath.at(-1) : undefined;
    const landing = makeShape({ ...art, layer: target === 'vector' ? undefined : target });
    if (!keeps(up ? intoGroup(this.shapes, landing, up) : landing)) {
      toast(t('art.tooBig'));
      return null;
    }
    const made = adds && this.hasFrames ? putLayer(this, 'vector', src, this.charsOf(src)) : null;
    const into = !adds ? above.id : made ? made.id : null;
    let key = null;
    if (into === null) key = artOnNewLayer(this, art, rect, picked);
    else {
      const version = this.history.version;
      this.selectionEdit([rect], () => {
        if (wand) {
          this.eraseEditPixels(picked.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }]));
          this.clearEditCells(picked);
        } else {
          this.deleteIn(rect, [this.editId]);
        }
        [key] = this.addShapes([art], null, into);
      });
      if (made) withLayerMade(this, made, src, version);
    }
    workspace.selection = null;
    const layer = key && (this.shapes.get(key)?.layer ?? 'vector');
    if (layer && this.layerById(layer)) workspace.pickLayer(layer);
    else workspace.editorTab = 'vector';
    if (key) {
      workspace.setActiveTool('vselect');
      workspace.vectorSelected = [key];
    }
    return key ?? null;
  },

  // Join: the shapes keys made one, the bottom one (its key, style and place) with every outline of the rest, so
  // that an outline inside another is a hole. One step; the key, or null with under two, an art layer or a group among
  // them (it has no outlines: joined, it would be lost), a clip (release it first), or past a shape's points.
  joinShapes(keys) {
    const order = stacked(this.shapes, this.shapeRank).filter(([key]) => keys.includes(key)); // as they show: a layer's place before z
    if (order.length < 2 || order.some(([, shape]) => isArt(shape) || isGroup(shape) || isClip(shape))) return null;
    const [[bottomKey, bottom], ...rest] = order, shape = joined(bottom, rest.map(([, s]) => s));
    if (!shape || !keeps(shape)) {
      toast(t('vector.joinTooBig', { count: MOST_POINTS }));
      return null;
    }
    this.updateShapes([[bottomKey, shape], ...rest.map(([key]) => [key, null])]);
    return bottomKey;
  },

  // Add or Subtract (op): the shapes keys made one, their union, or the bottom one with the rest cut out of it
  // (shapeBooleans: loadBooleans first). The result is the bottom one, its key, style and place; the rest go. One
  // step; the key, or null with under two shapes, an open outline, an art layer or a group among them (allClosed: it has
  // no outline), a clip, past a shape's points, or nothing left (then they all go).
  combineShapes(keys, op) {
    const order = stacked(this.shapes, this.shapeRank).filter(([key]) => keys.includes(key)); // as they show: a layer's place before z
    if (order.length < 2 || !order.every(([, shape]) => !isGroup(shape) && !isClip(shape) && allClosed(shape))) return null;
    const [[bottomKey, bottom], ...rest] = order, shape = combined(bottom, rest.map(([, s]) => s), op);
    if (shape && !keeps(shape)) {
      toast(t('vector.joinTooBig', { count: MOST_POINTS }));
      return null;
    }
    this.updateShapes([[bottomKey, shape], ...rest.map(([key]) => [key, null])]);
    return shape ? bottomKey : null;
  },

  // Separate: each of the shape's outlines a shape of its own, the first keeping its key (and the path it follows, if
  // any), all where it was in the stacking order. One step; the keys, or null for a shape of one outline, or a clip.
  separateShape(key) {
    const shape = this.shapes.get(key);
    if (!shape?.more || isClip(shape)) return null;
    const parts = separated(shape).map((part, i) => (i ? withShape(part, { follow: undefined, along: undefined }) : part));
    if (this.shapes.size - 1 + parts.length > MOST_SHAPES) {
      toast(t('vector.tooMany', { count: MOST_SHAPES }));
      return null;
    }
    const keys = [key, ...parts.slice(1).map(() => newShapeKey())], own = ownsEdit(this);
    this.ensureLayer();
    if (!this.paintLayer) return null;
    const next = new Map(this.shapes);
    keys.forEach((k, i) => next.set(k, parts[i]));
    this.setShapes(next);
    if (own) this.commitEdit();
    return keys;
  },

  // Group: the records keys (on one vector layer, beside each other: the same `in`) put in a new group at the place of
  // the topmost of them, its transform the identity so nothing moves, named "Group n" (n one past the highest the
  // drawing's groups have, on any frame, so a number below it isn't given again). They keep their order inside it. In an
  // animation the group lives wherever any of them does (groupFrames), and they keep their keys; each frame is stacked
  // by its own order (groupedRanks), z keyed where it must be. One undo step, the
  // selection with it, and the group's selected after; its key, or null, with a toast saying why, for none, records on
  // different layers or levels, one someone else is drawing in, at the most a drawing holds, one past MOST_GROUP_DEPTH,
  // or a record a file wouldn't keep (an art layer with no room to name its group). A clip among them isn't grouped: it
  // stays with its own group. A stray mark (on a record in no group, where it's ignored) is dropped, so grouping makes no
  // clip of it.
  // clip (Make clip): the one on top on the frame showing is marked the group's clip on every frame, in the same step,
  // and the group is named "Clip n"; refused too as its button is (makeClipOff).
  groupShapes(keys, { clip = false } = {}) {
    const shapes = this.shapes, picked = [...new Set(keys)].filter((key) => shapes.has(key));
    const refused = (words) => {
      toast(words);
      return null;
    };
    const why = clip ? makeClipOff(this, picked)
      : !picked.length ? 'vector.groupNothing' : picked.some((key) => isClip(shapes.get(key))) ? 'vector.groupClip' : null;
    if (why) return refused(t(why));
    const first = shapes.get(picked[0]), layer = first.layer, up = first.in;
    if (picked.some((key) => shapes.get(key).layer !== layer || shapes.get(key).in !== up)) return refused(t('vector.groupApart'));
    const locked = lockedAmong(this, picked);
    if (locked) return refused(locked);
    // One more record on every frame the group lives on, and a file with a frame past the most doesn't open.
    const all = framesOf(this), full = this.hasFrames
      ? this.frames.some((_, i) => all(i).size >= MOST_SHAPES && picked.some((key) => all(i).has(key)))
      : shapes.size >= MOST_SHAPES;
    if (full) return refused(t('vector.tooMany', { count: MOST_SHAPES }));
    const deepest = Math.max(...picked.flatMap((key) => [key, ...(isGroup(shapes.get(key)) ? descendantsOf(shapes, key) : [])]).map((key) => ancestorsOf(shapes, key).length));
    if (deepest >= MOST_GROUP_DEPTH) return refused(t('vector.groupTooDeep', { count: MOST_GROUP_DEPTH }));
    const key = newShapeKey(), naming = clip ? 'vector.clipName' : 'vector.groupName';
    const name = t(naming, { n: nextGroupNumber(this, naming) }), marked = clip ? topmost(this, picked)[0] : null;
    const into = (k) => ({ in: key, clip: k === marked || undefined });
    const groupOf = (z) => makeGroup({ z, name, in: up, layer });
    const done = selecting(this, [key]);
    if (this.hasFrames) {
      const ranks = this.frames.map((_, i) => groupedRanks(all(i), picked, key, up));
      const put = () => groupFrames(this, picked, key, (i) => groupOf(ranks[i].get(key)));
      const stack = { keys: [...new Set(ranks.flatMap((each) => [...each.keys()]))], ranks };
      if (!this.changeEverywhere(picked.map((k) => [k, (shape) => withShape(shape, into(k))]), { put, stack })) return null;
    } else {
      const ranks = groupedRanks(shapes, picked, key, up), next = new Map(shapes).set(key, groupOf(ranks.get(key)));
      for (const [k, z] of ranks) {
        if (k === key) continue;
        const shape = shapes.get(k), member = picked.includes(k);
        if (member || shape.z !== z) next.set(k, withShape(shape, { z, ...(member && into(k)) }));
      }
      if (!recordsKept([...next].filter(([k, record]) => shapes.get(k) !== record).map(([, record]) => record))) return null;
      this.ensureLayer();
      if (!this.paintLayer) return null;
      const own = ownsEdit(this);
      if (!this.setShapes(next)) return null;
      if (own) this.commitEdit();
    }
    done();
    return key;
  },

  // Ungroup: each group among keys gone, what was in it a level up, where it was in the stacking order (that level
  // numbered again from the bottom), each transform the group's times its own (an art layer's held to whole cells:
  // carriedUp), so nothing moves, and an art layer shows on the same cells on every frame, but under a group it's still
  // in that's scaled up, whose cells are further apart than the drawing's: there it takes the nearest (intoGroup). In an
  // animation on every frame at once, each frame's members with that frame's group transform in theirs, and keyed for
  // their Transform wherever the group was (changeEverywhere's carry), so every frame looks as it did where carriedKeys
  // can make it, and the key frames do; every frame keeps its drawing order, z keyed where it must be. Nothing done ([])
  // when a record it makes is one a file wouldn't keep, and a toast says so. One undo step, the selection with it; the
  // members' keys, selected after ([]: no group among keys, nothing done). A group inside another one also ungrouped
  // stays a group. A clip among the members is an ordinary shape after.
  ungroupShapes(keys) {
    const shapes = this.shapes, chosen = new Set(keys.filter((key) => isGroup(shapes.get(key))));
    const groups = [...chosen].filter((key) => !ancestorsOf(shapes, key).some((up) => chosen.has(up)));
    const members = groups.flatMap((g) => stacked([...shapes].filter(([, shape]) => shape.in === g)).map(([key]) => key));
    if (!groups.length) return [];
    const done = selecting(this, members);
    const levels = new Set(groups.map((g) => shapes.get(g).in ?? null));
    if (this.hasFrames) {
      this.noteFrame();
      const at = framesOf(this), ranks = this.frames.map((_, i) => ungroupedRanks(at(i), groups, levels));
      const carry = new Map(); // every member on any frame (one may have ended before this one) to its group
      for (const frame of this.frames) for (const [key, { cell }] of frame.changes) if (groups.includes(cell?.in)) carry.set(key, cell.in);
      const changes = [...carry.keys()].map((key) => [key, (shape, i) => {
        if (!groups.includes(shape.in)) return shape;
        return at(i).get(shape.in) ? carriedUp(at(i), shape) : unclipped(shape, { in: shapes.get(shape.in).in });
      }]);
      // Where each art layer anywhere in them shows on each frame, which it's to stay (changeEverywhere's place).
      const within = this.frames.map((_, i) => new Set(groups.flatMap((g) => descendantsOf(at(i), g)).filter((key) => isArt(at(i).get(key)))));
      const place = new Map([...new Set(within.flatMap((keys) => [...keys]))].map((key) => [key, within.map((keys, i) => (keys.has(key) ? worldMatrixOf(at(i), key) : null))]));
      const stack = { keys: [...new Set(ranks.flatMap((each) => [...each.keys()]))].filter((key) => !groups.includes(key)), ranks };
      if (!this.changeEverywhere(changes, { carry: [...carry], drop: groups, stack, place })) return [];
    } else {
      const next = new Map(shapes);
      for (const [key, z] of ungroupedRanks(shapes, groups, levels)) {
        const shape = shapes.get(key);
        if (groups.includes(shape.in)) next.set(key, withShape(carriedUp(shapes, shape), { z }));
        else if (shape.z !== z) next.set(key, withShape(shape, { z }));
      }
      if (!recordsKept([...next.values()])) return []; // as changeEverywhere refuses with frames
      for (const g of groups) next.delete(g);
      this.ensureLayer();
      if (!this.paintLayer) return [];
      const own = ownsEdit(this);
      if (!this.setShapes(next)) return [];
      if (own) this.commitEdit();
    }
    done();
    return members;
  },

  // Release clip: the clips of groups ordinary shapes again (unclipped), on every frame, as one step; the selection stays.
  // Whether any was. Refused as any record's change is (changeEverywhere).
  releaseClip(groups) {
    const keys = new Set(everyRecord(this).filter(([, record]) => record.clip && groups.includes(record.in)).map(([key]) => key));
    return this.changeEverywhere([...keys].map((key) => [key, (shape) => unclipped(shape)]));
  },

  // A group's name (goodLayerName's rule) on every record of it, as one undo step. Whether it changed: an empty name, the
  // one it has, or a key that's no group changes nothing. Refused as any record's change is (changeEverywhere).
  renameGroup(key, name) {
    const group = this.shapes.get(key), named = goodLayerName(name);
    if (!isGroup(group) || !named || named === group.name) return false;
    return this.changeEverywhere([[key, (record) => (isGroup(record) ? withShape(record, { name: named }) : record)]]);
  },

  // Each shape moves in the stacking order to just above the nearest shape it overlaps above it (forward), or
  // just beneath the nearest beneath it (back); one with none there stays. To the top of its own vector layer (toFront)
  // or its bottom (toBack), keeping their own order. Every other pair keeps its order: the shapes are numbered again from
  // the bottom, and those whose number changed are the step. All among the records beside each (the same `in`: a
  // group's members, or the top level), a group overlapping where its shapes show. A clip, and what clips hide, is
  // passed by (a step past it would show nothing). One moving with nothing to show (a clip too) is measured whole, and
  // so are the others it would pass, as stepped in they're all there, but for a clip, whose place changes nothing.
  restackShapes(keys, direction) {
    const shapes = this.shapes, grouped = [...shapes.values()].some((shape) => shape.in || isGroup(shape));
    const layerOf = (key) => shapes.get(key).layer ?? 'vector', inOf = (key) => shapes.get(key).in ?? null;
    const leaves = placeFollowers(shapes, this.pixelAspect); // where they show: a follower on its path
    const boundsOf = (key, box) => (isGroup(shapes.get(key))
      ? descendantsOf(shapes, key).filter((k) => leaves.has(k)).map((k) => leaves.get(k))
      : [leaves.get(key) ?? shapes.get(key)]).map((leaf) => box(leaf, this.pixelAspect)).filter(Boolean).reduce(union, null);
    const moving = new Set(keys), up = direction === 'forward', changes = [];
    for (const level of grouped ? new Set(keys.filter((key) => shapes.has(key)).map(inOf)) : [null]) {
      let order = stacked(grouped ? [...shapes].filter(([key]) => inOf(key) === level) : shapes).map(([key]) => key);
      const sequence = up ? [...order].reverse() : [...order];
      if (direction === 'toFront' || direction === 'toBack') {
        // Each layer's shapes in the places they hold now, the moving ones first or last among them.
        for (const layer of new Set(order.filter((key) => moving.has(key)).map(layerOf))) {
          const mine = order.filter((key) => layerOf(key) === layer), still = mine.filter((key) => !moving.has(key)), going = mine.filter((key) => moving.has(key));
          const next = direction === 'toFront' ? [...still, ...going] : [...going, ...still];
          let i = 0;
          order = order.map((key) => (layerOf(key) === layer ? next[i++] : key));
        }
      } else for (const key of sequence) {
        if (!moving.has(key)) continue;
        const at = order.indexOf(key), shown = boundsOf(key, overlapBounds), bounds = shown ?? boundsOf(key, shapeBounds);
        const whole = (leaf, aspect) => (clipGroupOf(leaf) ? null : shapeBounds(leaf, aspect));
        for (let i = at + (up ? 1 : -1); i >= 0 && i < order.length; i += up ? 1 : -1) {
          const other = order[i], theirs = !moving.has(other) && layerOf(other) === layerOf(key) && boundsOf(other, shown ? overlapBounds : whole);
          // Only past a shape on its own vector layer: the layers' order decides between two on different ones, so a step
          // past one of those would show nothing. An empty group overlaps nothing.
          if (!bounds || !theirs || !meets(bounds, theirs)) continue;
          order.splice(at, 1);
          order.splice(i, 0, key);
          break;
        }
      }
      changes.push(...order.flatMap((key, z) => (shapes.get(key).z === z ? [] : [[key, withShape(shapes.get(key), { z })]])));
    }
    this.updateShapes(changes);
  },

  // Follow path: the shape or art layer followerKey follows pathKey's outline for its whole life, every record of it
  // linked (changeEverywhere), and Along keyed with each Transform key, eased as it is, at the share where that frame's
  // path comes nearest the record's own middle (centerOf), so it shows where it was and glides as it did. Elsewhere (a
  // key frame that doesn't key its Transform, whose own place isn't what shows, or a frame without the path) its Along
  // stays as it was. One step; false, with a toast, for
  // an art layer as the path, a path that follows one itself, or a follower other shapes follow (no chains), and with
  // none for a key that isn't here, the same key twice, or a group (it has no outline, and follows nothing), as Join
  // refuses one. In a group, the path and the follower's middle are taken where they show.
  followPath(followerKey, pathKey) {
    const follower = this.shapes.get(followerKey), path = this.shapes.get(pathKey);
    if (!follower || !path || followerKey === pathKey || isGroup(follower) || isGroup(path)) return false;
    const refusal = isArt(path) ? 'vector.followArt' : path.follow ? 'vector.followFollower' : followedBy(this, followerKey) ? 'vector.followIsPath' : null;
    if (refusal) {
      toast(t(refusal));
      return false;
    }
    // records: the frame's, key to record, which say what group the follower's in.
    const nearest = (shape, records, on) => {
      const up = parentOf(records, followerKey);
      const { x, y } = centerOf(up ? withShape(shape, { m: multiply(worldMatrixOf(records, up), shape.m) }) : shape);
      const { segment, t: at } = nearestOnOutline(on, x, y);
      return Math.min(1, Math.max(0, measure(on).shareOf(segment, at))); // withShape rounds it
    };
    const frames = framesOf(this);
    return this.changeEverywhere([[followerKey, (shape, at) => {
      const records = at === undefined ? this.shapes : setPartsAt(this.frames, followerKey, at).has('transform') && frames(at);
      const on = records && resolveGroups(records).get(pathKey);
      return withShape(shape, { follow: { key: pathKey }, along: on ? nearest(shape, records, on) : shape.along });
    }]], { keyLike: { along: 'transform' } });
  },

  // Stop following: each of keys back on its own Transform on every frame, its link and Along gone, and Along keyed
  // nowhere. One step.
  stopFollowing(keys) {
    return this.changeEverywhere(keys.map((key) => [key, (shape) => withShape(shape, { follow: undefined, along: undefined })]), { unkey: ['along'] });
  },

  // The link's options ({ ride, face, motion }, makeFollow's; one left out stays as it is) on every record of each of
  // keys that follows a path. One step.
  setFollow(keys, options) {
    return this.changeEverywhere(keys.map((key) => [key, (shape) => (shape.follow ? withShape(shape, { follow: { ...shape.follow, ...options, key: shape.follow.key } }) : shape)]));
  },

  // Guide on (a shape that draws nothing, its outline on VECTOR) or off, on every record of each of keys; an art layer
  // is never one, and a clip is left as it is (a guide can't clip). One step.
  setGuide(keys, on) {
    return this.changeEverywhere(keys.map((key) => [key, (shape) => (isArt(shape) || isClip(shape) ? shape : withShape(shape, { guide: !!on }))]));
  },
};

// One past the highest n of a name like it ("Group n", "Clip n") among the drawing's groups, on any frame.
function nextGroupNumber(project, name = 'vector.groupName') {
  let most = 0;
  for (const [, record] of everyRecord(project)) {
    if (!isGroup(record) || !record.name) continue;
    for (const n of record.name.match(/\d+/g) ?? []) if (record.name === t(name, { n: Number(n) })) most = Math.max(most, Number(n));
  }
  return most + 1;
}

// Each frame's records, key to record, as it shows them (resolvedOf: tweened): at(i), worked out once each. Only keys,
// when given.
function framesOf(project, keys = null) {
  const held = new Map();
  return (i) => {
    if (!held.has(i)) held.set(i, new Map([...project.resolvedOf(i)].filter(([key, { cell }]) => cell && isShapeKey(key) && (!keys || keys.includes(key))).map(([key, { cell }]) => [key, cell])));
    return held.get(i);
  };
}

// The group Group makes, on the frames (changeEverywhere's put: [[at, key, record or null]]): it lives wherever any of
// keys does, its own record where it starts (and on a Wipe or a Duplicate, which carry nothing), ended (null) on the
// Blank frame where none of them is left. made(i): its record on frame i.
function groupFrames(project, keys, key, made) {
  const at = framesOf(project, keys), put = [];
  let lived = false;
  project.frames.forEach((frame, i) => {
    const live = at(i).size > 0, carries = i > 0 && frame.kind === 'blank' && lived;
    if (live && !carries) put.push([i, key, made(i)]);
    else if (!live && carries) put.push([i, key, null]);
    lived = live;
  });
  return put;
}

// Group's stacking on a frame's records (key to record): picked, beside each other in up, gathered in their order where
// the topmost of them is, numbered from 0 inside the group (key), which takes that place among the rest. Those keep their
// z's but where one wouldn't be above the one under it, so no two are left level for their keys to decide. Key to z, for
// all of them; with none of picked there, the rest as they are.
function groupedRanks(records, picked, key, up) {
  const level = stacked([...records].filter(([, record]) => (record.in ?? null) === (up ?? null)));
  const inIt = level.filter(([k]) => picked.includes(k)), top = inIt.at(-1)?.[0];
  let z = -Infinity;
  const ranks = new Map(level.flatMap(([k, record]) => {
    if (picked.includes(k) && k !== top) return [];
    if (!top) return [[k, record.z]];
    z = Math.max(record.z, z + 1);
    return [[k === top ? key : k, z]];
  }));
  inIt.forEach(([k], i) => ranks.set(k, i));
  return ranks;
}

// Ungroup's stacking: on a frame's records (key to record), each of levels (the `in`s the groups are in) numbered again
// from the bottom, with what's in a group of groups where the group was, in its order. Key to its new z.
function ungroupedRanks(records, groups, levels) {
  const ranks = new Map();
  for (const level of levels) {
    stacked([...records].filter(([, record]) => (record.in ?? null) === level))
      .flatMap(([key]) => (groups.includes(key) ? stacked([...records].filter(([, record]) => record.in === key)).map(([k]) => k) : [key]))
      .forEach((key, z) => ranks.set(key, z));
  }
  return ranks;
}

// A record with changes and no clip mark: a clip made an ordinary shape (Release clip, Ungroup, a copy without its group).
// One with neither fill nor stroke (an imported SVG's) takes the style a new shape would (workspace.vectorStyle), so it
// can be seen.
function unclipped(shape, changes = {}) {
  const paintless = shape.clip && !shape.fill && !shape.stroke;
  return withShape(shape, { ...changes, clip: undefined, ...(paintless && styleColors(useWorkspaceStore())) });
}

// A member of a group a level up, records being what's there before (a frame's): in the group's own group, no clip, its
// transform the group's times its own. An art layer is on whole cells there and rounded again where it shows, so inside
// a group it takes the cells there that show where it did (intoGroup).
function carriedUp(records, shape) {
  const group = records.get(shape.in), m = multiply(group.m, shape.m), up = parentOf(records, shape.in);
  if (!isArt(shape) || !up) return unclipped(shape, { in: group.in, m: isArt(shape) ? onCells(m) : m });
  return intoGroup(records, withShape(shape, { m: multiply(worldMatrixOf(records, up), m) }), up);
}

// The groups in next (the shapes as they'll be) left with nothing in them by the keys gone from shapes are taken out
// of it, and the groups that leaves with nothing, all the way up.
function emptied(shapes, next, gone) {
  for (const key of gone) {
    for (let up = shapes.get(key).in; up && isGroup(next.get(up)) && ![...next.values()].some((shape) => shape.in === up);) {
      const above = next.get(up).in;
      next.delete(up);
      up = above;
    }
  }
}

// Before a delete of a group or something in one, in an animation: what to call once its step is recorded. The delete
// carries forward, so a later frame where a member comes back through a key of its own gets its groups back, and one
// where only a group's own key is left loses the group (keepGroups). Part of the delete's step: undone, so is that.
function groupsReturning(project) {
  const looked = groupLooks(project), version = project.history.version;
  return () => {
    const entry = project.history.version !== version && project.history.last;
    if (!entry) return;
    project.noteFrame(); // the delete set down, and carried forward
    const records = keepGroups(project, looked);
    if (!records.length) return;
    const { undo, redo } = entry;
    // After the step's own undo or redo, which shows the delete's frame: the frame showing is then none of these.
    entry.undo = () => {
      undo();
      putStates(project, records, 'was');
    };
    entry.redo = () => {
      redo();
      project.noteFrame();
      putStates(project, records, 'state');
    };
  };
}

// The step a change is about to record takes the selection back with its undo, and puts keys back with its redo: call
// what this returns once it's recorded, and keys are selected now. None recorded, they're selected all the same.
function selecting(project, keys) {
  const workspace = useWorkspaceStore(), before = workspace.vectorSelected, version = project.history.version;
  return () => {
    workspace.vectorSelected = keys;
    const entry = project.history.version !== version && project.history.last;
    if (!entry) return;
    const { undo, redo } = entry;
    entry.undo = () => {
      undo();
      workspace.vectorSelected = before;
    };
    entry.redo = () => {
      redo();
      workspace.vectorSelected = keys;
    };
  };
}

// Whether any record of any shape follows key: the frame showing's, and with frames each frame's own.
const followedBy = (project, key) => [...project.shapes.values()].some((shape) => shape.follow?.key === key)
  || (project.hasFrames && project.frames.some((frame) => [...frame.changes.values()].some((state) => state.cell?.follow?.key === key)));

// The cells drawn in a cell rect, by place: [{ col, row, cell }] (artCellOf, of the edit cells and their paint halves as
// copySelection reads them, of the layer in use; a half's paint counts where it's at least half there), only those keep (cell keys) has
// when it's given.
function drawnIn(project, rect, keep = null) {
  const copied = project.copySelection(rect, [project.editId], { shapes: false });
  const block = { w: copied.w, cells: new Array(copied.w * copied.h).fill(null), ...copied.parts[0] }; // none with the base in use: nothing drawn
  const paint = block.paint && ctx2d(block.paint).getImageData(0, 0, block.paint.width, block.paint.height).data, k = project.paintLayer?.scale ?? 1;
  const level = levelCells(project, project.editId); // what the layer shows, not what's over it
  const half = (x, y) => {
    if (!paint) return null;
    const o = (Math.floor(y * k) * block.paint.width + Math.floor(x * k)) * 4;
    return paint[o + 3] >= 128 ? rgb2hex({ r: paint[o], g: paint[o + 1], b: paint[o + 2] }) : null;
  };
  const drawn = [];
  block.cells.forEach((entry, i) => {
    const x = i % block.w, y = Math.floor(i / block.w), col = rect.c0 + x, row = rect.r0 + y;
    if (keep && !keep.has(cellKey(col, row))) return;
    const cell = artCellOf(entry, half(x, 2 * y), half(x, 2 * y + 1), level[cellIndex(col, row, project.cols)]?.char);
    if (cell) drawn.push({ col, row, cell });
  });
  return drawn;
}

// The vector layer Make art layer made in an animation (made, directly above the layer with the id src), part of the edit
// just recorded: its undo takes the layer out after the art, and its redo puts the layer back first, as it was when undone
// (a rename or an eye isn't a step of its own). The edit's own step
// carries every frame's shapes, which a whole-layer step would have to. None recorded (version unchanged): it goes.
function withLayerMade(project, made, src, version) {
  const out = () => {
    project.layers = project.layers.filter((layer) => layer.id !== made.id);
    project.render();
  };
  const entry = project.history.version !== version && project.history.last;
  if (!entry) return out();
  const { undo, redo } = entry;
  entry.undo = () => {
    made = project.layerById(made.id) ?? made;
    undo();
    out();
  };
  entry.redo = () => {
    const at = project.layers.findIndex((layer) => layer.id === src) + 1 || project.layers.length;
    project.layers = [...project.layers.slice(0, at), made, ...project.layers.slice(at)];
    redo();
  };
}

// Make art layer's art taken off the cells layer in use (inside rect, or only the wand's picked cells) onto a new vector
// layer made directly above it, as one whole-layer step that adds the layer (layerOp); the art's key. As withLayerMade's,
// its undo takes only that layer out and its redo puts it back as it was when undone, the other layers as they are then
// (a rename or an eye isn't a step of its own).
function artOnNewLayer(project, art, rect, picked) {
  const src = project.editId, before = { stack: stackState(project), shapes: project.shapes };
  const paint = paintFrom(project.paintLayer, project.paintLayer.snapshot());
  const taken = picked ? new Set(picked.map(({ col, row }) => cellKey(col, row))) : null;
  const editCells = new Map([...project.editCells].filter(([key]) => {
    if (taken) return !taken.has(key);
    const { col, row } = parseKey(key);
    return col < rect.c0 || col > rect.c1 || row < rect.r0 || row > rect.r1;
  }));
  if (picked) paint.erase(picked.flatMap(({ col, row }) => [{ x: col, y: 2 * row }, { x: col, y: 2 * row + 1 }]));
  else paint.clearCells(rect);
  let made = putLayer(project, 'vector', src, project.charsOf(src));
  const { id } = made, key = newShapeKey();
  const after = {
    stack: { data: new Map(before.stack.data).set(src, { editCells, paintLayer: paint, hasPaint: paint.hasPaint }) },
    shapes: new Map(project.shapes).set(key, makeShape({ ...art, layer: id === 'vector' ? undefined : id })),
  };
  const apply = (state, layers) => {
    project.shapes = state.shapes;
    putStack(project, { ...state.stack, layers });
    project.render();
  };
  apply(after, project.layers);
  const undo = () => {
    made = project.layerById(id) ?? made;
    apply(before, project.layers.filter((layer) => layer.id !== id));
  };
  const redo = () => {
    const at = project.layers.findIndex((layer) => layer.id === src) + 1 || project.layers.length;
    apply(after, [...project.layers.slice(0, at), made, ...project.layers.slice(at)]);
  };
  project.pushWholeLayer(undo, redo, bytesHeld(paint, editCells), { everyFrame: true, layerOp: true });
  return key;
}

// Drawn cells ({ col, row, cell }, at least one) as an art layer's place and drawing, trimmed to them: { m, art }. A
// plain loop: a very large drawing can't overflow a spread.
function artOfCells(drawn) {
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  for (const { col, row } of drawn) {
    c0 = Math.min(c0, col);
    r0 = Math.min(r0, row);
    c1 = Math.max(c1, col);
    r1 = Math.max(r1, row);
  }
  const cols = c1 - c0 + 1, cells = drawn.map(({ col, row, cell }) => [(row - r0) * cols + col - c0, ...cell]).sort((a, b) => a[0] - b[0]);
  return { m: [1, 0, 0, 1, c0, 2 * r0], art: { cols, rows: r1 - r0 + 1, cells } };
}

// The shape layers caught up, and what shows drawn again: area, the grid pixels that can have changed ({ x, y, w, h }),
// or null for all of them.
function redraw(project, area = null) {
  const { lower, upper } = project.syncShapeLayers();
  redrawRects(project, { lower: area === null ? { x: 0, y: 0, w: project.cols, h: project.rows } : lower ? union(area, lower) : area, upper });
}

// What shows drawn again where the shape layers changed: lower, the lower group's grid rect, through the pipeline (and
// the upper layers over it), and upper, the upper vector layers', over the group's cells alone (recomposeUpper); either
// past a quarter of the grid is drawn whole (a full composite is as quick then). Not while a render's on its way (the
// grid's changed): that draws it. An open edit remembers the rects, for the cells its end works out again.
function redrawRects(project, { lower, upper }) {
  const output = project.renderer.outputCanvas, { cols, rows } = project;
  if (!output || output.width !== cols || output.height !== rows) return;
  const clip = (rect) => {
    if (!rect) return null;
    const x0 = Math.max(0, rect.x), y0 = Math.max(0, rect.y), x1 = Math.min(cols, rect.x + rect.w), y1 = Math.min(rows, rect.y + rect.h);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  const pixelsOf = ({ x, y, w, h }) => {
    const pixels = [];
    for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) pixels.push({ x: px, y: py });
    return pixels;
  };
  const low = clip(lower), up = clip(upper), quarter = (cols * rows) / 4;
  if (project._stroke) for (const rect of [low, up]) if (rect) project._stroke.shapeRect = union(project._stroke.shapeRect, rect);
  if (low && low.w * low.h > quarter) { // every cell, the upper layers over them too
    if (!project.composite()) project.rebuildCells();
    return;
  }
  if (low) project.refreshCells(pixelsOf(low));
  if (!up) return;
  const touched = touchedPixels(project);
  if (touched && !touched.length) return; // drawn again just as it was
  if ((touched ? 2 * touched.length : up.w * up.h) > quarter) project.recomposeUpper();
  else project.recomposeUpper(touched ?? pixelsOf(up));
}

// The cells the upper vector layers' shapes changed (ShapeLayer.takeTouched), a grid pixel each; null when one was
// drawn whole.
function touchedPixels(project) {
  const pixels = [], { cols } = project;
  for (const layer of project._upperShapes.values()) {
    const touched = layer.takeTouched();
    if (!touched) return null;
    for (const i of touched) pixels.push({ x: i % cols, y: 2 * Math.floor(i / cols) });
  }
  return pixels;
}

// Whether a change opens an edit of its own, committed with it: none's open, or a typing run is, which the
// change ends (beginEdit).
const ownsEdit = (store) => !store._stroke || (store._stroke.typing && !store._typingNow);

function union(a, b) {
  if (!a) return b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
