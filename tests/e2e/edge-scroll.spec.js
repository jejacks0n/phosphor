// Dragging a selected block (or a new selection) to the edge of the ANSI view scrolls it, faster the
// further in or past the edge, and the block keeps moving with the content under the pointer.
import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag } from './support.js';

const scroller = (page) => page.locator('.ansi-editor > article');
const scrollTop = (page) => scroller(page).evaluate((el) => el.scrollTop);

test('a block dragged to the bottom edge scrolls the view and keeps moving; the move is one undo step', async ({ page }) => {
  await openApp(page, 'images/tall.png'); // a narrow, tall grid: the view scrolls
  await scroller(page).evaluate((el) => { el.scrollTop = 0; });
  await page.keyboard.press('m');
  await drag(page, await cellPoint(page, 2, 2), await cellPoint(page, 4, 3));
  const from = await cellPoint(page, 3, 2), view = await scroller(page).boundingBox();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, view.y + view.height - 4, { steps: 8 });
  await page.waitForTimeout(600);
  expect(await scrollTop(page)).toBeGreaterThan(0);
  const below = await store(page, 'workspace', (w) => w.selection.r0);
  await expect.poll(() => store(page, 'workspace', (w) => w.selection.r0)).toBeGreaterThan(below); // still going, with the pointer still
  await page.mouse.up();
  const scrolled = await scrollTop(page);
  await page.waitForTimeout(200);
  expect(await scrollTop(page)).toBe(scrolled); // letting go stops it
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 2, r0: 2, c1: 4, r1: 3 });
});
