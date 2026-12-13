// The ANSI view (and VECTOR's, the same view) zooms from 25% of its cell size to 800%: Ctrl+wheel (a
// trackpad pinch arrives as one), a pinch, or the Zoom tool's drag. Everything that maps the pointer to a cell follows the zoom.
// tests/fixtures/images/tall.png opens at 80 x 2400 (1200 lines): the view scrolls down it.
import { test, expect } from './support.js';
import { openApp, store, tab, settled, cellPoint, drag, ctrlWheel, scroller, frames, colors } from './support.js';

const display = (page) => page.locator('.ansi-editor .display');
const zoom = (page) => store(page, 'workspace', (w) => w.ansiZoom);
const viewSize = (page) => store(page, 'workspace', (w) => w.ansiViewSize);
const HALF = 100 * Math.log(2); // a Ctrl+wheel this far out halves the zoom

// The line (fractional) under a page point, measured inside the display's border.
async function lineAt(page, y) {
  const box = await display(page).boundingBox();
  const inner = await display(page).evaluate((el) => ({ top: el.clientTop, height: el.clientHeight }));
  const lines = await store(page, 'project', (p) => Math.ceil(p.rows / 2));
  return (y - box.y - inner.top) / (inner.height / lines);
}

// The line at the middle of the view.
async function middleLine(page) {
  const view = await scroller(page).boundingBox();
  return view ? lineAt(page, view.y + view.height / 2) : NaN;   // NaN while it has no box, so a poll asks again
}

// A cell's top-left on the page, measured from inside the display's border.
async function cellCorner(page, col, row) {
  const box = await display(page).boundingBox();
  const inner = await display(page).evaluate((el) => ({ left: el.clientLeft, top: el.clientTop, width: el.clientWidth, height: el.clientHeight }));
  const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
  return { x: box.x + inner.left + col * (inner.width / cols), y: box.y + inner.top + row * (inner.height / rows) };
}

async function expectAt(page, selector, col, row) {
  const box = await page.locator(`.ansi-editor ${selector}`).boundingBox();
  const corner = await cellCorner(page, col, row);
  expect(Math.abs(box.x - corner.x)).toBeLessThan(0.5);
  expect(Math.abs(box.y - corner.y)).toBeLessThan(0.5);
}

// Zoomed out to 50% with the pointer on the art in the view, and the view settled.
async function halfZoom(page) {
  const view = await scroller(page).boundingBox();
  await page.mouse.move((await cellPoint(page, 10, 0)).x, view.y + view.height / 3);
  await ctrlWheel(page, HALF);
  expect(await zoom(page)).toBeCloseTo(0.5, 6);
  await frames(page);
}

// One tall picture, at 100% between steps: each step zooms from there and leaves the zoom at 100% again, except the
// last, whose font size the others would have to undo. The Zoom tool's step leaves that tool picked, which the font
// size doesn't mind.
test('the ANSI view\'s zoom on a tall picture: the status bar, SAUCE and back, Ctrl+wheel, the Zoom tool and the font size', async ({ page }) => {
  await openApp(page, 'images/tall.png');

  await test.step('the status bar shows 50% (or 400%), and pressing it goes back to 100%, leaving the focus beside it', async () => {
    const zoomButton = page.locator('.ansi-status button', { hasText: /%$/ });
    await expect(zoomButton).toHaveCount(0); // at 100%, nothing to go back from
    await store(page, 'workspace', (w) => w.setAnsiZoom(0.996)); // shown as 100%: still nothing
    await frames(page);
    await expect(zoomButton).toHaveCount(0);
    await store(page, 'workspace', (w) => w.setAnsiZoom(1));
    await halfZoom(page);
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await frames(page);
    const line = await middleLine(page);
    const button = page.getByRole('button', { name: 'Zoom 50%: reset to 100%', exact: true });
    await button.focus();
    await page.keyboard.press('Enter');
    expect(await zoom(page)).toBe(1);
    await expect(zoomButton).toHaveCount(0);
    await expect(page.locator('.ansi-status button').first()).toBeFocused(); // not lost with the button
    await expect.poll(async () => Math.abs(await middleLine(page) - line)).toBeLessThan(1); // the view keeps its middle

    await store(page, 'workspace', (w) => w.setAnsiZoom(4)); // zoomed in, too
    await page.getByRole('button', { name: 'Zoom 400%: reset to 100%', exact: true }).click();
    expect(await zoom(page)).toBe(1);
  });

  await test.step('the zoom and the place survive going to SAUCE and back', async () => {
    await halfZoom(page);
    await scroller(page).evaluate((el) => { el.scrollTop = 3000; });
    await frames(page);
    const origin = await store(page, 'workspace', (w) => w.ansiViewOrigin);
    expect(origin.row).toBeGreaterThan(0);

    await tab(page, 'SAUCE').click();
    await settled(page);
    await tab(page, 'ANSI').click();
    await settled(page);
    expect(await zoom(page)).toBeCloseTo(0.5, 6);
    await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBe(3000);
    await expect.poll(() => store(page, 'workspace', (w) => w.ansiViewOrigin)).toEqual(origin);
    await store(page, 'workspace', (w) => w.setAnsiZoom(1));
  });

  await test.step('Ctrl+wheel out shrinks the cells, keeps the cell under the pointer, and stops at 25%; in stops at 800%', async () => {
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    const view = await scroller(page).boundingBox();
    const at = { x: (await cellPoint(page, 5, 0)).x, y: view.y + view.height * 0.3 };
    await page.mouse.move(at.x, at.y);
    await frames(page);
    const before = await lineAt(page, at.y);
    // The cell's height: the view's against how many whole cells it shows (the cells are whole device
    // pixels, so a zoom's cell is rounded).
    const viewHeight = await scroller(page).evaluate((el) => el.clientHeight);
    const cellHeight = async () => viewHeight / (await viewSize(page)).rows;
    const full = await cellHeight();

    await ctrlWheel(page, HALF);
    expect(await zoom(page)).toBeCloseTo(0.5, 6);
    await expect.poll(async () => await cellHeight() / full).toBeLessThan(0.56);
    expect(await cellHeight() / full).toBeGreaterThan(0.45);
    await expect.poll(async () => Math.abs(await lineAt(page, at.y) - before)).toBeLessThan(0.5);

    for (let i = 0; i < 5; i++) await ctrlWheel(page, 100);
    expect(await zoom(page)).toBe(0.25);
    await expect.poll(async () => await cellHeight() / full).toBeLessThan(0.33);
    expect(await cellHeight() / full).toBeGreaterThan(0.22);
    await expect.poll(async () => Math.abs(await lineAt(page, at.y) - before)).toBeLessThan(0.5);

    for (let i = 0; i < 3; i++) await ctrlWheel(page, -100);
    expect(await zoom(page)).toBeCloseTo(0.25 * Math.exp(3), 6); // past 100%
    await ctrlWheel(page, -100);
    expect(await zoom(page)).toBe(8);
    await frames(page);
    const top = await scroller(page).evaluate((el) => el.scrollTop), size = await display(page).boundingBox();
    await ctrlWheel(page, -100); // at 800%, in changes nothing
    await frames(page);
    expect(await zoom(page)).toBe(8);
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(top);
    expect(await display(page).boundingBox()).toEqual(size);
    await store(page, 'workspace', (w) => w.setAnsiZoom(1));
  });

  await test.step('a fast Ctrl+wheel in from 400% to 800% draws every frame over the whole view', async () => {
    await store(page, 'workspace', (w) => w.setAnsiZoom(4));
    await frames(page);
    // A wheel step a frame, and how far each frame as painted (sampled after it) leaves the view's art past the canvas.
    const gaps = await scroller(page).evaluate(async (art) => {
      const canvas = art.querySelector('.ansi-editor canvas'), sizer = canvas.parentElement, a = art.getBoundingClientRect();
      const wheel = () => art.dispatchEvent(new WheelEvent('wheel', { deltaY: -12, ctrlKey: true, clientX: a.left + a.width / 2, clientY: a.top + a.height / 2, bubbles: true, cancelable: true }));
      const gaps = [];
      for (let i = 0; i < 8; i++) {
        wheel();
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
        const v = art.getBoundingClientRect(), s = sizer.getBoundingClientRect(), c = canvas.getBoundingClientRect();
        gaps.push(Math.max(c.left - Math.max(v.left, s.left), c.top - Math.max(v.top, s.top), Math.min(v.right, s.right) - c.right, Math.min(v.bottom, s.bottom) - c.bottom));
      }
      return gaps;
    });
    expect(await zoom(page)).toBe(8);
    expect(Math.max(...gaps)).toBeLessThan(0.5);
    await store(page, 'workspace', (w) => w.setAnsiZoom(1));
  });

  await test.step('Z picks Zoom on the ANSI view; a drag zooms, a click steps in and Alt-click out', async () => {
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; }); // tall enough to scroll, so the point clicked can stay put
    await page.keyboard.press('z');
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('zoom');
    const view = await scroller(page).boundingBox();
    const from = { x: view.x + view.width - 20, y: view.y + view.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 300, from.y, { steps: 5 }); // left: out, by half every 300 px
    await page.mouse.up();
    expect(await zoom(page)).toBeCloseTo(0.5, 6);

    // dex-13: a click zooms in a step, around the point clicked; a press that wobbles a few pixels is still a click.
    const at = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
    const line = await lineAt(page, at.y);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => zoom(page)).toBe(1);
    await expect.poll(async () => Math.abs(await lineAt(page, at.y) - line)).toBeLessThan(0.5); // the line clicked stays put
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 3, at.y + 2);
    await page.mouse.up();
    await expect.poll(() => zoom(page)).toBe(2);
    // Alt-click (Option-click) zooms out a step.
    await page.keyboard.down('Alt');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Alt');
    await expect.poll(() => zoom(page)).toBe(1);
    // A press that goes past the wobble is a drag, even one that comes back to where it began: nothing changes.
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 100, at.y, { steps: 3 });
    await page.mouse.move(at.x, at.y, { steps: 3 });
    await page.mouse.up();
    await frames(page);
    expect(await zoom(page)).toBeCloseTo(1, 6);
  });

  await test.step('a font-size change at 50% keeps the place and stays at 50%', async () => {
    await halfZoom(page);
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await frames(page);
    const line = await middleLine(page), box = await display(page).boundingBox();
    const size = page.getByLabel('Font size');
    await size.fill('32');
    await size.press('Enter');
    await expect.poll(async () => (await display(page).boundingBox())?.height ?? NaN).toBeGreaterThan(1.5 * box.height); // about 32 / 17 as tall
    expect(await zoom(page)).toBeCloseTo(0.5, 6);
    await expect.poll(async () => Math.abs(await middleLine(page) - line)).toBeLessThan(1);
  });
});

// The canvas view, then the DOM view: each run zooms from 100% to 50% and leaves the zoom at 100% and nothing selected
// for the next. The DOM run paints a row of its own, since the canvas run's cell is painted already.
test('at 50%, Paint, Select and the cell highlight land on the cell under the pointer, in the canvas view and the DOM view', async ({ page }) => {
  await openApp(page);
  for (const [renderer, paintRow] of [['canvas', 7], ['DOM', 9]]) {
    await test.step(`at 50%, Paint, Select and the cell highlight land on the cell under the pointer (${renderer} view)`, async () => {
      if (renderer === 'DOM') {
        await page.getByRole('button', { name: 'DOM', exact: true }).click();
        await expect(page.locator('.ansi-editor pre.display')).toBeVisible();
      }
      const height = () => display(page).evaluate((el) => el.clientHeight); // the cells' height, all the lines
      await expect.poll(height).toBeGreaterThan(100); // the DOM view rendered
      const full = await height();
      await halfZoom(page);
      await expect.poll(async () => await height() / full).toBeLessThan(0.56);
      expect(await height() / full).toBeGreaterThan(0.45);

      await page.getByRole('button', { name: 'Edit Mode' }).click();
      const at = await cellPoint(page, 5, 5);
      await page.mouse.click(at.x, at.y);
      await expectAt(page, '.text-cursor', 5, 5);
      await page.keyboard.press('Escape');

      const before = await colors(page, paintRow, 0, 19);
      await page.getByRole('button', { name: 'Pencil' }).click();
      const paintAt = await cellPoint(page, 4, paintRow, 0);
      await page.mouse.click(paintAt.x, paintAt.y);
      const changed = (await colors(page, paintRow, 0, 19)).map((v, i) => v !== before[i]);
      expect(changed.flatMap((c, i) => (c ? [i] : []))).toEqual([4]);

      // The Eraser's outline sits on the cell under the pointer.
      await page.getByRole('button', { name: 'Eraser' }).click();
      const eraseAt = await cellPoint(page, 5, 5);
      await page.mouse.move(eraseAt.x, eraseAt.y);
      await expectAt(page, '.tool-preview', 5, 5);

      await page.getByRole('button', { name: 'Select', exact: true }).click();
      await drag(page, await cellPoint(page, 3, 3), await cellPoint(page, 8, 6));
      expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 3, r0: 3, c1: 8, r1: 6 });
      await expectAt(page, '.marquee', 3, 3);
      await page.keyboard.press('Escape');
      await store(page, 'workspace', (w) => w.setAnsiZoom(1));
    });
  }
});
