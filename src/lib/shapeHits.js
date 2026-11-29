// Which shapes are under a point or touch a box, and whether a point is near a shape's outline. Points are in grid
// pixels; a hit given an aspect (pixelAspect) is asked on screen, as the shape is drawn, its tolerance in screen units.
// Asked on clips.js' one 2D context (hitContext), with the outlines' Path2Ds kept there too (outlinePath).
import { isArt } from '@/document/artLayers.js';
import { cellShows, cellsWithin, clipGroupOf, clipsOf, cutBox, hitContext, insideClips, outlinePath, shownBounds } from '@/document/clips.js';
import { ancestorsOf } from '@/document/groups.js';
import { curveBounds, onScreen, stacked, strokeAlign, strokeOf, strokeReach, strokeSide, worldPoints } from '@/document/shapes.js';

// A stroke's side (strokeSide, pad wider) as one Path2D at k canvas pixels a grid pixel, to fill (nonzero).
export function sidePath(shape, side, pad = 0, k = 1) {
  const path = new Path2D();
  for (const [first, ...rest] of strokeSide(shape, side, pad)) {
    path.moveTo(first[0] * k, first[1] * k);
    for (const [x, y] of rest) path.lineTo(x * k, y * k);
    path.closePath();
  }
  return path;
}

// The clips that limit a leaf's hits: those over it, but for the groups stepped into (inside, outermost first). None
// limits a guide, which VECTOR outlines whole: it's under none (clips.js' withClips).
export const limitsOn = (shape, inside) => clipsOf(shape).filter(({ group }) => !inside.includes(group));

// Whether a clip has no inside: its points and handles all on one line (a straight line made the clip).
function flat(clip) {
  const [a, ...rest] = worldPoints(clip).flatMap((p) => [p, p.in, p.out].filter(Boolean));
  const far = rest.reduce((f, p) => (Math.hypot(p.x - a.x, p.y - a.y) > Math.hypot(f.x - a.x, f.y - a.y) ? p : f), a);
  const d = Math.hypot(far.x - a.x, far.y - a.y);
  return !d || rest.every((p) => Math.abs((far.x - a.x) * (p.y - a.y) - (far.y - a.y) * (p.x - a.x)) / d < 1e-6);
}

// The groups with clips, none of them stepped into (inside), that nothing of shows: every leaf in them, at any depth, cut
// away whole by the clips that limit a press there (limitsOn), and no guide in them; and none inside a clipped group not
// stepped into that shows. Nothing else of one can be found from outside, so a press finds it by its clips' outlines
// (open, to hitsShape and shapesTouching), and VECTOR outlines them.
// placed: the frame's leaves (placedShapes); records: the document's, which say what's in a group.
// ponytail: judged by boxes (shownBounds) and clips with no inside; a curve whose box meets its clip's, nothing of
// either over the other (a circle dragged off a box's corner), counts as showing. Exact geometry if that's noticed.
export function hiddenGroups(placed, records, aspect = 1, inside = []) {
  const groups = new Set();
  for (const leaf of placed.values()) {
    const group = clipGroupOf(leaf);
    if (group && !inside.includes(group)) groups.add(group);
  }
  const clipped = new Set(groups);
  for (const [key, leaf] of placed) {
    if (!groups.size) break;
    if (clipGroupOf(leaf)) continue;
    if (!leaf.guide) { // a guide shows, whole
      const limits = limitsOn(leaf, inside);
      // An art layer's box is its cells that show (showingBounds), exact: a cell's middle on a line's end shows.
      if (!limits.length || (!isArt(leaf) && limits.some(({ shapes }) => shapes.every(flat)))) continue;
      const { w, h } = shownBounds(leaf, aspect, limits);
      if (!(w && h)) continue;
    }
    for (const up of ancestorsOf(records, key)) groups.delete(up);
  }
  // One inside a clipped group that shows, not stepped into, is reached as the rest of that group is: stepped in.
  return new Set([...groups].filter((group) => !ancestorsOf(records, group).some((up) => clipped.has(up) && !groups.has(up))));
}

// Whether (x, y) hits a placed leaf. An art layer: anywhere in its box. A guide: within tol of its outline alone. Any
// other shape: on its fill (under its fill rule: a hole isn't on it), or within tol of its outline (or of its stroke's
// edge, caps and joins as it draws them; a stroke inside or outside the outline, or to a side of it, only there).
// Under clips (clips.js) only where it shows (an art layer, on a cell that shows: R18), but for the clips of the groups
// stepped into (inside). A clip is hit only when its group is in open (stepped into, or hiddenGroups'), and then as a
// guide is.
// aspect (pixelAspect): the shape and the point are tested on screen (onScreen), as the shape is drawn, and tol is in
// screen units (a grid pixel across).
export function hitsShape(shape, x, y, tol, aspect = 1, inside = [], open = inside) {
  // Asked of the placed leaf: onScreen's copy knows nothing of its clips.
  const clip = clipGroupOf(shape), limits = limitsOn(shape, inside);
  if (clip && !open.includes(clip)) return false;
  if (isArt(shape)) { // anywhere in its box, drawn on or not
    const { x0, y0, x1, y1 } = curveBounds(shape);
    if (x < x0 - tol || x > x1 + tol || y < y0 - tol || y > y1 + tol) return false;
    if (!limits.length) return true;
    const { cols, rows } = shape.art, within = (v, most) => Math.min(most - 1, Math.max(0, Math.floor(v)));
    return cellShows(shape, within((y - y0) / 2, rows) * cols + within(x - x0, cols), limits);
  }
  if (limits.length && !insideClips(x, y, limits)) return false;
  shape = onScreen(shape, aspect);
  y *= aspect;
  const c = hitContext(), path = outlinePath(shape), { rule, cap, join, miter } = strokeOf(shape);
  if (shape.guide || clip) { // it draws nothing: only its outline, as VECTOR shows it, within tol
    Object.assign(c, { lineWidth: 2 * tol, lineCap: 'round', lineJoin: 'round' });
    return c.isPointInStroke(path, x, y);
  }
  if (shape.fill && c.isPointInPath(path, x, y, rule)) return true;
  const align = shape.stroke ? strokeAlign(shape) : 'center';
  if (align !== 'center') {
    Object.assign(c, { lineWidth: 2 * (shape.width + tol), lineCap: cap, lineJoin: join, miterLimit: miter });
    const side = align === 'left' || align === 'right';
    if (c.isPointInStroke(path, x, y) && (side ? c.isPointInPath(sidePath(shape, align, tol), x, y) : c.isPointInPath(path, x, y, rule) === (align === 'inside'))) return true;
  }
  c.lineWidth = (align === 'center' && shape.stroke ? shape.width : 0) + 2 * tol;
  if (shape.stroke) Object.assign(c, { lineCap: cap, lineJoin: join, miterLimit: miter });
  else Object.assign(c, { lineCap: 'round', lineJoin: 'round' });
  return c.isPointInStroke(path, x, y);
}

// The keys of the shapes at (x, y), topmost first, found as they're asked for. art false: art layers pass unseen.
// rank: a shape's vector layer's place in the stack (the store's shapeRank), which comes before its z. aspect, inside and
// open: hitsShape's.
export function* shapesAt(shapes, x, y, tol, art = true, rank = null, aspect = 1, inside = [], open = inside) {
  const order = stacked(shapes, rank).filter(([, shape]) => art || !isArt(shape));
  for (let i = order.length - 1; i >= 0; i--) if (hitsShape(order[i][1], x, y, tol, aspect, inside, open)) yield order[i][0];
}

// The key of the topmost shape at (x, y), or null. art false: art layers pass unseen (the Node tool has no points on them).
export const shapeAt = (...args) => shapesAt(...args).next().value ?? null; // shapesAt's arguments

// Whether a box meets a cell that shows of an art layer under clips, drawn on or not: of the cells it meets, those whose
// middles can be inside the clips (cellsWithin) are asked.
function touchesArt(shape, { x0, y0, x1, y1 }, limits) {
  const { m, art: { cols } } = shape, within = cellsWithin(shape, limits);
  if (!within) return false;
  for (let row = Math.max(within.r0, Math.floor((y0 - m[5]) / 2)); row <= within.r1 && m[5] + 2 * row <= y1; row++) {
    for (let col = Math.max(within.c0, Math.floor(x0 - m[4])); col <= within.c1 && m[4] + col <= x1; col++) if (cellShows(shape, row * cols + col, limits)) return true;
  }
  return false;
}

// The keys of the shapes a box (grid pixels) touches, bottom to top: wholly inside it, or its fill or stroke
// found at points sampled over where the two overlap. aspect: hitsShape's (a stroke reaches 1 / aspect as far down).
// inside and open: hitsShape's: under clips but those of the groups stepped into, a shape is sampled where its box meets
// theirs, never taken by its box alone; an art layer is touched on a cell that shows; and a clip is passed over unless its
// group is open.
// ponytail: about 4000 samples a shape, each grown by half the spacing, so over a big overlap a shape that
// close to the box's edge counts, and under a clip a sliver of what shows narrower than the spacing can be missed; exact
// geometry (curves against the box's edges) if that's ever noticed.
export function shapesTouching(shapes, box, rank = null, aspect = 1, inside = [], open = inside) {
  const { x0, y0, x1, y1 } = box;
  return stacked(shapes, rank).filter(([, shape]) => {
    const clip = clipGroupOf(shape), limits = limitsOn(shape, inside);
    if (clip && !open.includes(clip)) return false;
    if (isArt(shape) && limits.length) return touchesArt(shape, box, limits);
    const b = curveBounds(shape), pad = strokeReach(shape), padY = pad / aspect;
    if (!limits.length && b.x0 >= x0 && b.y0 >= y0 && b.x1 <= x1 && b.y1 <= y1) return true;
    if (isArt(shape)) return b.x0 <= x1 && b.x1 >= x0 && b.y0 <= y1 && b.y1 >= y0; // its box, touched
    const reach = cutBox({ x0: b.x0 - pad, y0: b.y0 - padY, x1: b.x1 + pad, y1: b.y1 + padY }, limits, curveBounds);
    if (!reach) return false;
    const ax = Math.max(x0, reach.x0), ay = Math.max(y0, reach.y0), bx = Math.min(x1, reach.x1), by = Math.min(y1, reach.y1);
    if (ax > bx || ay > by) return false;
    const step = Math.max(0.5, Math.sqrt(((bx - ax) * (by - ay) * aspect) / 4000)); // on screen, as tol is
    const nx = Math.ceil((bx - ax) / step), ny = Math.ceil(((by - ay) * aspect) / step);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) if (hitsShape(shape, ax + ((bx - ax) * i) / (nx || 1), ay + ((by - ay) * j) / (ny || 1), step / 2, aspect, inside, open)) return true;
    }
    return false;
  }).map(([key]) => key);
}

// Whether (x, y) is within tol of the outline alone (its stroke left out): where a point can go on it.
export function nearOutline(shape, x, y, tol) {
  const c = hitContext();
  Object.assign(c, { lineWidth: 2 * tol, lineCap: 'round', lineJoin: 'round' });
  return c.isPointInStroke(outlinePath(shape), x, y);
}
