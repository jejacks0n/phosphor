/**
 * Clips: a group's members marked `clip`, together (each under its own fill rule), are its clip. What else is in the
 * group, at any depth, shows only inside it, and the clips themselves draw nothing; nested clips intersect. A mark at
 * the top level, or in a group that holds nothing but clips and guides (on that frame), is ignored: that shape is an
 * ordinary one there. An art layer under a clip isn't cut: it shows by whole cells (keptCells, docs/model.md R18).
 *
 * withClips says this of a frame's placed leaves (followers.js' placeFollowers calls it): a leaf under clips, and a
 * clip, is a frozen copy that clipsOf and clipGroupOf know, kept per leaf, so the same frame gives the same objects
 * (ShapeLayer diffs by identity) and moving a clip renews what it's over. A guide is under none. Nothing here touches a
 * canvas at load, and this, groups.js, followers.js and shapes.js use each other only inside functions.
 */

import { isArt } from './artLayers.js';
import { ancestorsOf, parentOf } from './groups.js';
import { curveBounds, pathData, shapeBounds, strokeOf } from './shapes.js';
import { isWideChar } from '../lib/Cells.js';

// Whether a record is a clip, for the writers: marked, and in a group. Where it clips on a frame is clippingKeys'.
export const isClip = (record) => !!(record?.clip && record.in);

// The keys of the records that clip on these records: marked (only a shape with outlines is), directly in a group that
// also directly holds something to clip.
// ponytail: here and in withClips every record's chain is walked again (after resolveGroups'); keep resolveGroups'
// chains if a clipped drag feels it. With no mark, nothing is walked.
export function clippingKeys(records) {
  const marked = [];
  for (const [key, record] of records) if (record.clip) marked.push(key);
  if (!marked.length) return new Set();
  const clipped = new Set([...records].filter(([, record]) => !record.clip && !record.guide).map(([key]) => parentOf(records, key)));
  return new Set(marked.filter((key) => { const up = parentOf(records, key); return !!up && clipped.has(up); }));
}

const infoOf = new WeakMap(); // a copy -> { entries } (under clips) or { group } (a clip)
const copies = new WeakMap(); // placed leaf -> [{ by: what its info was made of, out }], the latest first

// A few copies a leaf, as it can be placed under other clips in between (groups.js' leafOf keeps a few for the same
// reason: a tweening group's middle is read with the group taken out of its own).
function copyOf(leaf, by, info) {
  const held = copies.get(leaf) ?? [], found = held.find((h) => h.by.length === by.length && by.every((v, i) => v === h.by[i]));
  if (found) return found.out;
  const out = Object.freeze({ ...leaf });
  infoOf.set(out, info);
  copies.set(leaf, [{ by, out }, ...held.slice(0, 3)]);
  return out;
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
    if (clipping.has(key) || leaf.guide) continue; // no clip limits a guide: it's measured, hit and outlined whole
    const entries = ancestorsOf(records, key).reverse().filter((up) => clips.has(up)).map((group) => ({ group, shapes: clips.get(group) }));
    if (entries.length) out.set(key, copyOf(leaf, entries.flatMap((e) => [e.group, ...e.shapes]), { entries }));
  }
  return out;
}

// The clips over a leaf, outermost first: [{ group, shapes }]; [] for none, and for a clip or a guide.
export const clipsOf = (leaf) => infoOf.get(leaf)?.entries ?? [];
// The group a clip leaf clips (it draws nothing), or null for any other leaf.
export const clipGroupOf = (leaf) => infoOf.get(leaf)?.group ?? null;

// The box round boxes ({ x0, y0, x1, y1 }, nulls passed over), or null with none.
export const unionBox = (boxes) => boxes.reduce((a, b) => (a && b
  ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
  : a ?? b), null);
// Where a and b overlap, or null: nowhere, or only where a abuts b, nothing of it showing (a box the cut made flat; a
// straight line's own box is flat, and stays).
function meet(a, b) {
  const box = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  const holds = (lo, hi) => box[lo] < box[hi] || (box[lo] === box[hi] && a[lo] === a[hi]);
  return holds('x0', 'x1') && holds('y0', 'y1') ? box : null;
}
// A box cut to each entry's clips, their boxes by boxOf: null when it misses, or only abuts, all of one entry's.
export const cutBox = (box, entries, boxOf) => entries.reduce((b, { shapes }) => b && unionBox(shapes.map((clip) => meet(b, boxOf(clip)))), box);

let context = null; // made when first asked: node's tests import this, with no canvas
const paths = new WeakMap(); // shape -> its outline as a Path2D (pathData's, in the units its m gives)

// The one 2D context hits are asked on (this file's and shapeHits.js'), and a shape's outline as a Path2D on it, kept
// per shape (records and leaves are frozen, so the same object has the same outline).
export const hitContext = () => (context ??= document.createElement('canvas').getContext('2d'));
export function outlinePath(shape) {
  let path = paths.get(shape);
  if (!path) paths.set(shape, path = new Path2D(pathData(shape)));
  return path;
}

// Whether a point in grid pixels is inside every entry (clipsOf's), an entry being any of its clips, each under its own
// fill rule. An open outline closes, and a point on one is inside.
export const insideClips = (x, y, entries) => entries.every(({ shapes }) => shapes.some((clip) => hitContext().isPointInPath(outlinePath(clip), x, y, strokeOf(clip).rule)));

const leads = new WeakMap(); // art -> the indexes of the cells its two-column characters start at

function leadsOf(art) {
  let out = leads.get(art);
  if (out) return out;
  leads.set(art, out = new Set());
  for (const [i, char] of art.cells) if (char && !(i % art.cols && out.has(i - 1)) && isWideChar(char)) out.add(i);
  return out;
}

const shows = new WeakMap(); // art leaf -> at [n], under n of its clips: a cell's answer (1 shows, 2 doesn't, 0 not asked)

// Whether the cell at index i of an art layer's own grid, drawn on or not, shows under entries: its middle is inside
// them (R18). A two-column character's middle is the two columns', whichever of the two is asked. entries: clipsOf's,
// or a tail of them (the clips under some group), by whose length the answer is kept.
export function cellShows(leaf, i, entries) {
  if (!entries.length) return true;
  const { m, art } = leaf;
  if (!shows.has(leaf)) shows.set(leaf, []);
  const seen = (shows.get(leaf)[entries.length] ??= new Uint8Array(art.cols * art.rows));
  if (!seen[i]) {
    const wides = leadsOf(art), col = i % art.cols, second = col > 0 && wides.has(i - 1);
    seen[i] = insideClips(m[4] + col - (second ? 1 : 0) + (second || wides.has(i) ? 1 : 0.5), m[5] + 2 * Math.floor(i / art.cols) + 1, entries) ? 1 : 2;
  }
  return seen[i] === 1;
}

// The cells of an art layer whose middles can be inside entries, in its own grid (columns c0 to c1 and rows r0 to r1,
// both ends in), or null for none: those whose middles are within every entry's clips' box, edges and all. A cell's
// middle is half a column across, or on one of its edges for a two-column character's.
export function cellsWithin(leaf, entries) {
  const { m, art: { cols, rows } } = leaf, e = 1e-6;
  let x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity;
  for (const { shapes } of entries) {
    const b = unionBox(shapes.map(curveBounds));
    [x0, y0, x1, y1] = [Math.max(x0, b.x0), Math.max(y0, b.y0), Math.min(x1, b.x1), Math.min(y1, b.y1)];
  }
  const c0 = Math.max(0, Math.ceil(x0 - e - m[4] - 1)), c1 = Math.min(cols - 1, Math.floor(x1 + e - m[4]));
  const r0 = Math.max(0, Math.ceil((y0 - e - m[5] - 1) / 2)), r1 = Math.min(rows - 1, Math.floor((y1 + e - m[5] - 1) / 2));
  return c0 <= c1 && r0 <= r1 ? { c0, c1, r0, r1 } : null;
}

const kept = new WeakMap(); // art leaf under clips -> its cells that show under n of them, at [n]

// The cells (art.cells' entries) of an art layer that show: all of them under no clip, else those cellShows says.
// entries: clipsOf's, or a tail of them (the clips under some group).
export function keptCells(leaf, entries = clipsOf(leaf)) {
  if (!entries.length) return leaf.art.cells;
  if (!kept.has(leaf)) kept.set(leaf, []);
  return (kept.get(leaf)[entries.length] ??= leaf.art.cells.filter(([i]) => cellShows(leaf, i, entries)));
}

const showing = new WeakMap(); // art leaf under clips -> the box of its cells that show under n of them, at [n]

// The box of the cells of an art layer under clips that show, drawn on or not, as one under none has its whole box; a
// two-column character's both columns (the second can be past the layer's own box: Make art layer holds nothing there).
// w and h 0 with none.
// ponytail: every cell whose middle is within the clips' box is asked once a leaf; scan from the edges in if a big art
// layer under a big clip lags.
function showingBounds(leaf, entries) {
  if (!showing.has(leaf)) showing.set(leaf, []);
  const held = showing.get(leaf);
  if (held[entries.length]) return held[entries.length];
  const { m, art: { cols } } = leaf, wides = leadsOf(leaf.art), within = cellsWithin(leaf, entries);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let row = within?.r0 ?? 0; within && row <= within.r1; row++) {
    for (let col = within.c0; col <= within.c1; col++) {
      const i = row * cols + col, x = m[4] + col, y = m[5] + 2 * row;
      if (!cellShows(leaf, i, entries)) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + (wides.has(i) ? 2 : 1)); y1 = Math.max(y1, y + 2);
    }
  }
  return (held[entries.length] = Object.freeze(x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: m[4], y: m[5], w: 0, h: 0 }));
}

// A leaf's shapeBounds cut to its clips (or to entries, a tail of them): where it can show (an art layer's, the box of
// the cells that show, drawn on or not). With nothing to show w or h is 0, and x and y then mean nothing (skip it).
export function shownBounds(leaf, aspect = 1, entries = clipsOf(leaf)) {
  if (entries.length && isArt(leaf)) return showingBounds(leaf, entries);
  const whole = shapeBounds(leaf, aspect);
  if (!entries.length) return whole;
  const { x, y, w, h } = whole, box = cutBox({ x0: x, y0: y, x1: x + w, y1: y + h }, entries, curveBounds);
  return box ? { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 } : { x, y, w: 0, h: 0 };
}

// The box a leaf overlaps others by (a redraw, a merge, a restack, a clipboard's canvas): shownBounds, or null for a
// clip, which draws nothing, and for a leaf under clips with nothing to show.
export function overlapBounds(leaf, aspect = 1) {
  if (clipGroupOf(leaf)) return null;
  const box = shownBounds(leaf, aspect);
  return clipsOf(leaf).length && !(box.w && box.h) ? null : box;
}
