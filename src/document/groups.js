/**
 * A group's record: a transform and a stacking order that the records inside it share (the records with its key in
 * their `in`; nothing in a group's record lists them).
 *
 * Group = { z, m, group: true, name?, in?, layer? }, frozen:
 *   m      [a, b, c, d, e, f]: as a shape's, carrying what's in the group into the group's own space
 *   z      stacking order among its siblings, as a shape's
 *   group  exactly true
 *   name   what the person called it, as a layer's name is (goodLayerName); absent when empty
 *   in     the key of the group it's in; absent at the top level
 *   layer  the vector layer it's on, as a shape's
 * Optional fields are written only when present. Nothing here touches a canvas at load (groupBounds does, through
 * clips.js, asked of an art layer under a clip), and shapes.js imports this (and this uses shapes.js, followers.js,
 * clips.js and layerInfo.js, which import it, only inside functions).
 *
 * resolveGroups turns a frame's records into its leaves in grid pixels, so what draws and hits them (followers.js'
 * placeFollowers resolves first) needs no group logic; the rest find a record's place in the tree, and write a change
 * to where something shows back into the group it's in.
 */

import { MOST_M, MOST_SHIFT, MOST_Z, goodShapeLayer, isArt, isGoodShapeKey, onCells, rounded } from './artLayers.js';
import { clipGroupOf, clippingKeys, clipsOf, cutBox, shownBounds, unionBox } from './clips.js';
import { placeFollowers } from './followers.js';
import { goodLayerName } from './layerInfo.js';
import { apply, curveBounds, invert, multiply, stacked, withShape } from './shapes.js';

export const MOST_GROUP_DEPTH = 32;
export const isGroup = (record) => !!record && record.group === true;

export function makeGroup({ z = 0, m = [1, 0, 0, 1, 0, 0], name, in: inKey, layer }) {
  const group = { z, m: Object.freeze(m.map((v) => rounded(v))), group: true };
  const named = goodLayerName(name);
  if (named) group.name = named;
  if (inKey) group.in = inKey;
  if (layer && layer !== 'vector') group.layer = layer;
  return Object.freeze(group);
}

const finite = (v, most) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most;

// A record from a file, a project or another browser: exactly what makeGroup makes, or null.
export function groupFromStranger(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.group !== true) return null;
  if (!['z', 'm'].every((k) => k in value) || !Object.keys(value).every((k) => ['z', 'm', 'group', 'name', 'in', 'layer'].includes(k))) return null;
  const { z, m } = value;
  if (!Number.isInteger(z) || Math.abs(z) > MOST_Z) return null;
  if (!Array.isArray(m) || m.length !== 6 || !m.every((v, i) => finite(v, i < 4 ? MOST_M : MOST_SHIFT)) || Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-6) return null;
  if ('name' in value && (typeof value.name !== 'string' || goodLayerName(value.name) !== value.name)) return null;
  if (('in' in value && !isGoodShapeKey(value.in)) || ('layer' in value && !goodShapeLayer(value.layer))) return null;
  return makeGroup(value);
}

// A record's place in the tree, by walking up its `in` links: its ancestors, innermost first ([] at the top level), or
// null when it isn't drawn or hit. A link that names no group on the frame drops it (its group hasn't arrived in a room
// yet, or has ended), and everything under it. Its own `in` naming a group on another layer, its walk coming round to
// a key again (a loop) or going past MOST_GROUP_DEPTH puts it at the top level, as if it had no `in` (only a bad file
// makes these; the next slice may fix them). An ancestor's `in` naming a group on another layer ends the walk there.
const layerOf = (record) => record.layer ?? 'vector';
function chainOf(shapes, key) {
  const chain = [];
  for (let record = shapes.get(key); record?.in;) {
    const up = shapes.get(record.in);
    if (!isGroup(up)) return null;
    if (layerOf(up) !== layerOf(record)) break;
    if (record.in === key || chain.includes(record.in) || chain.length === MOST_GROUP_DEPTH) return [];
    chain.push(record.in);
    record = up;
  }
  return chain;
}

export const parentOf = (shapes, key) => chainOf(shapes, key)?.[0] ?? null;
export const ancestorsOf = (shapes, key) => chainOf(shapes, key) ?? [];
// ponytail: every record's chain walked per call; index the members per Map if a drag's box feels it.
export const descendantsOf = (shapes, key) => [...shapes.keys()].filter((k) => chainOf(shapes, k)?.includes(key));
export const hasArtWithin = (shapes, key) => descendantsOf(shapes, key).some((k) => isArt(shapes.get(k)));

// A group's or a record's transform into grid pixels: its ancestors' m's times its own (an art layer's on whole cells).
export function worldMatrixOf(shapes, key) {
  const record = shapes.get(key);
  const m = ancestorsOf(shapes, key).reduce((m, up) => multiply(shapes.get(up).m, m), record.m);
  return isArt(record) ? onCells(m) : m;
}

// The record among key and its ancestors that's directly in the group inside.at(-1) (the path of groups stepped into,
// outermost first; empty: the top level), or null when key isn't in it.
export function outermostBelow(shapes, key, inside = []) {
  const chain = [key, ...ancestorsOf(shapes, key)], i = inside.length ? chain.indexOf(inside.at(-1)) : chain.length;
  return i > 0 ? chain[i - 1] : null;
}

// The box round a box's corners carried through m.
function boxThrough(m, { x0, y0, x1, y1 }) {
  const at = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => apply(m, x, y)), xs = at.map((p) => p.x), ys = at.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// The path of groups stepped into (outermost first) as far as it still holds: each a group on the frame, directly in
// the one before it.
export function stillInside(shapes, path) {
  const at = path.findIndex((key, i) => !isGroup(shapes.get(key)) || parentOf(shapes, key) !== (path[i - 1] ?? null));
  return at < 0 ? path : path.slice(0, at);
}

// A record's m once w (in grid pixels) has changed where it shows: written back through its group's inverse.
export function movedBy(shapes, key, w, record = shapes.get(key)) {
  const up = parentOf(shapes, key);
  if (!up) return multiply(w, record.m);
  const world = worldMatrixOf(shapes, up);
  return multiply(invert(world), multiply(w, multiply(world, record.m)));
}

// An art layer's place in a group whose transform is world, to show at at (on cells, in grid pixels). It's on whole
// cells there and rounded again where it shows, which through the inverse alone can move it a cell: so of the cells
// round that place, the ones that show at at, else the nearest (a group scaled up has its cells further apart).
function artCellsIn(world, at) {
  const p = apply(invert(world), at[4], at[5]), x = Math.round(p.x), y = 2 * Math.round(p.y / 2);
  const off = (m) => { const w = onCells(multiply(world, m)); return Math.hypot(w[4] - at[4], w[5] - at[5]); };
  return [0, -1, 1].flatMap((dx) => [0, -2, 2].map((dy) => [1, 0, 0, 1, x + dx, y + dy])).reduce((best, m) => (off(m) < off(best) ? m : best));
}

// A shape made where it shows (in grid pixels), as a record in the group up: on its layer, its transform through its
// inverse (an art layer's on the cells there that show where it was).
export function intoGroup(shapes, shape, up) {
  const world = worldMatrixOf(shapes, up);
  return withShape(shape, { in: up, layer: shapes.get(up).layer, m: isArt(shape) ? artCellsIn(world, shape.m) : multiply(invert(world), shape.m) });
}

// The records a Fill or a stroke's style changes for keys: a group's are every shape in it, its art layers and the
// shapes clipping there left alone.
export function styledKeys(shapes, keys) {
  const clipping = keys.some((key) => isGroup(shapes.get(key))) ? clippingKeys(shapes) : new Set(); // asked only of a group
  return keys.flatMap((key) => (isGroup(shapes.get(key))
    ? descendantsOf(shapes, key).filter((k) => !isGroup(shapes.get(k)) && !isArt(shapes.get(k)) && !clipping.has(k))
    : [key]));
}

// The records once a merge has pressed the leaves taken (keys; a guide among them stays, as it draws nothing): those are
// gone, and the outermost group of each with every group in it. A guide in one of those stays, at the top level, where it
// was, at that group's z.
export function pressedOut(shapes, taken) {
  const topOf = (key) => ancestorsOf(shapes, key).at(-1) ?? key;
  const pressed = (key) => taken.has(key) && !shapes.get(key).guide;
  const tops = new Set([...shapes.keys()].filter(pressed).map(topOf));
  const out = new Map();
  for (const [key, record] of shapes) {
    if (pressed(key)) continue;
    const top = topOf(key);
    if (!tops.has(top)) out.set(key, record);
    else if (record.guide) out.set(key, withShape(record, { m: worldMatrixOf(shapes, key), z: shapes.get(top).z, in: undefined }));
  }
  return out;
}

// What shows of a group's contents, where it shows (a follower on its path, placed with aspect), as a box in the group's
// own space round the curves (curveBounds): each cut by the clips of the group and those under it, never of those above
// (an art layer under one: the box of the cells it keeps), and no clip's own box among them. With nothing left, the box of
// the group's own clip, or, with none, of the clips under it; null only for a group with nothing in it.
export function groupBounds(shapes, key, aspect = 1) {
  const placed = placeFollowers(shapes, aspect), back = invert(worldMatrixOf(shapes, key)), above = ancestorsOf(shapes, key);
  // An art layer's box is read off its place alone, so its corners are taken back instead.
  const boxOf = (leaf) => (isArt(leaf) ? boxThrough(back, curveBounds(leaf)) : curveBounds({ ...leaf, m: multiply(back, leaf.m) }));
  const boxes = [], own = [], under = [];
  for (const k of descendantsOf(shapes, key)) {
    const leaf = placed.get(k);
    if (!leaf) continue;
    const clipped = clipGroupOf(leaf);
    if (clipped) { (clipped === key ? own : under).push(boxOf(leaf)); continue; }
    const clips = clipsOf(leaf).filter(({ group }) => !above.includes(group));
    if (!clips.length || !isArt(leaf)) { boxes.push(cutBox(boxOf(leaf), clips, boxOf)); continue; }
    const { x, y, w, h } = shownBounds(leaf, aspect, clips); // the cells it keeps (R18), which can pass a clip's box
    if (w && h) boxes.push(boxThrough(back, { x0: x, y0: y, x1: x + w, y1: y + h }));
  }
  return unionBox(boxes) ?? unionBox(own) ?? unionBox(under);
}

// A frame's records (key to record) as what's drawn and hit: every shape and art layer in grid pixels, no group record
// among them. A leaf's m is its ancestors' m's times its own (an art layer's on whole cells), its z its place in the tree
// counted on its layer (top-level records by z, ties by key, as stacked; a group's members in its place, by their z, depth
// first), and it has no `in`. The same Map when there are no groups and no `in`. Resolved copies are kept per record, with
// their m and z, so the same frame gives the same objects (ShapeLayer diffs by identity), a few of them, as a record also
// resolves elsewhere in between (a tweening group's middle, tweens.js' contentsMiddle, is read off its key frame with the
// group taken out of its own); a record that comes out as it is, is itself.
// ponytail: four places a record resolves to in turn; a frame of tweening groups nested deeper than three renews them.
const resolvedOf = new WeakMap(); // record -> [{ m, z, out }], the latest first
const same = (a, b) => a.every((v, i) => v === b[i]);
function leafOf(record, m, z) {
  if (!record.in && record.z === z && same(record.m, m)) return record;
  const held = resolvedOf.get(record) ?? [], found = held.find((h) => h.z === z && same(h.m, m));
  if (found) return found.out;
  const out = withShape(record, { m, z, in: undefined });
  resolvedOf.set(record, [{ m, z, out }, ...held.slice(0, 3)]);
  return out;
}

export function resolveGroups(shapes) {
  let grouped = false;
  for (const record of shapes.values()) if (record.in || isGroup(record)) { grouped = true; break; }
  if (!grouped) return shapes;
  const members = new Map(); // parent key (null: the top level) -> [[key, record]]
  for (const [key, record] of shapes) {
    const chain = chainOf(shapes, key);
    if (!chain) continue;
    const up = chain[0] ?? null;
    if (!members.has(up)) members.set(up, []);
    members.get(up).push([key, record]);
  }
  const out = new Map(), counts = new Map(); // layer -> the next z on it
  const walk = (up, world) => {
    for (const [key, record] of stacked(members.get(up) ?? [])) {
      const m = world ? multiply(world, record.m) : record.m;
      if (isGroup(record)) { walk(key, m); continue; }
      const layer = layerOf(record), z = counts.get(layer) ?? 0;
      counts.set(layer, z + 1);
      out.set(key, leafOf(record, m, z));
    }
  };
  walk(null, null);
  return out;
}
