// An SVG's art brought in as shapes: fitted to the canvas, its transforms baked into the points, one undo step,
// selected; and it looks as the browser draws the same file.
import { test, expect } from 'vitest';
import { createTestApp } from '../support/app.js';
import { toastMessage } from '@/composables/useToast';
import { IDENTITY, MOST_POINTS, MOST_SHAPES, outlines, scaling, stacked, transformed, worldPoints } from '@/document/shapes.js';
import { isGroup, MOST_GROUP_DEPTH } from '@/document/groups.js';
import { paintShape } from '@/document/ShapeLayer.js';
import { readSvgFile } from '@/lib/SvgFile.js';
import { font8 } from '../support/blockFonts.js';
import rose from '../fixtures/svg/rose-mark.svg?raw';
import mark from '../fixtures/svg/belle-verriere-mark.svg?raw';
import logo from '../fixtures/svg/belle-verriere-logo.svg?raw';
import gradients from '../fixtures/svg/gradients.svg?raw';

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

for (const [name, text] of [['rose', rose], ['mark', mark], ['logo', logo], ['gradients', gradients]]) {
  test(`each yardstick, imported, looks as the browser draws it: ${name}`, async () => {
    const { project } = await blank();
    const K = 4, W = project.cols * K, H = project.rows * K;
    const keys = project.addSvg(text);
    expect(keys.length).toBeGreaterThan(0);
    const ours = white(W, H);
    for (const [, shape] of stacked(project.shapes)) if (!isGroup(shape)) paintShape(ours, shape, K);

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
    // Under 0.1%: started at 1.5%, and the four differ by 0.012% at most, at edges.
    expect(differ / (W * H)).toBeLessThan(0.001);
  });
}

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
