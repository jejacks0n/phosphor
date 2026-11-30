// Reading an SVG file: its art as outlines in user units, each with its whole transform and its resolved
// paint, and what couldn't come in noted. Parsed as data, never put in the page.
import { test, expect, vi } from 'vitest';
import { readSvgFile, readySvg, fitSvg, isSvgFile } from '@/lib/SvgFile.js';
import { booleansLoaded } from '@/lib/shapeBooleans.js';
import { IDENTITY, apply } from '@/document/shapes.js';
import { MOST_GROUP_DEPTH } from '@/document/groups.js';
import clips from '../fixtures/svg/clips-and-masks.svg?raw';
import rose from '../fixtures/svg/rose-mark.svg?raw';
import mark from '../fixtures/svg/belle-verriere-mark.svg?raw';
import logo from '../fixtures/svg/belle-verriere-logo.svg?raw';
import gradients from '../fixtures/svg/gradients.svg?raw';
import { multiply, rotation } from '@/document/shapes.js';

const svg = (body, attrs = 'viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attrs}>${body}</svg>`;
// What a read draws, its groups left out.
const shapesOf = (art) => art.items.filter((item) => !item.group);
// An item's first outline's points, in the viewport's units.
const world = (item, o = 0) => item.outlines[o].points.map(([x, y]) => { const p = apply(item.m, x, y); return [Math.round(p.x * 1000) / 1000 + 0, Math.round(p.y * 1000) / 1000 + 0]; });

test('.svg names are SVG files', () => {
  expect(isSvgFile('logo.svg')).toBe(true);
  expect(isSvgFile('LOGO.SVG')).toBe(true);
  expect(isSvgFile('logo.svgz')).toBe(false);
  expect(isSvgFile('logo.png')).toBe(false);
});

test('the rose: six stroked paths, round caps and joins from their group, arcs included', () => {
  const art = readSvgFile(rose);
  expect([art.width, art.height]).toEqual([640, 760]);
  expect(shapesOf(art)).toHaveLength(6);
  for (const item of shapesOf(art)) expect(item).toMatchObject({ stroke: '#000000', width: 26, cap: 'round', join: 'round', fill: null });
  // The viewBox starts at (180, 150): its corner is the art's.
  expect(world(shapesOf(art)[0])[0]).toEqual([532 - 180, 330 - 150]);
  expect(shapesOf(art)[0].outlines[0].points.length).toBeGreaterThan(4); // the arcs are cubics
  expect(art.left.size).toBe(0);
});

test('the Affinity mark: strokes, the outer svg\'s style, each path\'s matrix', () => {
  const art = readSvgFile(mark);
  expect([art.width, art.height]).toEqual([312, 422]); // width="100%": the viewBox's
  expect(shapesOf(art)).toHaveLength(9);
  for (const item of shapesOf(art)) expect(item).toMatchObject({ stroke: '#000000', width: 13, cap: 'round', rule: 'evenodd', fill: null });
  expect(shapesOf(art)[1].m.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1, 0, 0, 1, -356.796773, -300.01518]);
});

test('the Affinity logo: letters of several outlines, nonzero, default black fill', () => {
  const art = readSvgFile(logo);
  const e = shapesOf(art)[10];
  expect(e.outlines).toHaveLength(2);
  expect(e).toMatchObject({ rule: 'nonzero', fill: '#000000', stroke: null });
  // Font units under ×104 and two translations.
  const [a, b, c, d, ex, f] = e.m;
  expect([a, b, c, d]).toEqual([104, 0, 0, 104]);
  expect(ex).toBeCloseTo(7.428605 + 52.411738, 5); // the first word's second letter
  expect(f).toBeCloseTo(490.838483 + 59.411565, 5);
  expect(shapesOf(art).filter((i) => i.fill === '#000000').length).toBeGreaterThan(10);
});

test('styles cascade: attribute, sheet, style attribute, inheritance, currentColor, named and rgb colors', () => {
  const art = readSvgFile(svg(`
    <style>
      /* a comment */
      rect { fill: rgb(0, 0, 255); }
      .warm { fill: tomato; stroke-width: 3 }
      #hot.warm { fill: #f00 }
      g > rect { fill: lime } /* a combinator: not read */
      @media print { rect { fill: black } }
    </style>
    <rect width="10" height="10" fill="green"/>
    <rect class="warm" width="10" height="10" fill="green"/>
    <rect id="hot" class="warm other" width="10" height="10"/>
    <rect class="warm" width="10" height="10" style="fill: rgba(10, 20, 30, 0.5)"/>
    <g fill="#abc" stroke="purple" stroke-width="2" stroke-linejoin="bevel" color="#123456" fill-rule="evenodd">
      <path d="M0 0 L5 0 L5 5 Z"/>
      <path d="M0 0 L5 0 L5 5 Z" fill="currentColor" stroke="none"/>
      <path d="M0 0 L5 0 L5 5 Z" style="stroke-linecap: square; stroke-miterlimit: 10; fill: inherit"/>
      <g style="fill: none"><path d="M0 0 L5 0 L5 5 Z" stroke="currentcolor"/></g>
    </g>
    <path d="M0 0 L5 0 L5 5 Z" fill="currentColor"/>
    <path d="M0 0 L5 0 L5 5 Z" fill="nonsense"/>
    <path d="M0 0 L5 0 L5 5 Z" fill="#ff000080" stroke="#0f08" stroke-width="4px"/>
  `));
  expect(shapesOf(art).map((i) => i.fill)).toEqual([
    '#0000ff', '#ff6347', '#ff0000', '#0a141e',
    '#aabbcc', '#123456', '#aabbcc', null,
    '#000000', '#000000', '#ff0000',
  ]);
  expect(shapesOf(art)[1].width).toBe(3);
  expect(shapesOf(art)[4]).toMatchObject({ stroke: '#800080', width: 2, join: 'bevel', rule: 'evenodd', cap: 'butt', miter: 4 });
  expect(shapesOf(art)[5].stroke).toBeNull();
  expect(shapesOf(art)[6]).toMatchObject({ cap: 'square', miter: 10, join: 'bevel' });
  expect(shapesOf(art)[7].stroke).toBe('#123456');
  expect(shapesOf(art)[0]).toMatchObject({ stroke: null, width: 1, rule: 'nonzero', cap: 'butt', join: 'miter', miter: 4 });
  expect(shapesOf(art)[10]).toMatchObject({ stroke: '#00ff00', width: 4 });
});

test('use, rect with rounded corners, circle, ellipse, line, polyline, polygon', () => {
  const art = readSvgFile(svg(`
    <defs><path id="tri" d="M0 0 L10 0 L10 10 Z"/></defs>
    <symbol id="sym" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol>
    <use href="#tri" x="20" y="30" fill="red"/>
    <use xlink:href="#tri" transform="scale(2)"/>
    <rect x="10" y="10" width="40" height="20" rx="5"/>
    <circle cx="50" cy="50" r="10"/>
    <ellipse cx="50" cy="50" rx="20" ry="10" transform="rotate(90 50 50)"/>
    <line x1="0" y1="0" x2="10" y2="10" stroke="black"/>
    <polyline points="0,0 10,0 10,10 20" stroke="black" fill="none"/>
    <polygon points="0 0 10 0 10 10"/>
    <use href="#sym" x="60" y="60" width="20" height="20"/>
    <rect width="0" height="10"/>
  `));
  expect(art.items).toHaveLength(9); // the rect of no width draws nothing
  const [tri, tri2, rounded, circle, ellipse, line, polyline, polygon, sym] = art.items;
  expect(world(tri)).toEqual([[20, 30], [30, 30], [30, 40]]);
  expect(tri.fill).toBe('#ff0000');
  expect(world(tri2)).toEqual([[0, 0], [20, 0], [20, 20]]);
  expect(rounded.outlines[0].closed).toBe(true);
  expect(rounded.outlines[0].points).toHaveLength(8); // four corners, each an arc between two points
  expect(world(rounded)[0]).toEqual([15, 10]);
  expect(circle.outlines[0].points).toHaveLength(4);
  expect(circle.outlines[0].points.every((p) => p[6] === 1)).toBe(true);
  const ys = world(ellipse).map(([, y]) => y);
  expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(40, 3); // turned on its side
  expect(line.outlines[0]).toMatchObject({ closed: false });
  expect(world(line)).toEqual([[0, 0], [10, 10]]);
  expect(world(polyline)).toEqual([[0, 0], [10, 0], [10, 10]]); // the odd number left over is dropped
  expect(polygon.outlines[0].closed).toBe(true);
  expect(world(sym)).toEqual([[60, 60], [80, 60], [80, 80], [60, 80]]);
});

test('nested svg viewports, the viewBox and preserveAspectRatio, and every kind of transform', () => {
  const art = readSvgFile(svg(`
    <svg x="10" y="10" width="20" height="10" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>
    <svg x="0" y="0" width="20" height="10" viewBox="0 0 10 10" preserveAspectRatio="none"><rect width="10" height="10"/></svg>
    <svg width="20" height="10" viewBox="0 0 10 10" preserveAspectRatio="xMinYMin slice"><rect width="10" height="10"/></svg>
    <rect width="10" height="10" transform="translate(5) skewX(45)"/>
    <rect width="10" height="10" transform="matrix(1 0 0 1 3 4), rotate(-90)"/>
  `, 'width="200" height="100" viewBox="0 0 100 100" preserveAspectRatio="xMaxYMid meet"'));
  expect([art.width, art.height]).toEqual([200, 100]);
  // The outer viewBox: ×1, centered on the right (xMax): 100 units in from the left.
  const [meet, none, slice, skew, turned] = art.items;
  expect(world(meet)).toEqual([[115, 10], [125, 10], [125, 20], [115, 20]]); // 10×10 in a 20×10 box, centered
  expect(world(none)).toEqual([[100, 0], [120, 0], [120, 10], [100, 10]]);
  expect(world(slice)).toEqual([[100, 0], [120, 0], [120, 20], [100, 20]]);
  expect(world(skew)).toEqual([[105, 0], [115, 0], [125, 10], [115, 10]]);
  expect(world(turned)).toEqual([[103, 4], [103, -6], [113, -6], [113, 4]]);
});

test('no viewBox: the width and height, in their units; neither: the art\'s own bounds', () => {
  expect(readSvgFile(svg('<rect width="10" height="10"/>', 'width="1in" height="48pt"'))).toMatchObject({ width: 96, height: 64 });
  const art = readSvgFile(svg('<rect x="20" y="30" width="10" height="5"/>', ''));
  expect([art.width, art.height]).toEqual([10, 5]);
  expect(world(art.items[0])[0]).toEqual([0, 0]);
});

test('what can\'t come in is noted, and a hostile file runs and loads nothing', () => {
  const fetchSpy = vi.spyOn(window, 'fetch');
  const images = vi.spyOn(window, 'Image');
  delete window.__ran;
  const art = readSvgFile(svg(`
    <style>@import url(https://example.invalid/x.css); rect { fill: blue }</style>
    <script>window.__ran = true</script>
    <text x="0" y="10">Hello</text>
    <image href="https://example.invalid/x.png" width="10" height="10"/>
    <rect width="10" height="10" onload="window.__ran = true" filter="url(#f)" stroke="black" stroke-dasharray="2 2"/>
    <rect width="10" height="10" clip-path="url(#c)" mask="url(#m)" style="fill: url(#p)" stroke="black"/>
    <pattern id="p" width="2" height="2"><rect width="1" height="1"/></pattern>
    <foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
    <g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>
    <use href="#self" id="self"/>
    <rect width="10" height="10" display="none"/>
    <g style="display: none"><rect width="10" height="10"/></g>
    <rect width="10" height="10" visibility="hidden"/>
    <g visibility="hidden"><rect width="10" height="10" visibility="visible"/></g>
  `));
  expect([...art.left].sort()).toEqual(['clip', 'dash', 'filter', 'image', 'mask', 'other', 'pattern', 'text']);
  expect(art.items).toHaveLength(3); // two noted rects and the visible one in the hidden group
  expect(art.items[0].fill).toBe('#0000ff');
  expect(art.items[1].fill).toBeNull(); // a pattern with no fallback
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(images).not.toHaveBeenCalled();
  expect(window.__ran).toBeUndefined();
  expect(document.querySelector('text, image, foreignObject')).toBeNull();
  fetchSpy.mockRestore();
  images.mockRestore();
});

const close = (a, b) => expect(a.map((v) => Math.round(v * 1e6) / 1e6)).toEqual(b.map((v) => Math.round(v * 1e6) / 1e6));

test('gradients come in as gradient fills: both units, gradientTransform, focal points, href, and a stroke\'s too', () => {
  const [sunset, turned, glow, glow2] = readSvgFile(gradients).items;
  // The box's diagonal: (10, 10) to (90, 70), stretched with the 80 × 60 box.
  expect(sunset.fill).toMatchObject({ type: 'linear', stops: [[0, '#ff6a00'], [0.5, '#ee0979'], [1, '#1e3c72']] });
  close(sunset.fill.m, [80, 60, -80, 60, 10, 10]);
  // In user space, along (110, 10) to (190, 10), turned 30° about (150, 40); reflect comes in as pad.
  expect(turned.fill.stops).toEqual([[0, '#ffff00'], [1, '#008000']]);
  close(turned.fill.m, multiply(rotation(Math.PI / 6, 150, 40), [80, 0, 0, 80, 110, 10]));
  // A circle over the circle's box, its focal point up and to the left.
  expect(glow.fill).toMatchObject({ type: 'radial', stops: [[0, '#ffffff'], [1, '#0050ff']] });
  close(glow.fill.m, [35, 0, 0, 35, 50, 115]);
  close(glow.fill.f, [-0.4, -0.3]);
  // glow's circle and stops through href, squashed by its own gradientTransform in the ellipse's box.
  close(glow2.fill.m, [40, 0, 0, 24, 150, 109]);
  close(glow2.fill.f, [-0.4, -0.3]);
  // The stroke's: sunset's diagonal through href, over the ellipse's box.
  expect(glow2.stroke).toMatchObject({ type: 'linear', stops: [[0, '#ff6a00'], [0.5, '#ee0979'], [1, '#1e3c72']] });
  close(glow2.stroke.m, [80, 60, -80, 60, 110, 85]);
});

test('a gradient with one stop is its color, with none no paint, and one with no length its last stop\'s', () => {
  const art = readSvgFile(svg(`
    <defs><linearGradient id="one"><stop offset="0" stop-color="#ff8800"/></linearGradient>
      <linearGradient id="none"/>
      <linearGradient id="flat" x2="0"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
      <radialGradient id="dot" r="0"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="lime"/></radialGradient>
      <linearGradient id="many">${Array.from({ length: 40 }, (_, i) => `<stop offset="${i / 39}" stop-color="${i % 2 ? '#000' : '#fff'}"/>`).join('')}</linearGradient>
      <linearGradient id="messy"><stop offset="0.6" stop-color="red"/><stop offset="0.2" stop-color="blue"/><stop offset="150%" stop-color="lime"/></linearGradient>
      <radialGradient id="far" fx="2"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></radialGradient>
      <linearGradient id="loop" href="#loop2"/><linearGradient id="loop2" href="#loop"/></defs>
    <rect width="10" height="10" fill="url(#one)"/>
    <rect width="10" height="10" fill="url(#none)" stroke="black"/>
    <rect width="10" height="10" fill="url(#flat)"/>
    <rect width="10" height="10" fill="url(#dot)"/>
    <rect width="10" height="10" fill="url(#many)"/>
    <rect width="10" height="10" fill="url(#messy)"/>
    <rect width="10" height="10" fill="url(#far)"/>
    <rect width="10" height="10" fill="url(#loop)" stroke="black"/>
  `));
  const [one, none, flat, dot, many, messy, far, loop] = art.items;
  expect(one.fill).toBe('#ff8800');
  expect(none.fill).toBeNull();
  expect(flat.fill).toBe('#0000ff');
  expect(dot.fill).toBe('#00ff00');
  expect(many.fill.stops).toHaveLength(16);
  expect(many.fill.stops[0]).toEqual([0, '#ffffff']);
  expect(many.fill.stops.at(-1)).toEqual([1, '#000000']);
  expect(messy.fill.stops.map(([o]) => o)).toEqual([0.6, 0.6, 1]);
  expect(Math.hypot(...far.fill.f)).toBeLessThanOrEqual(1);
  expect(loop.fill).toBeNull();
});

test('a file that fans out through use stops early, marked so', () => {
  let defs = '<g id="u0">' + '<rect width="1" height="1"/>'.repeat(10) + '</g>';
  for (let i = 1; i <= 7; i++) defs += `<g id="u${i}">` + `<use href="#u${i - 1}"/>`.repeat(10) + '</g>';
  const started = performance.now(), art = readSvgFile(svg(`<defs>${defs}</defs><use href="#u7"/>`));
  expect(performance.now() - started).toBeLessThan(2000);
  expect(art.truncated).toBe(true);
  expect(art.items.length).toBeLessThanOrEqual(20000);
  expect(readSvgFile(svg('<rect width="1" height="1"/>')).truncated).toBe(false);
});

test('a switch draws its first child that can be drawn, past what needs an extension', () => {
  const art = readSvgFile(svg('<switch><foreignObject requiredExtensions="http://ns.adobe.com/AdobeIllustrator/10.0/" width="1" height="1"/><g><rect width="10" height="10"/></g></switch>'));
  expect(art.items).toHaveLength(1);
  expect(art.left.size).toBe(0);
});

test('a miter limit is kept to 100 at most', () => {
  const art = readSvgFile(svg('<path d="M0 0L10 10" stroke="red"/>', 'viewBox="0 0 10 10" style="stroke-miterlimit:200"'));
  expect(art.items[0].miter).toBe(100);
});

test('not an SVG says so', () => {
  for (const text of ['', 'hello', '<html><body/></html>', '<svg xmlns="http://www.w3.org/2000/svg"><rect', '{"svg": 1}']) {
    let error;
    try { readSvgFile(text); } catch (e) { error = e; }
    expect(error?.userMessage, text).toMatch(/SVG/);
  }
});

const groupsIn = (art) => art.items.filter((item) => item.group);

test('a file\'s groups are read as group nodes, folded where they hold one thing', () => {
  const two = '<rect width="10" height="10"/><rect x="20" width="10" height="10"/>';
  const [group, ...members] = readSvgFile(svg(`<g id="a">${two}</g>`)).items;
  expect(group).toMatchObject({ group: true, name: 'a' });
  expect(group.in).toBeUndefined();
  expect(members).toHaveLength(2);
  for (const member of members) expect(member.in).toBe(group.id);

  const one = readSvgFile(svg('<g><g><rect width="10" height="10"/></g></g>'));
  expect(one.items).toHaveLength(1);
  expect(groupsIn(one)).toHaveLength(0);
  expect(one.items[0].in).toBeUndefined();
  expect(readSvgFile(svg('<g/><g><g/></g>')).items).toEqual([]);

  // A lone group inside a group takes its place: the member then has the outer one.
  const nested = readSvgFile(svg(`<g id="outer">${two}<g id="inner"><rect width="5" height="5"/></g></g>`));
  expect(groupsIn(nested)).toHaveLength(1);
  expect(nested.items.filter((item) => item.in === nested.items[0].id)).toHaveLength(3);

  const defs = `<defs><symbol id="s" viewBox="0 0 10 10">${two}</symbol><symbol id="t" viewBox="0 0 10 10"><rect width="5" height="5"/></symbol></defs>`;
  expect(groupsIn(readSvgFile(svg(`${defs}<use href="#s"/>`)))).toHaveLength(1);
  expect(groupsIn(readSvgFile(svg(`${defs}<use href="#t"/>`)))).toHaveLength(0);
  expect(groupsIn(readSvgFile(svg(`<svg width="20" height="20">${two}</svg>`)))).toHaveLength(1);
  expect(groupsIn(readSvgFile(svg('<svg width="20" height="20"><rect width="5" height="5"/></svg>')))).toHaveLength(0);
  expect(groupsIn(readSvgFile(svg(`<a href="#x">${two}</a>`)))).toHaveLength(1);
  expect(groupsIn(readSvgFile(svg(`<switch><g requiredExtensions="x">${two}</g><g>${two}</g></switch>`)))).toHaveLength(1); // the chosen child's own group
  const chosen = readSvgFile(svg(`<switch><rect requiredExtensions="x" width="5" height="5"/><rect width="5" height="5"/><rect width="9" height="9"/></switch>`));
  expect(chosen.items).toHaveLength(1);
  expect(chosen.items[0].in).toBeUndefined(); // a switch isn't wrapped

  const named = (attrs) => groupsIn(readSvgFile(svg(`<g ${attrs}>${two}</g>`, 'viewBox="0 0 100 100" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"')))[0].name;
  expect(named('id="i" data-name="d" inkscape:label="l"')).toBe('l');
  expect(named('id="i" data-name="d"')).toBe('d');
  expect(named('id="i"')).toBe('i');
  expect(named('')).toBeUndefined();

  const moved = readSvgFile(svg(`<g transform="translate(10 20)">${two}</g>`));
  expect(groupsIn(moved)[0]).not.toHaveProperty('m');
  expect(shapesOf(moved)[0].m).toEqual([1, 0, 0, 1, 10, 20]);
});

test('fitSvg: a lone top-level group is the file group, one shape has none, and several are wrapped in one', () => {
  const two = '<rect width="10" height="10"/><rect x="20" width="10" height="10"/>';
  const lone = fitSvg(readSvgFile(svg(`<g id="a">${two}</g>`)), 1000, 0);
  expect(lone.items).toHaveLength(3);
  expect(lone.items[0]).toMatchObject({ group: true, name: 'a', file: true });
  const single = fitSvg(readSvgFile(svg('<rect width="10" height="10"/>')), 1000, 0);
  expect(single.items).toHaveLength(1);
  expect(single.items[0].in).toBeUndefined();
  const wrapped = fitSvg(readSvgFile(svg(`${two}<g>${two}</g>`)), 1000, 0);
  expect(wrapped.items.filter((item) => !item.in)).toEqual([expect.objectContaining({ group: true, file: true })]);
  expect(wrapped.items).toHaveLength(1 + 2 + 1 + 2);
  expect(fitSvg(readSvgFile(svg('')), 1000, 0).items).toEqual([]);
});

test('fitSvg folds the innermost groups that do not fit, and those past the depth', () => {
  const two = '<rect width="10" height="10"/><rect x="20" width="10" height="10"/>';
  const art = readSvgFile(svg(Array.from({ length: 10 }, () => `<g>${two}</g>`).join('')));
  const fitted = fitSvg(art, 25, 0);
  expect(fitted.items).toHaveLength(25);
  expect(shapesOf(fitted)).toHaveLength(20);
  expect(fitted.items.filter((item) => item.group).length).toBe(5);
  expect(new Set(fitted.items.filter((item) => item.in).map((item) => item.in)).size).toBe(5);
  const deep = readSvgFile(svg('<g>'.repeat(40).replace(/<g>/g, `<g>${two}`) + '</g>'.repeat(40)));
  const level = (art, item) => (item.in ? 1 + level(art, art.items.find((g) => g.id === item.in)) : 0);
  const depthOf = (art) => Math.max(...art.items.map((item) => level(art, item)));
  expect(depthOf(deep)).toBe(40);
  expect(depthOf(fitSvg(deep, 1000, 0))).toBeLessThanOrEqual(32);
  expect(depthOf(fitSvg(deep, 1000, 30))).toBeLessThanOrEqual(2);
});

// An item's outlines in the viewport's units as each one's box, [x0, y0, x1, y1] to 1/100, for outlines whose points come
// back in their own order.
const boxes = (item) => item.outlines.map(({ points }) => {
  const w = points.map(([x, y]) => apply(item.m, x, y)), r = (v) => Math.round(v * 100) / 100 + 0;
  return [Math.min(...w.map((p) => p.x)), Math.min(...w.map((p) => p.y)), Math.max(...w.map((p) => p.x)), Math.max(...w.map((p) => p.y))].map(r);
});
const HALF = '<clipPath id="half"><rect width="50" height="100"/></clipPath>';
// A read's clipped groups, each as [its clips' outlines' boxes, its other members' boxes].
const clipGroups = (art) => art.items.filter((item) => item.group && item.clipped).map((group) => {
  const members = art.items.filter((item) => item.in === group.id);
  return [members.filter((item) => item.clip).flatMap(boxes), members.filter((item) => !item.clip).map((item) => (item.group ? 'group' : boxes(item)))];
});

test('a clip path comes in as a group with its shapes as clips', () => {
  expect(booleansLoaded()).toBe(false); // none of this needs the booleans
  // A shape: a group of the clip and the shape, the clip in the shape's user space (after its transform), its outline and
  // no paint, under its clip-rule.
  const one = readSvgFile(svg(`${HALF}<rect id="r" x="20" y="10" width="60" height="30" fill="red" transform="translate(0 5)" clip-path="url(#half)"/>`));
  const [group, rect, clip] = one.items; // the clip on top, as Make clip has it
  expect(one.items).toHaveLength(3);
  expect(group).toMatchObject({ group: true, clipped: true, name: 'r' });
  expect(clip).toEqual({ outlines: expect.any(Array), m: [1, 0, 0, 1, 0, 5], rule: 'nonzero', clip: true, in: group.id });
  expect(boxes(clip)).toEqual([[0, 5, 50, 105]]);
  expect(rect).toMatchObject({ fill: '#ff0000', m: [1, 0, 0, 1, 0, 5], in: group.id });
  expect(boxes(rect)).toEqual([[20, 15, 80, 45]]); // whole: the clip cuts it as it's drawn
  expect(one.left.size).toBe(0);

  // A group is the clipped group itself, its clips last, even round one shape; a use is too, its clip offset by its x and y.
  const g = readSvgFile(svg(`${HALF}<g clip-path="url(#half)"><circle cx="20" cy="20" r="10"/><rect y="50" width="100" height="10"/></g>`));
  expect(clipGroups(g)).toEqual([[[[0, 0, 50, 100]], [[[10, 10, 30, 30]], [[0, 50, 100, 60]]]]]);
  expect(clipGroups(readSvgFile(svg(`${HALF}<g clip-path="url(#half)"><rect width="100" height="10"/></g>`)))).toEqual([[[[0, 0, 50, 100]], [[[0, 0, 100, 10]]]]]);
  const use = readSvgFile(svg('<defs><rect id="sq" width="40" height="40"/></defs><clipPath id="c"><rect width="30" height="30"/></clipPath><use href="#sq" x="20" y="20" clip-path="url(#c)"/>'));
  expect(clipGroups(use)).toEqual([[[[20, 20, 50, 50]], [[[20, 20, 60, 60]]]]]);

  // The clip path's shapes, each a clip: with no paint still, hidden not; uses of them; its transform; clip-rule.
  const clipsOf = (defs, on = '<rect width="100" height="100" clip-path="url(#c)"/>') => {
    const art = readSvgFile(svg(`<defs>${defs}<rect id="sq" width="40" height="40"/><g id="grp"><rect width="40" height="40"/></g></defs>${on}`));
    return art.items.filter((item) => item.clip);
  };
  expect(clipsOf('<clipPath id="c"><rect width="30" height="30" fill="none"/><rect x="60" width="30" height="30" visibility="hidden"/></clipPath>').map(boxes)).toEqual([[[0, 0, 30, 30]]]);
  expect(clipsOf('<clipPath id="c"><rect width="30" height="30"/><circle cx="70" cy="70" r="10"/></clipPath>').map(boxes)).toEqual([[[0, 0, 30, 30]], [[60, 60, 80, 80]]]);
  expect(clipsOf('<clipPath id="c" transform="translate(10 20)"><use href="#sq"/></clipPath>').map(boxes)).toEqual([[[10, 20, 50, 60]]]);
  const ring = clipsOf('<clipPath id="c"><path clip-rule="evenodd" fill-rule="nonzero" d="M0 0H60V60H0Z M20 20H40V40H20Z"/></clipPath>');
  expect(ring.map((item) => [item.rule, item.outlines.length])).toEqual([['evenodd', 2]]);
  expect(clipsOf('<clipPath id="c" style="clip-rule: evenodd"><rect width="10" height="10"/></clipPath>')[0].rule).toBe('evenodd'); // inherited

  // objectBoundingBox: the box of the shape or the group, the clip path's transform in the user space outside it.
  const round = '<clipPath id="o" clipPathUnits="objectBoundingBox"><rect width="0.5" height="1"/></clipPath>';
  expect(clipGroups(readSvgFile(svg(`${round}<rect x="20" y="20" width="40" height="20" clip-path="url(#o)"/>`)))[0][0]).toEqual([[20, 20, 40, 40]]);
  const boxed = readSvgFile(svg(`${round}<g clip-path="url(#o)" transform="translate(10 0)"><rect width="20" height="10"/><rect x="40" y="30" width="20" height="10"/></g>`));
  expect(clipGroups(boxed)[0][0]).toEqual([[10, 0, 40, 40]]); // the group's box is 0 to 60 across, 0 to 40 down
  const moved = '<clipPath id="o" clipPathUnits="objectBoundingBox" transform="translate(10 0)"><rect width="0.5" height="1"/></clipPath><rect width="40" height="20" clip-path="url(#o)"/>';
  expect(clipGroups(readSvgFile(svg(moved)))[0][0]).toEqual([[10, 0, 30, 20]]); // translated in user units, not the box's

  // Nested clip paths are nested groups.
  const nested = readSvgFile(svg(`${HALF}<clipPath id="top"><rect width="100" height="50"/></clipPath><g clip-path="url(#half)"><rect width="100" height="100" clip-path="url(#top)"/><rect width="10" height="10"/></g>`));
  expect(clipGroups(nested)).toEqual([[[[0, 0, 50, 100]], ['group', [[0, 0, 10, 10]]]], [[[0, 0, 100, 50]], [[[0, 0, 100, 100]]]]]);

  // What clips to nothing brings nothing, and says nothing: a flat box under objectBoundingBox, a group in a clip path
  // or a use of one (as browsers draw it, they add nothing).
  for (const text of [
    svg(`${round}<line x1="0" y1="50" x2="100" y2="50" stroke="black" stroke-width="10" clip-path="url(#o)"/>`),
    svg('<clipPath id="c"><g><rect width="40" height="40"/></g></clipPath><rect width="100" height="100" clip-path="url(#c)"/>'),
    svg('<defs><g id="grp"><rect width="40" height="40"/></g></defs><clipPath id="c"><use href="#grp"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>'),
  ]) {
    const art = readSvgFile(text);
    expect(art.items, text).toEqual([]);
    expect(art.left.size, text).toBe(0);
  }

  // A clip path's region without the booleans loaded: what it's on comes in whole, and it's said.
  const regional = readSvgFile(svg(`${HALF}<clipPath id="c" clip-path="url(#half)"><rect width="100" height="40"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>`));
  expect(regional.items.map(boxes)).toEqual([[[0, 0, 100, 100]]]);
  expect([...regional.left]).toEqual(['clip']);
});

test('a Figma frame comes in as a clipped group whose clip is the frame\'s rectangle', () => {
  const art = fitSvg(readSvgFile(clips), 1000, 0);
  const frame = art.items.find((item) => item.group && item.clipped && art.items.some((m) => m.in === item.id && m.clip && boxes(m)[0][0] === 10));
  const members = art.items.filter((item) => item.in === frame.id);
  expect(members.map((item) => !!item.clip)).toEqual([false, false, false, true]);
  expect(boxes(members[3])).toEqual([[10, 10, 70, 70]]);
  expect(members[0]).toMatchObject({ fill: '#2d4552' });
  expect(frame.in).toBe(art.items[0].id); // in the file's group
});

test('the clips-and-masks fixture: its clip paths as design tools write them come in as clipped groups, its masks still left out', () => {
  const art = readSvgFile(clips);
  expect([...art.left]).toEqual(['mask']);
  expect(clipGroups(art)).toEqual([
    [[[10, 10, 70, 70]], [[[10, 10, 70, 70]], [[42, 42, 86, 86]], [[0, 0, 56, 56]]]], // Figma's frame
    [[[110, 10, 160, 55]], [[[100, 0, 170, 30]], [[100, 30, 170, 60]]]], // Illustrator's, by its class, a use of a path
    [[[170, 10, 198, 38]], [[[166, 10, 194, 38]]]], // in the box's units, moved 4 in the user space
  ]);
});

test('fitSvg folds a clipped group only past the depth, its clips with it, and says so', () => {
  const two = '<rect width="10" height="10"/><rect x="20" width="10" height="10"/>';
  const art = readSvgFile(svg(`${HALF}<g clip-path="url(#half)">${two}</g><rect width="5" height="5"/>`));
  expect(fitSvg(art, 6, 0).items.filter((item) => item.clipped || item.clip)).toHaveLength(2); // room for it all, clip kept
  const folded = fitSvg(art, 1000, MOST_GROUP_DEPTH);
  expect(folded.items.map((item) => [!!item.group, !!item.clip])).toEqual([[false, false], [false, false], [false, false]]);
  expect([...folded.left]).toEqual(['clip']);
});

test('a clip path that has its own clip-path, or a shape in it that has one, comes in as one clip of its region', async () => {
  await readySvg('<svg clip-path="url(#c)"/>');
  expect(booleansLoaded()).toBe(true);
  const clipsOf = (text) => readSvgFile(svg(text)).items.filter((item) => item.clip);
  // Two shapes, within the clip path's own clip-path: what's in both, one clip in the art's units, filled evenodd.
  const own = clipsOf('<clipPath id="c" clip-path="url(#d)"><rect width="40" height="40"/><rect x="60" width="40" height="40"/></clipPath><clipPath id="d"><rect x="20" width="60" height="20"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>');
  expect(own).toHaveLength(1);
  expect(own[0]).toMatchObject({ m: IDENTITY, rule: 'evenodd', clip: true });
  expect(boxes(own[0]).sort()).toEqual([[20, 0, 40, 20], [60, 0, 80, 20]]);
  // A shape's own clip-path, inside a clip path; a circle's curves kept, each outline closed.
  const shape = clipsOf('<clipPath id="c"><rect width="60" height="60" clip-path="url(#d)"/><circle cx="80" cy="80" r="10"/></clipPath><clipPath id="d"><rect width="20" height="100"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>');
  expect(shape).toHaveLength(1);
  expect(boxes(shape[0]).sort()).toEqual([[0, 0, 20, 60], [70, 70, 90, 90]]);
  expect(shape[0].outlines.every((o) => o.closed)).toBe(true);
  expect(shape[0].outlines.some((o) => o.points.some(([, , ix, iy]) => ix || iy))).toBe(true);
  // One whose region is nothing brings nothing.
  expect(readSvgFile(svg('<clipPath id="c" clip-path="url(#d)"><rect width="10" height="10"/></clipPath><clipPath id="d"><rect x="50" width="10" height="10"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>')).items).toEqual([]);
});

test('a clip path with text in it, one not displayed, one that loops, and one that names nothing: what it\'s on comes in whole, and it\'s said', () => {
  for (const defs of [
    '<clipPath id="c"><rect width="50" height="50"/><text y="80">Hi</text></clipPath>',
    '<clipPath id="c" style="display: none"><rect width="50" height="50"/></clipPath>',
    '<clipPath id="c" clip-path="url(#c)"><rect width="50" height="50"/></clipPath>',
    '<clipPath id="c"><rect width="50" height="50" clip-path="url(#c)"/></clipPath>',
    '<clipPath id="other"><rect width="50" height="50"/></clipPath>',
    '<mask id="c"><rect width="50" height="50"/></mask>',
    '<clipPath id="c"><rect width="50" height="50"/><image href="x.png" width="50" height="50"/></clipPath>',
    '<defs><text id="t" y="80">Hi</text></defs><clipPath id="c"><rect width="50" height="50"/><use href="#t"/></clipPath>',
    '<defs><image id="i" href="x.png" width="50" height="50"/></defs><clipPath id="c"><use href="#i"/></clipPath>',
  ]) {
    const art = readSvgFile(svg(`${defs}<rect width="100" height="100" clip-path="url(#c)"/>`));
    expect(art.items.map(boxes), defs).toEqual([[[0, 0, 100, 100]]]);
    expect([...art.left], defs).toEqual(['clip']);
  }
  // A filter on a clip path's shape changes nothing: only its outline counts.
  const filtered = readSvgFile(svg('<clipPath id="c"><rect width="50" height="50" filter="url(#f)"/></clipPath><rect width="100" height="100" clip-path="url(#c)"/>'));
  expect(filtered.left.size).toBe(0);
  expect(filtered.items.filter((item) => item.clip)).toHaveLength(1);
});

test('past room, fitSvg folds the clipped groups too once every other has, innermost first, their clips left out and said', () => {
  const clipped = (n) => readSvgFile(svg(`<clipPath id="c"><rect width="50" height="50"/></clipPath>${Array.from({ length: n }, (_, i) => `<rect x="${i % 100}" width="1" height="1" clip-path="url(#c)"/>`).join('')}`));
  // 400 clipped shapes: 1,201 records with the file's group, which folds first; then 100 of the clipped groups.
  const big = fitSvg(clipped(400), 1000, 0);
  expect(big.items).toHaveLength(1000);
  expect(big.items.some((item) => item.file)).toBe(false);
  expect(shapesOf(big).filter((item) => !item.clip)).toHaveLength(400);
  expect([big.items.filter((item) => item.clipped).length, big.items.filter((item) => item.clip).length]).toEqual([300, 300]);
  expect(big.items.filter((item) => item.clip).every((clip) => big.items.some((group) => group.id === clip.in && group.clipped))).toBe(true);
  expect([...big.left]).toEqual(['clip']);
  // 300: 901 records, every clip kept.
  const small = fitSvg(clipped(300), 1000, 0);
  expect([small.items.filter((item) => item.clip).length, small.left.size, small.items.some((item) => item.file)]).toEqual([300, 0, true]);
  // The inner of two nested clipped groups goes first.
  const nested = readSvgFile(svg(`${HALF}<g clip-path="url(#half)"><rect width="10" height="10"/><rect width="20" height="20" clip-path="url(#half)"/></g>`));
  expect(nested.items).toHaveLength(6);
  const fitted = fitSvg(nested, 4, 0);
  expect(fitted.items.map((item) => (item.group ? 'group' : item.clip ? 'clip' : 'shape'))).toEqual(['group', 'shape', 'shape', 'clip']);
  expect(fitted.items[0]).toMatchObject({ file: true, clipped: true });
});
