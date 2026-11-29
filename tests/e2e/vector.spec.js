// The VECTOR tab: the ANSI art with the shapes' outlines over it, and the tools that draw and change them.
import { test, expect, openApp, store, tab, pickLayer, settled, startScreen, drag } from './support.js';

// The page position of grid pixel (x, y) (fractional) in the ANSI and VECTOR views.
async function gridPoint(page, x, y) {
  const box = await page.locator('.ansi-editor .display').boundingBox();
  const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: p.rows }));
  return { x: box.x + x * (box.width / cols), y: box.y + y * (box.height / rows) };
}

// A rectangle from (x0, y0) to (x1, y1), in grid pixels, added through the store; its key.
const addRect = (page, x0, y0, x1, y1) => store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, fill: '#ff0000', stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0],
  points: [[${x0}, ${y0}, 0, 0, 0, 0, 0], [${x1}, ${y0}, 0, 0, 0, 0, 0], [${x1}, ${y1}, 0, 0, 0, 0, 0], [${x0}, ${y1}, 0, 0, 0, 0, 0]] })`);
const matrix = (page, key) => store(page, 'project', `(p) => p.shapes.get('${key}').m`);
const selected = (page) => store(page, 'workspace', (w) => w.vectorSelected);
const cells = (page) => store(page, 'project', (p) => p.cells.map((c) => c.char + c.fg.hex + c.bg.hex).join('|'));

async function dragPoints(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (to.x - from.x) * i / 6, from.y + (to.y - from.y) * i / 6);
  await page.mouse.up();
}

test('the VECTOR tab shows the ANSI art and its address is /vector', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/vector');
  await expect(page.locator('.ansi-editor .display canvas')).toBeVisible();
  await expect(page.locator('.vector-overlay')).toHaveCount(1);
  await page.keyboard.press('v');
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vselect');
});

test('Alt-dragging a handle scales the selection from its center', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await settled(page);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  // the bottom-right handle, from (20, 20) out to (25, 25): twice the size about the middle, (15, 15), not 1.5 from the top-left
  await page.keyboard.down('Alt');
  await dragPoints(page, await gridPoint(page, 20, 20), await gridPoint(page, 25, 25));
  await page.keyboard.up('Alt');
  const m = await matrix(page, key);
  expect(m[0]).toBeCloseTo(2, 1);
  expect(m[3]).toBeCloseTo(2, 1);
  expect(m[4]).toBeCloseTo(-15, 0);
  expect(m[5]).toBeCloseTo(-15, 0);
});

test('clicking a shape selects it, dragging moves it, a handle scales it, the knob rotates it, and undo takes each back', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bare = await cells(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await settled(page);
  expect(await cells(page)).not.toBe(bare);

  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  expect(await selected(page)).toEqual([key]);

  await dragPoints(page, await gridPoint(page, 15, 15), await gridPoint(page, 19, 17));
  const moved = await matrix(page, key);
  expect(moved[0]).toBe(1);
  expect(moved[4]).toBeCloseTo(4, 0);
  expect(moved[5]).toBeCloseTo(2, 0);

  // the bottom-right handle, from (24, 22) out to (34, 32): twice as wide and as tall, the top-left staying
  await dragPoints(page, await gridPoint(page, 24, 22), await gridPoint(page, 34, 32));
  const scaled = await matrix(page, key);
  expect(scaled[0]).toBeCloseTo(2, 1);
  expect(scaled[3]).toBeCloseTo(2, 1);

  // the knob, 24 CSS px above the top edge's middle, dragged a quarter turn around the center
  const center = await gridPoint(page, 24, 22), top = await gridPoint(page, 24, 12);
  const knob = { x: top.x, y: top.y - 24 };
  await dragPoints(page, knob, { x: center.x + (center.y - knob.y), y: center.y });
  const turned = await matrix(page, key);
  expect(Math.abs(turned[1])).toBeGreaterThan(1); // b: a rotation's sine, scaled

  for (const back of [scaled, moved, [1, 0, 0, 1, 0, 0]]) {
    await page.keyboard.press('ControlOrMeta+z');
    expect(await matrix(page, key)).toEqual(back);
  }
});

test('Esc deselects and arrows nudge; a double-click edits points, and Esc leaves them first', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  await page.keyboard.press('ArrowRight');
  expect((await matrix(page, key))[4]).toBe(1);
  await page.keyboard.press('Shift+ArrowDown');
  expect((await matrix(page, key))[5]).toBe(10);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await matrix(page, key))[5]).toBe(0);
  await page.keyboard.press('Escape');
  expect(await selected(page)).toEqual([]);

  await page.mouse.dblclick(...Object.values(await gridPoint(page, 16, 15)));
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(key);
  await page.keyboard.press('Escape');
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(null);
  expect(await selected(page)).toEqual([key]);
  await page.keyboard.press('Delete');
  expect(await store(page, 'project', (p) => p.shapes.size)).toBe(0);
});

const shapeList = (page) => store(page, 'project', (p) => [...p.shapes].map(([key, s]) => ({ key, ...s })));
const undoSteps = async (page, n) => { for (let i = 0; i < n; i++) await page.keyboard.press('ControlOrMeta+z'); };

test('the Shape tool draws a rectangle, an ellipse and a 5-sided polygon that convert to cells, each one undo step', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bare = await cells(page);
  await page.keyboard.press('u');
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vshape');
  const kinds = [['Rectangle', 10, 4], ['Ellipse', 25, 4], ['Polygon', 40, 5]];
  for (const [kind, x, points] of kinds) {
    await page.getByRole('button', { name: kind, exact: true }).click();
    await dragPoints(page, await gridPoint(page, x, 10), await gridPoint(page, x + 10, 20));
    const list = await shapeList(page);
    expect(list.at(-1).points).toHaveLength(points);
    expect(await selected(page)).toEqual([list.at(-1).key]);
  }
  expect((await shapeList(page)).map((s) => s.points[0].length)).toEqual([7, 7, 7]);
  // Sides says how many, beside its slider, and follows it; the polygon, still selected, is drawn again with it, a
  // quick run of key presses one undo step.
  const sides = page.locator('.tool-setting-group').filter({ has: page.getByLabel('Sides', { exact: true }) });
  await expect(sides.locator('.readout')).toHaveText('5');
  await page.getByLabel('Sides', { exact: true }).press('ArrowRight');
  await expect(sides.locator('.readout')).toHaveText('6');
  expect((await shapeList(page)).at(-1).points).toHaveLength(6);
  await page.getByLabel('Sides', { exact: true }).press('ArrowRight');
  expect((await shapeList(page)).at(-1).points).toHaveLength(7);
  await settled(page);
  expect(await cells(page)).not.toBe(bare);
  await page.mouse.click(...Object.values(await gridPoint(page, 60, 10))); // a click makes nothing
  expect(await shapeList(page)).toHaveLength(3);
  await undoSteps(page, 1);
  expect((await shapeList(page)).at(-1).points).toHaveLength(5); // both presses of Sides
  await undoSteps(page, 3);
  expect(await shapeList(page)).toHaveLength(0);
});

test('on VECTOR the color pair is Fill and Stroke: it shows the selected shape\'s, or the next shape\'s, and the options row has no colors and stays the height ANSI\'s is', async ({ page }) => {
  await openApp(page);
  await tab(page, 'ANSI').click();
  await page.keyboard.press('m');
  const height = async () => (await page.locator('.edit-toolbar').boundingBox()).height;
  const ansi = await height();
  await pickLayer(page);
  const pair = page.locator('.color-pair');
  await expect(pair.getByRole('button', { name: 'Fill', exact: true })).toBeVisible();
  await expect(pair.getByRole('button', { name: 'Stroke', exact: true })).toBeVisible();
  await expect(page.locator('.vector-options').getByRole('button', { name: 'Fill', exact: true })).toHaveCount(0);
  expect(await height()).toBe(ansi);
  const fg = await store(page, 'workspace', (w) => w.editFgColor);
  await expect(pair.getByRole('button', { name: 'Fill', exact: true })).toHaveAttribute('title', new RegExp(`^Fill: ${fg} \\(`));
  await expect(pair.getByRole('button', { name: 'Stroke', exact: true })).toHaveAttribute('title', /^Stroke: none \(/);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  expect(await selected(page)).toEqual([key]);
  await expect(pair.getByRole('button', { name: 'Fill', exact: true })).toHaveAttribute('title', /^Fill: #ff0000 \(/);
  expect(await height()).toBe(ansi);
  await page.keyboard.press('ControlOrMeta+Shift+x'); // swaps the shape's Fill and Stroke
  expect((await shapeList(page))[0]).toMatchObject({ fill: null, stroke: '#ff0000' });
  await page.keyboard.press('ControlOrMeta+z');
  expect((await shapeList(page))[0]).toMatchObject({ fill: '#ff0000', stroke: null });
  expect(await store(page, 'workspace', (w) => w.editFgColor)).toBe(fg); // ANSI's colors are left alone
});

test('a shape just drawn, shown selected, takes a Fill or Stroke change, and the next shape drawn gets it too; while the Pen draws, only the next does', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await store(page, 'workspace', (w) => { w.recentColors = ['#00ff00']; });
  await page.keyboard.press('u');
  await dragPoints(page, await gridPoint(page, 10, 10), await gridPoint(page, 20, 20));
  const [drawn] = await shapeList(page);
  expect(await store(page, 'workspace', (w) => [w.activeTool, w.vectorSelected.length])).toEqual(['vshape', 1]);
  await page.locator('.color-pair .chip.fg').click();
  await page.locator('.color-popover .swatch.small').first().click();
  await page.keyboard.press('Escape');
  expect((await shapeList(page))[0].fill).toBe('#00ff00');
  await dragPoints(page, await gridPoint(page, 30, 10), await gridPoint(page, 40, 20));
  expect((await shapeList(page)).map((s) => s.fill)).toEqual(['#00ff00', '#00ff00']);
  expect(drawn.fill).not.toBe('#00ff00');
  await undoSteps(page, 2); // the second shape, the color
  expect((await shapeList(page)).map((s) => s.fill)).toEqual([drawn.fill]);

  // The Pen, mid-shape: its color is the next one's, and the selection's left alone.
  await page.keyboard.press('p');
  await page.mouse.click(...Object.values(await gridPoint(page, 30, 30)));
  await page.mouse.click(...Object.values(await gridPoint(page, 40, 30)));
  await page.locator('.color-pair .chip.bg').click();
  await page.locator('.color-popover .swatch.small').first().click();
  await page.keyboard.press('Escape');
  expect((await shapeList(page))[0].stroke).toBe(null);
  expect(await store(page, 'workspace', (w) => w.vectorStyle.stroke)).toBe('#00ff00');
});

test('VECTOR\'s color box is the one the other tabs have, with Fill and Stroke for FG and BG, and Swap', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await store(page, 'workspace', (w) => { w.recentColors = ['#00ff00']; });
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  expect(await selected(page)).toEqual([key]);
  await page.locator('.color-pair .chip.fg').click();
  const box = page.locator('.color-popover');
  await expect(box.locator('.head button.on')).toHaveText('Fill');
  await box.getByRole('button', { name: 'Stroke', exact: true }).click();
  await expect(box.locator('.head button.on')).toHaveText('Stroke');
  await box.locator('.swatch.small').first().click(); // the stroke's now
  expect((await shapeList(page))[0]).toMatchObject({ fill: '#ff0000', stroke: '#00ff00' });
  await box.getByRole('button', { name: /Swap/ }).click();
  expect((await shapeList(page))[0]).toMatchObject({ fill: '#00ff00', stroke: '#ff0000' });
  await page.keyboard.press('Escape');
  await undoSteps(page, 2); // Swap, Stroke
  expect((await shapeList(page))[0]).toMatchObject({ fill: '#ff0000', stroke: null });
});

// Shift held once the drag is going (pressed first, it adds to or takes from the selection).
test('Shift while moving a shape keeps it on a straight line or a 45° angle', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  const drag = async (to) => {
    const from = await gridPoint(page, 15, 15);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 4, from.y + 4);
    await page.keyboard.down('Shift');
    const end = await gridPoint(page, 15 + to.x, 15 + to.y);
    for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (end.x - from.x) * i / 6, from.y + (end.y - from.y) * i / 6);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const m = await matrix(page, key);
    await page.keyboard.press('ControlOrMeta+z');
    return [m[4], m[5]];
  };
  const [ax, ay] = await drag({ x: 12, y: 2 }); // mostly across: level
  expect(ay).toBe(0);
  expect(ax).toBeGreaterThan(10);
  const [bx, by] = await drag({ x: 2, y: -12 }); // mostly up: straight up
  expect(bx).toBe(0);
  expect(by).toBeLessThan(-10);
  const [cx, cy] = await drag({ x: 9, y: 11 }); // near the diagonal: on it
  expect(cx).toBeCloseTo(cy, 4);
  expect(cx).toBeGreaterThan(8);
  expect(await matrix(page, key)).toEqual([1, 0, 0, 1, 0, 0]);
});

test('Fill, Stroke and the Stroke box\'s Width change the selected shape; Forward and Back restack it; Delete removes it', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await store(page, 'workspace', (w) => { w.recentColors = ['#00ff00']; });
  const below = await addRect(page, 10, 10, 20, 20);
  const above = await addRect(page, 15, 15, 25, 25);
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  expect(await selected(page)).toEqual([below]);

  await page.locator('.color-pair .chip.fg').click();
  await page.locator('.color-popover .swatch.none').click();
  await page.locator('.color-pair .chip.bg').click();
  await page.locator('.color-popover .swatch.small').first().click();
  await page.locator('.color-popover').getByLabel('Stroke width', { exact: true }).fill('4');
  await page.keyboard.press('Escape');
  await expect(page.locator('.vector-options').getByLabel('Stroke width', { exact: true })).toHaveCount(0); // not in the row
  const changed = (await shapeList(page)).find((s) => s.key === below);
  expect([changed.fill, changed.stroke, changed.width]).toEqual([null, '#00ff00', 4]);

  const z = async () => Object.fromEntries((await shapeList(page)).map((s) => [s.key, s.z]));
  const before = await z(page);
  await page.getByRole('button', { name: 'Forward', exact: true }).click();
  expect((await z(page))[below]).toBeGreaterThan((await z(page))[above]);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await z(page)).toEqual(before);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  expect((await shapeList(page)).map((s) => s.key)).toEqual([above]);

  await undoSteps(page, 6); // Delete, Back, Forward, Stroke width, Stroke, Fill
  const back = (await shapeList(page)).find((s) => s.key === below);
  expect([back.fill, back.stroke, back.width]).toEqual(['#ff0000', null, 1]);
});

test('Cmd+A selects every shape, with Vector select, and not the page\'s text', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20), b = await addRect(page, 30, 10, 40, 20);
  await page.keyboard.press('p'); // from another tool, and with a Pen shape under way
  await page.mouse.click(...Object.values(await gridPoint(page, 10, 40)));
  await page.mouse.click(...Object.values(await gridPoint(page, 30, 40)));
  await page.keyboard.press('ControlOrMeta+a');
  const drawn = (await shapeList(page)).map((s) => s.key);
  expect(drawn).toHaveLength(3); // the Pen's shape finished first
  expect(await selected(page)).toEqual(expect.arrayContaining([a, b, ...drawn]));
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vselect');
  expect(await page.evaluate(() => String(window.getSelection()))).toBe('');
});

test('zoomed in to 800%, the Pen puts a point where the pointer is, to a fraction of a cell', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await store(page, 'workspace', (w) => w.setAnsiZoom(8));
  await settled(page);
  const view = await page.locator('.ansi-editor > article').boundingBox();
  const box = await page.locator('.ansi-editor .display').boundingBox();
  const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: p.rows }));
  const unit = box.width / cols;
  expect(unit).toBeGreaterThan(40); // a grid pixel, many screen pixels wide
  // Two points a quarter of a grid pixel off the grid, in the middle of the view.
  const at = (dx) => ({ x: view.x + view.width / 2 + dx * unit, y: view.y + view.height / 2 });
  const grid = ({ x, y }) => [(x - box.x) / (box.width / cols), (y - box.y) / (box.height / rows)];
  await page.keyboard.press('p');
  const a = at(0), b = at(2.25);
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
  await page.keyboard.press('Enter');
  const [shape] = await shapeList(page);
  for (const [i, p] of [a, b].entries()) {
    const [x, y] = grid(p);
    expect(shape.points[i][0]).toBeCloseTo(x, 1);
    expect(shape.points[i][1]).toBeCloseTo(y, 1);
  }
  expect(shape.points[1][0] - shape.points[0][0]).toBeCloseTo(2.25, 1);
});

test('Cmd+C and Cmd+V copy the selected shapes and paste them on top, selected; Cmd+X cuts', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20), b = await addRect(page, 30, 10, 40, 20);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  let shapes = await shapeList(page);
  expect(shapes).toHaveLength(4);
  const pasted = shapes.filter((s) => ![a, b].includes(s.key));
  expect(pasted.map(({ points, fill }) => ({ points, fill }))).toEqual(shapes.filter((s) => [a, b].includes(s.key)).map(({ points, fill }) => ({ points, fill })));
  expect(pasted.map((s) => s.m)).toEqual([[1, 0, 0, 1, 2, 2], [1, 0, 0, 1, 2, 2]]); // a little right and down, to be seen
  await page.keyboard.press('ControlOrMeta+v'); // again: past those
  expect((await shapeList(page)).at(-1).m).toEqual([1, 0, 0, 1, 4, 4]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(Math.min(...pasted.map((s) => s.z))).toBeGreaterThan(Math.max(...shapes.filter((s) => [a, b].includes(s.key)).map((s) => s.z))); // on top
  expect((await selected(page)).sort()).toEqual(pasted.map((s) => s.key).sort());
  await page.keyboard.press('ControlOrMeta+z'); // one step
  expect(await shapeList(page)).toHaveLength(2);

  expect((await selected(page)).sort()).toEqual([a, b].sort()); // undoing the paste: the selection before it
  await page.keyboard.press('Escape');
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15))); // a alone
  await page.keyboard.press('ControlOrMeta+x');
  shapes = await shapeList(page);
  expect(shapes.map((s) => s.key)).toEqual([b]);
  await page.keyboard.press('p'); // pasted from any tool, with Vector select
  await page.keyboard.press('ControlOrMeta+v');
  shapes = await shapeList(page);
  expect(shapes).toHaveLength(2);
  expect(shapes.find((s) => s.key !== b).m).toEqual([1, 0, 0, 1, 0, 0]); // a cut pastes back where it was
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vselect');
});

test('Cmd+V on ANSI with shapes copied puts them on a vector layer of their own above the picked layer, on VECTOR, as one undo step', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await pickLayer(page, 'Layer 1'); // back to ANSI, a cells layer picked
  await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
  const stack = () => store(page, 'project', (p) => p.layers.map(({ id, kind }) => `${kind}:${id}`));
  const before = await stack(), picked = await store(page, 'workspace', (w) => w.pickedLayer);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await shapeList(page)).length).toBe(2);
  const after = await stack(), at = after.findIndex((layer) => layer === `cells:${picked}`);
  expect(after).toHaveLength(before.length + 1);
  expect(after[at + 1]).toMatch(/^vector:/); // directly above the layer that was picked
  const made = after[at + 1].slice(7), pasted = (await shapeList(page)).find((s) => s.key !== a);
  expect(pasted.layer).toBe(made);
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  expect(await store(page, 'workspace', (w) => w.pickedLayer)).toBe(made);
  expect(await selected(page)).toEqual([pasted.key]);
  await page.keyboard.press('ControlOrMeta+z'); // the shapes and their layer, together
  expect(await stack()).toEqual(before);
  expect((await shapeList(page)).map((s) => s.key)).toEqual([a]);
});

test.describe('between tabs', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('shapes copied in one tab paste into another, where they were; its Paste button pastes only its own', async ({ page }) => {
    await openApp(page);
    await pickLayer(page);
    await settled(page);
    await addRect(page, 10, 10, 20, 20);
    const outer = await addRect(page, 30, 10, 40, 20), inner = await addRect(page, 33, 13, 37, 17);
    await store(page, 'project', `(p) => p.joinShapes(['${outer}', '${inner}'])`); // a ring: two outlines
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+c');
    const drawing = (list) => list.map(({ points, more, fill, stroke, width, m, rule }) => ({ points, more, fill, stroke, width, m, rule }));
    const copied = drawing(await shapeList(page));
    expect(copied[1].more).toHaveLength(1);

    const other = await page.context().newPage();
    await openApp(other);
    await pickLayer(other);
    await settled(other);
    await other.keyboard.press('v');
    await expect(other.locator('.vector-options').getByRole('button', { name: /^Clipboard is empty in this tab\. To paste from another tab or app, press (⌘V|Ctrl\+V)$/ })).toBeDisabled();
    await other.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await shapeList(other)).length).toBe(2);
    const pasted = await shapeList(other);
    expect(drawing(pasted)).toEqual(copied);
    expect((await selected(other)).sort()).toEqual(pasted.map((s) => s.key).sort());
    await other.keyboard.press('ControlOrMeta+z'); // one step
    expect(await shapeList(other)).toHaveLength(0);
  });
});

test('Vector select\'s Copy, Cut and Paste buttons', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await addRect(page, 10, 10, 20, 20);
  await page.keyboard.press('v');
  const button = (name) => page.locator('.vector-options').getByRole('button', { name });
  await expect(button(/^Copy/)).toBeDisabled();
  await expect(button(/^Clipboard is empty in this tab/)).toBeDisabled();
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  await button(/^Copy/).click();
  await button(/^Paste/).click();
  expect(await shapeList(page)).toHaveLength(2);
  await button(/^Cut/).click();
  expect(await shapeList(page)).toHaveLength(1);
  await expect(button(/^Copy/)).toBeDisabled();
  await button(/^Paste/).click();
  expect(await shapeList(page)).toHaveLength(2);
});

test('a box dragged over empty canvas selects what it touches, and undo brings back a selection lost by a click', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20), b = await addRect(page, 30, 10, 40, 20);
  await addRect(page, 10, 40, 20, 50);
  await page.keyboard.press('v');
  const from = await gridPoint(page, 5, 25), to = await gridPoint(page, 35, 15);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await expect(page.locator('.vector-overlay rect.marquee')).toBeVisible();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.vector-overlay rect.marquee')).toHaveCount(0);
  expect((await selected(page)).sort()).toEqual([a, b].sort());
  await page.mouse.click(...Object.values(await gridPoint(page, 60, 60))); // oops: empty canvas
  expect(await selected(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await selected(page)).sort()).toEqual([a, b].sort());
  expect(await shapeList(page)).toHaveLength(3);
});

test('the eyedropper sets the selected shape\'s fill, and Shift its stroke', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  const color = await store(page, 'project', (p) => p.rawColorAt(40.5, 30.5));
  await page.keyboard.press('i');
  await page.mouse.click(...Object.values(await gridPoint(page, 40.5, 30.5)));
  expect((await shapeList(page))[0].fill).toBe(color);
  await page.keyboard.down('Shift');
  await page.mouse.click(...Object.values(await gridPoint(page, 40.5, 30.5)));
  await page.keyboard.up('Shift');
  expect((await shapeList(page))[0].stroke).toBe(color);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await shapeList(page))[0].stroke).toBe(null);

  await expect(page.locator('.ansi-status .hint')).not.toContainText('pick stroke color'); // until Shift's held
  await page.keyboard.down('Shift');
  await expect(page.locator('.ansi-status .hint')).toContainText('pick stroke color');
  await page.keyboard.up('Shift');

  // Stroke chosen in the options row (a phone has no Shift): a click sets the stroke, and Shift the fill.
  const row = page.locator('.tool-setting-group').filter({ has: page.getByRole('button', { name: 'Stroke', exact: true }) });
  await expect(row.locator('.option-label')).toHaveText('Pick'); // as the ANSI view's FG and BG are
  await page.keyboard.down('Shift'); // held: the one it'll set is lit
  await expect(row.getByRole('button', { name: 'Stroke', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(row.getByRole('button', { name: 'Fill', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.up('Shift');
  await expect(row.getByRole('button', { name: 'Fill', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await row.getByRole('button', { name: 'Stroke', exact: true }).click();
  await page.keyboard.down('Shift');
  await expect(page.locator('.ansi-status .hint')).toContainText('pick fill color');
  await page.keyboard.up('Shift');
  const other = await store(page, 'project', (p) => p.rawColorAt(5.5, 5.5));
  await page.mouse.click(...Object.values(await gridPoint(page, 5.5, 5.5)));
  expect((await shapeList(page))[0]).toMatchObject({ fill: color, stroke: other });
  await page.keyboard.down('Shift');
  await page.mouse.click(...Object.values(await gridPoint(page, 40.5, 30.5)));
  await page.keyboard.up('Shift');
  expect((await shapeList(page))[0]).toMatchObject({ fill: color, stroke: other });
  await page.keyboard.down('Shift');
  await page.mouse.click(...Object.values(await gridPoint(page, 5.5, 5.5)));
  await page.keyboard.up('Shift');
  expect((await shapeList(page))[0].fill).toBe(other);
  await row.getByRole('button', { name: 'Fill', exact: true }).click();

  await store(page, 'workspace', (w) => { w.vectorSelected = []; });
  await page.mouse.click(...Object.values(await gridPoint(page, 40.5, 30.5)));
  expect(await store(page, 'workspace', (w) => w.vectorStyle.fill)).toBe(color);
  expect(key).toMatch(/^v:/);
});

test('the Pen draws a closed shape with a curve, and Enter or a tool change leaves an open one', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bare = await cells(page);
  await page.keyboard.press('p');
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('pen');
  const click = async (x, y) => page.mouse.click(...Object.values(await gridPoint(page, x, y)));
  await click(10, 10);
  await click(30, 10);
  await dragPoints(page, await gridPoint(page, 30, 30), await gridPoint(page, 36, 30)); // a smooth point
  await click(10.2, 10.2); // the first point: closed
  const [closed] = await shapeList(page);
  expect(closed).toMatchObject({ closed: true, stroke: null });
  expect(closed.points).toHaveLength(3);
  expect(closed.points[2][6]).toBe(1);
  expect(closed.points[2][4]).toBeCloseTo(6, 0);
  await expect.poll(() => cells(page)).not.toEqual(bare);
  expect(await store(page, 'workspace', (w) => w.vectorPen)).toBe(null);

  await click(5, 40);
  await click(25, 45);
  await page.keyboard.press('Enter');
  await click(5, 50);
  await click(25, 55);
  await page.keyboard.press('v');
  const shapes = await shapeList(page);
  expect(shapes).toHaveLength(3);
  expect(shapes.filter((s) => !s.closed)).toHaveLength(2);
  for (const open of shapes.filter((s) => !s.closed)) expect(open.fill).toBe(null);
  await undoSteps(page, 3);
  await expect.poll(() => cells(page)).toEqual(bare);
});

test('Shift with the Pen keeps the next point, and a smooth point\'s handle, across, up and down or at 45°', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await page.keyboard.press('p');
  const at = (x, y) => gridPoint(page, x, y);
  await page.mouse.click(...Object.values(await at(10, 10)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...Object.values(await at(30, 12))); // mostly across: level with the first
  await page.mouse.click(...Object.values(await at(40, 21))); // near the diagonal: on it
  await dragPoints(page, await at(40, 40), await at(46, 41.5)); // straight down, its handle level
  await page.keyboard.up('Shift');
  await page.keyboard.press('Enter');
  const [{ points }] = await shapeList(page);
  expect(points[1][1]).toBeCloseTo(points[0][1], 4);
  expect(points[2][0] - points[1][0]).toBeCloseTo(points[2][1] - points[1][1], 4);
  expect(points[3][0]).toBeCloseTo(points[2][0], 4);
  expect(points[3][5]).toBeCloseTo(0, 4);
  expect(points[3][4]).toBeGreaterThan(4);
});

test('undo while the Pen draws takes back the last point, and only that, even on a first shape', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await page.keyboard.press('p');
  const at = (x, y) => gridPoint(page, x, y), undo = page.locator('.history-group button').first();
  await expect(undo).toBeEnabled(); // the vector layer added is a step of its own
  await page.mouse.click(...Object.values(await at(10, 10)));
  await page.mouse.click(...Object.values(await at(30, 10)));
  await page.keyboard.press('ControlOrMeta+z');
  expect(await store(page, 'project', (p) => [...p.shapes.values()].map((s) => s.points.length))).toEqual([1]);
  await undo.click();
  expect(await store(page, 'project', (p) => p.shapes.size)).toBe(0);
  expect(await store(page, 'project', (p) => p.layers.map((l) => l.id))).toEqual(['base', 'edit', 'vector']); // the layer's add is the step left
  await undo.click();
  expect(await store(page, 'project', (p) => p.layers.map((l) => l.id))).toEqual(['base', 'edit']);
  await expect(undo).toBeDisabled();
});

test('Shift with the Pen shows the next segment where the point will go, before the click', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await page.keyboard.press('p');
  const at = (x, y) => gridPoint(page, x, y), next = page.locator('.vector-overlay line.box');
  await page.mouse.click(...Object.values(await at(10, 10)));
  await page.mouse.move(...Object.values(await at(30, 13)));
  const ends = async () => Object.fromEntries(await Promise.all(['x1', 'y1', 'x2', 'y2'].map(async (a) => [a, Number(await next.getAttribute(a))])));
  expect((await ends()).y2).toBeGreaterThan((await ends()).y1 + 2); // the pointer, a little below
  await page.keyboard.down('Shift');
  await expect.poll(async () => { const e = await ends(); return Math.abs(e.y2 - e.y1); }).toBeLessThan(0.01); // level: where the click puts it
  await page.mouse.move(...Object.values(await at(12, 30)));
  await expect.poll(async () => { const e = await ends(); return Math.abs(e.x2 - e.x1); }).toBeLessThan(0.01); // straight down
  await page.keyboard.up('Shift');
  await expect.poll(async () => { const e = await ends(); return Math.abs(e.x2 - e.x1); }).toBeGreaterThan(2);
});

test('Shift while editing points keeps a dragged point on a straight line, and a handle across, up and down or at 45°', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 30, 30);
  const point = (i) => store(page, 'project', `(p) => p.shapes.get('${key}').points[${i}]`);
  await page.mouse.dblclick(...Object.values(await gridPoint(page, 20, 20)));
  await page.mouse.move(...Object.values(await gridPoint(page, 30, 30)));
  await page.mouse.down();
  await page.keyboard.down('Shift');
  for (let i = 1; i <= 6; i++) await page.mouse.move(...Object.values(await gridPoint(page, 30 + i, 30 + i / 4)));
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const moved = await point(2);
  expect(moved[1]).toBeCloseTo(30, 4);
  expect(moved[0]).toBeGreaterThan(35);

  await page.locator('.vector-options').getByRole('button', { name: 'Smooth', exact: true }).click();
  const smooth = await point(2);
  await page.keyboard.down('Shift');
  await dragPoints(page, await gridPoint(page, smooth[0] + smooth[4], smooth[1] + smooth[5]), await gridPoint(page, smooth[0] + 8, smooth[1] + 7));
  await page.keyboard.up('Shift');
  const bent = await point(2);
  expect(bent[4]).toBeCloseTo(bent[5], 4);
  expect(bent[4]).toBeGreaterThan(6);
});

// A two-point path from (10, 20) to (30, 20), its out handle bulging the curve up: its ends and that handle, in grid pixels.
const addLine = (page) => store(page, 'project', `(p) => p.addShape({ z: 0, closed: false, fill: null, stroke: '#ff0000', width: 1, m: [1, 0, 0, 1, 0, 0],
  points: [[10, 20, 0, 0, 6, -4, 0], [30, 20, 0, 0, 0, 0, 0]] })`);
const lineEnds = (page, key) => store(page, 'project', `(p) => {
  const s = p.shapes.get('${key}'), [a, b, c, d, e, f] = s.m, w = (x, y) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
  const [p0, p1] = s.points;
  return { start: w(p0[0], p0[1]), end: w(p1[0], p1[1]), out: w(p0[0] + p0[4], p0[1] + p0[5]) };
}`);

test('the Node tool (A) edits the points of the shape pressed, a two-point line\'s ends too, and a double-click with Vector select switches to it', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const line = await addLine(page);
  await page.keyboard.press('a');
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vnode');
  await dragPoints(page, await gridPoint(page, 30, 20), await gridPoint(page, 34, 26)); // one press: its points, and the end dragged
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(line);
  expect((await lineEnds(page, line)).end).toMatchObject({ x: expect.closeTo(34, 0), y: expect.closeTo(26, 0) });
  await expect(page.locator('.ansi-status .hint')).toHaveText('Space pan'); // Alt's hint shows while it's held
  await page.keyboard.down('Alt');
  await expect(page.locator('.ansi-status .hint')).toContainText('drag handle to adjust it independently');
  await page.keyboard.up('Alt');
  await page.keyboard.press('Escape');
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(null);

  const rect = await addRect(page, 40, 10, 60, 30);
  await page.keyboard.press('v');
  await page.mouse.dblclick(...Object.values(await gridPoint(page, 50, 20)));
  expect(await store(page, 'workspace', (w) => [w.activeTool, w.vectorPoints])).toEqual(['vnode', rect]);
  await page.keyboard.press('v');
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(null);
  expect(await selected(page)).toEqual([rect]);
});

test('the Node tool shows and drags the points of every outline in a shape', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, fill: '#ff0000', stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0], rule: 'evenodd',
    points: [[10, 10, 0, 0, 0, 0, 0], [40, 10, 0, 0, 0, 0, 0], [40, 40, 0, 0, 0, 0, 0], [10, 40, 0, 0, 0, 0, 0]],
    more: [[true, [[20, 20, 0, 0, 0, 0, 0], [30, 20, 0, 0, 0, 0, 0], [30, 30, 0, 0, 0, 0, 0], [20, 30, 0, 0, 0, 0, 0]]]] })`);
  await page.keyboard.press('a');
  await page.mouse.click(...Object.values(await gridPoint(page, 12, 25))); // on the band: its points
  await expect(page.locator('.vector-overlay rect.handle')).toHaveCount(8);
  await dragPoints(page, await gridPoint(page, 30, 30), await gridPoint(page, 33, 34));
  const inner = await store(page, 'project', `(p) => p.shapes.get('${key}').more[0][1][2]`);
  expect(inner[0]).toBeCloseTo(33, 0);
  expect(inner[1]).toBeCloseTo(34, 0);
  const row = page.locator('.vector-options');
  await expect(row.getByRole('button', { name: 'Delete', exact: true })).toBeEnabled(); // the Point row knows an inner point
  await row.getByRole('button', { name: 'Smooth', exact: true }).click();
  expect(await store(page, 'project', `(p) => p.shapes.get('${key}').more[0][1][2][6]`)).toBe(1);
});

test('Join makes two shapes one with a hole, and Separate takes it apart', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const outer = await addRect(page, 10, 10, 40, 40);
  await addRect(page, 20, 20, 30, 30);
  const row = page.locator('.vector-options');
  await page.mouse.click(...Object.values(await gridPoint(page, 12, 12)));
  await expect(row.getByRole('button', { name: 'Join', exact: true })).toBeDisabled();
  await page.keyboard.down('Shift');
  await page.mouse.click(...Object.values(await gridPoint(page, 25, 25)));
  await page.keyboard.up('Shift');
  await row.getByRole('button', { name: 'Join', exact: true }).click();
  expect(await shapeList(page)).toHaveLength(1);
  expect(await selected(page)).toEqual([outer]);
  expect((await shapeList(page))[0]).toMatchObject({ rule: 'evenodd', more: [[true, expect.any(Array)]] });
  await row.getByRole('button', { name: 'Separate', exact: true }).click();
  expect(await shapeList(page)).toHaveLength(2);
  expect(await selected(page)).toHaveLength(2);
  await expect(row.getByRole('button', { name: 'Separate', exact: true })).toBeDisabled();
});

test('Add makes the selected shapes one, and Subtract cuts the one above out of the one below', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bottom = await addRect(page, 10, 10, 30, 30);
  await addRect(page, 20, 20, 40, 40);
  const row = page.locator('.vector-options'), button = (name) => row.getByRole('button', { name, exact: true });
  const both = async () => {
    await page.keyboard.press('Escape'); // none selected
    await page.mouse.click(...Object.values(await gridPoint(page, 12, 12)));
    await expect(button('Add')).toBeDisabled();
    await page.keyboard.down('Shift');
    await page.mouse.click(...Object.values(await gridPoint(page, 38, 38)));
    await page.keyboard.up('Shift');
  };
  await both();
  await button('Add').click();
  await expect.poll(async () => (await shapeList(page)).length).toBe(1);
  expect(await selected(page)).toEqual([bottom]);
  expect((await shapeList(page))[0].points).toHaveLength(8); // the two squares' outline
  await undoSteps(page, 1);
  expect(await shapeList(page)).toHaveLength(2);

  await both();
  await button('Subtract').click();
  await expect.poll(async () => (await shapeList(page)).length).toBe(1);
  expect(await selected(page)).toEqual([bottom]);
  expect((await shapeList(page))[0].points).toHaveLength(6); // a square with its corner cut away
});

test('the Stroke color box sets caps, joins and the miter limit on the selection and on the next shape', async ({ page }) => {
  await openApp(page);
  await tab(page, 'ANSI').click();
  const height = async () => (await page.locator('.edit-toolbar').boundingBox()).height;
  const ansi = await height();
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  expect(await selected(page)).toEqual([key]);
  const row = page.locator('.vector-options');
  expect(await height()).toBe(ansi);
  await expect(row.getByRole('button', { name: 'Stroke', exact: true })).toHaveCount(0); // not in the row
  await page.locator('.color-pair .chip.bg').click();
  await expect(page.locator('.color-popover').getByLabel('Stroke width', { exact: true })).toBeVisible();
  // Its width: the slider to 16 in tenths, a typed one to 64; each one undo step.
  const slider = page.locator('.color-popover').getByLabel('Stroke width', { exact: true });
  await expect(slider).toHaveAttribute('max', '16');
  await expect(slider).toHaveAttribute('step', '0.1');
  const typed = page.locator('.color-popover').getByLabel('Stroke width in pixels', { exact: true });
  for (const [text, width] of [['2.3', 2.3], ['40', 40], ['100', 64], ['0', 0.5]]) {
    await typed.fill(text);
    await typed.press('Enter');
    expect((await shapeList(page))[0].width, text).toBe(width);
    await expect(typed).toHaveValue(String(width));
  }
  await undoSteps(page, 3);
  expect((await shapeList(page))[0].width).toBe(2.3);
  await undoSteps(page, 1);
  const miter = page.locator('.color-popover').getByLabel('Miter', { exact: true });
  await expect(page.getByRole('button', { name: 'Round cap', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(miter).toBeDisabled();
  await page.getByRole('button', { name: 'Butt cap', exact: true }).click();
  await page.getByRole('button', { name: 'Miter join', exact: true }).click();
  expect((await shapeList(page))[0]).toMatchObject({ cap: 'butt', join: 'miter' });
  await expect(page.getByRole('button', { name: 'Butt cap', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(miter).toBeEnabled();
  await miter.fill('10');
  await miter.press('Enter');
  expect((await shapeList(page))[0]).toMatchObject({ miter: 10 });
  await undoSteps(page, 1);
  expect((await shapeList(page))[0]).toMatchObject({ cap: 'butt', join: 'miter' });
  expect((await shapeList(page))[0].miter).toBeUndefined();
  await undoSteps(page, 1);
  expect((await shapeList(page))[0].join).toBeUndefined();
  await undoSteps(page, 1);
  expect((await shapeList(page))[0].cap).toBeUndefined();

  await page.keyboard.press('Escape'); // closes the box
  await page.keyboard.press('Escape'); // deselects
  expect(await selected(page)).toEqual([]);
  await page.keyboard.press('p');
  await page.locator('.color-pair .chip.bg').click();
  await page.getByRole('button', { name: 'Bevel join', exact: true }).click();
  await page.keyboard.press('Escape');
  for (const [x, y] of [[30, 10], [40, 20], [30, 30]]) await page.mouse.click(...Object.values(await gridPoint(page, x, y)));
  await page.keyboard.press('Enter');
  const drawn = (await shapeList(page)).find((s) => s.key !== key);
  expect(drawn).toMatchObject({ join: 'bevel' });
  expect(drawn.cap).toBeUndefined();
  expect(await height()).toBe(ansi);
});

test('the Stroke color box puts the stroke inside, centered on or outside the outline, and an open path\'s to its left or right', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  await page.locator('.color-pair .chip.bg').click();
  const box = page.locator('.color-popover'), button = (name) => box.getByRole('button', { name, exact: true });
  await expect(button('Stroke centered')).toHaveAttribute('aria-pressed', 'true');
  await button('Stroke inside').click();
  expect((await shapeList(page))[0]).toMatchObject({ align: 'inside' });
  await expect(button('Stroke inside')).toHaveAttribute('aria-pressed', 'true');
  await button('Stroke outside').click();
  expect((await shapeList(page))[0]).toMatchObject({ align: 'outside' });
  await undoSteps(page, 1);
  expect((await shapeList(page))[0]).toMatchObject({ align: 'inside' });
  await undoSteps(page, 1);
  expect((await shapeList(page))[0].align).toBeUndefined();

  await page.keyboard.press('Escape'); // closes the box
  await page.keyboard.press('p');
  for (const [x, y] of [[30, 10], [40, 20], [30, 30]]) await page.mouse.click(...Object.values(await gridPoint(page, x, y)));
  await page.keyboard.press('Enter'); // an open path, selected
  expect(await selected(page)).not.toEqual([key]);
  await page.locator('.color-pair .chip.bg').click();
  await expect(button('Stroke inside')).toHaveCount(0); // an open path: its sides instead
  await expect(button('Stroke centered')).toHaveAttribute('aria-pressed', 'true');
  await button('Stroke right of the path').click();
  expect((await shapeList(page)).find((s) => s.key !== key)).toMatchObject({ align: 'right' });
  await expect(button('Stroke right of the path')).toHaveAttribute('aria-pressed', 'true');
  await button('Stroke left of the path').click();
  expect((await shapeList(page)).find((s) => s.key !== key)).toMatchObject({ align: 'left' });
});

test('the Fill color box makes a gradient and takes it back to solid', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bg = await store(page, 'workspace', (w) => w.editBgColor);
  const key = await addRect(page, 10, 10, 20, 20);
  await page.locator('.color-pair .chip.fg').click();
  const box = page.locator('.color-popover');
  await expect(box.getByRole('button', { name: 'Linear', exact: true })).toBeDisabled(); // nothing selected: the next shape's fill is solid
  await page.keyboard.press('Escape');
  await page.mouse.click(...Object.values(await gridPoint(page, 11, 11)));
  expect(await selected(page)).toEqual([key]);
  await page.locator('.color-pair .chip.fg').click();
  await expect(box.getByRole('button', { name: 'Solid', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await box.getByRole('button', { name: 'Linear', exact: true }).click();
  const fill = async () => (await shapeList(page))[0].fill;
  // Across the shape's box, left to right, from its color to the background color.
  expect(await fill()).toEqual({ type: 'linear', stops: [[0, '#ff0000'], [1, bg]], m: [10, 0, 0, 10, 10, 15] });
  await expect(page.locator('.color-pair .chip.fg')).toHaveAttribute('style', /linear-gradient/);
  await expect(page.locator('.color-pair .chip.fg')).toHaveAttribute('title', /^Fill: linear gradient/);
  await box.getByRole('button', { name: 'Radial', exact: true }).click();
  // From the middle to the farthest corner, its stops kept.
  const radial = await fill();
  expect(radial).toMatchObject({ type: 'radial', stops: [[0, '#ff0000'], [1, bg]] });
  expect(radial.m.map((v) => Math.round(v * 100) / 100)).toEqual([7.07, 0, 0, 7.07, 15, 15]);
  await expect(page.locator('.color-pair .chip.fg')).toHaveAttribute('style', /radial-gradient/);
  await box.getByRole('button', { name: 'Solid', exact: true }).click();
  expect(await fill()).toBe('#ff0000'); // its first stop

  await page.keyboard.press('Escape');
  await undoSteps(page, 1);
  expect((await fill()).type).toBe('radial');
  await undoSteps(page, 1);
  expect((await fill()).type).toBe('linear');
  await undoSteps(page, 1);
  expect(await fill()).toBe('#ff0000');

  // Swapping a gradient's Fill and Stroke: the stroke takes the gradient.
  await page.locator('.color-pair .chip.fg').click();
  await box.getByRole('button', { name: 'Linear', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+Shift+x');
  expect((await shapeList(page))[0]).toMatchObject({ fill: null, stroke: { type: 'linear', stops: [[0, '#ff0000'], [1, bg]] } });
});

test('the Stroke color box makes a gradient stroke, which the Node tool edits; with both gradients, Fill or Stroke says which', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bg = await store(page, 'workspace', (w) => w.editBgColor);
  await store(page, 'workspace', (w) => { w.recentColors = ['#ffff00']; });
  await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, fill: '#ff0000', stroke: '#00ff00', width: 2, m: [1, 0, 0, 1, 0, 0],
    points: [[10, 10, 0, 0, 0, 0, 0], [20, 10, 0, 0, 0, 0, 0], [20, 20, 0, 0, 0, 0, 0], [10, 20, 0, 0, 0, 0, 0]] })`);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  await page.locator('.color-pair .chip.bg').click();
  const box = page.locator('.color-popover');
  await box.getByRole('button', { name: 'Linear', exact: true }).click();
  const shape = async () => (await shapeList(page))[0];
  expect((await shape()).stroke).toEqual({ type: 'linear', stops: [[0, '#00ff00'], [1, bg]], m: [10, 0, 0, 10, 10, 15] });
  expect((await shape()).fill).toBe('#ff0000');
  await expect(page.locator('.color-pair .chip.bg')).toHaveAttribute('style', /linear-gradient/);
  await page.keyboard.press('Escape');

  // The Node tool: the stroke's gradient, its only one, with the points. Its last stop, clicked, then recolored in the Stroke box.
  await page.mouse.dblclick(...Object.values(await gridPoint(page, 15, 12)));
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vnode');
  await expect(page.locator('.vector-overlay .stop')).toHaveCount(2);
  await page.mouse.click(...Object.values(await gridPoint(page, 20, 15)));
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(1);
  await page.locator('.color-pair .chip.bg').click();
  await box.locator('.swatch.small').first().click();
  await page.keyboard.press('Escape');
  expect((await shape()).stroke.stops).toEqual([[0, '#00ff00'], [1, '#ffff00']]);
  const which = (name) => page.locator('.vector-options').getByRole('button', { name, exact: true });
  await expect(which('Fill')).toHaveCount(0); // one gradient: no choice

  // The fill a gradient too: the tool goes to it, and Fill or Stroke chooses.
  await page.locator('.color-pair .chip.fg').click();
  await box.getByRole('button', { name: 'Radial', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(which('Fill')).toHaveAttribute('aria-pressed', 'true');
  // As big as the row's other text buttons, and lit when chosen.
  const [fill, sharp] = [await which('Fill').boundingBox(), await which('Sharp').boundingBox()];
  expect(fill.height).toBeCloseTo(sharp.height, 0);
  await expect(which('Fill')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.vector-overlay .stop').first()).toHaveCSS('fill', 'rgb(255, 0, 0)'); // the fill's first stop
  await which('Stroke').click();
  await expect(which('Stroke')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.vector-overlay .stop').first()).toHaveCSS('fill', 'rgb(0, 255, 0)');
});

test('with a gradient fill and stroke, the color box\'s Fill or Stroke shows that gradient\'s handles', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, width: 2, m: [1, 0, 0, 1, 0, 0],
    fill: { type: 'linear', stops: [[0, '#ff0000'], [1, '#0000ff']], m: [10, 0, 0, 10, 10, 15] },
    stroke: { type: 'linear', stops: [[0, '#00ff00'], [1, '#ffff00']], m: [10, 0, 0, 10, 10, 15] },
    points: [[10, 10, 0, 0, 0, 0, 0], [20, 10, 0, 0, 0, 0, 0], [20, 20, 0, 0, 0, 0, 0], [10, 20, 0, 0, 0, 0, 0]] })`);
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  const firstStop = page.locator('.vector-overlay .stop').first();
  const which = (name) => page.locator('.vector-options').getByRole('button', { name, exact: true });
  await expect(firstStop).toHaveCSS('fill', 'rgb(255, 0, 0)');
  await page.locator('.color-pair .chip.bg').click(); // the Stroke chip
  await expect(firstStop).toHaveCSS('fill', 'rgb(0, 255, 0)');
  await expect(which('Stroke')).toHaveAttribute('aria-pressed', 'true');
  const box = page.locator('.color-popover');
  await box.locator('.head').getByRole('button', { name: 'Fill', exact: true }).click();
  await expect(firstStop).toHaveCSS('fill', 'rgb(255, 0, 0)');
  await box.locator('.head').getByRole('button', { name: 'Stroke', exact: true }).click();
  await expect(firstStop).toHaveCSS('fill', 'rgb(0, 255, 0)');
});

test('a double-click on a gradient\'s stop opens its color in that side\'s box; on an end with no stop, the stop whose color shows there', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  // Linear from (10, 15) to (30, 15); its stops short of both ends, as an SVG can have them.
  await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, width: 2, m: [1, 0, 0, 1, 0, 0], fill: '#888888',
    stroke: { type: 'linear', stops: [[0.2, '#ff0000'], [0.5, '#00ff00'], [0.8, '#0000ff']], m: [20, 0, 0, 20, 10, 15] },
    points: [[10, 10, 0, 0, 0, 0, 0], [30, 10, 0, 0, 0, 0, 0], [30, 20, 0, 0, 0, 0, 0], [10, 20, 0, 0, 0, 0, 0]] })`);
  await page.mouse.click(...Object.values(await gridPoint(page, 12, 12)));
  await expect(page.locator('.vector-overlay .stop')).toHaveCount(3);
  await expect(page.locator('.vector-halo .stop')).toHaveCount(3); // each drawn over a dark rim too
  const box = page.locator('.color-popover'), picked = box.locator('input[type="color"]');

  await page.mouse.dblclick(...Object.values(await gridPoint(page, 20, 15)));
  await expect(box).toBeVisible();
  expect(await store(page, 'workspace', (w) => [w.colorBox, w.vectorStop])).toEqual(['bg', 1]); // the Stroke's box
  await expect(picked).toHaveValue('#00ff00');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();

  await page.mouse.dblclick(...Object.values(await gridPoint(page, 30, 15))); // the end, past the last stop
  await expect(picked).toHaveValue('#0000ff');
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(2);
  expect((await shapeList(page))[0].stroke.stops).toHaveLength(3); // nothing added
});

test('the Node tool shows a shape\'s gradient\'s handles with its points; recoloring a stop changes the art; one Delete for a stop or a point; G isn\'t a VECTOR tool', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await store(page, 'workspace', (w) => { w.recentColors = ['#00ff00']; });
  const key = await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0],
    fill: { type: 'linear', stops: [[0, '#ff0000'], [1, '#0000ff']], m: [20, 0, 0, 20, 10, 15] },
    points: [[10, 10, 0, 0, 0, 0, 0], [30, 10, 0, 0, 0, 0, 0], [30, 20, 0, 0, 0, 0, 0], [10, 20, 0, 0, 0, 0, 0]] })`);
  await page.mouse.click(...Object.values(await gridPoint(page, 12, 12)));
  expect(await selected(page)).toEqual([key]);
  await expect(page.locator('.vector-overlay .stop')).toHaveCount(2); // selected: its gradient's handles show
  await page.keyboard.press('g');
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vselect');
  await expect(page.getByRole('dialog', { name: /Keyboard shortcuts/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gradient', exact: true })).toHaveCount(0); // no tool of its own
  await expect(page.locator('.vector-options').getByRole('button', { name: 'Edit points', exact: true })).toHaveCount(0); // a double-click or A does
  await page.mouse.dblclick(...Object.values(await gridPoint(page, 12, 12)));
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vnode');
  await expect(page.getByRole('button', { name: 'Place gradient', exact: true })).toHaveCount(0);
  await expect(page.locator('.vector-overlay .stop')).toHaveCount(2);
  await expect(page.locator('.vector-overlay rect.handle')).toHaveCount(6); // the shape's 4 points and the gradient's 2 ends

  // The last stop, clicked: selected; the Fill box sets its color, one step.
  await settled(page);
  const before = await cells(page);
  await page.mouse.click(...Object.values(await gridPoint(page, 30, 15)));
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(1);
  await expect(page.locator('.vector-overlay .stop.on')).toHaveCount(1);
  await page.locator('.color-pair .chip.fg').click();
  await page.locator('.color-popover .swatch.small').first().click();
  await page.keyboard.press('Escape');
  expect((await shapeList(page))[0].fill.stops).toEqual([[0, '#ff0000'], [1, '#00ff00']]);
  await expect.poll(() => cells(page)).not.toEqual(before);
  await expect(page.locator('.color-pair .chip.fg')).toHaveAttribute('style', /0, 255, 0|#00ff00/i);

  // A drag along the line moves it.
  await dragPoints(page, await gridPoint(page, 20, 15), await gridPoint(page, 20, 18));
  expect((await shapeList(page))[0].fill.m[5]).toBeCloseTo(18, 0);
  await undoSteps(page, 2);
  expect((await shapeList(page))[0].fill).toEqual({ type: 'linear', stops: [[0, '#ff0000'], [1, '#0000ff']], m: [20, 0, 0, 20, 10, 15] });
  // One Delete, an icon: the selected stop, or else the selected point; neither, it's off.
  const remove = page.locator('.vector-options').getByRole('button', { name: 'Delete', exact: true });
  await expect(page.locator('.vector-options').getByRole('button', { name: 'Delete stop', exact: true })).toHaveCount(0);
  await expect(remove.locator('svg')).toHaveCount(1);
  await page.mouse.click(...Object.values(await gridPoint(page, 20, 15))); // the line: a stop added, selected
  expect((await shapeList(page))[0].fill.stops).toHaveLength(3);
  await remove.click();
  expect((await shapeList(page))[0].fill.stops).toHaveLength(2);
  expect((await shapeList(page))[0].points).toHaveLength(4);
  await expect(remove).toBeDisabled();
  await page.mouse.click(...Object.values(await gridPoint(page, 30, 20))); // a point
  await remove.click();
  expect((await shapeList(page))[0].points).toHaveLength(3);
  await undoSteps(page, 3);
  // Another tool lets the stop go.
  await page.mouse.click(...Object.values(await gridPoint(page, 30, 15)));
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(1);
  await page.keyboard.press('v');
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBeNull();
});

test('Vector select clicks down through stacked shapes: a click again a moment later takes the one under it, a drag then moves it, and a quick second click edits its points', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const bottom = await addRect(page, 2, 2, 30, 30), middle = await addRect(page, 6, 6, 26, 26), top = await addRect(page, 10, 10, 22, 22);
  await settled(page);
  const at = await gridPoint(page, 16, 16); // far from each one's handles
  const apart = () => page.waitForTimeout(450); // not a double-click, which edits the points
  const picked = [];
  for (let i = 0; i < 5; i++) {
    if (i) await apart();
    await page.mouse.click(at.x, at.y);
    picked.push(...await selected(page));
  }
  expect(picked).toEqual([top, middle, bottom, top, middle]);
  await apart();
  await dragPoints(page, at, await gridPoint(page, 20, 16));
  expect(await selected(page)).toEqual([middle]);
  expect((await matrix(page, middle))[4]).toBeCloseTo(4, 0);
  expect(await matrix(page, top)).toEqual([1, 0, 0, 1, 0, 0]);

  // Elsewhere starts over from the top; there, a click again takes the middle one and a quick click after it edits it.
  const there = await gridPoint(page, 12, 13);
  await apart();
  await page.mouse.click(there.x, there.y);
  expect(await selected(page)).toEqual([top]);
  await apart();
  await page.mouse.dblclick(there.x, there.y); // its first click takes the middle one, its second edits it
  expect(await store(page, 'workspace', (w) => [w.activeTool, w.vectorPoints])).toEqual(['vnode', middle]);
});

test('Vector select shows one shape\'s gradient: a click on its end, over a scale handle, picks the stop there, which the Fill box recolors and Delete removes; Esc keeps the shape', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await store(page, 'workspace', (w) => { w.recentColors = ['#00ff00']; });
  await store(page, 'project', `(p) => p.addShape({ z: 0, closed: true, stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0],
    fill: { type: 'linear', stops: [[0, '#ff0000'], [0.5, '#ffffff'], [1, '#0000ff']], m: [20, 0, 0, 20, 10, 15] },
    points: [[10, 10, 0, 0, 0, 0, 0], [30, 10, 0, 0, 0, 0, 0], [30, 20, 0, 0, 0, 0, 0], [10, 20, 0, 0, 0, 0, 0]] })`);
  await page.mouse.click(...Object.values(await gridPoint(page, 14, 12)));
  expect(await store(page, 'workspace', (w) => [w.activeTool, w.vectorSelected.length])).toEqual(['vselect', 1]);
  await expect(page.locator('.vector-overlay .stop')).toHaveCount(3);
  await expect(page.locator('.ansi-status .hint')).toHaveText('Space pan');

  // The right end, on the right scale handle: a click is the end's stop, a click again the handle's.
  const end = await gridPoint(page, 30, 15);
  await page.mouse.click(end.x, end.y);
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(2);
  await page.waitForTimeout(450); // not a double-click: that opens the stop's color
  await page.mouse.click(end.x, end.y);
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBeNull();
  await page.waitForTimeout(450);
  await page.mouse.click(end.x, end.y);
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(2);
  await expect(page.locator('.vector-overlay .stop.on')).toHaveCount(1);
  await page.locator('.color-pair .chip.fg').click();
  await page.locator('.color-popover .swatch.small').first().click();
  await page.keyboard.press('Escape');
  expect((await shapeList(page))[0].fill.stops[2]).toEqual([1, '#00ff00']);

  // The row's Delete: the stop, not the shape. Esc lets a stop go and keeps the shape selected.
  await page.mouse.click(...Object.values(await gridPoint(page, 20, 15))); // the middle stop
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(1);
  await page.locator('.vector-options').getByRole('button', { name: 'Delete', exact: true }).click();
  expect((await shapeList(page))[0].fill.stops).toEqual([[0, '#ff0000'], [1, '#00ff00']]);
  await page.mouse.click(end.x, end.y);
  expect(await store(page, 'workspace', (w) => w.vectorStop)).toBe(1);
  await page.keyboard.press('Escape');
  expect(await store(page, 'workspace', (w) => [w.vectorStop, w.vectorSelected.length])).toEqual([null, 1]);
});

test('Snap to in VECTOR\'s tool row: Cells puts a shape drawn on cell corners', async ({ page }) => {
  await openApp(page);
  await tab(page, 'ANSI').click();
  await expect(page.getByRole('button', { name: /^Snap to/ })).toHaveCount(0); // VECTOR's only
  await pickLayer(page);
  await settled(page);
  const snap = page.getByRole('button', { name: /^Snap to/ });
  await expect(snap).toContainText('None');
  await snap.click();
  await page.getByRole('button', { name: 'Cells', exact: true }).click();
  await expect(snap).toContainText('Cells');
  expect(await store(page, 'workspace', (w) => w.vectorSnap)).toBe('cells');
  await page.keyboard.press('u');
  await dragPoints(page, await gridPoint(page, 10.3, 11.2), await gridPoint(page, 20.4, 18.7));
  const xs = (shape) => shape.points.map((p) => p[0]), ys = (shape) => shape.points.map((p) => p[1]);
  const [drawn] = await shapeList(page);
  expect([Math.min(...xs(drawn)), Math.min(...ys(drawn)), Math.max(...xs(drawn)), Math.max(...ys(drawn))]).toEqual([10, 12, 20, 18]);
});

test('Clear isn\'t on VECTOR, and on ANSI it has nothing to clear when only shapes are drawn', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  await addRect(page, 10, 10, 30, 30);
  const clear = page.getByTitle('Clear layer: erase all content on Layer 1.');
  await expect(clear).toHaveCount(0);
  await pickLayer(page, 'Layer 1');
  await tab(page, 'ANSI').click();
  await expect(clear).toBeDisabled();
});

test('dragging a row reorders the layers', async ({ page }) => {
  await openApp(page);
  const panel = page.locator('.side-panel'), open = page.getByRole('button', { name: 'Expand panel' });
  if (await open.isVisible()) await open.click();
  await panel.getByRole('tab', { name: 'Layers' }).click();
  await panel.getByRole('button', { name: 'Add layer' }).click();
  await panel.getByRole('button', { name: 'Add layer' }).click();
  const rows = panel.locator('.layers-list li');
  await expect(rows).toHaveCount(4);
  expect(await store(page, 'project', (p) => p.layers.map((l) => l.id))).toEqual(['base', 'edit', 'L1', 'L2']);
  const top = await rows.nth(0).boundingBox(), next = await rows.nth(1).boundingBox();
  await drag(page, { x: top.x + top.width / 2, y: top.y + top.height / 2 }, { x: next.x + next.width / 2, y: next.y + next.height * 0.8 });
  expect(await store(page, 'project', (p) => p.layers.map((l) => l.id))).toEqual(['base', 'edit', 'L2', 'L1']);
  expect(await store(page, 'workspace', (w) => w.pickedLayer)).toBe('L2'); // the drag didn't pick another row
  await expect(rows.nth(0)).toHaveText(/Layer 2/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('the Pen\'s path shows as it\'s tapped out, a line between its first two points before there\'s anything to fill', async ({ page }) => {
    await openApp(page);
    await pickLayer(page);
    await settled(page);
    const [cx, cy] = await store(page, 'workspace', (w) => [w.ansiViewOrigin.col + Math.floor(w.ansiViewSize.cols / 2), 2 * (w.ansiViewOrigin.row + Math.floor(w.ansiViewSize.rows / 2))]); // the middle of what a phone's screen shows
    await page.keyboard.press('p');
    const line = page.locator('.vector-overlay path.pen');
    const a = await gridPoint(page, cx - 4, cy), b = await gridPoint(page, cx + 4, cy);
    await page.touchscreen.tap(a.x, a.y);
    await page.touchscreen.tap(b.x, b.y);
    expect(await store(page, 'workspace', (w) => w.vectorPen)).toBeTruthy();
    await expect(line).toHaveCount(1);
    const box = await line.boundingBox();
    expect(box.width).toBeGreaterThan((b.x - a.x) * 0.9); // from the first point to the second
  });

  test('« opens LAYERS over the art and picks the vector layer; », Escape and a tap on the art beside it shut it', async ({ page }) => {
    await page.goto('/');
    await startScreen(page);
    await openApp(page);
    const open = page.getByRole('button', { name: 'Expand panel' });
    const panel = page.locator('.side-panel');
    const apart = () => page.waitForTimeout(400);   // a second tap this soon after the first is read as a double tap, not a click
    await expect(panel).toBeHidden();
    await open.tap();
    await expect(panel).toBeVisible();
    await expect(page.getByRole('button', { name: 'Collapse panel' })).toBeFocused();
    await panel.getByRole('tab', { name: 'Layers' }).tap();
    await apart();
    await panel.getByRole('button', { name: 'Add vector layer' }).tap();
    await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');   // the tabs follow, beside the panel
    await expect(tab(page, 'PIXEL')).toHaveCount(0);
    await expect(panel).toBeVisible();   // which stays open, for a rename or an eye
    await apart();
    await panel.locator('li button.pick', { hasText: 'Layer 1' }).tap();
    await expect(tab(page, 'PIXEL')).toBeVisible();
    await apart();
    await panel.locator('li button.pick .name', { hasText: 'Layer 1' }).tap();   // a tap on the picked row's name renames it
    const box = panel.getByRole('textbox', { name: 'Rename Layer 1' });
    await expect(box).toBeFocused();
    await box.fill('Ink');
    await box.press('Enter');
    await expect(panel.locator('li button.pick', { hasText: 'Ink' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(open).toBeFocused();

    await apart();
    await open.tap();
    await expect(panel).toBeVisible();
    await expect.poll(async () => (await panel.boundingBox()).x).toBe(390 - 280);   // slid in, the art beside it
    const before = await store(page, 'project', (p) => p.editVersion);
    await apart();
    await page.touchscreen.tap(55, 400);
    await expect(panel).toBeHidden();
    expect(await store(page, 'project', (p) => p.editVersion)).toBe(before);   // the tap shut it, and drew nothing
  });

  test('Make clip and Release clip are reached under ⋯ on a narrow phone', async ({ page }) => {
    await openApp(page);
    await pickLayer(page);
    const a = await addRect(page, 4, 4, 14, 14), b = await addRect(page, 6, 6, 12, 12);
    await page.setViewportSize({ width: 320, height: 700 });
    await store(page, 'workspace', `(w) => { w.setActiveTool('vselect'); w.vectorSelected = ['${a}', '${b}']; }`);
    const more = page.locator('.secondary-row .options-more .dropdown-trigger');
    const folded = page.locator('.secondary-row .options-more .dropdown-content');
    await more.tap();
    await folded.getByRole('button', { name: 'Make clip', exact: true }).tap();
    await expect.poll(() => store(page, 'project', `(p) => p.shapes.get('${b}').clip`)).toBe(true);
    await page.waitForTimeout(400); // a second tap this soon after the first is read as a double tap
    await more.tap();
    await folded.getByRole('button', { name: 'Release clip', exact: true }).tap();
    await expect.poll(() => store(page, 'project', `(p) => p.shapes.get('${b}').clip ?? false`)).toBe(false);
  });

  test('the panel over the art becomes the side panel when the window widens', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Expand panel' }).tap();
    await expect(page.locator('.side-panel')).toBeVisible();
    await page.setViewportSize({ width: 1200, height: 844 });
    await expect(page.locator('.side-panel')).toHaveCSS('position', 'relative');
  });

  test('the options row has every button, as icons, in it or under ⋯, and no hint; Stroke width is in the Stroke box', async ({ page }) => {
    await openApp(page);
    await pickLayer(page);
    const key = await addRect(page, 4, 4, 14, 14);
    await store(page, 'workspace', `(w) => { w.vectorSelected = ['${key}']; }`);
    const row = page.locator('.vector-options');
    await expect(row.getByRole('button', { name: 'More', exact: true })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Points', exact: true })).toHaveCount(0); // a double tap or A edits points
    await expect(row.getByRole('button', { name: 'Fill', exact: true })).toHaveCount(0);
    await expect(row.getByLabel('Stroke width', { exact: true })).toHaveCount(0);
    await expect(row.locator('.hint')).toHaveCount(0);
    for (const name of ['Forward', 'Back', 'Group', 'Ungroup']) {
      const button = row.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      await expect(button.locator('svg')).toHaveCount(1);
    }
    await page.locator('.secondary-row .options-more .dropdown-trigger').click();
    const folded = page.locator('.secondary-row .options-more .dropdown-content');
    await expect(folded.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
    for (const name of ['Join', 'Separate', 'Add', 'Subtract']) {
      await expect(row.getByRole('button', { name, exact: true }).or(folded.getByRole('button', { name, exact: true }))).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await page.locator('.color-pair .chip.bg').click();
    const box = page.locator('.color-popover');
    await expect(box.getByLabel('Stroke width', { exact: true })).toBeVisible();
    await expect(box.getByRole('button', { name: 'Miter join', exact: true })).toBeVisible();
    const { x, width } = await box.boundingBox();
    expect(x >= 0 && x + width <= 390).toBe(true); // on the screen
  });
});

test('double-click edits points: drag a point and a handle, click the outline to add one, Smooth, Free or Sharp, Delete, and empty canvas to finish', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 30, 30);
  const world = (i) => store(page, 'project', `(p) => { const s = p.shapes.get('${key}'); const [x, y] = s.points[${i}]; return { x: x + s.m[4], y: y + s.m[5], n: s.points.length, smooth: s.points[${i}][6] }; }`);
  await page.mouse.dblclick(...Object.values(await gridPoint(page, 20, 20)));
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(key);
  const row = page.locator('.vector-options');
  await expect(row.getByText('Point', { exact: true })).toBeVisible();

  // A point dragged: it moves, one step.
  await dragPoints(page, await gridPoint(page, 30, 30), await gridPoint(page, 36, 34));
  expect(await world(2)).toMatchObject({ x: expect.closeTo(36, 0), y: expect.closeTo(34, 0) });
  expect(await store(page, 'workspace', (w) => w.vectorPoint)).toBe(2);

  // Clicking the top edge's middle adds a point there, selected.
  await page.mouse.click(...Object.values(await gridPoint(page, 20, 10)));
  expect((await world(1)).n).toBe(5);
  expect(await store(page, 'workspace', (w) => w.vectorPoint)).toBe(1);

  // Smooth, Free or Sharp, one of them lit: Smooth gives it handles; dragging the out handle bends the edge; Free
  // lets its handles move apart; Sharp takes them away.
  const kind = row.getByRole('group', { name: 'Point', exact: true });
  const [smooth, free, sharp] = ['Smooth', 'Free', 'Sharp'].map((name) => kind.getByRole('button', { name, exact: true }));
  await expect(sharp).toHaveAttribute('aria-pressed', 'true');
  await smooth.click();
  expect((await world(1)).smooth).toBe(1);
  await expect(smooth).toHaveAttribute('aria-pressed', 'true');
  await expect(sharp).toHaveAttribute('aria-pressed', 'false');
  const out = await store(page, 'project', `(p) => { const s = p.shapes.get('${key}'); const q = s.points[1]; return { x: q[0] + q[4] + s.m[4], y: q[1] + q[5] + s.m[5] }; }`);
  await dragPoints(page, await gridPoint(page, out.x, out.y), await gridPoint(page, out.x, out.y - 5));
  const bent = await store(page, 'project', `(p) => p.shapes.get('${key}').points[1]`);
  expect(bent[5]).toBeLessThan(-3);
  expect(Math.hypot(bent[2], bent[3])).toBeCloseTo(10 / 3, 1); // the in handle turned with it, at its own length
  expect(bent[3]).toBeGreaterThan(2);
  // Alt-dragging the in handle breaks it from the out handle, which stays where it is; the status bar says how.
  const inHandle = { x: bent[0] + bent[2], y: bent[1] + bent[3] }, m = await matrix(page, key);
  await page.keyboard.down('Alt');
  await expect(page.locator('.ansi-status .hint')).toContainText('drag handle to adjust it independently');
  await dragPoints(page, await gridPoint(page, inHandle.x + m[4], inHandle.y + m[5]), await gridPoint(page, inHandle.x + m[4] - 4, inHandle.y + m[5]));
  await page.keyboard.up('Alt');
  const broke = await store(page, 'project', `(p) => p.shapes.get('${key}').points[1]`);
  expect(broke.slice(4, 6)).toEqual(bent.slice(4, 6));
  expect(broke[2]).toBeLessThan(bent[2] - 2);
  expect(broke[6]).toBe(0);
  await expect(free).toHaveAttribute('aria-pressed', 'true'); // its handles apart
  // Without Alt (a phone has none): Smooth lines them up again, Free lets one move on its own.
  await smooth.click();
  await free.click();
  const lined = await store(page, 'project', `(p) => p.shapes.get('${key}').points[1]`);
  expect(lined[6]).toBe(0);
  await dragPoints(page, await gridPoint(page, lined[0] + lined[4] + m[4], lined[1] + lined[5] + m[5]), await gridPoint(page, lined[0] + lined[4] + m[4], lined[1] + lined[5] + m[5] + 4));
  const freed = await store(page, 'project', `(p) => p.shapes.get('${key}').points[1]`);
  expect(freed.slice(2, 4)).toEqual(lined.slice(2, 4)); // the in handle stayed
  expect(freed[5]).toBeGreaterThan(lined[5] + 3);
  await sharp.click();
  expect((await world(1)).smooth).toBe(0);
  await expect(sharp).toHaveAttribute('aria-pressed', 'true');
  expect((await store(page, 'project', `(p) => p.shapes.get('${key}').points[1]`)).slice(2, 6)).toEqual([0, 0, 0, 0]);

  // Delete the point, then a click on empty canvas finishes; there's no Done.
  await expect(row.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  expect((await world(0)).n).toBe(4);
  await page.mouse.click(...Object.values(await gridPoint(page, 50, 20)));
  expect(await store(page, 'workspace', (w) => w.vectorPoints)).toBe(null);
  expect(await selected(page)).toEqual([key]);

  await undoSteps(page, 9); // Delete point, Sharp, the free handle, Free, Smooth, the broken handle, the handle, Smooth, the added point
  expect((await world(2))).toMatchObject({ n: 4, x: expect.closeTo(36, 0) });
});

test('on a Blank frame, the shapes it carries have dimmed outlines; one changed there is its own', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const key = await addRect(page, 10, 10, 20, 20);
  await store(page, 'project', (p) => { p.setAnimate(true); p.addFrame('blank'); });
  await expect(page.locator('.vector-overlay .carried')).toHaveCount(1);
  await expect(page.locator('.vector-overlay .carried')).toHaveCSS('opacity', '0.4');
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('.vector-overlay .carried')).toHaveCount(0);
  await store(page, 'project', (p) => p.showFrame(0));
  expect((await matrix(page, key))[4]).toBe(0);
});

test('VECTOR\'s Merge down presses the selected shapes into the base', async ({ page }) => {
  await openApp(page);
  await pickLayer(page, 'Base'); // so Add vector layer puts the vector layer directly on the base, where its shapes press into it
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20), b = await addRect(page, 40, 30, 50, 40);
  await settled(page);
  const shown = await cells(page);
  const merge = page.getByRole('button', { name: /^Merge down: paint the selected shapes/ });
  await page.mouse.click(...Object.values(await gridPoint(page, 15, 15)));
  await merge.click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // no question on VECTOR
  expect((await shapeList(page)).map((s) => s.key)).toEqual([b]);
  await expect.poll(() => cells(page)).toEqual(shown);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await shapeList(page)).map((s) => s.key).sort()).toEqual([a, b].sort());
});

test('Cmd+G groups two shapes, a double-click steps in, Escape steps out, and a right-click\'s Ungroup takes it apart', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  const a = await addRect(page, 10, 10, 20, 20), b = await addRect(page, 40, 30, 50, 40);
  await settled(page);
  await store(page, 'workspace', (w) => w.setActiveTool('vselect'));
  const inA = await gridPoint(page, 15, 15), inB = await gridPoint(page, 45, 35);
  await page.mouse.click(inA.x, inA.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(inB.x, inB.y);
  await page.keyboard.up('Shift');
  // An off button takes the pointer, so its tooltip says why.
  const off = page.locator('.vector-options').getByRole('button', { name: 'Ungroup', exact: true });
  await expect(off).toHaveAttribute('title', 'Select a group to ungroup');
  expect(await off.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  })).toBe(true);
  await page.keyboard.press('ControlOrMeta+g');
  const [group] = await selected(page);
  expect(await store(page, 'project', `(p) => [p.shapes.get('${a}').in, p.shapes.get('${b}').in]`)).toEqual([group, group]);

  await page.keyboard.press('Escape');
  await page.mouse.click(inB.x, inB.y);
  expect(await selected(page)).toEqual([group]);
  await page.mouse.dblclick(inA.x, inA.y);
  await expect(page.locator('.group-tag')).toHaveText('Group 1');
  await page.waitForTimeout(600); // a click on its own, not a third of the double
  await page.mouse.click(inA.x, inA.y);
  await expect.poll(() => selected(page)).toEqual([a]);
  await page.keyboard.press('Escape'); // deselects
  await page.keyboard.press('Escape'); // steps out
  await expect(page.locator('.group-tag')).toHaveCount(0);

  await page.mouse.click(inA.x, inA.y, { button: 'right' });
  const menu = page.locator('.vector-context .dropdown-content');
  await expect(menu).toBeVisible();
  expect(await selected(page)).toEqual([group]);
  await menu.getByRole('button', { name: /^Ungroup/ }).click();
  await expect(menu).toBeHidden();
  expect((await selected(page)).sort()).toEqual([a, b].sort());
  expect(await store(page, 'project', `(p) => p.shapes.has('${group}')`)).toBe(false);
});

test('Make clip shows a shape only inside the top one, a double-click steps in, and Release clip brings it back', async ({ page }) => {
  await openApp(page);
  await pickLayer(page);
  await settled(page);
  // The cell at grid pixel (40, 34), outside the clip to be.
  const outside = () => store(page, 'project', (p) => { const c = p.cells[17 * p.cols + 40]; return c.char + c.fg.hex + c.bg.hex; });
  const bare = await outside();
  await addRect(page, 10, 10, 50, 40);
  const clip = await addRect(page, 16, 14, 30, 26);
  await settled(page);
  const red = await outside();
  expect(red).not.toBe(bare);
  await store(page, 'workspace', (w) => w.setActiveTool('vselect'));
  await page.keyboard.press('ControlOrMeta+a');
  const row = page.locator('.vector-options');
  await row.getByRole('button', { name: 'Make clip', exact: true }).click();
  expect(await store(page, 'project', `(p) => p.shapes.get('${clip}').clip`)).toBe(true);
  await expect.poll(outside).toBe(bare);

  const shown = await gridPoint(page, 23, 20);
  await page.waitForTimeout(600);
  await page.mouse.dblclick(shown.x, shown.y);
  await expect(page.locator('.group-tag')).toHaveText('Clip 1');
  await expect(page.locator('.vector-overlay path.clipping')).toHaveCount(1);
  await expect(page.locator('.vector-overlay path.cut')).toHaveCount(1);
  await page.waitForTimeout(600); // a click on its own, not a third of the double
  await page.mouse.click(shown.x, shown.y);
  await expect.poll(async () => (await selected(page)).length).toBe(1);
  await page.keyboard.press('Escape'); // deselects
  await page.keyboard.press('Escape'); // steps out
  await expect(page.locator('.group-tag')).toHaveCount(0);

  await page.waitForTimeout(600);
  await page.mouse.click(shown.x, shown.y);
  await row.getByRole('button', { name: 'Release clip', exact: true }).click();
  await expect.poll(outside).toBe(red);
});
