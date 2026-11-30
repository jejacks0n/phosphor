// An SVG file read as shapes' makings: { width, height, items, left, truncated }. The art's size is in user units after the
// viewBox; each item is one drawn element: its outlines in the element's own units, m the whole transform to the
// art's viewport (every ancestor's transform, nested viewports, the viewBox), and its paint resolved here (fill and
// stroke '#rrggbb' or null, either maybe a gradient as shapes have them (in the element's units), the stroke's
// width in the element's units, the fill rule, cap, join and miter limit).
// items are in draw order, and include the file's groups: { group: true, id, name?, in?, clipped? } before its members,
// each member (a group or an item) with `in`, its group's id, when it has one. A group that holds nothing is left out, and
// one that holds one thing (with no clip or mask of its own) is folded into it: the thing takes the group's place.
// An element with a clip-path is a group marked clipped (a shape gets one of its own), its last members the clip path's
// shapes as clips: { outlines, m, rule (the clip-rule), clip: true, in }, outlines only. Nested clip paths are nested groups.
// A clip-path that's a CSS shape (circle() and the like, cssShape) is one clip, under its own fill rule.
// A mask that only shows or hides is clips too, its group inside the clip-path's when there are both: its white shapes (or
// under mask-type alpha, its painted ones), under their fill rule. The outermost svg's clip-path or mask clips a group of
// everything. A clip path with its own clip-path, or a shape in it with one, and a mask with black in it, a shape across
// its rectangle or one with its own clip-path or mask, are one clip of their region (readySvg first loads what works it
// out); one that can't be read, or a mask that fades, comes in as if there were none, and is said.
// left is what couldn't come in, by kind. The file is parsed as data and never put in the page, so nothing in it
// runs or loads; something that isn't SVG throws with a userMessage.
import { t } from '@/i18n/index.js';
import { IDENTITY, MOST_OUTLINES, MOST_POINTS, curveBounds, invert, localBounds, multiply, rotation, scaling, translation } from '@/document/shapes.js';
import { MOST_GROUP_DEPTH } from '@/document/groups.js';
import { parsePathData } from '@/lib/svgPath.js';
import { areaOf, booleansLoaded, isNoArea, loadBooleans, noArea, outlinesOf as outlinesOfArea, united, within, without } from '@/lib/shapeBooleans.js';

const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
const INKSCAPE = 'http://www.inkscape.org/namespaces/inkscape';
const MOST_USE_DEPTH = 8;
const MOST_STOPS = 16;
// Read no further than this: a few uses inside uses fan out to millions of shapes, and the file's too big anyway.
const MOST_ITEMS = 20000;
const MOST_VISITS = 200000; // elements, for ones that fan out and draw nothing

export const isSvgFile = (name) => /\.svg$/i.test(name);

// Before readSvgFile: what works out a clip path's or a mask's region (shapeBooleans) loaded, when the file may need one.
// Without it (it didn't load) those are left out, and said; a plain clip path, and a mask of white shapes, still come in.
export async function readySvg(text) {
  if (/clip-path|mask/i.test(text)) await loadBooleans().catch(() => {});
}

const fail = () => {
  const userMessage = t('vector.svgUnreadable');
  throw Object.assign(new Error(userMessage), { userMessage });
};

// The properties read, their initial values, and which inherit.
const INITIAL = {
  fill: 'black', stroke: 'none', 'stroke-width': '1', 'fill-rule': 'nonzero', 'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', color: 'black', visibility: 'visible', 'stroke-dasharray': 'none',
  'marker-start': 'none', 'marker-mid': 'none', 'marker-end': 'none',
  display: 'inline', filter: 'none', mask: 'none', 'clip-path': 'none', 'stop-color': 'black', 'clip-rule': 'nonzero',
  'mask-type': 'luminance', opacity: '1', 'fill-opacity': '1',
};
const NOT_INHERITED = new Set(['display', 'filter', 'mask', 'clip-path', 'stop-color', 'mask-type', 'opacity']);
// Not drawn where they are (some are drawn where they're used).
const UNDRAWN = new Set(['defs', 'symbol', 'clipPath', 'mask', 'title', 'desc', 'metadata', 'style', 'script', 'linearGradient',
  'radialGradient', 'pattern', 'marker', 'filter', 'view', 'animate', 'animateMotion', 'animateTransform', 'set', 'mpath']);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const LEFT = { text: 'text', image: 'image' };

// Declarations, 'name: value; ...', lowercased names, !important dropped.
function declarations(text) {
  const out = {};
  for (const part of (text ?? '').split(';')) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const name = part.slice(0, at).trim().toLowerCase(), value = part.slice(at + 1).replace(/!\s*important\s*$/i, '').trim();
    if (name in INITIAL || name === 'marker') out[name] = value;
  }
  if ('marker' in out) {
    for (const k of ['marker-start', 'marker-mid', 'marker-end']) out[k] ??= out.marker;
    delete out.marker;
  }
  return out;
}

// A style sheet's rules whose selectors are a type, classes and ids (compound or not); others, and at-rules, are
// passed over. [{ tag, ids, classes, rank, decls }], in the order they apply.
function parseSheet(text) {
  text = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  let i = 0;
  const block = (from) => { // the index after the block opened at from
    let depth = 0;
    for (let k = from; k < text.length; k++) {
      if (text[k] === '{') depth++;
      else if (text[k] === '}' && --depth === 0) return k + 1;
    }
    return text.length;
  };
  while (i < text.length) {
    const brace = text.indexOf('{', i), semi = text.indexOf(';', i);
    if (brace < 0) break;
    const prelude = text.slice(i, brace).trim();
    if (prelude.startsWith('@') || (semi >= 0 && semi < brace && text.slice(i, semi).trim().startsWith('@'))) {
      i = semi >= 0 && semi < brace ? semi + 1 : block(brace);
      continue;
    }
    const end = block(brace), decls = declarations(text.slice(brace + 1, end - 1));
    for (const selector of prelude.split(',')) {
      const m = /^(\*|[a-zA-Z][\w-]*)?((?:[.#][\w-]+)*)$/.exec(selector.trim());
      if (!m || (!m[1] && !m[2])) continue;
      const parts = m[2].match(/[.#][\w-]+/g) ?? [];
      const ids = parts.filter((p) => p[0] === '#').map((p) => p.slice(1)), classes = parts.filter((p) => p[0] === '.').map((p) => p.slice(1));
      const tag = m[1] && m[1] !== '*' ? m[1] : null;
      rules.push({ tag, ids, classes, rank: ids.length * 10000 + classes.length * 100 + (tag ? 1 : 0), order: rules.length, decls });
    }
    i = end;
  }
  return rules.sort((a, b) => a.rank - b.rank || a.order - b.order);
}

// A CSS color as '#rrggbb', null for a transparent one, undefined for not a color: the canvas reads every CSS form.
let colorContext = null;
// A CSS color's alpha, 0 to 1 (1 for what isn't a color).
function alphaOf(value) {
  colorContext ??= document.createElement('canvas').getContext('2d');
  colorContext.fillStyle = '#000';
  colorContext.fillStyle = value;
  const a = /^rgba\(.*,\s*([\d.]+)\)$/.exec(colorContext.fillStyle);
  return a ? Number(a[1]) : 1;
}
function cssColor(value) {
  colorContext ??= document.createElement('canvas').getContext('2d');
  const ctx = colorContext;
  ctx.fillStyle = '#000';
  ctx.fillStyle = value;
  const read = ctx.fillStyle;
  ctx.fillStyle = '#fff';
  ctx.fillStyle = value;
  if (ctx.fillStyle !== read) return undefined;
  if (read.startsWith('#')) return read;
  const [r, g, b, a = 1] = read.match(/[\d.]+/g).map(Number);
  if (!a) return null;
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

// A length in user units, or null: unitless, px and the absolute units; % of ref.
const UNITS = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
function length(value, ref) {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|%)?\s*$/i.exec(value ?? '');
  if (!m) return null;
  const n = Number(m[1]), unit = m[2]?.toLowerCase();
  if (unit === '%') return ref === undefined ? null : (n * ref) / 100;
  return n * (unit ? UNITS[unit] : 1);
}

function numbers(text) {
  const out = [];
  for (const s of (text ?? '').trim().split(/[\s,]+/)) {
    if (!s) continue;
    const n = Number(s);
    if (!Number.isFinite(n)) break;
    out.push(n);
  }
  return out;
}

// A transform attribute's matrix; one that doesn't read is none, as browsers have it.
function transformOf(text) {
  if (!text) return IDENTITY;
  const re = /\s*,?\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/y;
  let m = IDENTITY, at = 0, found;
  while ((found = re.exec(text))) {
    const [, name, args] = found, a = numbers(args), rad = (d) => (d * Math.PI) / 180;
    at = re.lastIndex;
    let step = null;
    if (name === 'matrix' && a.length === 6) step = a;
    else if (name === 'translate' && (a.length === 1 || a.length === 2)) step = translation(a[0], a[1] ?? 0);
    else if (name === 'scale' && (a.length === 1 || a.length === 2)) step = scaling(a[0], a[1] ?? a[0]);
    else if (name === 'rotate' && (a.length === 1 || a.length === 3)) step = rotation(rad(a[0]), a[1] ?? 0, a[2] ?? 0);
    else if (name === 'skewX' && a.length === 1) step = [1, 0, Math.tan(rad(a[0])), 1, 0, 0];
    else if (name === 'skewY' && a.length === 1) step = [1, Math.tan(rad(a[0])), 0, 1, 0, 0];
    if (!step) return IDENTITY;
    m = multiply(m, step);
  }
  return text.slice(at).trim() ? IDENTITY : m;
}

function viewBoxOf(el) {
  const v = numbers(el.getAttribute('viewBox'));
  return v.length === 4 && v[2] > 0 && v[3] > 0 ? { x: v[0], y: v[1], w: v[2], h: v[3] } : null;
}

// The viewBox into a w × h viewport, by preserveAspectRatio.
function viewBoxMatrix(vb, w, h, par) {
  const [align = 'xMidYMid', fit = 'meet'] = (par ?? '').trim().replace(/^defer\s+/, '').split(/\s+/).filter(Boolean);
  let sx = w / vb.w, sy = h / vb.h, tx = 0, ty = 0;
  if (align !== 'none') {
    sx = sy = fit === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);
    const place = (where, room) => (where === 'Mid' ? room / 2 : where === 'Max' ? room : 0);
    tx = place(align.slice(1, 4), w - vb.w * sx);
    ty = place(align.slice(5, 8), h - vb.h * sy);
  }
  return [sx, 0, 0, sy, tx - vb.x * sx, ty - vb.y * sy];
}

const href = (el) => el.getAttribute('href') ?? el.getAttributeNS(XLINK, 'href');

const ellipseData = (cx, cy, rx, ry) => {
  const arc = (x, y) => `A${rx} ${ry} 0 0 1 ${x} ${y}`;
  return `M${cx + rx} ${cy}${arc(cx, cy + ry)}${arc(cx - rx, cy)}${arc(cx, cy - ry)}${arc(cx + rx, cy)}Z`;
};

// The box round outlines' stroke (pen: { width, cap, join, miter }) in their units, carried by m, as Chromium bounds a
// stroke box: each segment's sides, its caps (butt, square, round), its joins (a miter's point within the limit, else a
// bevel; round), a curve in steps. [x0, y0, x1, y1].
// ponytail: a round join's or cap's circle is taken whole, a hair past where the stroke turns away from it.
function strokeExtent(outlines, m, { width, cap, join, miter }) {
  const r = width / 2, out = [];
  const add = ([x, y], [dx, dy] = [0, 0], by = 1) => out.push([x + dx * by, y + dy * by]);
  const circle = (p) => { for (let k = 0; k < 16; k++) add(p, [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)], r); };
  for (const { closed, points } of outlines) {
    // As a polyline, a curve in 16 steps, each point marked where the outline has one.
    const line = points.length ? [[points[0][0], points[0][1], true]] : [];
    for (let i = 0; i < (closed ? points.length : points.length - 1); i++) {
      const [ax, ay, , , aox, aoy] = points[i], [bx, by, bix, biy] = points[(i + 1) % points.length];
      if (!aox && !aoy && !bix && !biy) line.push([bx, by, true]);
      else {
        for (let k = 1; k <= 16; k++) {
          const t = k / 16, u = 1 - t, at = (a, c1, c2, b) => u * u * u * a + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * b;
          line.push([at(ax, ax + aox, bx + bix, bx), at(ay, ay + aoy, by + biy, by), k === 16]);
        }
      }
    }
    const segs = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long > 1e-9) segs.push([a, b, [(b[0] - a[0]) / long, (b[1] - a[1]) / long]]);
    }
    if (!segs.length) continue;
    for (const [a, b, [dx, dy]] of segs) for (const p of [a, b]) add(p, [-dy, dx], r), add(p, [dy, -dx], r);
    segs.forEach(([, b, d], i) => {
      const next = segs[i + 1] ?? (closed && segs[0]);
      if (!next || !b[2]) return;
      if (join === 'round') return circle(b);
      const e = next[2], cos = d[0] * e[0] + d[1] * e[1], mid = [d[0] - e[0], d[1] - e[1]], long = Math.hypot(...mid);
      const ratio = 1 / Math.sqrt((1 + cos) / 2); // a miter's length over the stroke's width
      if (join === 'miter' && long > 1e-9 && ratio <= miter) add(b, mid, (r * ratio) / long);
    });
    if (closed) continue;
    const [start, , d0] = segs[0], [, end, d1] = segs.at(-1);
    if (cap === 'round') circle(start), circle(end);
    else if (cap === 'square') {
      for (const [p, [dx, dy], s] of [[start, d0, -1], [end, d1, 1]]) {
        const q = [p[0] + s * dx * r, p[1] + s * dy * r];
        add(q, [-dy, dx], r);
        add(q, [dy, -dx], r);
      }
    }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of out) {
    const px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5];
    [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
  }
  return [x0, y0, x1, y1];
}

// A CSS shape as clip-path has one (CSS Shapes 1: circle(), ellipse(), inset(), polygon(), path()), with an optional
// box, as { outlines, m, rule } in the box's user space, { outlines: null } when it has no area (it hides everything),
// or null when it can't be read (an unknown function, a bad value, a length in em or the like). boxOf(kind) gives the
// box, [x, y, w, h] or null, for 'fill', 'stroke' or 'view'. As Chromium has them (each checked against its drawing):
// with none named, the box is the stroke's (the fill's with no stroke); CSS's boxes are SVG's, border-box and
// margin-box the stroke's, padding-box and content-box the fill's; view-box is the nearest viewport's, at its user
// space's origin. A circle's percentage is of the box's diagonal over √2, an inset's round corners' of the box, and
// polygon()'s and path()'s points are from the box's corner, path()'s unscaled. The rule is polygon()'s or path()'s,
// else nonzero: clip-rule counts for none of them.
const BOXES = { 'fill-box': 'fill', 'content-box': 'fill', 'padding-box': 'fill', 'stroke-box': 'stroke', 'border-box': 'stroke', 'margin-box': 'stroke', 'view-box': 'view' };
const NUMBER_ONLY = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
// A <length-percentage>: px, the absolute units, % of ref, or a unitless 0; else null.
const lengthPercentage = (text, ref) => (NUMBER_ONLY.test(text) && Number(text) !== 0 ? null : length(text, ref));
// A <position> (one, two or four values) as [x, y] in a w × h box, or null.
function positionOf(tokens, w, h) {
  const H = { left: 0, center: 0.5, right: 1 }, V = { top: 0, center: 0.5, bottom: 1 };
  const x = (s) => (Object.hasOwn(H, s) ? H[s] * w : lengthPercentage(s, w)), y = (s) => (Object.hasOwn(V, s) ? V[s] * h : lengthPercentage(s, h));
  let t = tokens.map((s) => s.toLowerCase()), at = null;
  if (t.length === 1) at = t[0] === 'top' || t[0] === 'bottom' ? [w / 2, y(t[0])] : [x(t[0]), h / 2];
  else if (t.length === 2) {
    if (t[0] === 'top' || t[0] === 'bottom' || t[1] === 'left' || t[1] === 'right') {
      if (!(Object.hasOwn(V, t[0]) && Object.hasOwn(H, t[1]))) return null; // swapped, keywords only
      t = [t[1], t[0]];
    }
    at = [x(t[0]), y(t[1])];
  } else if (t.length === 4) {
    if (t[0] === 'top' || t[0] === 'bottom') t = [t[2], t[3], t[0], t[1]];
    const dx = lengthPercentage(t[1], w), dy = lengthPercentage(t[3], h);
    if (!['left', 'right'].includes(t[0]) || !['top', 'bottom'].includes(t[2]) || dx === null || dy === null) return null;
    at = [t[0] === 'left' ? dx : w - dx, t[2] === 'top' ? dy : h - dy];
  }
  return at && at.every((v) => v !== null) ? at : null;
}
function cssShape(value, boxOf) {
  const found = /^\s*(?:([a-z-]+)\s+)?(circle|ellipse|inset|polygon|path)\(([^)]*)\)\s*(?:([a-z-]+)\s*)?$/i.exec(value);
  if (!found || (found[1] && found[4])) return null;
  const named = (found[1] ?? found[4])?.toLowerCase(), kind = named ? Object.hasOwn(BOXES, named) && BOXES[named] : 'stroke', fn = found[2].toLowerCase(), args = found[3].trim();
  const box = kind && boxOf(kind);
  if (!box) return null;
  const [bx, by, w, h] = box, none = { outlines: null };
  const shape = (d, rule = 'nonzero', m = IDENTITY) => {
    const outlines = parsePathData(d);
    return outlines.length ? { outlines, m, rule } : null;
  };
  if (fn === 'path') {
    const p = /^(?:(nonzero|evenodd)\s*,\s*)?(['"])(.*)\2$/is.exec(args);
    return p && shape(p[3], p[1]?.toLowerCase(), translation(bx, by));
  }
  if (fn === 'polygon') {
    const parts = args.split(',').map((s) => s.trim());
    const rule = /^(nonzero|evenodd)$/i.test(parts[0]) ? parts.shift().toLowerCase() : 'nonzero';
    const points = parts.map((part) => {
      const [px, py, ...more] = part.split(/\s+/), x = lengthPercentage(px, w), y = py === undefined ? null : lengthPercentage(py, h);
      return more.length || x === null || y === null ? null : [bx + x, by + y];
    });
    if (!points.length || points.includes(null)) return null;
    return points.length < 3 ? none : shape(`M${points.join(' L')}Z`, rule) ?? none;
  }
  const tokens = args.split(/\s+/).filter(Boolean);
  if (fn === 'inset') {
    const round = tokens.findIndex((s) => s.toLowerCase() === 'round'), sides = round < 0 ? tokens : tokens.slice(0, round);
    if (!sides.length || sides.length > 4) return null;
    const [t, r = t, b = t, l = r] = sides, inset = [lengthPercentage(t, h), lengthPercentage(r, w), lengthPercentage(b, h), lengthPercentage(l, w)];
    // Its corners' radii, as border-radius has them: up to four across, then after a slash up to four down.
    let radii = [[0, 0], [0, 0], [0, 0], [0, 0]];
    if (round >= 0) {
      const [across, down = across, extra] = tokens.slice(round + 1).join(' ').split('/').map((s) => s.trim().split(/\s+/).filter(Boolean));
      if (extra || !across?.length || across.length > 4 || !down.length || down.length > 4) return null;
      const four = ([a, b2 = a, c = a, d = b2], ref) => [a, b2, c, d].map((s) => lengthPercentage(s, ref));
      const rx = four(across, w), ry = four(down, h);
      if ([...rx, ...ry].some((v) => v === null || v < 0)) return null;
      radii = rx.map((v, i) => [v, ry[i]]);
    }
    if (inset.includes(null)) return null;
    const x = bx + inset[3], y = by + inset[0], iw = w - inset[1] - inset[3], ih = h - inset[0] - inset[2];
    if (iw <= 0 || ih <= 0) return none;
    // Radii that overlap shrink together, by the most any side needs.
    const [tl, tr, br, bl] = radii, f = Math.min(1, iw / (tl[0] + tr[0]), iw / (bl[0] + br[0]), ih / (tl[1] + bl[1]), ih / (tr[1] + br[1]));
    // (a corner with either radius 0 is square)
    const [[a, e], [b2, f2], [c, g], [d, k]] = radii.map(([u, v]) => (u && v ? [u * f, v * f] : [0, 0]));
    const arc = (rx, ry, ex, ey) => (rx ? `A${rx} ${ry} 0 0 1 ${ex} ${ey}` : '');
    return shape(`M${x + a} ${y}H${x + iw - b2}${arc(b2, f2, x + iw, y + f2)}V${y + ih - g}${arc(c, g, x + iw - c, y + ih)}`
      + `H${x + d}${arc(d, k, x, y + ih - k)}V${y + e}${arc(a, e, x + a, y)}Z`) ?? none;
  }
  // circle() and ellipse(): radii, then at a position (the center by default).
  const at = tokens.findIndex((s) => s.toLowerCase() === 'at'), radii = at < 0 ? tokens : tokens.slice(0, at);
  const center = at < 0 ? [w / 2, h / 2] : positionOf(tokens.slice(at + 1), w, h);
  if (!center) return null;
  const [cx, cy] = center;
  const radius = (s, near, far, ref) => {
    const word = s?.toLowerCase() ?? 'closest-side';
    const v = word === 'closest-side' ? near : word === 'farthest-side' ? far : lengthPercentage(s, ref);
    return v === null || v < 0 ? null : v;
  };
  const sidesX = [Math.abs(cx), Math.abs(w - cx)], sidesY = [Math.abs(cy), Math.abs(h - cy)];
  let rx, ry;
  if (fn === 'circle') {
    if (radii.length > 1) return null;
    rx = ry = radius(radii[0], Math.min(...sidesX, ...sidesY), Math.max(...sidesX, ...sidesY), Math.hypot(w, h) / Math.SQRT2);
  } else {
    if (radii.length !== 0 && radii.length !== 2) return null;
    rx = radius(radii[0], Math.min(...sidesX), Math.max(...sidesX), w);
    ry = radius(radii[1], Math.min(...sidesY), Math.max(...sidesY), h);
  }
  if (rx === null || ry === null) return null;
  return rx > 0 && ry > 0 ? shape(ellipseData(bx + cx, by + cy, rx, ry)) : none;
}

export function readSvgFile(text) {
  let doc;
  try {
    doc = new DOMParser().parseFromString(String(text ?? ''), 'image/svg+xml');
  } catch {
    fail();
  }
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== SVG || doc.getElementsByTagName('parsererror').length) fail();

  const rules = parseSheet([...doc.getElementsByTagNameNS(SVG, 'style')].map((s) => s.textContent).join('\n'));
  const left = new Set();
  let items = [], visits = 0, truncated = false, groups = 0;
  let unread = false; // something in a clip path being walked that it can't be read with: it's left out whole
  const byId = (id) => doc.getElementById(id);

  // An element's own declared values: presentation attributes, then the sheet, then its style attribute.
  const own = (el) => {
    const out = {};
    for (const name of Object.keys(INITIAL)) {
      const v = el.getAttribute(name);
      if (v !== null) out[name] = v.trim();
    }
    for (const rule of rules) {
      if (rule.tag && rule.tag !== el.localName) continue;
      if (!rule.ids.every((id) => el.id === id) || !rule.classes.every((c) => el.classList.contains(c))) continue;
      Object.assign(out, rule.decls);
    }
    return Object.assign(out, declarations(el.getAttribute('style')));
  };
  const computed = (el, parent) => {
    const declared = own(el), out = {};
    for (const [name, initial] of Object.entries(INITIAL)) {
      const v = declared[name];
      if (v === undefined || v === '') out[name] = NOT_INHERITED.has(name) || !parent ? initial : parent[name];
      else if (v === 'inherit') out[name] = parent ? parent[name] : initial;
      else out[name] = v;
    }
    return out;
  };
  const colorOf = (value, style) => {
    if (/^currentcolor$/i.test(value)) return colorOf(style.color, { color: 'black' });
    return cssColor(value);
  };
  // A gradient and those it takes from through href, nearest first (no loops, no deeper than uses go).
  const chainOf = (el) => {
    const chain = [el];
    for (let ref = el; chain.length <= MOST_USE_DEPTH;) {
      ref = href(ref)?.startsWith('#') && byId(href(ref).slice(1));
      if (!ref || !/Gradient$/.test(ref.localName) || chain.includes(ref)) break;
      chain.push(ref);
    }
    return chain;
  };
  // Its stops, [[offset, '#rrggbb'], ...]: the first in the chain that has any; offsets 0 to 1 and in order;
  // past MOST_STOPS, that many taken evenly.
  const stopsOf = (chain) => {
    const els = [...(chain.find((g) => [...g.children].some((c) => c.localName === 'stop'))?.children ?? [])].filter((c) => c.localName === 'stop');
    const gradientStyle = computed(chain[0], null);
    let last = 0;
    const stops = els.map((stop) => {
      const raw = stop.getAttribute('offset') ?? '0', pct = raw.trim().endsWith('%');
      const n = Number.parseFloat(raw);
      const offset = Math.max(last, Math.min(1, Math.max(0, Number.isFinite(n) ? (pct ? n / 100 : n) : 0)));
      last = offset;
      const style = computed(stop, gradientStyle);
      return [offset, colorOf(style['stop-color'], style) ?? '#000000'];
    });
    if (stops.length <= MOST_STOPS) return stops;
    return Array.from({ length: MOST_STOPS }, (_, i) => stops[Math.round((i * (stops.length - 1)) / (MOST_STOPS - 1))]);
  };
  // A gradient as a fill: its unit space carried into the element's (a linear one from (0, 0) to (1, 0) along
  // x1,y1 to x2,y2; a radial one's circle of radius 1 onto cx, cy, r), through gradientTransform and, for
  // objectBoundingBox, the element's box. One stop is its color; none, no paint; no length, the last stop's.
  // spreadMethod reflect and repeat come in as pad.
  const gradientFill = (el, box, ctx) => {
    const chain = chainOf(el), stops = stopsOf(chain);
    if (!stops.length) return null;
    if (stops.length === 1) return stops[0][1];
    const attr = (name) => chain.map((g) => g.getAttribute(name)).find((v) => v !== null) ?? null;
    const boxed = attr('gradientUnits') !== 'userSpaceOnUse';
    const b = boxed && box();
    if (boxed && (!b || b.x1 - b.x0 <= 0 || b.y1 - b.y0 <= 0)) return stops.at(-1)[1];
    const at = (name, fallback, ref) => {
      const v = attr(name) ?? fallback;
      return boxed ? (v.trim().endsWith('%') ? Number.parseFloat(v) / 100 : Number(v)) : length(v, ref) ?? 0;
    };
    let unit, f;
    if (el.localName === 'linearGradient') {
      const x1 = at('x1', '0%', ctx.vw), y1 = at('y1', '0%', ctx.vh), x2 = at('x2', '100%', ctx.vw), y2 = at('y2', '0%', ctx.vh);
      const dx = x2 - x1, dy = y2 - y1;
      if (!Number.isFinite(dx + dy) || Math.hypot(dx, dy) < 1e-9) return stops.at(-1)[1];
      unit = [dx, dy, -dy, dx, x1, y1];
    } else {
      const diagonal = Math.hypot(ctx.vw, ctx.vh) / Math.SQRT2;
      const cx = at('cx', '50%', ctx.vw), cy = at('cy', '50%', ctx.vh), r = at('r', '50%', diagonal);
      if (!Number.isFinite(cx + cy + r) || r <= 1e-9) return stops.at(-1)[1];
      const fx = attr('fx') === null ? cx : at('fx', '50%', ctx.vw), fy = attr('fy') === null ? cy : at('fy', '50%', ctx.vh);
      f = [(fx - cx) / r, (fy - cy) / r];
      const reach = Math.hypot(...f);
      if (reach > 0.99) f = f.map((v) => (v * 0.99) / reach); // SVG moves a focal point outside the circle onto it
      unit = [r, 0, 0, r, cx, cy];
    }
    let m = multiply(transformOf(attr('gradientTransform')), unit);
    if (boxed) m = multiply([b.x1 - b.x0, 0, 0, b.y1 - b.y0, b.x0, b.y0], m);
    return { type: el.localName === 'linearGradient' ? 'linear' : 'radial', stops, m, ...(f && { f }) };
  };
  // A fill or stroke: '#rrggbb', a gradient (box: the element's, for objectBoundingBox) or null.
  const paint = (value, style, initial, gradient = null) => {
    if (/^none$/i.test(value)) return null;
    const url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*(.*)$/i.exec(value);
    if (url) {
      const ref = byId(url[1]);
      if (ref && /Gradient$/.test(ref.localName)) {
        if (gradient) return gradientFill(ref, gradient.box, gradient.ctx);
        const [first] = stopsOf(chainOf(ref));
        return first ? first[1] : null;
      }
      if (ref?.localName === 'pattern') left.add('pattern');
      return url[2] ? paint(url[2], style, null) : null;
    }
    const c = colorOf(value, style);
    return c === undefined ? (initial && paint(initial, style, null)) : c;
  };

  // An element's outlines in its own units, or null.
  const outlinesOf = (el, vw, vh) => {
    const n = (name, ref) => length(el.getAttribute(name), ref) ?? 0;
    const diagonal = Math.hypot(vw, vh) / Math.SQRT2;
    const name = el.localName;
    let d;
    if (name === 'path') d = el.getAttribute('d');
    else if (name === 'rect') {
      const x = n('x', vw), y = n('y', vh), w = n('width', vw), h = n('height', vh);
      if (w <= 0 || h <= 0) return null;
      let rx = length(el.getAttribute('rx'), vw), ry = length(el.getAttribute('ry'), vh);
      rx = Math.min(Math.max(rx ?? ry ?? 0, 0), w / 2);
      ry = Math.min(Math.max(ry ?? rx ?? 0, 0), h / 2);
      d = rx && ry
        ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}`
          + `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    } else if (name === 'circle' || name === 'ellipse') {
      const cx = n('cx', vw), cy = n('cy', vh);
      let rx, ry;
      if (name === 'circle') rx = ry = n('r', diagonal);
      else {
        rx = length(el.getAttribute('rx'), vw);
        ry = length(el.getAttribute('ry'), vh);
        rx ??= ry ?? 0;
        ry ??= rx;
      }
      if (rx <= 0 || ry <= 0) return null;
      d = ellipseData(cx, cy, rx, ry);
    } else if (name === 'line') d = `M${n('x1', vw)} ${n('y1', vh)}L${n('x2', vw)} ${n('y2', vh)}`;
    else {
      const v = numbers(el.getAttribute('points'));
      if (v.length < 4) return null;
      d = `M${v.slice(0, v.length & ~1).join(' ')}${name === 'polygon' ? 'Z' : ''}`;
    }
    const outlines = parsePathData(d);
    return outlines.length ? outlines : null;
  };

  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const penOf = (style) => {
    const miter = Number(style['stroke-miterlimit']);
    return {
      cap: pick(style['stroke-linecap'], ['butt', 'round', 'square'], 'butt'),
      join: pick(style['stroke-linejoin'], ['miter', 'round', 'bevel'], 'miter'),
      miter: Number.isFinite(miter) && miter >= 1 ? Math.min(100, miter) : 4,
    };
  };
  const addItem = (el, ctx, style) => {
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return;
    if (items.length >= MOST_ITEMS) return void (truncated = true);
    const outlines = outlinesOf(el, ctx.vw, ctx.vh);
    if (!outlines) return;
    const diagonal = Math.hypot(ctx.vw, ctx.vh) / Math.SQRT2;
    const width = length(style['stroke-width'], diagonal) ?? 1;
    // A box's or a clip path's: the outlines alone, whatever paints them (a clip's with the area its own clip-path leaves);
    // a stroke box's with the stroke's pen, any stroke but none counting (a see-through one too), as Chromium has it.
    if (ctx.mode === 'box') return void items.push({ outlines, m: ctx.m, ...(ctx.stroked && width > 0 && !/^none$/i.test(style.stroke) && { pen: { width, ...penOf(style) } }) });
    if (ctx.mode === 'clip') return void items.push({ outlines, m: ctx.m, rule: pick(style['clip-rule'], ['nonzero', 'evenodd'], 'nonzero'), ...(ctx.clip && { area: ctx.clip }) });
    // A mask's: its fill, and whether it fades (an outline, less than opaque, more than a color: a pattern, a gradient,
    // markers), for maskClipsOf; a paint server isn't read, so nothing in it is said apart from the mask.
    if (ctx.mode === 'mask') {
      const url = /url\(/i.test(style.fill), fill = url || paint(style.fill, style, INITIAL.fill);
      const stroke = /url\(/i.test(style.stroke) || (width > 0 && !!paint(style.stroke, style, null));
      if (!fill && !stroke) return;
      const fades = url || stroke || ctx.faded || Number(style['fill-opacity']) !== 1 || alphaOf(/^currentcolor$/i.test(style.fill) ? style.color : style.fill) < 1
        || ['marker-start', 'marker-mid', 'marker-end'].some((k) => style[k] !== 'none');
      return void items.push({ outlines, m: ctx.m, rule: pick(style['fill-rule'], ['nonzero', 'evenodd'], 'nonzero'), fill, fades, ...(ctx.clip && { area: ctx.clip }) });
    }
    const box = () => {
      const [first, ...rest] = outlines;
      return localBounds({ points: first.points, closed: first.closed, more: rest.map((o) => [o.closed, o.points]) });
    };
    const fill = paint(style.fill, style, INITIAL.fill, { box, ctx }), stroke = width > 0 ? paint(style.stroke, style, null, { box, ctx }) : null;
    if (!fill && !stroke) return;
    if (stroke && style['stroke-dasharray'] !== 'none' && numbers(style['stroke-dasharray']).some((v) => v > 0)) left.add('dash');
    if (['marker-start', 'marker-mid', 'marker-end'].some((k) => style[k] !== 'none')) left.add('marker');
    items.push({
      outlines, m: ctx.m, fill, stroke, width: width > 0 ? width : 1,
      rule: pick(style['fill-rule'], ['nonzero', 'evenodd'], 'nonzero'), ...penOf(style),
      ...(ctx.group && { in: ctx.group }),
    });
  };

  // A viewport of w × h at (x, y), with el's viewBox, as nested svg and symbol make one.
  const viewport = (el, m, x, y, w, h) => {
    const vb = viewBoxOf(el);
    const inner = vb ? viewBoxMatrix(vb, w, h, el.getAttribute('preserveAspectRatio')) : IDENTITY;
    return { m: multiply(m, multiply(translation(x, y), inner)), vw: vb ? vb.w : w, vh: vb ? vb.h : h };
  };

  // A group's name: Inkscape's label, then data-name, then the id.
  const nameOf = (el) => (el.getAttributeNS(INKSCAPE, 'label') || el.getAttribute('data-name') || el.getAttribute('id') || '').trim();
  // run(ctx) draws what el holds in a group node of its own (named name), clips (clipsOf's or maskClipsOf's) its last
  // members, on top as Make clip has its clip, so they're picked by their outlines over what they clip; the node is dropped
  // when it holds nothing else, and folded away when it holds one thing and has no clips. Walking a clip path, a mask or a
  // box, there are no groups: run draws straight into the list.
  const grouped = (el, ctx, style, run, clips = null, name = nameOf(el)) => {
    if (ctx.mode) return run(ctx);
    const node = { group: true, id: ++groups, ...(ctx.group && { in: ctx.group }), ...(clips && { clipped: true }) }, at = items.length;
    if (name) node.name = name;
    items.push(node);
    run({ ...ctx, group: node.id });
    const members = items.slice(at + 1).filter((item) => item.in === node.id);
    if (!members.length) return void (items.length = at);
    for (const clip of clips ?? []) items.push({ ...clip, clip: true, in: node.id });
    if (clips || members.length > 1) return;
    items.splice(at, 1);
    if (node.in) members[0].in = node.in;
    else delete members[0].in;
  };

  const children = (el, ctx) => {
    const kids = [...el.children].filter((c) => c.namespaceURI === SVG);
    // A switch draws its first child with no extension asked for (Illustrator puts its own data first).
    const drawn = el.localName === 'switch' ? kids.filter((c) => !c.hasAttribute('requiredExtensions')).slice(0, 1) : kids;
    for (const child of drawn) draw(child, ctx);
  };
  const targetOf = (el) => href(el)?.startsWith('#') && byId(href(el).slice(1));
  // What's drawn in walk's own list, apart from the art's.
  const collect = (walk) => {
    const saved = items;
    items = [];
    walk();
    const got = items;
    items = saved;
    return got;
  };
  // An element's style as its ancestors give it, for one drawn only where it's used (a clip path).
  const styleOf = (el) => computed(el, el.parentElement?.namespaceURI === SVG ? styleOf(el.parentElement) : null);
  // The element's bounding box in own (its user space in the art's), as objectBoundingBox has it: its outlines', no
  // stroke, clip or mask (ctx: the one it's drawn under), or with stroked, its strokes' too; the outermost svg's is its
  // viewport, as Chromium has it. [w, 0, 0, h, x, y] (flat, with flat), or null when it's flat or has none.
  const boxOf = (el, own, ctx, { stroked = false, flat = false } = {}) => {
    if (el === root) return [ctx.vw, 0, 0, ctx.vh, 0, 0];
    const back = invert(own);
    if (!back.every(Number.isFinite)) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { outlines, m, pen } of collect(() => draw(el, { ...ctx, mode: 'box', clip: null, stroked }))) {
      const [first, ...rest] = outlines, to = multiply(back, m), b = curveBounds({ points: first.points, closed: first.closed, more: rest.map((o) => [o.closed, o.points]), m: to });
      const [sx0, sy0, sx1, sy1] = pen ? strokeExtent(outlines, to, pen) : [b.x0, b.y0, b.x1, b.y1];
      [x0, y0, x1, y1] = [Math.min(x0, b.x0, sx0), Math.min(y0, b.y0, sy0), Math.max(x1, b.x1, sx1), Math.max(y1, b.y1, sy1)];
    }
    return flat ? (x1 >= x0 && y1 >= y0 ? [x1 - x0, 0, 0, y1 - y0, x0, y0] : null) : x1 - x0 > 0 && y1 - y0 > 0 ? [x1 - x0, 0, 0, y1 - y0, x0, y0] : null;
  };
  // The clip path or mask (kind) url(#id) names, if it can be reached from ctx (no loops, no deeper than uses go).
  const referred = (value, kind, ctx) => {
    const url = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)$/i.exec(value), ref = url && byId(url[1]);
    return ref?.localName === kind && !ctx.chain.has(ref) && ctx.depth < MOST_USE_DEPTH ? ref : null;
  };
  // Clips' area together, each within its own clip-path's.
  const areaOfAll = (list) => list.reduce((area, item) => {
    const own = areaOf(item.outlines, item.m, item.rule);
    return united(area, item.area ? within(own, item.area) : own);
  }, noArea());
  // A clip-path's clips for el, drawn under ctx (own: el's user space in the art's): [] for one that hides it all, or
  // undefined when it can't be read. The shapes in the clip path (and uses of one; a group in it is nothing, as browsers
  // have it), each under its clip-rule, its units the box's for objectBoundingBox (the clip path's transform outside the
  // box's), each a clip with its whole transform. With its own clip-path, or a shape in it with one, it's one clip of its
  // region, in the art's units (the booleans, loaded by readySvg: without them, it can't be read).
  function clipsOf(value, el, own, ctx) {
    if (!/^url\(/i.test(value)) {
      const shape = cssShape(value, (kind) => {
        if (kind === 'view' || el === root) return [0, 0, ctx.vw, ctx.vh];
        const box = boxOf(el, own, ctx, { stroked: kind === 'stroke', flat: true });
        return box && [box[4], box[5], box[0], box[3]];
      });
      if (!shape) return undefined;
      return shape.outlines ? [{ ...shape, m: multiply(own, shape.m) }] : [];
    }
    const ref = referred(value, 'clipPath', ctx);
    if (!ref || styleOf(ref).display === 'none') return undefined; // one not displayed clips nothing, as Chromium has it
    let into = multiply(own, transformOf(ref.getAttribute('transform')));
    if (ref.getAttribute('clipPathUnits') === 'objectBoundingBox') {
      const box = boxOf(el, own, ctx);
      if (!box) return []; // a flat box hides what it's on
      into = multiply(into, box);
    }
    const chain = new Set(ctx.chain).add(ref), depth = ctx.depth + 1, style = styleOf(ref);
    const inner = { ...ctx, m: into, style, mode: 'clip', clip: null, group: undefined, chain, depth };
    const was = unread;
    unread = false;
    const list = collect(() => {
      for (const kid of ref.children) {
        if (kid.namespaceURI !== SVG) continue;
        // Text (or a use of it) can't be read as outlines: the whole clip path is left out, as browsers would clip to the
        // glyphs. An image (or a use of one) isn't a clip path's child to Chromium, which passes over it: the rest still clips.
        const named = kid.localName === 'use' ? targetOf(kid)?.localName : kid.localName;
        if (named === 'text') unread = true;
        else if (named === 'image') continue;
        else if (SHAPES.has(kid.localName) || (kid.localName === 'use' && SHAPES.has(targetOf(kid)?.localName))) draw(kid, inner);
      }
    });
    const spoiled = unread;
    unread = was;
    if (spoiled) return undefined;
    const above = style['clip-path'] !== 'none';
    if (!above && !list.some((item) => item.area)) return list;
    if (!booleansLoaded()) return undefined;
    let area = areaOfAll(list);
    if (above) {
      const more = clipRegion(style['clip-path'], el, own, { ...ctx, chain, depth });
      if (more === undefined) return undefined;
      area = within(area, more);
    }
    return isNoArea(area) ? [] : [{ outlines: outlinesOfArea(area), m: IDENTITY, rule: 'evenodd' }];
  }
  // clipsOf's clips as one area in the art's units, or undefined when they can't be read (the booleans not loaded too).
  function clipRegion(value, el, own, ctx) {
    if (!booleansLoaded()) return undefined;
    const clips = clipsOf(value, el, own, ctx);
    return clips && areaOfAll(clips);
  }
  // A mask's clips for el, as clipsOf's ([] for one that hides it all, undefined when it can't be read), when it only shows
  // or hides: within its rectangle (maskUnits, 10% round the box by default), its shapes (maskContentUnits) in order, each
  // white one showing what's under it and each black one hiding it under luminance (the default), each painted one showing
  // it under mask-type alpha. Shapes that show, wholly inside the rectangle, are the clips themselves, under their fill
  // rule; with black, a shape across the rectangle, or one with its own clip-path or mask, it's one clip of the region (the
  // booleans: without them, it can't be read). One that fades (gray, a gradient, an outline, less than opaque) can't.
  function maskClipsOf(value, el, own, ctx) {
    const ref = referred(value, 'mask', ctx);
    if (!ref || styleOf(ref).display === 'none') return undefined; // one not displayed masks nothing, as Chromium has it
    const attr = (name, fallback) => ref.getAttribute(name) ?? fallback;
    const boxed = attr('maskUnits') !== 'userSpaceOnUse', contentBoxed = attr('maskContentUnits') === 'objectBoundingBox';
    const box = boxed || contentBoxed ? boxOf(el, own, ctx) : IDENTITY;
    if (!box) return []; // a flat box shows nothing
    const at = (name, fallback, ref) => {
      const v = attr(name, fallback);
      return boxed ? (v.trim().endsWith('%') ? Number.parseFloat(v) / 100 : Number(v)) : length(v, ref);
    };
    const x = at('x', '-10%', ctx.vw), y = at('y', '-10%', ctx.vh), w = at('width', '120%', ctx.vw), h = at('height', '120%', ctx.vh);
    if (![x, y, w, h].every(Number.isFinite)) return undefined;
    if (w <= 0 || h <= 0) return [];
    const style = styleOf(ref), alpha = style['mask-type'] === 'alpha';
    const inner = { ...ctx, m: contentBoxed ? multiply(own, box) : own, style, mode: 'mask', clip: null, faded: false, group: undefined, chain: new Set(ctx.chain).add(ref), depth: ctx.depth + 1 };
    const was = unread;
    unread = false;
    const list = collect(() => children(ref, inner));
    const spoiled = unread;
    unread = was;
    const shows = (item) => alpha || item.fill === '#ffffff';
    if (spoiled || list.some((item) => item.fades || !(shows(item) || item.fill === '#000000'))) return undefined;
    // The rectangle as the unit square's place in the art.
    const rect = multiply(boxed ? multiply(own, box) : own, [w, 0, 0, h, x, y]), back = invert(rect);
    const inside = (item) => {
      if (!back.every(Number.isFinite)) return false;
      const [first, ...rest] = item.outlines, b = curveBounds({ points: first.points, closed: first.closed, more: rest.map((o) => [o.closed, o.points]), m: multiply(back, item.m) });
      return b.x0 >= -1e-6 && b.y0 >= -1e-6 && b.x1 <= 1 + 1e-6 && b.y1 <= 1 + 1e-6;
    };
    if (list.every((item) => shows(item) && !item.area && inside(item))) return list.map(({ outlines, m, rule }) => ({ outlines, m, rule }));
    if (!booleansLoaded()) return undefined;
    const corner = (px, py) => [px, py, 0, 0, 0, 0];
    let area = noArea();
    for (const item of list) area = (shows(item) ? united : without)(area, areaOfAll([item]));
    area = within(area, areaOf([{ closed: true, points: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] }], rect, 'nonzero'));
    return isNoArea(area) ? [] : [{ outlines: outlinesOfArea(area), m: IDENTITY, rule: 'evenodd' }];
  }
  // maskClipsOf's clips as one area, as clipRegion's.
  function maskRegion(value, el, own, ctx) {
    if (!booleansLoaded()) return undefined;
    const clips = maskClipsOf(value, el, own, ctx);
    return clips && areaOfAll(clips);
  }
  // An element's clip-path's clips and its mask's in art (own: its user space in the art's), each null when there's none or
  // it can't be read (and said), or false when either hides it all (the mask isn't read then).
  const cutsOf = (el, style, own, ctx) => {
    const read = (value, kind, of) => {
      if (value === 'none') return null;
      const got = of(value, el, own, ctx);
      if (got === undefined) left.add(kind);
      return got ?? null;
    };
    const clips = read(style['clip-path'], 'clip', clipsOf);
    if (clips && !clips.length) return false;
    const masks = read(style.mask, 'mask', maskClipsOf);
    return masks && !masks.length ? false : { clips, masks };
  };
  // run(ctx) in el's own group, clipped by its clips (cuts: cutsOf's, or none), its mask's a group of their own inside it.
  const wrapped = (el, ctx, style, run, cuts) => (cuts?.clips && cuts.masks
    ? grouped(el, ctx, style, (inner) => grouped(el, inner, style, run, cuts.masks, ''), cuts.clips)
    : grouped(el, ctx, style, run, cuts?.clips ?? cuts?.masks ?? null));

  // One element, under ctx: { m, style, vw, vh, chain (the elements drawing it), depth (uses deep), group (the group node
  // it's in), mode (undefined for the art, 'box', 'clip' or 'mask' for what's walked to find one: boxOf, clipsOf,
  // maskClipsOf; none has groups, and a box's has no clips or masks), clip (in a clip path or a mask, the area its own
  // clip-path, and in a mask its own mask, leave, or null), faded (in a mask, under an opacity) }.
  function draw(el, ctx) {
    if (truncated || ++visits > MOST_VISITS) return void (truncated = true);
    const name = el.localName;
    if (UNDRAWN.has(name)) return;
    // What can't come in: said, or in a clip path or a mask, the whole of it left out.
    const unreadable = (kind) => {
      if (ctx.mode === 'clip' || ctx.mode === 'mask') unread = true;
      else if (!ctx.mode) left.add(kind);
    };
    if (LEFT[name]) return unreadable(LEFT[name]);
    const style = computed(el, ctx.style);
    if (style.display === 'none') return;
    if (style.filter !== 'none' && ctx.mode !== 'clip') unreadable('filter'); // a clip path's shapes are only outlines
    const m = multiply(ctx.m, transformOf(el.getAttribute('transform')));
    const chain = new Set(ctx.chain).add(el), next = { ...ctx, m, style, chain };
    let cuts = null;
    if (ctx.mode !== 'box') {
      // A use's are in its user space with its x and y, as browsers have them.
      const own = name === 'use' ? multiply(m, translation(length(el.getAttribute('x'), ctx.vw) ?? 0, length(el.getAttribute('y'), ctx.vh) ?? 0)) : m;
      if (ctx.mode) {
        // In a clip path or a mask: the area its clip-path leaves, and in a mask its mask (as Chromium has it, a clip path's
        // shapes have none).
        for (const [value, region] of [[style['clip-path'], clipRegion], [ctx.mode === 'mask' ? style.mask : 'none', maskRegion]]) {
          if (value === 'none') continue;
          const area = region(value, el, own, ctx);
          if (area === undefined) return void (unread = true);
          next.clip = next.clip ? within(next.clip, area) : area;
          if (isNoArea(next.clip)) return;
        }
        if (ctx.mode === 'mask' && Number(style.opacity) !== 1) next.faded = true;
      } else if (!(cuts = cutsOf(el, style, own, ctx))) return;
    }
    if (SHAPES.has(name) || name === 'switch') {
      const run = (inner) => (name === 'switch' ? children(el, inner) : addItem(el, inner, style));
      return cuts?.clips || cuts?.masks ? wrapped(el, next, style, run, cuts) : run(next);
    }
    if (name === 'g' || name === 'a') return wrapped(el, next, style, (inner) => children(el, inner), cuts);
    if (name === 'svg') {
      const at = viewport(el, m, length(el.getAttribute('x'), ctx.vw) ?? 0, length(el.getAttribute('y'), ctx.vh) ?? 0,
        length(el.getAttribute('width') ?? '100%', ctx.vw) ?? ctx.vw, length(el.getAttribute('height') ?? '100%', ctx.vh) ?? ctx.vh);
      return wrapped(el, next, style, (inner) => children(el, { ...inner, ...at }), cuts);
    }
    if (name === 'use') {
      const target = targetOf(el);
      if (!target || chain.has(target) || ctx.depth >= MOST_USE_DEPTH) return;
      const x = length(el.getAttribute('x'), ctx.vw) ?? 0, y = length(el.getAttribute('y'), ctx.vh) ?? 0;
      const used = { ...next, depth: ctx.depth + 1 };
      if (target.localName === 'symbol') {
        const symbolStyle = computed(target, style);
        if (symbolStyle.display === 'none') return;
        const w = length(el.getAttribute('width') ?? '100%', ctx.vw) ?? ctx.vw, h = length(el.getAttribute('height') ?? '100%', ctx.vh) ?? ctx.vh;
        return wrapped(el, used, style, (inner) => children(target, { ...inner, style: symbolStyle, chain: new Set(chain).add(target), ...viewport(target, m, x, y, w, h) }), cuts);
      }
      return wrapped(el, used, style, (inner) => draw(target, { ...inner, m: multiply(m, translation(x, y)) }), cuts);
    }
    unreadable('other');
  }

  // The art's size: the viewBox's (in width and height when they're given, a percentage meaning the viewBox's),
  // or the width and height; with neither, the art's own bounds.
  const vb = viewBoxOf(root), absolute = (name) => length(root.getAttribute(name));
  let width = absolute('width'), height = absolute('height'), m = IDENTITY, vw = width ?? 300, vh = height ?? 150;
  if (vb) {
    const w = width ?? (height ? (height * vb.w) / vb.h : vb.w), h = height ?? (width ? (width * vb.h) / vb.w : vb.h);
    [width, height, m, vw, vh] = [w, h, viewBoxMatrix(vb, w, h, root.getAttribute('preserveAspectRatio')), vb.w, vb.h];
  }
  const rootStyle = computed(root, null);
  if (rootStyle.filter !== 'none') left.add('filter');
  if (rootStyle.display !== 'none') {
    // The outermost svg's clip-path and mask are in its viewport (the art's units, before the viewBox; its box, the
    // viewport's), and clip a group of everything, which fitSvg makes the file's.
    const ctx = { m, style: rootStyle, vw, vh, chain: new Set([root]), depth: 0 }, run = (inner) => children(root, inner);
    const cuts = cutsOf(root, rootStyle, IDENTITY, { ...ctx, m: IDENTITY, vw: width ?? vw, vh: height ?? vh });
    if (cuts?.clips || cuts?.masks) wrapped(root, ctx, rootStyle, run, cuts);
    else if (cuts) run(ctx);
  }

  if (!vb && (width === null || height === null)) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const item of items.filter((i) => !i.group && !i.clip)) {
      const [a, b, c, d, e, f] = item.m;
      for (const { points } of item.outlines) {
        for (const [x, y, ix, iy, ox, oy] of points) {
          for (const [px, py] of [[x, y], [x + ix, y + iy], [x + ox, y + oy]]) {
            const wx = a * px + c * py + e, wy = b * px + d * py + f;
            [x0, y0, x1, y1] = [Math.min(x0, wx), Math.min(y0, wy), Math.max(x1, wx), Math.max(y1, wy)];
          }
        }
      }
    }
    if (!items.some((i) => !i.group && !i.clip)) [x0, y0, x1, y1] = [0, 0, 0, 0];
    for (const item of items.filter((i) => !i.group)) item.m = multiply(translation(-x0, -y0), item.m);
    [width, height] = [x1 - x0, y1 - y0];
  }
  return { width, height, items, left, truncated };
}

// What was left out of art, said, with how to bring text in; '' when nothing was.
export const svgLeftOut = (left) => (left.size
  ? t('vector.svgLeftOut', { kinds: [...left].map((kind) => t(`vector.svgKinds.${kind}`)).join(', ') }) + (left.has('text') ? ` ${t('vector.svgTextHint')}` : '')
  : '');

// Art as it comes in where there's room for `room` more records (groups count, as shapes do) and the group stepped into
// is `depth` deep (0: none): everything in one group, the file's (marked file: true) unless the file is one group (it
// is the file's, its clip kept) or one shape; then, folded into the group above, the groups that don't fit: the
// deepest first, the file's group last, while the records are more than room, and every one past MOST_GROUP_DEPTH. Past
// room with every other group folded, the clipped ones too, innermost first. A clipped one folded loses its clips, and the
// art's left says so. Pure.
export function fitSvg(art, room, depth) {
  let items = art.items.map((item) => ({ ...item }));
  const left = new Set(art.left), top = items.filter((item) => !item.in);
  if (top.length === 1 && top[0].group) top[0].file = true;
  else if (top.length > 1) {
    const id = items.reduce((most, item) => Math.max(most, item.id ?? 0), 0) + 1;
    for (const item of top) item.in = id;
    items = [{ group: true, id, file: true }, ...items];
  }
  const groups = items.filter((item) => item.group), byId = new Map(groups.map((group) => [group.id, group])), level = new Map(), folded = new Set();
  for (const group of groups) level.set(group.id, group.in ? level.get(group.in) + 1 : 1); // a group comes after its own
  const clipsIn = new Map();
  for (const item of items) if (item.clip) clipsIn.set(item.in, (clipsIn.get(item.in) ?? 0) + 1);
  let records = items.length;
  const fold = (group) => {
    if (group.clipped) left.add('clip');
    folded.add(group.id);
    records -= 1 + (clipsIn.get(group.id) ?? 0); // its clips go with it
  };
  for (const group of groups) if (level.get(group.id) > MOST_GROUP_DEPTH - depth) fold(group);
  // A clip over a shape's limits can't be kept: its group is folded, its clips dropped and said, never the file refused.
  for (const clip of items) {
    const group = clip.clip && byId.get(clip.in);
    if (group && !folded.has(group.id) && (clip.outlines.length > MOST_OUTLINES || clip.outlines.reduce((n, o) => n + o.points.length, 0) > MOST_POINTS)) fold(group);
  }
  const innermost = (list) => list.filter((group) => !folded.has(group.id)).sort((a, b) => level.get(b.id) - level.get(a.id));
  for (const group of [...innermost(groups.filter((g) => !g.clipped)), ...innermost(groups.filter((g) => g.clipped))]) {
    if (records <= room) break;
    fold(group);
  }
  items = items.filter((item) => (item.group ? !folded.has(item.id) : !(item.clip && folded.has(item.in))));
  for (const item of items) {
    while (folded.has(item.in)) item.in = byId.get(item.in).in;
    if (!item.in) delete item.in;
  }
  return { ...art, items, left };
}

// Why read art (as fitSvg leaves it) can't come in where there's room for `room` more records, said (the shapes it draws
// counted, its groups and clips not), null when it can.
export function svgRefusal(art, room) {
  const leaves = art.items.filter((item) => !item.group), shapes = leaves.filter((item) => !item.clip); // the shapes drawn
  if (!art.truncated && !shapes.length) return `${t('vector.svgEmpty')} ${svgLeftOut(art.left)}`.trim();
  let points = 0, outlines = 0;
  for (const item of leaves) {
    points = Math.max(points, item.outlines.reduce((n, o) => n + o.points.length, 0));
    outlines = Math.max(outlines, item.outlines.length);
  }
  if (!art.truncated && art.items.length <= room && points <= MOST_POINTS && outlines <= MOST_OUTLINES) return null;
  return t('vector.svgTooBig', { shapes: art.truncated ? `${shapes.length}+` : shapes.length, points, mostShapes: room, mostPoints: MOST_POINTS });
}
