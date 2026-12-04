// Touch: one finger draws with the active tool, after a short delay so a pinch can begin first; two
// fingers pinch-zoom and leave no mark.
import { test, expect } from './support.js';
import { openApp, store, cellPoint, tab, settled } from './support.js';

test.use({ hasTouch: true });

// Touch points through the DevTools protocol (the touchscreen API only taps). Each call is sent at
// once, without waiting for the one before, so a pinch's second finger lands as quickly as a real one.
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  return (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(({ x, y }, id) => ({ x, y, id })) });
}

const nudge = ({ x, y }, d) => ({ x: x + d, y: y + d });

// Nothing is drawn until the dot: the second finger's step on the Pencil needs nothing to undo. The pinch on PIXEL
// leaves that tab, so ANSI is picked again, and its zoom, which the pinches on it changed, is put back before the dot;
// the toggle's taps set the Pencil to Colors only, so they come after it.
test('touch: two fingers pinch and take back what one began, drawing nothing, one finger\'s quick tap leaves a dot, and quick taps on a toggle both act', async ({ page }) => {
  await openApp(page);

  await test.step('a pinch with Shapes draws nothing', async () => {
    await page.getByRole('button', { name: 'Shapes' }).click();
    const a = await cellPoint(page, 6, 6), b = await cellPoint(page, 20, 10);
    const touch = await fingers(page);
    await Promise.all([touch('touchStart', a), touch('touchStart', a, b)]);
    await touch('touchMove', nudge(a, -20), nudge(b, 20));
    await touch('touchEnd');
    await page.waitForTimeout(300); // past the paint delay
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);
  });

  await test.step('a second finger cancels a Shapes drag already under way', async () => {
    await page.getByRole('button', { name: 'Shapes' }).click();
    const a = await cellPoint(page, 6, 6), b = await cellPoint(page, 20, 10);
    const touch = await fingers(page);
    await touch('touchStart', a);
    await touch('touchMove', nudge(a, 30)); // far enough to start the drag at once
    expect(await store(page, 'workspace', (w) => !!w.shapeDrag)).toBe(true);
    await touch('touchStart', nudge(a, 30), b);
    await touch('touchMove', nudge(a, 10), nudge(b, 20));
    await touch('touchEnd');
    expect(await store(page, 'workspace', (w) => w.shapeDrag)).toBe(null);
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);
  });

  await test.step('a second finger takes back a Pencil stroke already under way', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    const a = await cellPoint(page, 6, 6), b = await cellPoint(page, 20, 10);
    const touch = await fingers(page);
    await touch('touchStart', a);
    await touch('touchMove', nudge(a, 30)); // far enough to start the stroke at once
    await expect.poll(() => store(page, 'project', (p) => p.hasEdits)).toBe(true);
    await touch('touchStart', nudge(a, 30), b);
    await touch('touchMove', nudge(a, 10), nudge(b, 20));
    await touch('touchEnd');
    expect(await store(page, 'project', (p) => ({ edits: p.hasEdits, undo: p.canUndo }))).toEqual({ edits: false, undo: false });
  });

  await test.step('PIXEL view: a pinch-zoom with the Paint Bucket zooms and fills nothing', async () => {
    await tab(page, 'PIXEL').click();
    await settled(page);
    await page.getByRole('button', { name: 'Paint Bucket' }).click();
    const box = await page.locator('article .display').first().boundingBox();
    const a = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 }, b = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.6 };
    const touch = await fingers(page);
    await Promise.all([touch('touchStart', a), touch('touchStart', a, b)]);
    await touch('touchMove', nudge(a, -30), nudge(b, 30));
    await touch('touchEnd');
    await page.waitForTimeout(300); // past the paint delay
    expect(await store(page, 'workspace', (w) => w.editZoom)).toBeGreaterThan(5);
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);
  });

  await tab(page, 'ANSI').click();
  await settled(page);
  await page.keyboard.press('ControlOrMeta+0'); // the pinches on ANSI zoomed it: back to 100%, the dot's cell on screen
  await expect.poll(() => store(page, 'workspace', (w) => w.ansiZoom)).toBe(1);

  await test.step('a quick tap with the Pencil leaves a dot', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    const at = await cellPoint(page, 4, 4);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => store(page, 'project', (p) => p.cellHasPaint(4, 4))).toBe(true);
  });

  await test.step('two quick taps on a toggle both act', async () => {
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'Colors only' }).click();
    await page.getByRole('button', { name: 'Single line' }).click();
    const connect = page.getByRole('checkbox', { name: 'Connect' });
    await expect(connect).toBeChecked();
    const box = await connect.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(250);
    await page.touchscreen.tap(x, y);
    await expect(connect).toBeChecked(); // off, then on again
  });
});
