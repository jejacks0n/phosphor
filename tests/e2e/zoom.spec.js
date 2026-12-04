// Moving about the PIXEL view: the Hand, and Ctrl+wheel (a trackpad pinch arrives as one), which zooms around the pointer.
// The Hand's drag measures each step from where the drag began, so the browser rounding the scroll position (to whole or
// half pixels) never adds up: a trackpad's many tiny sideways moves on a straight up-and-down drag used to walk the
// picture across.
import { test, expect } from './support.js';
import { openApp, store, tab, settled, pixelBox } from './support.js';

const zoom = (page) => store(page, 'workspace', (w) => w.editZoom);

async function ctrlWheel(page, deltaY) {
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
}

// The Hand's drag first, at 5x, which leaves the zoom alone; the zoom's steps go in from 5x and the first ends there
// again, so the last starts as a fresh view would.
test('moving about the PIXEL view: the Hand\'s drag and Ctrl+wheel\'s zoom', async ({ page }) => {
  await openApp(page);
  await tab(page, 'PIXEL').click();
  await settled(page);
  await pixelBox(page);
  const canvas = page.locator('article .display').first();

  await test.step('PIXEL view: the picture follows the pointer through many fractional steps', async () => {
    await page.keyboard.press('h');
    const view = () => page.evaluate(() => { const v = document.querySelector('article .display').closest('article'); return { x: v.scrollLeft, y: v.scrollTop }; });
    const box = await pixelBox(page);
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
    const before = await view();
    await page.mouse.move(x, y);
    await page.mouse.down();
    // 40 steps of 0.3 px across while going down: 12 px right, 40 px down.
    for (let s = 1; s <= 40; s++) await page.mouse.move(x + 0.3 * s, y + s);
    const after = await view();
    await page.mouse.up();
    expect(Math.abs(after.x - (before.x - 12))).toBeLessThanOrEqual(1);
    expect(after.y).toBe(before.y - 40);
  });

  await test.step('Ctrl+wheel: a notch out undoes a notch in, and the zoom keeps the grid point under the pointer', async () => {
    const middle = await canvas.boundingBox();
    await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2);
    expect(await zoom(page)).toBe(5);
    await ctrlWheel(page, -100); // one mouse-wheel notch away from you: in
    const zoomedIn = await zoom(page);
    expect(zoomedIn).toBeGreaterThan(5);
    await ctrlWheel(page, 100);
    expect(await zoom(page)).toBeCloseTo(5, 6);
    await ctrlWheel(page, 100);
    expect(await zoom(page)).toBeCloseTo(25 / zoomedIn, 6); // out by as much again, not down to 1x
    await ctrlWheel(page, -100);
    expect(await zoom(page)).toBeCloseTo(5, 6);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // its scroll, landed

    const box = await canvas.boundingBox();
    const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 };
    await page.mouse.move(at.x, at.y);
    const gridAt = async () => {
      const b = await canvas.boundingBox();
      const z = await zoom(page);
      return { x: (at.x - b.x) / z, y: (at.y - b.y) / z };
    };
    const before = await gridAt();
    await page.keyboard.down('Control');
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -10);
    await page.keyboard.up('Control');
    expect(await zoom(page)).toBeGreaterThan(5);
    // The scroll that puts the point back under the pointer lands a frame after the zoom.
    await expect.poll(async () => {
      const after = await gridAt();
      return Math.max(Math.abs(after.x - before.x), Math.abs(after.y - before.y));
    }).toBeLessThan(0.5);
    await store(page, 'workspace', (w) => w.setEditZoom(5)); // back to where the next step starts
  });

  await test.step('at a fractional zoom the PIXEL view fills its canvas to the last pixel, with no see-through sliver at the grid\'s edge', async () => {
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: p.rows }));
    // Zoom in a notch at a time until the grid isn't a whole number of pixels either way.
    for (let i = 0; i < 10; i++) {
      const z = await zoom(page);
      if ((cols * z) % 1 > 0.1 && (rows * z) % 1 > 0.1) break;
      await ctrlWheel(page, -100);
    }
    const z = await zoom(page);
    expect((cols * z) % 1).toBeGreaterThan(0.1);
    // The whole grid is in view, so the canvas's last column and row are the grid's edge.
    const edgeAlphas = () => page.locator('article .display canvas').evaluate((c) => {
      const ctx = c.getContext('2d');
      const column = ctx.getImageData(c.width - 1, 0, 1, c.height).data, row = ctx.getImageData(0, c.height - 1, c.width, 1).data;
      return Math.min(...[...column, ...row].filter((_, i) => i % 4 === 3));
    });
    await expect.poll(edgeAlphas).toBe(255);
  });
});
