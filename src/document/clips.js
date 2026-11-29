/**
 * Clips: a group's members marked `clip`, together (each under its own fill rule), are its clip. What else is in the
 * group, at any depth, shows only inside it, and the clips themselves draw nothing; nested clips intersect. A mark at
 * the top level, or in a group that holds nothing but clips and guides (on that frame), is ignored: that shape is an
 * ordinary one there.
 *
 * withClips says this of a frame's placed leaves (followers.js' placeFollowers calls it): a leaf under clips, and a
 * clip, is a frozen copy that clipsOf and clipGroupOf know, kept per leaf, so the same frame gives the same objects
 * (ShapeLayer diffs by identity) and moving a clip renews what it's over. Nothing here touches a canvas at load, and
 * this, groups.js, followers.js and shapes.js use each other only inside functions.
 */

import { isArt } from './artLayers.js';
import { ancestorsOf, parentOf } from './groups.js';
import { curveBounds, shapeBounds } from './shapes.js';

// The keys of the records that clip on these records: marked (only a shape with outlines is), directly in a group that
// also directly holds something to clip.
// ponytail: here and in withClips every record's chain is walked again (after resolveGroups'); keep resolveGroups'
// chains if a clipped drag feels it. With no mark, nothing is walked.
export function clippingKeys(records) {
  const marked = [...records].filter(([, record]) => record.clip).map(([key]) => key);
  if (!marked.length) return new Set();
  const clipped = new Set([...records].filter(([, record]) => !record.clip && !record.guide).map(([key]) => parentOf(records, key)));
  return new Set(marked.filter((key) => { const up = parentOf(records, key); return !!up && clipped.has(up); }));
}

const infoOf = new WeakMap(); // a copy -> { entries } (under clips) or { group } (a clip)
const copies = new WeakMap(); // placed leaf -> { by: what its info was made of, out }

function copyOf(leaf, by, info) {
  let held = copies.get(leaf);
  if (held?.by.length !== by.length || !by.every((v, i) => v === held.by[i])) {
    copies.set(leaf, held = { by, out: Object.freeze({ ...leaf }) });
    infoOf.set(held.out, info);
  }
  return held.out;
}

export function withClips(placed, records) {
  const clipping = clippingKeys(records);
  if (!clipping.size) return placed;
  const out = new Map(placed), clips = new Map(); // group -> its clips, where they show
  for (const [key, leaf] of placed) {
    if (!clipping.has(key)) continue;
    const group = parentOf(records, key), clip = copyOf(leaf, [group], { group });
    out.set(key, clip);
    if (!clips.has(group)) clips.set(group, []);
    clips.get(group).push(clip);
  }
  for (const [key, leaf] of placed) {
    if (clipping.has(key)) continue;
    const entries = ancestorsOf(records, key).reverse().filter((up) => clips.has(up)).map((group) => ({ group, shapes: clips.get(group) }));
    if (entries.length) out.set(key, copyOf(leaf, entries.flatMap((e) => [e.group, ...e.shapes]), { entries }));
  }
  return out;
}

// The clips over a leaf, outermost first: [{ group, shapes }]; [] for none, and for a clip.
export const clipsOf = (leaf) => infoOf.get(leaf)?.entries ?? [];
// The group a clip leaf clips (it draws nothing), or null for any other leaf.
export const clipGroupOf = (leaf) => infoOf.get(leaf)?.group ?? null;

// The box round boxes ({ x0, y0, x1, y1 }, nulls passed over), or null with none.
export const unionBox = (boxes) => boxes.reduce((a, b) => (a && b
  ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
  : a ?? b), null);
function meet(a, b) {
  const box = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return box.x0 <= box.x1 && box.y0 <= box.y1 ? box : null;
}
// A box cut to each entry's clips, their boxes by boxOf: null when it misses all of one entry's.
export const cutBox = (box, entries, boxOf) => entries.reduce((b, { shapes }) => b && unionBox(shapes.map((clip) => meet(b, boxOf(clip)))), box);

// A leaf's shapeBounds cut to its clips: where it can show. With nothing to show w or h is 0, and x and y then mean
// nothing (skip it). An art layer is the exception: it's drawn whole for now (ShapeLayer), so its box is whole.
export function shownBounds(leaf, aspect = 1) {
  const whole = shapeBounds(leaf, aspect), entries = clipsOf(leaf);
  if (!entries.length || isArt(leaf)) return whole;
  const { x, y, w, h } = whole, box = cutBox({ x0: x, y0: y, x1: x + w, y1: y + h }, entries, curveBounds);
  return box ? { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 } : { x, y, w: 0, h: 0 };
}
