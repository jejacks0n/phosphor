// An SVG's art brought in as shapes: fitted to the canvas, its transforms baked into the points, one undo step,
// selected; and it looks as the browser draws the same file.
import { test, expect, vi, afterEach } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { toastMessage } from '@/composables/useToast';
import { IDENTITY, MOST_POINTS, MOST_SHAPES, outlines, scaling, stacked, transformed, worldPoints } from '@/document/shapes.js';
import { isGroup, MOST_GROUP_DEPTH } from '@/document/groups.js';
import ShapeLayer from '@/document/ShapeLayer.js';
import { placeFollowers } from '@/document/followers.js';
import { readSvgFile, readySvg } from '@/lib/SvgFile.js';
import vselect from '@/tools/vselect.js';
import { font8 } from '../support/blockFonts.js';
import rose from '../fixtures/svg/rose-mark.svg?raw';
import mark from '../fixtures/svg/belle-verriere-mark.svg?raw';
import logo from '../fixtures/svg/belle-verriere-logo.svg?raw';
import gradients from '../fixtures/svg/gradients.svg?raw';
import clips from '../fixtures/svg/clips-and-masks.svg?raw';
import maya from '../../docs/qa/personas/maya.svg?raw';
import walt from '../../docs/qa/personas/walt.svg?raw';
import { booleansLoaded } from '@/lib/shapeBooleans.js';

vi.mock('@/lib/shapeBooleans.js', { spy: true });
afterEach(() => vi.mocked(booleansLoaded).mockRestore());
const noBooleans = () => vi.mocked(booleansLoaded).mockReturnValue(false); // as if paper.js never loaded, whatever ran before

const svg = (body, attrs = 'viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

async function blank(cols = 160, rows = 200, font = null) {
  const app = await createTestApp();
  if (font) await app.project.setDrawingFont(font);
  await app.project.setBlankCanvas({ withLayer: true, cols, rows });
  return app;
}

// The fit the import should make: art bigger than the canvas (less 2 grid pixels each side) scaled down into it,
// proportions kept; centered either way.
function fitOf(art, cols, rows) {
  const s = Math.min(1, (cols - 4) / art.width, (rows - 4) / art.height);
  return { s, x: (cols - art.width * s) / 2, y: (rows - art.height * s) / 2 };
}

const white = (w, h) => {
  const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  return ctx;
};

// A ring across the edge of the circle it's clipped to, and the clip a union of two pieces that abut off whole pixels:
// two rectangles side by side, and two triangles on a diagonal (whose boxes overlap: the faint seam ShapeLayer leaves).
const ring = svg('<clipPath id="o"><circle cx="50" cy="50" r="40"/></clipPath><circle cx="50" cy="50" r="40" fill="none" stroke="#203040" stroke-width="10" clip-path="url(#o)"/>');
const abutting = svg(`<clipPath id="bars"><rect x="5.3" y="5.3" width="20.35" height="40"/><rect x="25.65" y="5.3" width="19.7" height="40"/></clipPath>
  <clipPath id="halves"><path d="M55.3 5.3 L95.3 5.3 L95.3 45.3 Z"/><path d="M55.3 5.3 L95.3 45.3 L55.3 45.3 Z"/></clipPath>
  <rect width="50" height="50" fill="#203040" clip-path="url(#bars)"/><rect x="50" width="50" height="50" fill="#203040" clip-path="url(#halves)"/>`, 'viewBox="0 0 100 50"');
// A file imported looks as the browser draws it. ready: readySvg first, as Open and a drop do, for what needs a region.
const yardstick = (name, text, ready = false) => {
  test(`each yardstick, imported, looks as the browser draws it: ${name}`, async () => {
    if (ready) await readySvg(text);
    const { project } = await blank();
    const K = 4, W = project.cols * K, H = project.rows * K;
    toastMessage.value = null;
    const keys = project.addSvg(text);
    expect(keys.length).toBeGreaterThan(0);
    expect(toastMessage.value).toBeNull(); // nothing left out
    const ours = white(W, H), layer = new ShapeLayer(null); // drawn as the app draws them: clips cut what they're over
    layer.grid(project.cols, project.rows, K);
    layer.set(placeFollowers(project.shapes, project.pixelAspect), null, project.pixelAspect);
    layer.sync();
    ours.drawImage(layer.canvas, 0, 0);

    const art = readSvgFile(text), fit = fitOf(art, project.cols, project.rows);
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    await img.decode();
    const theirs = white(W, H);
    theirs.drawImage(img, fit.x * K, fit.y * K, art.width * fit.s * K, art.height * fit.s * K);
    URL.revokeObjectURL(img.src);

    const a = ours.getImageData(0, 0, W, H).data, b = theirs.getImageData(0, 0, W, H).data;
    let differ = 0, inked = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) > 64 || Math.abs(a[i + 1] - b[i + 1]) > 64 || Math.abs(a[i + 2] - b[i + 2]) > 64) differ++;
      if (b[i] < 128) inked++;
    }
    expect(inked / (W * H)).toBeGreaterThan(0.01); // the browser drew something to compare with
    if (name === 'gradients') {
      expect([...project.shapes.values()].filter((shape) => typeof shape.fill === 'object')).toHaveLength(4);
      expect([...project.shapes.values()].filter((shape) => shape.stroke && typeof shape.stroke === 'object')).toHaveLength(1);
    }
    // Under 0.1%: started at 1.5%, and they differ by 0.03% at most, at edges.
    expect(differ / (W * H)).toBeLessThan(0.001);
  });
};
for (const [name, text] of [['rose', rose], ['mark', mark], ['logo', logo], ['gradients', gradients],
  ['Maya, clipped to a circle', maya], ['Walt, clipped to a circle, his strokes in it', walt], ['a ring across a circle clip', ring],
  ['two clips that abut off whole pixels', abutting],
  ['an image in a clip path, passed over as the rest clips', svg('<clipPath id="c"><rect width="50" height="50"/><image href="x.png" width="100" height="100"/></clipPath><rect width="100" height="100" fill="#203040" clip-path="url(#c)"/>')]]) yardstick(name, text);

// CSS shapes as a clip-path, none needing the booleans: each function on the left in the box Chromium takes when none is
// named (the stroke's: these are stroked so it shows), on the right in a box named.
const CSS_PAINT = 'fill="#7a2a20" stroke="#203040" stroke-width="16"'; // both dark, so both count as drawn
const twoCss = (left, right, extra = '') => svg(`<rect x="15" y="15" width="70" height="70" ${CSS_PAINT} ${extra} style="clip-path: ${left}"/>
  <rect x="115" y="15" width="70" height="70" ${CSS_PAINT} ${extra} style="clip-path: ${right}"/>`, 'viewBox="0 0 200 100"');
for (const [name, text] of [
  ['a CSS inset, its box the stroke\'s, and the fill\'s', twoCss('inset(10%)', 'inset(10%) fill-box')],
  ['a CSS inset in the viewport\'s box, and in border-box and content-box', svg(`<rect x="15" y="15" width="70" height="70" ${CSS_PAINT} transform="translate(5 5)" style="clip-path: inset(10% 60% 10% 10%) view-box"/>
    <rect x="115" y="15" width="70" height="70" ${CSS_PAINT} style="clip-path: inset(10%) border-box"/><rect x="115" y="15" width="70" height="70" ${CSS_PAINT} style="clip-path: inset(10%) content-box"/>`, 'viewBox="0 0 200 100"')],
  ['a CSS inset with round corners, and corners that overlap shrunk together', twoCss('inset(5% 10% 15% round 20% / 10px)', 'inset(10px round 40px 30px 20px) fill-box')],
  ['a CSS circle', twoCss('circle(40% at 40% 60%)', 'circle(closest-side at 30% 40%) fill-box')],
  ['a CSS ellipse', twoCss('ellipse(30% 40% at right 10px bottom 40%)', 'ellipse(closest-side farthest-side at 30%) view-box')],
  ['a CSS polygon, evenodd, and nonzero over clip-rule', twoCss('polygon(evenodd, 50% 0%, 79% 90%, 2% 35%, 98% 35%, 21% 90%)', 'polygon(50% 0%, 79% 90%, 2% 35%, 98% 35%, 21% 90%) fill-box', 'clip-rule="evenodd"')],
  ['a CSS path', twoCss('path(evenodd, \'M10 10H70V70H10Z M30 30H50V50H30Z\')', 'path(\'M0 0C40 0 60 60 60 30L30 60Z\') fill-box')],
  // A stroke box isn't the fill's grown by half the stroke: a butt cap stops at the line's end, a miter reaches past.
  ['a CSS inset on a butt-capped line and a mitered triangle', svg(`<path d="M15 50H85" fill="none" stroke="#203040" stroke-width="16" style="clip-path: inset(10%)"/>
    <path d="M115 85L150 15L185 85Z" ${CSS_PAINT} style="clip-path: inset(10%)"/>`, 'viewBox="0 0 200 100"')],
  // A flat box (the line's fill box, 70 by 0) is worked out as any other: the circle is of 70 / √2, and cuts the line's ends.
  ['a CSS circle on a line\'s flat fill box', svg('<path d="M15 50H85" fill="none" stroke="#203040" stroke-width="16" clip-path="circle(50%) fill-box"/>')],
  ['a CSS inset on a group', svg(`<g style="clip-path: inset(10%)"><rect x="5" y="5" width="40" height="40" ${CSS_PAINT}/><rect x="55" y="55" width="40" height="40" fill="#203040"/></g>`)],
  ['a CSS inset on the outermost svg', svg('<rect x="10" y="10" width="200" height="200" fill="#203040"/><circle cx="110" cy="110" r="60" fill="#e2604f"/>', 'viewBox="10 10 200 200" width="100" height="100" style="clip-path: inset(10% 20% 30% 40%)"')],
]) yardstick(name, text);

test('big art fits inside the canvas and small art keeps its size, centered', async () => {
  const { project } = await blank();
  const box = (key) => {
    const xs = [], ys = [];
    for (const { points } of outlines(project.shapes.get(key))) for (const [x, y] of points) xs.push(x) && ys.push(y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const [small] = project.addSvg(svg('<rect width="40" height="20"/>', 'viewBox="0 0 40 20"'));
  expect(box(small)).toEqual([60, 90, 100, 110]);
  expect(project.shapes.get(small).m).toEqual(IDENTITY);
  const [big] = project.addSvg(svg('<rect width="1000" height="500"/>', 'viewBox="0 0 1000 500"'));
  expect(box(big)).toEqual([2, 61, 158, 139]);
  const [tall] = project.addSvg(svg('<rect x="100" width="100" height="1000"/>', 'viewBox="100 0 100 1000"'));
  expect(box(tall)).toEqual([70.2, 2, 89.8, 198]);
});

test('in an 8×8 font an imported square SVG is twice as many grid rows as columns', async () => {
  const imported = async (font, body, viewBox) => {
    const { project } = await blank(160, 200, font);
    const [key] = project.addSvg(svg(body, `viewBox="${viewBox}"`));
    const xs = [], ys = [];
    for (const { points } of outlines(project.shapes.get(key))) {
      for (const [x, y] of points) {
        xs.push(x);
        ys.push(y);
      }
    }
    return [project.pixelAspect, project.cols, project.rows, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]];
  };
  const square = '<rect width="10" height="10"/>';
  expect(await imported(font8, square, '0 0 10 10')).toEqual([0.5, 160, 200, [75, 90, 85, 110]]);
  expect(await imported(null, square, '0 0 10 10')).toEqual([1, 160, 200, [75, 95, 85, 105]]);
  // Too tall for the grid on screen: scaled down by the rows, 196 grid pixels down and half that across.
  expect(await imported(font8, '<rect width="100" height="100"/>', '0 0 100 100')).toEqual([0.5, 160, 200, [31, 2, 129, 198]]);
});

test('in an 8×8 font an imported stroke is s × its width on screen', async () => {
  const width = async (font) => {
    const { project } = await blank(160, 200, font);
    const [key] = project.addSvg(svg('<path d="M0 0 L100 100" stroke="red" stroke-width="6"/>'));
    return [project.pixelAspect, project.shapes.get(key).width];
  };
  // 100 × 100 art in 160 × 200 grid pixels, half as tall as wide on screen: s = 196 × 0.5 / 100 = 0.98. The width is
  // drawn in screen units (a grid pixel across), so the stroke is s × its width every way on screen.
  const [aspect, eight] = await width(font8);
  expect(aspect).toBe(0.5);
  expect(eight).toBeCloseTo(0.98 * 6, 9);
  expect(await width(null)).toEqual([1, 6]); // s = 1
});

test('in an 8×8 font an imported SVG\'s own rotation turns on screen: a turned square is a square diamond there', async () => {
  const { project } = await blank(160, 200, font8);
  const [key] = project.addSvg(svg('<rect width="10" height="10" transform="rotate(45 5 5)"/>', 'viewBox="0 0 10 10"'));
  const points = worldPoints(project.shapes.get(key)), xs = points.map((p) => p.x), ys = points.map((p) => p.y * 0.5);
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 6);
});

test('transforms are baked into the points, and the curves\' handles with them', async () => {
  const { project } = await blank();
  const [key] = project.addSvg(svg('<path d="M0 0 C10 0 20 10 20 20" transform="translate(30 40) scale(2 1)" stroke="black" fill="none"/>', 'viewBox="0 0 100 100"'));
  const shape = project.shapes.get(key);
  expect(shape.m).toEqual(IDENTITY);
  // The 100×100 art is centered in 160×200: (30, 50) in; the path at (30, 40) and twice as wide.
  expect(shape.points).toEqual([[60, 90, 0, 0, 20, 0, 0], [100, 110, 0, -10, 0, 0, 0]]);
});

test('stroke widths scale once with the fit, and not after', async () => {
  const { project } = await blank();
  project.addSvg(mark);
  const art = readSvgFile(mark), { s } = fitOf(art, project.cols, project.rows);
  const [first] = [...project.shapes].find(([, record]) => !isGroup(record)), shape = project.shapes.get(first);
  expect(shape.width).toBeCloseTo(13 * s, 1);
  expect(shape).toMatchObject({ stroke: '#000000', fill: null, rule: 'evenodd' });
  expect(shape.cap).toBeUndefined(); // round, the default
  project.updateShapes([[first, transformed(shape, scaling(2, 2))]]);
  expect(project.shapes.get(first).width).toBe(shape.width);
  // Thin and thick lines stay in the widths a shape can have.
  const [thin, thick] = project.addSvg(svg('<path d="M0 0 L100 0" stroke="red" stroke-width="0.01"/><path d="M0 50 L100 50" stroke="red" stroke-width="500"/>')).filter((key) => !isGroup(project.shapes.get(key)));
  expect([project.shapes.get(thin).width, project.shapes.get(thick).width]).toEqual([0.5, 64]);
});

test('an import is one undo step, selected, on top, with Vector select', async () => {
  const { project, workspace } = await blank();
  const first = project.addSvg(svg('<rect width="10" height="10"/>'))[0];
  workspace.setActiveTool('pen');
  const keys = project.addSvg(rose);
  expect(keys).toHaveLength(7); // the file's group and its six paths
  expect(workspace.vectorSelected).toEqual([keys[0]]);
  expect(workspace.activeTool).toBe('vselect');
  const order = stacked(project.shapes).map(([k]) => k);
  expect(order).toEqual([first, ...keys]); // on top, in the file's order
  project.undo();
  expect([...project.shapes.keys()]).toEqual([first]);
  project.redo();
  expect(project.shapes.size).toBe(8);
});

test('past the limits, nothing comes in, and it says by how much', async () => {
  const { project } = await blank();
  const many = svg(Array.from({ length: MOST_SHAPES + 5 }, (_, i) => `<rect x="${i % 100}" width="1" height="1"/>`).join(''));
  toastMessage.value = null;
  expect(project.addSvg(many)).toEqual([]);
  expect(project.shapes.size).toBe(0);
  expect(toastMessage.value).toContain(String(MOST_SHAPES + 5));
  expect(toastMessage.value).toContain(String(MOST_SHAPES));
  const long = svg(`<path d="M0 0 ${Array.from({ length: MOST_POINTS + 10 }, (_, i) => `L${i % 100} ${(i * 7) % 100}`).join(' ')}"/>`);
  expect(project.addSvg(long)).toEqual([]);
  expect(project.shapes.size).toBe(0);
  expect(toastMessage.value).toContain(String(MOST_POINTS + 11));
  expect(project.canUndo).toBe(false);
});

test('a file that fans out says it is too big, by at least how much', async () => {
  const { project } = await blank();
  let defs = '<g id="u0">' + '<rect width="1" height="1"/>'.repeat(10) + '</g>';
  for (let i = 1; i <= 7; i++) defs += `<g id="u${i}">` + `<use href="#u${i - 1}"/>`.repeat(10) + '</g>';
  toastMessage.value = null;
  expect(project.addSvg(svg(`<defs>${defs}</defs><use href="#u7"/>`))).toEqual([]);
  expect(toastMessage.value).toMatch(/\d+\+ shapes/);
  expect(project.shapes.size).toBe(0);
});

test('a high miter limit comes in as 100, and the shape with it', async () => {
  const { project } = await blank();
  const [key] = project.addSvg(svg('<path d="M0 0L10 10L0 20" stroke="red" fill="none" stroke-miterlimit="200"/>'));
  expect(project.shapes.get(key).miter).toBe(100);
});

test('Open checks an SVG before the drawing goes: too big or empty, the drawing stays', async () => {
  const { project } = await blank(40, 30);
  const [kept] = project.addSvg(svg('<rect width="10" height="10"/>'));
  const many = svg(Array.from({ length: MOST_SHAPES + 5 }, (_, i) => `<rect x="${i % 100}" width="1" height="1"/>`).join(''));
  for (const text of [many, svg('<text>Hi</text>')]) {
    toastMessage.value = null;
    await project.openSvgFile(new File([text], 'big.svg', { type: 'image/svg+xml' }));
    expect(toastMessage.value).toBeTruthy();
    expect([project.cols, project.rows]).toEqual([40, 30]);
    expect([...project.shapes.keys()]).toEqual([kept]);
  }
});

test('what was left out is said, with how to bring text in; an SVG with nothing to bring says so', async () => {
  const { project } = await blank();
  toastMessage.value = null;
  project.addSvg(svg('<rect width="10" height="10"/><text>Hi</text><image href="x.png" width="5" height="5"/>'));
  expect(toastMessage.value).toMatch(/text/i);
  expect(toastMessage.value).toMatch(/image/i);
  expect(toastMessage.value).toMatch(/curves|paths/i);
  toastMessage.value = null;
  expect(project.addSvg(svg('<text>Hi</text>'))).toEqual([]);
  expect(toastMessage.value).toMatch(/curves|paths/i);
  expect(project.shapes.size).toBe(1);
});

const groupsOf = (project) => [...project.shapes].filter(([, record]) => isGroup(record));
const membersOf = (project, key) => [...project.shapes].filter(([, record]) => record.in === key).map(([k]) => k);
const two = '<rect width="10" height="10"/><rect x="20" width="10" height="10"/>';

test('an SVG lands as one group named after the file, its groups inside it', async () => {
  const { project, workspace } = await blank();
  const text = svg(`<g id="Layer 1">${two}<g id="inner">${two}</g><g>${two}</g></g>`);
  project.addSvg(text, 'Logo.svg');
  const tops = [...project.shapes].filter(([, record]) => isGroup(record) && !record.in);
  expect(tops.map(([, record]) => record.name)).toEqual(['Logo']); // not Layer 1: the lone group is the file's
  expect(workspace.vectorSelected).toEqual([tops[0][0]]);
  const keys = [tops[0][0]];
  const inner = membersOf(project, keys[0]).map((key) => project.shapes.get(key)).filter(isGroup);
  expect(inner.map((record) => record.name)).toEqual(['inner', 'Group 1']);
  expect(project.shapes.size).toBe(1 + 2 + 2 + 2 + 2);
  expect(project.shapes.get(keys[0]).m).toEqual(IDENTITY);
  project.undo();
  expect(project.shapes.size).toBe(0);
  project.redo();
  expect(project.shapes.size).toBe(9);

  const lone = project.addSvg(svg('<rect width="10" height="10"/>'), 'One.svg');
  expect(lone).toHaveLength(1);
  expect(isGroup(project.shapes.get(lone[0]))).toBe(false);
  expect(project.shapes.get(lone[0]).in).toBeUndefined();

  const inkscape = svg(`<g inkscape:label="Layer 1" id="layer1">${two}</g>`, 'viewBox="0 0 100 100" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"');
  project.addSvg(inkscape, 'Logo.svg');
  const [file] = workspace.vectorSelected;
  expect(project.shapes.get(file)).toMatchObject({ group: true, name: 'Logo' });
  expect(membersOf(project, file)).toHaveLength(2);
  project.addSvg(svg(`<g id="a">${two}</g>`));
  const [kept] = workspace.vectorSelected;
  expect(project.shapes.get(kept).name).toBe('a'); // no file name: its own
  expect(groupsOf(project)).toHaveLength(5);
});

test('groups past the limits fold before anything is refused', async () => {
  const { project, workspace } = await blank();
  const many = svg(Array.from({ length: 400 }, () => `<g>${two}</g>`).join(''));
  const keys = project.addSvg(many, 'Many.svg');
  expect(workspace.vectorSelected).toHaveLength(1);
  keys.splice(0, keys.length, ...workspace.vectorSelected);
  expect(project.shapes.size).toBeLessThanOrEqual(MOST_SHAPES);
  expect([...project.shapes.values()].filter((record) => !isGroup(record))).toHaveLength(800);
  expect(project.shapes.get(keys[0]).name).toBe('Many');

  const depthOf = (key) => (project.shapes.get(key).in ? 1 + depthOf(project.shapes.get(key).in) : 0);
  const most = () => Math.max(...[...project.shapes.keys()].map(depthOf));
  const deep = svg('<g>'.repeat(40).replace(/<g>/g, `<g>${two}`) + '</g>'.repeat(40));
  await project.setBlankCanvas({ withLayer: true, cols: 160, rows: 200 });
  project.addSvg(deep, 'Deep.svg');
  expect(most()).toBe(MOST_GROUP_DEPTH);

  // Stepped into a group, it counts from there: the art lands inside it, no deeper than the limit all told.
  await project.setBlankCanvas({ withLayer: true, cols: 160, rows: 200 });
  project.addSvg(svg(`<g>${two}</g>`), 'Outer.svg');
  const [outer] = workspace.vectorSelected;
  workspace.stepInside([outer]);
  project.addSvg(deep, 'Deep.svg');
  const [inside] = workspace.vectorSelected;
  expect(project.shapes.get(inside)).toMatchObject({ name: 'Deep', in: outer });
  expect(most()).toBe(MOST_GROUP_DEPTH);
});

test('openSvgFile opens a file that only fits once its groups fold', async () => {
  const { project } = await createTestApp();
  const text = svg(Array.from({ length: 400 }, () => `<g>${two}</g>`).join(''));
  await project.openSvgFile(new File([text], 'Many.svg', { type: 'image/svg+xml' }));
  expect([...project.shapes.values()].filter((record) => !isGroup(record))).toHaveLength(800);
  expect(groupsOf(project).some(([, record]) => record.name === 'Many')).toBe(true);
});

test('a file of exactly the most shapes opens with no file group, one fewer lands in one', async () => {
  const rects = (n) => svg(Array.from({ length: n }, (_, i) => `<rect x="${i % 100}" width="1" height="1"/>`).join(''));
  const { project } = await createTestApp();
  await project.openSvgFile(new File([rects(MOST_SHAPES)], 'Flat.svg', { type: 'image/svg+xml' }));
  expect(project.shapes.size).toBe(MOST_SHAPES);
  expect(groupsOf(project)).toHaveLength(0);
  await project.setBlankCanvas({ withLayer: true, cols: 160, rows: 200 });
  project.addSvg(rects(MOST_SHAPES - 1), 'Flat.svg');
  expect(project.shapes.size).toBe(MOST_SHAPES);
  expect(groupsOf(project).map(([, record]) => record.name)).toEqual(['Flat']);
});

test('a Figma frame lands as one clipped group named after the file, its rectangle a clip with no paint you can step into', async () => {
  const { project, workspace } = await blank();
  const figma = `<svg width="100" height="80" viewBox="0 0 100 80" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_1_2)">
    <rect width="100" height="80" fill="#2d4552"/><circle cx="90" cy="70" r="30" fill="#e2ac4f"/></g>
    <defs><clipPath id="clip0_1_2"><rect width="100" height="80" fill="white"/></clipPath></defs></svg>`;
  toastMessage.value = null;
  noBooleans(); // a plain clip path needs none
  project.addSvg(figma, 'Frame 1.svg');
  expect(toastMessage.value).toBeNull();
  const [frame] = workspace.vectorSelected;
  expect(project.shapes.get(frame)).toMatchObject({ group: true, name: 'Frame 1' });
  expect(project.shapes.get(frame).in).toBeUndefined();
  const members = membersOf(project, frame).map((key) => [key, project.shapes.get(key)]);
  expect(members.map(([, record]) => !!record.clip)).toEqual([false, false, true]); // the clip on top, as Make clip has it
  const [clipKey, clip] = members[2];
  expect(clip).toMatchObject({ clip: true, fill: null, stroke: null, in: frame });
  expect(project.shapes.size).toBe(4);
  // Stepped in, it's picked by its outline (it has no paint), dragged, and taken by a box round it. The 100 × 80 art lands
  // at (30, 60), at 1:1.
  project.stepIntoGroup(frame);
  const ctx = { project, workspace, view: 'vector', unit: { x: 8, y: 8 } };
  const press = (from, to = from) => {
    project.selectShapes([]);
    vselect.begin(ctx, from, {});
    if (to !== from) vselect.move(ctx, from, to);
    vselect.end(ctx);
    return [...workspace.vectorSelected];
  };
  expect(press({ x: 30, y: 100 })).toEqual([clipKey]);
  const left = () => Math.min(...worldPoints(project.shapes.get(clipKey)).map((p) => p.x));
  expect(left()).toBeCloseTo(30, 6);
  press({ x: 30, y: 100 }, { x: 40, y: 100 });
  expect(left()).toBeCloseTo(40, 6);
  expect(project.shapes.get(clipKey)).toMatchObject({ clip: true, in: frame });
  expect(press({ x: 20, y: 50 }, { x: 160, y: 160 })).toContain(clipKey);
});

test('past the limits with clips, the clipped groups fold before anything is refused, named Clip n, and the message counts the shapes drawn', async () => {
  const { project } = await blank();
  const clipped = (n, more = '') => svg(`<clipPath id="c"><rect width="50" height="50"/></clipPath>${Array.from({ length: n }, (_, i) => `<rect x="${i % 100}" width="1" height="1" clip-path="url(#c)"/>`).join('')}${more}`);
  // 400 shapes, each clipped: 1,201 records with the file's group; it folds, and 100 of the clipped groups with their clips.
  toastMessage.value = null;
  project.addSvg(clipped(400), 'Many.svg');
  expect(project.shapes.size).toBe(MOST_SHAPES);
  expect([...project.shapes.values()].filter((record) => !isGroup(record) && !record.clip)).toHaveLength(400);
  expect([...project.shapes.values()].filter((record) => record.clip)).toHaveLength(300);
  expect(toastMessage.value).toMatch(/clipping/);
  // An unclipped group with no name is "Group n", a clipped one "Clip n", as Group and Make clip name theirs.
  await project.setBlankCanvas({ withLayer: true, cols: 160, rows: 200 });
  project.addSvg(svg(`<clipPath id="c"><rect width="50" height="50"/></clipPath><g>${two}</g><g clip-path="url(#c)">${two}</g><rect width="5" height="5" clip-path="url(#c)"/>`), 'Named.svg');
  expect(groupsOf(project).map(([, record]) => record.name)).toEqual(['Named', 'Group 1', 'Clip 1', 'Clip 2']);
  // Refused past a shape's points, the message counts the shapes drawn (4), not the clips beside them.
  await project.setBlankCanvas({ withLayer: true, cols: 160, rows: 200 });
  toastMessage.value = null;
  const long = `<path d="M0 0 ${Array.from({ length: MOST_POINTS + 10 }, (_, i) => `L${i % 100} ${(i * 7) % 100}`).join(' ')}"/>`;
  expect(project.addSvg(clipped(3, long))).toEqual([]);
  expect(toastMessage.value).toContain('4 shapes');
});

// Put after the Figma frame's test, which holds that a plain clip path needs no booleans: Open loads them (readySvg).
test('a clipped SVG\'s cells: what the clip hides converts as if nothing were there, and Open brings in a clip only its region can give', async () => {
  const text = svg('<clipPath id="c"><rect width="10" height="20"/></clipPath><rect width="20" height="20" fill="#ff0000" clip-path="url(#c)"/>', 'viewBox="0 0 20 20"');
  const { project } = await blank(30, 30);
  noBooleans();
  project.addSvg(text);
  await settle(project);
  const red = (col, row) => { const cell = project.cells[row * project.cols + col]; return [cell.fg.hex, cell.bg.hex].includes('#ff0000'); };
  // Fitted at 1:1, centered: x 5 to 25, the clip leaving 5 to 15; rows of two grid pixels, 5 to 25 down.
  expect(red(8, 7)).toBe(true);
  expect(red(20, 7)).toBe(false);
  vi.mocked(booleansLoaded).mockRestore();
  const regional = svg('<clipPath id="d"><rect width="20" height="10"/></clipPath><clipPath id="c" clip-path="url(#d)"><rect width="10" height="20"/></clipPath><rect width="20" height="20" fill="#00ff00" clip-path="url(#c)"/>', 'viewBox="0 0 20 20"');
  toastMessage.value = null;
  await project.openSvgFile(new File([regional], 'Region.svg', { type: 'image/svg+xml' }));
  expect(toastMessage.value).toBeNull();
  const clipsIn = [...project.shapes.values()].filter((record) => record.clip);
  expect(clipsIn).toHaveLength(1);
  const xs = worldPoints(clipsIn[0]).map((p) => p.x), ys = worldPoints(clipsIn[0]).map((p) => p.y);
  expect([Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map((v) => Math.round(v * 100) / 100)).toEqual([10, 10]);
});

// Masks, and the clips-and-masks fixture (a black window in it): after the tests that hold a plain clip path needs no
// booleans, since these load them (readySvg). The outermost svg's are in its viewport, before its viewBox (given a
// size and an origin that tell the two apart).
const ROOT = 'width="200" height="100" viewBox="10 10 100 50"';
const PART = '<rect x="30" y="20" width="50" height="30" fill="#203040"/><circle cx="60" cy="35" r="12" fill="#e2604f"/>';
const PANEL = '<rect x="10" y="10" width="100" height="50" fill="#203040"/><circle cx="60" cy="35" r="20" fill="#e2604f"/>';
for (const [name, text] of [
  ['clips and masks', clips],
  ['white, then black, then white again', svg('<mask id="m"><rect width="100" height="100" fill="white"/><rect x="40" width="40" height="100" fill="black"/><circle cx="60" cy="50" r="15" fill="white"/></mask><rect x="5" y="5" width="90" height="90" fill="#203040" mask="url(#m)"/>')],
  ['a stroke past the mask\'s rectangle', svg('<mask id="m"><rect width="100" height="100" fill="white"/></mask><rect x="20" y="20" width="60" height="60" fill="#e2604f" stroke="#203040" stroke-width="20" mask="url(#m)"/>')],
  ['in the box\'s units, and a group in the mask', svg('<mask id="m" maskContentUnits="objectBoundingBox"><g fill="white"><circle cx="0.5" cy="0.5" r="0.4"/></g></mask><rect x="10" y="20" width="80" height="60" fill="#203040" mask="url(#m)"/>')],
  ['a clip-path and a mask on one group', svg('<clipPath id="c"><rect width="60" height="100"/></clipPath><mask id="m"><circle cx="50" cy="50" r="40" fill="white"/></mask><g clip-path="url(#c)" mask="url(#m)"><rect width="100" height="100" fill="#203040"/><rect x="30" y="30" width="40" height="40" fill="#e2604f"/></g>')],
  ['the outermost svg\'s clip-path', svg(`<clipPath id="c"><rect width="100" height="60"/></clipPath>${PANEL}`, `${ROOT} clip-path="url(#c)"`)],
  ['the outermost svg\'s mask', svg(`<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="100"><rect width="100" height="60" fill="white"/><rect x="40" y="20" width="30" height="20"/></mask>${PANEL}`, `${ROOT} mask="url(#m)"`)],
  // In the box's units, its box is its viewport, not the art's bounds (here only a part of it, off center).
  ['the outermost svg\'s clip-path in the box\'s units', svg(`<clipPath id="c" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath>${PANEL}`, `${ROOT} clip-path="url(#c)"`)],
  ['the outermost svg\'s mask in the box\'s units', svg(`<mask id="m" maskContentUnits="objectBoundingBox"><rect width="0.5" height="1" fill="white"/></mask>${PART}`, `${ROOT} mask="url(#m)"`)],
]) yardstick(name, text, true);
