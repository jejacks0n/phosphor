import { test, expect } from './support.js';
import { openApp, store, cellPoint, screenPixel, scroller } from './support.js';

test.use({ displayFont: 'jetbrains' }); // the view's scrolling and sizes here were measured in its cells

// The ANSI view draws only the cells in view, plus a margin, so a long piece is drawn sharp to its
// end. tests/fixtures/images/tall.png opens at 80 x 2400 (1200 lines).
const sizer = (page) => page.locator('.ansi-editor div.display');
const hex = ([r, g, b]) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
const bgOf = (page, col, row) => store(page, 'project', `(p) => p.cells[${row} * p.cols + ${col}].bg.hex.toLowerCase()`);
const linesOf = (page) => store(page, 'project', (p) => Math.floor(p.rows / 2));
const scrollTo = (page, top) => scroller(page).evaluate((el, top) => { el.scrollTop = top === 'end' ? el.scrollHeight : top; }, top);

// Both halves of a cell, with the Pencil.
async function paintCell(page, col, row) {
  for (const half of [0, 1]) {
    const at = await cellPoint(page, col, row, half);
    await page.mouse.click(at.x, at.y);
  }
}

// What the screen shows at a cell's center: a frame after a scroll, the redraw lands. Each look is a
// screenshot, which takes seconds when the machine is busy (one run's looks took 1.5 s alone and up to
// 8 s with a dozen browsers at it, the first already showing the right color), so the wait is for a
// look to come back, and the poll's timeout has to fit one.
const shown = (page, col, row) => expect.poll(async () => {
  const at = await cellPoint(page, col, row);
  return hex(await screenPixel(page, at.x, at.y));
}, { timeout: 15_000 });

// One long piece in the ANSI view: the end drawn and the top brought back by scrolling, then a font-size change from
// halfway down (the Pencil stays up between them).
test('the ANSI view on a long piece: its end drawn, what scrolling brings back, and its place kept through a font-size change', async ({ page }) => {
  await openApp(page, 'images/tall.png');

  await test.step('the ANSI view draws the end of a long piece, and what scrolling brings back', async () => {
    await page.keyboard.press('p');
    await paintCell(page, 10, 2);
    await scrollTo(page, 'end');
    const lines = await linesOf(page), last = lines - 5;
    await paintCell(page, 10, last);
    await shown(page, 10, last).toBe(await bgOf(page, 10, last));

    await scrollTo(page, 0); // no edit: the scroll alone draws what comes back into view
    await shown(page, 10, 2).toBe(await bgOf(page, 10, 2));

    // The canvas covers the view and its margins, not the whole piece.
    const view = await scroller(page).boundingBox();
    const box = await sizer(page).boundingBox();
    const lineHeight = (box.height - 4) / lines; // inside its 2px borders
    const canvas = await page.locator('.ansi-editor .display canvas').boundingBox();
    expect(canvas.height).toBeLessThan(view.height + 2 * 160 + 2 * lineHeight);
  });

  await test.step('a font-size change halfway down a long piece keeps the place, and draws it', async () => {
    await page.keyboard.press('p');
    const before = await scroller(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight / 2;
      return { ratio: el.scrollTop / el.scrollHeight };
    });
    // A cell in the middle column, a quarter of the way down the view, painted: it's still in view after the
    // change, which keeps the view's middle (column 10 scrolls off the left in an editor narrower than the art).
    const view = await scroller(page).boundingBox();
    const box = await sizer(page).boundingBox();
    const row = Math.floor((view.y + view.height / 4 - box.y - 2) / ((box.height - 4) / await linesOf(page)));
    await paintCell(page, 40, row);

    // Every scroll position from here on: the browser resets it to 0 if the sizer ever collapses.
    // And every frame, once painted (a task after its frame): how much of the view the canvas covers.
    await scroller(page).evaluate((el) => {
      window.__scrollTops = [];
      el.addEventListener('scroll', () => window.__scrollTops.push(el.scrollTop));
      window.__frames = [];
      const frame = () => setTimeout(() => {
        const canvas = el.querySelector('.display canvas').getBoundingClientRect();
        const top = el.getBoundingClientRect().top + el.clientTop, bottom = top + el.clientHeight;
        window.__frames.push({ scrollTop: el.scrollTop, covered: Math.max(0, Math.min(canvas.bottom, bottom) - Math.max(canvas.top, top)), view: el.clientHeight });
        if (!window.__framesDone) requestAnimationFrame(frame);
      });
      requestAnimationFrame(frame);
    });
    await page.waitForFunction(() => window.__frames.length >= 2); // frames from before the change too
    const size = page.getByLabel('Font size');
    await size.fill('32');
    await size.press('Enter');
    await expect.poll(async () => (await sizer(page).boundingBox())?.height ?? NaN).toBeGreaterThan(1.5 * box.height); // about 32 / 17 as tall
    expect(await page.evaluate(() => window.__scrollTops.filter((top) => top === 0))).toEqual([]);
    // No frame shows the sizer's empty surface where the art should be.
    const frames = await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      window.__framesDone = true;
      done(window.__frames);
    }))));
    expect(frames.filter((f) => f.covered < f.view)).toEqual([]);
    const after = await scroller(page).evaluate((el) => el.scrollTop / el.scrollHeight);
    expect(Math.abs(after - before.ratio)).toBeLessThan(0.02);
    await shown(page, 40, row).toBe(await bgOf(page, 40, row));
  });
});

// The preview at the foot of LAYERS on a long piece: its box where the ANSI view is, its own scroll pinned to the view's
// and let go when it's scrolled itself, Your view, a click that moves the view and a box that drags it.
test('the preview on a long piece: a box where the view is, pinned to its scroll, and a click and a drag that move the view', async ({ page }) => {
  await openApp(page, 'images/tall.png');
  const preview = page.locator('section.preview .scroll'), box = page.locator('section.preview .box');
  const along = (el) => el.scrollTop / (el.scrollHeight - el.clientHeight);   // how far down its scroll, 0 to 1
  const boxTop = () => box.evaluate((el) => parseFloat(el.style.top) / 100);
  await expect(box).toBeVisible();

  await test.step('the box, and the scroll of the preview, follow the view down the piece', async () => {
    await scrollTo(page, 'end');
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    const view = await scroller(page).evaluate(along);
    await expect.poll(() => preview.evaluate(along)).toBeCloseTo(view, 1);
    await expect.poll(boxTop).toBeGreaterThan(0.4);
    await expect(box).toBeInViewport();
  });

  await test.step('scrolled on its own, it stays put until the view moves; Your view brings the box back', async () => {
    await preview.evaluate((el) => { el.scrollTop = 0; });
    const back = page.getByRole('button', { name: 'Your view' });
    await expect(back).toBeVisible();
    await back.click();
    await expect(back).toBeHidden();
    await expect(box).toBeInViewport();

    await preview.evaluate((el) => { el.scrollTop = 0; });
    await expect(back).toBeVisible();
    await scroller(page).evaluate((el) => { el.scrollTop -= 200; });
    await expect(back).toBeHidden();
    await expect(box).toBeInViewport();
  });

  await test.step('a click centers the view on that point, and the preview stays where it is', async () => {
    await preview.evaluate((el) => { el.scrollTop = 0; });
    const area = await preview.boundingBox(), picture = await preview.locator('canvas').boundingBox();
    await page.mouse.click(area.x + area.width / 2, area.y + area.height * 0.75);
    const clicked = (area.y + area.height * 0.75 - picture.y) / picture.height;
    await expect.poll(async () => (await boxTop()) + (await box.evaluate((el) => parseFloat(el.style.height) / 100)) / 2).toBeCloseTo(clicked, 2);
    expect(await preview.evaluate((el) => el.scrollTop)).toBe(0);
  });

  await test.step('the box drags the view with it', async () => {
    const before = await scroller(page).evaluate((el) => el.scrollTop);
    const b = await box.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    await expect.poll(async () => (await box.boundingBox()).y).toBeCloseTo(b.y + 30, -1);
  });

  await test.step('its top edge drags its height, kept through a reload; a double-click fits it again', async () => {
    const section = page.locator('section.preview'), grip = page.getByRole('separator', { name: 'Preview height' });
    const height = async () => (await section.boundingBox()).height;
    const was = await height(), g = await grip.boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 100, { steps: 5 });   // down: shorter
    await page.mouse.up();
    await expect.poll(height).toBeCloseTo(was - 100, -1);
    const kept = await height();

    await page.reload();
    await expect(section).toBeVisible();
    await expect.poll(height).toBeCloseTo(kept, 0);
    await grip.dblclick();
    await expect.poll(height).toBeCloseTo(was, -1);
  });
});
