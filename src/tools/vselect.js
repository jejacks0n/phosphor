// Vector select (the VECTOR tab): it reaches the shapes on the vector layer picked in LAYERS, and those alone
// (reachable), as the Node tool, the right-click and Select all do. Click a shape to select it (Shift adds or takes it away), or drag a box over
// empty canvas to select every shape it touches (Shift: adds them); each change of the selection is an undo
// step (selectShapes). Then drag inside the box to move (Shift: straight across, up and down, or at 45°), a handle to scale (Shift keeps the proportions, Alt scales from the middle)
// or the knob above it to rotate (Shift: one shape to angles in steps of 15°, several by them). A second click on a shape edits its points with the
// Node tool (vnode.js); on an art layer it steps into it instead (enterArt), to the ANSI tab. A click again in the same
// place after a moment (DOUBLE_MS) selects the shape under the one selected there (after the bottom, the top), which a
// drag after it then moves; a click on a shape that isn't selected, inside the box too, selects the top one there. One shape selected, its gradient's ends and stops show and drag as the Node tool's do
// (gradientHandles.js; a click on a stop selects it), and so do the Start and End handles on the outline of a shape with those rows in the Keys panel (trimHandles), ahead of the box's handles where they're near (handlePick: a
// click again takes the next one there). Each drag is one edit, worked out each move from the shapes as they were at the press,
// so nothing drifts. An art layer moves by whole cells (a column across, a line down, whatever Snap to says) and has no size or turn handles, alone or with other shapes. Keys: arrows nudge a grid pixel (Shift: 10, Alt: a tenth; an art layer's a cell, Alt's too), Delete or Backspace deletes (the selected stop,
// or else the shapes), Esc lets the stop go or deselects.
// A follower (on its path: placedShapes) is shown, boxed and turned or scaled where it shows; the record keeps its own
// transform under the placement (reshape). Dragged alone it slides along its path instead (slideTo), and the arrows
// step its Along by 1% (Shift: 10%, Alt: 0.1%); moving with its path's Start or End, neither moves it. While Follow a path… picks
// (workspace.pickingPath), a click on a shape that can be a path (pathAt) links the picker to it, and Esc or a click on
// empty canvas ends the pick; either way nothing else happens.
// Groups: what's picked is the record at the level you're in (workspace.groupPath) that holds the shape pressed, by a
// click, a Shift-click, a box or a click again. A double-click on a group steps into it; Esc with nothing selected
// steps out a level; a click outside the box of the group you're in, on nothing in it, steps out to the top and takes
// what's there (a box dragged from there still selects inside). A group's box is its own, turned with it; dragging,
// scaling and turning it change its transform alone, and one with an art layer in it only moves. A shape in a group is
// shown where it shows, and what a drag does is written back through its group (movedBy).
// Clips: from outside a group, its parts are hit, and boxed, only where they show, and its clip not at all, unless
// nothing of it shows (hiddenGroups): then its clip is, on its outline; stepped in, all of it is hit, the clip on its
// outline (shapeHits.js).
import { t } from '@/i18n/index.js';
import { isArt } from '@/document/artLayers.js';
import { allClosed, apply, curveBounds, invert, localBounds, multiply, nearestOnOutline, rotation, scaling, translation, transformed, withShape } from '@/document/shapes.js';
import { listedParts } from '@/document/keys.js';
import { lifeAt } from '@/document/tweens.js';
import { measure } from '@/document/pathLength.js';
import { snappedEnd } from '@/tools/shapes.js';
import { snapAlong, snapMode, snapPoint } from '@/lib/vectorSnap.js';
import { hiddenGroups, shapeAt, shapesAt, shapesTouching } from '@/lib/shapeHits.js';
import { clipGroupOf, unionBox } from '@/document/clips.js';
import { gradientDrag, stopKeys } from '@/tools/gradientHandles.js';
import { centerOf, pathOf, placedShapes } from '@/document/followers.js';
import { descendantsOf, groupBounds, hasArtWithin, isGroup, movedBy, outermostBelow, worldMatrixOf } from '@/document/groups.js';
import { DOUBLE_MS, DOUBLE_PX, handlePicker } from '@/tools/handlePick.js';

const REACH = 22;          // CSS px from a trim handle that a press takes it (a 44px hit area)
const KNOB = 24;           // CSS px above the box's top edge
const SNAP = Math.PI / 12; // 15°

// The handles' radius in CSS px: bigger under a finger.
export const handleRadius = () => (matchMedia('(pointer: coarse)').matches ? 14 : 6);

const cornersOf = ({ x0, y0, x1, y1 }, m) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => apply(m, x, y));

// The selection's box in grid pixels: one shape's own (turned with it), or several's together, square to the
// grid, a group with a clip in it as what shows of it. A group's is its contents' in its own space (groupBounds), turned
// with it. corners run top-left, top-right, bottom-right, bottom-left. cells: an art layer is in it, so it only moves.
// shapes: what shows (placed); records: the document's, which say what's a group and what's in it; aspect: pixelAspect.
export function selectionBox(shapes, keys, records = shapes, aspect = 1) {
  const chosen = keys.filter((key) => shapes.has(key) || isGroup(records.get(key)));
  if (!chosen.length) return null;
  const cells = chosen.some((key) => (isGroup(records.get(key)) ? hasArtWithin(records, key) : isArt(shapes.get(key))));
  if (chosen.length === 1) {
    const [key] = chosen, group = isGroup(records.get(key));
    const bounds = group ? groupBounds(records, key, aspect) : localBounds(shapes.get(key));
    if (!bounds) return null;
    const { x0, y0, x1, y1 } = bounds, m = group ? worldMatrixOf(records, key) : shapes.get(key).m;
    const corners = cornersOf(bounds, m);
    return { corners, center: apply(m, (x0 + x1) / 2, (y0 + y1) / 2), local: { m, x0, y0, x1, y1 }, cells };
  }
  const all = unionBox(chosen.flatMap((key) => {
    const group = isGroup(records.get(key));
    const leaves = (group ? descendantsOf(records, key) : [key]).map((k) => shapes.get(k)).filter(Boolean);
    // Round the curves, not their handles, as one shape's box is.
    if (!group || !leaves.some(clipGroupOf)) return leaves.map((leaf) => curveBounds(leaf));
    return cornersOf(groupBounds(records, key, aspect), worldMatrixOf(records, key)).map(({ x, y }) => ({ x0: x, y0: y, x1: x, y1: y }));
  }));
  if (!all) return null;
  const { x0, y0, x1, y1 } = all;
  return { corners: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, local: null, cells };
}

// The one selected shape's Start and End handles, for the parts it has a row for in the Keys panel (so only with Animate
// on): { key, shape (where it shows: placedShapes), handles: [{ part, share, at }] } with at in grid pixels on the
// outline; or null.
export function trimHandles(project, workspace) {
  const chosen = workspace.vectorSelected.filter((key) => project.shapes.has(key));
  if (!project.animate || !project.hasFrames || workspace.activeTool !== 'vselect' || chosen.length !== 1) return null;
  const [key] = chosen, shape = placedShapes(project).get(key), life = lifeAt(project.frames, key, project.frame)[0];
  if (!shape || isArt(shape) || life === undefined) return null; // no shape: a group, which has none
  const listed = listedParts(project.frames, key, life), along = measure(shape);
  const handles = ['start', 'end'].filter((part) => listed.includes(part)).map((part) => {
    const share = shape[part] ?? (part === 'end' ? 1 : 0);
    return { part, share, at: along.at(share) };
  });
  return handles.length ? { key, shape, handles } : null;
}

// The shapes the VECTOR tools reach: those of shapes (records, or as they show) on the vector layer picked. All of them
// while a cells layer is, which VECTOR never is.
export function reachable(project, workspace, shapes = placedShapes(project)) {
  const picked = workspace.pickedLayer;
  if (project.layerById(picked)?.kind === 'cells') return shapes;
  return new Map([...shapes].filter(([, shape]) => (shape.layer ?? 'vector') === picked));
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// The 8 handles (corners, then the edges' middles: top, right, bottom, left) and the knob, in grid pixels.
// unit: CSS px per grid pixel, so the knob sits KNOB CSS px out from the top edge, along the box's own up.
// A box with an art layer in it has none: no handles and no knob (knob null).
export function boxHandles(box, unit) {
  const [tl, tr, br, bl] = box.corners, top = mid(tl, tr);
  if (box.cells) return { handles: [], top, knob: null };
  const handles = [tl, tr, br, bl, top, mid(tr, br), mid(br, bl), mid(bl, tl)];
  let ux = (top.x - box.center.x) * unit.x, uy = (top.y - box.center.y) * unit.y;
  const length = Math.hypot(ux, uy);
  if (length < 1e-6) [ux, uy] = [0, -1];
  else [ux, uy] = [ux / length, uy / length];
  return { handles, top, knob: { x: top.x + (ux * KNOB) / unit.x, y: top.y + (uy * KNOB) / unit.y } };
}

const near = (a, b, unit, radius) => Math.hypot((a.x - b.x) * unit.x, (a.y - b.y) * unit.y) <= radius;

function inside(corners, { x, y }) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (Math.abs(cross) < 1e-9) continue;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

// The records as they were at the press, each changed by change(shown, onPath) → its new transform (or null: as it
// was), where it shows (onPath: a follower on its path). A follower's record gets the transform that its placement
// (shown.m over its own m: the move onto the path, and Face the path's turn) carries to that; one in a group, the
// transform its groups carry to it.
function reshape(project, drag, change) {
  const changes = [];
  for (const [key, shape, shown, onPath] of drag.start) {
    const m = change(shown, onPath);
    if (!m) continue;
    const own = onPath ? multiply(shape.m, multiply(invert(shown.m), m))
      : shape.in ? movedBy(project.shapes, key, multiply(m, invert(shown.m)), shape) : m;
    changes.push([key, withShape(shape, { m: own })]); // one the document wouldn't keep, it doesn't take
  }
  project.updateShapes(changes);
}

// A share of a path held to it: 0 through 1 (on a closed path, around past either end), to 1/10000.
function heldShare(path, share) {
  const held = !allClosed(path) ? Math.min(1, Math.max(0, share)) : share < 0 || share > 1 ? share - Math.floor(share) : share;
  return Math.round(held * 1e4) / 1e4;
}

// The one follower dragged: its Along set to the share of its path nearest where its middle is dragged, keyed on the
// frame showing. Moving with the path's Start or End, it stays.
function slideTo(project, drag, to) {
  const [[key, shape, shown]] = drag.start, path = placedShapes(project).get(shape.follow.key);
  if (shape.follow.ride || !path) return;
  const c = centerOf(shown), near = nearestOnOutline(path, c.x + to.x - drag.from.x, c.y + to.y - drag.from.y);
  if (near.segment < 0) return;
  project.updateShapes([[key, withShape(shape, { along: heldShare(path, measure(path).shareOf(near.segment, near.t)) })]]);
}

// Follow a path…'s pick: the key of the topmost shape under pos that the picker could follow (one with an outline, not
// an art layer, not a follower, not the picker), seen through any that can't (a dot on a line's tip picks the line), or
// null. placed: the shapes where they show (placedShapes), a guide hit on its outline. aspect: the drawing's pixelAspect.
// path: the groups stepped into (hitsShape's inside).
export function pathAt(placed, picker, pos, tol, aspect = 1, path = []) {
  for (const key of shapesAt(placed, pos.x, pos.y, tol, true, null, aspect, path)) {
    const shape = placed.get(key);
    if (key !== picker && !isArt(shape) && !shape.follow) return key;
  }
  return null;
}

// The scale handle i: which way it pulls ([-1, 0, 1] in x and y: left, none, right) and the handle opposite.
const PULLS = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]];

function scaleTo(project, drag, pos, shift, fromMiddle) {
  const { box, handle } = drag, [px, py] = PULLS[handle];
  // In the box's own frame: one shape's local pixels, or the grid's.
  const frame = box.local?.m ?? [1, 0, 0, 1, 0, 0], back = invert(frame);
  const { x0, y0, x1, y1 } = box.local ?? { x0: box.corners[0].x, y0: box.corners[0].y, x1: box.corners[2].x, y1: box.corners[2].y };
  const p = apply(back, pos.x, pos.y);
  const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const anchor = fromMiddle ? middle : { x: px > 0 ? x0 : px < 0 ? x1 : middle.x, y: py > 0 ? y0 : py < 0 ? y1 : middle.y };
  const from = { x: px > 0 ? x1 : x0, y: py > 0 ? y1 : y0 };
  let sx = px && from.x !== anchor.x ? (p.x - anchor.x) / (from.x - anchor.x) : 1;
  let sy = py && from.y !== anchor.y ? (p.y - anchor.y) / (from.y - anchor.y) : 1;
  if (shift) {
    const s = !px ? sy : !py ? sx : Math.abs(sx) > Math.abs(sy) ? sx : sy;
    sx = sy = s;
  }
  const s = scaling(sx, sy, anchor.x, anchor.y);
  const w = multiply(frame, multiply(s, back)); // the scale in the box's frame, as grid pixels
  reshape(project, drag, (shape) => multiply(w, shape.m));
}

// The turn is measured on screen, where a grid pixel is pixelAspect as tall as it's wide.
function rotateTo(project, drag, pos, shift) {
  const { center } = drag.box, a = project.pixelAspect;
  let angle = Math.atan2((pos.y - center.y) * a, pos.x - center.x) - Math.atan2((drag.from.y - center.y) * a, drag.from.x - center.x);
  if (shift) {
    // One shape: its own angle in steps (so a turned one squares up again); several, square to the grid: the turn.
    const m = drag.box.local?.m, from = m ? Math.atan2(m[1] * a, m[0]) : 0;
    angle = Math.round((from + angle) / SNAP) * SNAP - from;
  }
  const w = rotation(angle, center.x, center.y, a);
  reshape(project, drag, (shape) => multiply(w, shape.m));
}

// A trim handle dragged: its part set to the share of the outline nearest the pointer (on the shape where it shows),
// held to 0 through 1.
function trimTo(project, workspace, drag, pos) {
  const [key, shape] = drag.start[0], near = nearestOnOutline(drag.placed, pos.x, pos.y);
  if (near.segment < 0) return;
  const share = Math.min(1, Math.max(0, Math.round(measure(drag.placed).shareOf(near.segment, near.t) * 1e4) / 1e4));
  workspace.vectorTrim = { part: drag.part, share };
  project.updateShapes([[key, withShape(shape, { [drag.part]: share })]]);
}

let drag = null, lastPress = null, lastClick = null; // lastClick: where the last click on shapes let go unmoved
const pick = handlePicker();

// A drag of the box's (or a marquee) let go: a second click on a shape, not moved, edits its points (on an art layer
// or a group, steps into it); any other click on shapes selects the next one down from a click again (click.next), or the top one
// there if it isn't selected.
function endDrag(project, workspace) {
  if (!drag) return;
  const { click, moved, kind, keys, shift, from, out } = drag;
  drag = null;
  if (kind === 'marquee') {
    const box = workspace.vectorMarquee;
    workspace.vectorMarquee = null;
    if (!box && out) { // a click outside the group you're in: out to the top
      workspace.vectorInside = []; // not stepInside: the selection changes as a step
      project.selectShapes(out.hit ? [out.hit] : []);
      return;
    }
    const placed = placedShapes(project), path = workspace.groupPath;
    const touched = box ? atLevel(project.shapes, shapesTouching(reachable(project, workspace, placed), box, project.shapeRank, project.pixelAspect, path, openTo(project, placed, path)), path) : [];
    if (box || !shift) project.selectShapes(shift ? [...keys, ...touched.filter((key) => !keys.includes(key))] : touched);
    return;
  }
  workspace.vectorTrim = null;
  project.commitEdit();
  if (moved || !click) return;
  const { again, enter, into, next, top } = click;
  if (again) {
    workspace.vectorSelected = [again];
    workspace.setActiveTool('vnode');
    workspace.vectorPoints = again;
    workspace.vectorPoint = null;
  } else if (enter) {
    if (project.enterArt(enter)) workspace.editorTab = 'output';
  } else if (into) {
    project.stepIntoGroup(into);
  } else {
    lastClick = from;
    const picked = next ?? (top && !workspace.vectorSelected.includes(top) ? top : null);
    if (picked) {
      project.selectShapes([picked]);
      lastPress.key = picked; // a quick click after it is a double-click on this one
    }
  }
}

const selected = (workspace, project) => workspace.vectorSelected.filter((key) => project.shapes.has(key));

// The records at the level you're in (path: the groups stepped into) that hold the shapes leaves, each once; one
// outside the group you're in is left out.
const atLevel = (records, leaves, path) => [...new Set(leaves.map((key) => outermostBelow(records, key, path)).filter(Boolean))];

// The groups whose clips a press hits, stepped into path: those, and those nothing of shows (hitsShape's open).
const openTo = (project, placed, path) => [...path, ...hiddenGroups(placed, project.shapes, project.pixelAspect, path)];

// A right-click's pick (EditorViewport, before its menu): the record under pos at your level is selected, as a step,
// unless a selected one is there, covered or not, which keeps the selection. By a click's rules, one outside the box of
// the group you're in, on nothing in it, steps out to the top and takes what's there. On nothing, the selection stays.
export function rightPick({ project, workspace, unit }, pos) {
  const placed = placedShapes(project), records = project.shapes, path = workspace.groupPath;
  const under = (stepped) => [...shapesAt(reachable(project, workspace, placed), pos.x, pos.y, handleRadius() / unit.x, true, project.shapeRank, project.pixelAspect, stepped, openTo(project, placed, stepped))];
  const level = atLevel(records, under(path), path);
  if (level.some((key) => workspace.vectorSelected.includes(key))) return;
  let hit = level[0];
  if (!hit && path.length) {
    const frame = selectionBox(placed, [path.at(-1)], records, project.pixelAspect), top = atLevel(records, under([]), [])[0]; // at the top, as from outside
    if (top && frame && !inside(frame.corners, pos)) {
      workspace.vectorInside = []; // not stepInside: the selection changes as a step
      hit = top;
    }
  }
  if (!hit) return;
  workspace.vectorPoints = workspace.vectorPoint = workspace.vectorStop = null; // the Node tool's, on another shape
  project.selectShapes([hit]);
}

// A record as it shows: placed, or for a group, with its transform into grid pixels.
const shownAs = (project, placed, key) => placed.get(key) ?? { ...project.shapes.get(key), m: worldMatrixOf(project.shapes, key) };

// A drag of the records keys begun: each [key, record, as it shows, on its path]; of one follower on its path alone, a
// slide along it.
const grab = (project, placed, keys, box, pos, shift) => (kind, extra = {}) => {
  const start = (extra.keys ?? keys).map((key) => [key, project.shapes.get(key), shownAs(project, placed, key), !!pathOf(placed, key)]);
  if (kind === 'move' && start.length === 1 && start[0][3]) kind = 'slide';
  drag = { kind, from: pos, box, start, shift, ...extra };
  project.beginEdit();
  return true;
};

// The box's knob and 8 handles as a press's candidates (handlePick), each with how far it is from pos in CSS px: at
// starts the drag (grab's). None for a box with an art layer in it.
function boxGrips(box, unit, pos, at, workspace) {
  if (box.cells) return [];
  const { handles, knob } = boxHandles(box, unit), letStop = () => { workspace.vectorStop = null; };
  const d = (p) => Math.hypot((p.x - pos.x) * unit.x, (p.y - pos.y) * unit.y);
  return [{ id: 'knob', d: d(knob), take: () => at('rotate'), picked: letStop }, ...handles.map((h, handle) => ({ id: `h${handle}`, d: d(h), take: () => at('scale', { handle, grip: h }), picked: letStop }))];
}

export default {
  id: 'vselect',
  get title() { return t('tools.vselect.title'); },
  keys: ['V'],
  icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path d="M160 96C160 83.1 167.8 71.4 179.8 66.4C191.8 61.4 205.5 64.2 214.7 73.4L534.7 393.4C543.9 402.6 546.6 416.3 541.6 428.3C536.6 440.3 524.9 448 512 448L374.6 448L436.3 571.5C444.2 587.3 437.8 606.5 422 614.4C406.2 622.3 387 615.9 379.1 600.1L316.3 474.5L214.6 566.6C205.2 575.1 191.7 577.3 180.1 572.2C168.5 567.1 160 555.6 160 542.9L160 96z"/></svg>`,
  views: ['vector'],
  kind: 'paint',
  section: 'vector',

  begin(ctx, pos, event) {
    const { project, workspace, unit } = ctx, shift = !!event?.shiftKey, radius = handleRadius(), tol = radius / unit.x;
    const records = project.shapes, path = workspace.groupPath, boxOf = (chosen) => selectionBox(placed, chosen, records, project.pixelAspect);
    const placed = placedShapes(project), keys = selected(workspace, project), box = boxOf(keys); // where they show
    const at = grab(project, placed, keys, box, pos, shift), clicked = lastClick;
    lastClick = null;
    if (workspace.pickingPath) { // Follow a path…: a click picks the path, or on empty canvas, ends the pick
      const picked = pathAt(placed, workspace.pickingPath, pos, tol, project.pixelAspect, path);
      if (picked) project.followPath(workspace.pickingPath, picked);
      if (picked || !shapeAt(placed, pos.x, pos.y, tol, true, project.shapeRank, project.pixelAspect, path)) workspace.pickingPath = null;
      return false;
    }
    if (box && !shift) {
      // The box's handles and the knob, and (one shape) its gradient's, which come first; or a click again's.
      const d = (p) => Math.hypot((p.x - pos.x) * unit.x, (p.y - pos.y) * unit.y);
      const trim = trimHandles(project, workspace);
      const trims = (trim?.handles ?? []).map(({ part, at: place }) => ({ id: part, d: d(place), take: () => at('trim', { part, placed: trim.shape }) }));
      const own = boxGrips(box, unit, pos, at, workspace);
      if (pick.press([...trims.filter((c) => c.d <= REACH), ...own.filter((c) => c.d <= radius), ...gradientDrag.candidates(ctx, pos, radius)], pos, unit)) return true;
    } else pick.reset();
    const under = (stepped) => [...shapesAt(reachable(project, workspace, placed), pos.x, pos.y, tol, true, project.shapeRank, project.pixelAspect, stepped, openTo(project, placed, stepped))];
    const hits = atLevel(records, under(path), path), hit = hits[0] ?? null;
    // A click again where the last one let go, with the one shape selected among those there: the press is that
    // shape's (a drag moves it), and let go unmoved it selects the next one down (see endDrag).
    const step = !shift && clicked && keys.length === 1 && hits.includes(keys[0]) && near(pos, clicked, unit, DOUBLE_PX), own = step ? keys[0] : hit;
    // A second click edits points; an art layer and a group have none, so it steps into them (see endDrag).
    const now = performance.now(), second = own && lastPress?.key === own && now - lastPress.time < DOUBLE_MS && near(pos, lastPress.pos, unit, DOUBLE_PX);
    const art = isArt(records.get(own)), group = isGroup(records.get(own));
    const again = second && !art && !group, enter = second && art, into = second && group;
    lastPress = { key: own, time: now, pos };
    const click = { again: again && own, enter: enter && own, into: into && own, next: step && !second ? hits[(hits.indexOf(own) + 1) % hits.length] : null, top: hit };
    // Nothing of the group you're in here, and outside its box: let go unmoved, out to the top and what's there.
    const frame = path.length && !hits.length && !shift && boxOf([path.at(-1)]);
    const out = frame && !inside(frame.corners, pos) ? { hit: atLevel(records, under([]), [])[0] ?? null } : null;
    const level = keys.filter((key) => outermostBelow(records, key, path) === key);
    const marquee = () => {
      drag = { kind: 'marquee', from: pos, keys: level, shift, out };
      return true;
    };
    if (shift) {
      if (!hit) return marquee();
      project.selectShapes(keys.includes(hit) ? keys.filter((key) => key !== hit) : [...level, hit]);
      return false;
    }
    // A second click on a shape (pressed and let go without moving) edits its points, or steps into an art layer: see end.
    if (step || (box && inside(box.corners, pos))) return at('move', { click });
    if (hit) {
      project.selectShapes([hit]);
      return at('move', { keys: [hit], box: boxOf([hit]), click });
    }
    return marquee(); // let go where it was pressed: a click on empty canvas, which deselects
  },

  // A press on the selection's handles alone, for a tool that shows the box but has its own drag (the Shape tool): the
  // knob, a size handle, or the one selected shape's gradient ends and stops, as begin takes them; whether one was taken,
  // which this tool's move, end and cancel then carry on. Anywhere else, the box's inside too, is the other tool's.
  pressHandles(ctx, pos) {
    const { project, workspace, unit } = ctx, radius = handleRadius();
    const placed = placedShapes(project), keys = selected(workspace, project), box = selectionBox(placed, keys, project.shapes, project.pixelAspect);
    const grips = box ? boxGrips(box, unit, pos, grab(project, placed, keys, box, pos, false), workspace).filter((c) => c.d <= radius) : [];
    return pick.press([...grips, ...gradientDrag.candidates(ctx, pos, radius)], pos, unit);
  },

  move(ctx, from, to) {
    const { project, workspace } = ctx;
    pick.move(to, ctx.unit);
    if (gradientDrag.active) return gradientDrag.move(ctx, from, to);
    if (!drag) return;
    const shift = workspace.isShiftPressed;
    drag.moved ||= to.x !== drag.from.x || to.y !== drag.from.y;
    if (drag.kind === 'marquee') {
      const { from: f } = drag;
      if (drag.moved) workspace.vectorMarquee = { x0: Math.min(f.x, to.x), y0: Math.min(f.y, to.y), x1: Math.max(f.x, to.x), y1: Math.max(f.y, to.y) };
      return;
    }
    if (drag.kind === 'trim') return trimTo(project, workspace, drag, to);
    if (drag.kind === 'slide') return slideTo(project, drag, to);
    const snap = snapMode(workspace);
    if (drag.kind === 'move') {
      const end = shift ? snappedEnd(drag.from, to, project.pixelAspect) : to;
      if (drag.box.cells) {
        // An art layer is on whole cells: the pointer's way, in whole cells, whatever Snap to says.
        const by = snapPoint({ x: end.x - drag.from.x, y: end.y - drag.from.y }, 'cells');
        return reshape(project, drag, (shape, placed) => !placed && transformed(shape, translation(by.x, by.y)).m);
      }
      // Snap to: the box's corner nearest the grab on the grid (along Shift's line), the shapes with it.
      const corner = drag.box.corners.reduce((a, b) => (Math.hypot(b.x - drag.from.x, b.y - drag.from.y) < Math.hypot(a.x - drag.from.x, a.y - drag.from.y) ? b : a));
      const moved = { x: corner.x + end.x - drag.from.x, y: corner.y + end.y - drag.from.y };
      const at = shift ? snapAlong(corner, moved, snap) : snapPoint(moved, snap);
      reshape(project, drag, (shape, placed) => !placed && transformed(shape, translation(at.x - corner.x, at.y - corner.y)).m); // a follower stays on its path
    }
    else if (drag.kind === 'scale') {
      // Snap to: the handle dragged on the grid, where it was grabbed moved with the pointer.
      const grip = snapPoint({ x: drag.grip.x + to.x - drag.from.x, y: drag.grip.y + to.y - drag.from.y }, snap);
      scaleTo(project, drag, snap === 'none' ? to : grip, shift, workspace.isAltPressed);
    }
    else rotateTo(project, drag, to, shift);
  },

  end(ctx) {
    const { project, workspace } = ctx;
    if (gradientDrag.active) {
      if (gradientDrag.end(ctx)) return pick.reset(); // a stop's color opened
    } else endDrag(project, workspace);
    pick.end();
  },

  cancel(ctx) {
    drag = null; // the viewport took the edit back
    lastClick = null;
    ctx.workspace.vectorMarquee = null;
    ctx.workspace.vectorTrim = null;
    gradientDrag.cancel(ctx);
    pick.reset();
  },

  keydown({ project, workspace }, event) {
    const keys = selected(workspace, project), [dx, dy] = ARROWS[event.key] ?? [];
    if (workspace.pickingPath && event.key === 'Escape') {
      workspace.pickingPath = null;
      return true;
    }
    if (stopKeys(project, workspace, event)) return true;
    if (event.key === 'Escape') {
      if (!keys.length) return project.stepOutOfGroup();
      project.selectShapes([]);
      return true;
    }
    if (!keys.length || event.metaKey || event.ctrlKey || (event.altKey && dx === undefined)) return false;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const before = project.shapes;
      project.deleteShapes(keys);
      if (project.shapes !== before) workspace.vectorSelected = []; // or refused (a layer someone's drawing in): still selected
      return true;
    }
    if (dx === undefined) return false;
    const records = project.shapes, placed = placedShapes(project);
    const art = (key) => (isGroup(records.get(key)) ? hasArtWithin(records, key) : isArt(records.get(key)));
    const cells = keys.some(art), tall = cells ? 2 : 1; // a cell is two grid pixels tall
    // Alt: a tenth (m keeps 1/10000, so ten make one exactly, a hair short in a scaled group); with an art layer along, a cell.
    const step = event.altKey ? (cells ? 1 : 0.1) : event.shiftKey ? 10 : 1;
    project.updateShapes(keys.map((key) => {
      const shape = records.get(key), path = pathOf(placed, key);
      if (!path) return [key, withShape(shape, { m: movedBy(records, key, translation(dx * step, dy * step * tall)) })];
      // On its path: along it, right and down forward.
      return [key, shape.follow.ride ? shape : withShape(shape, { along: heldShare(path, (shape.along ?? 0) + (dx + dy) * step / 100) })];
    }));
    return true;
  },
};

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
