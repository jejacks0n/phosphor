// The Select tool's selection: in Edit Mode a drag inside it makes a new one, and its line is the Magic Wand's.
import { test, expect, openApp, store, cellPoint, pixelPoint, tab, settled, drag } from './support.js';

const selection = (page) => store(page, 'workspace', (w) => w.selection);

test('in Edit Mode, a drag that starts inside a kept selection selects, rather than moving it', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('m');
  await drag(page, await cellPoint(page, 5, 5), await cellPoint(page, 9, 7));
  await page.keyboard.press('t');
  await drag(page, await cellPoint(page, 6, 6), await cellPoint(page, 12, 6));
  expect(await selection(page)).toEqual({ c0: 6, r0: 6, c1: 12, r1: 6 });
});

// In Edit Mode, a pasted block lands at the cursor, not at a kept selection: clipboard.spec.js.

// The rectangle's line is the Magic Wand's: one still pixel, white dashes over black, inside the box.
const line = (page, marquee) => page.locator(marquee).evaluate((el) => {
  const s = getComputedStyle(el);
  return { border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, dashes: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor} ${s.outlineOffset}`, shadow: s.boxShadow, animation: s.animationName };
});
const WAND_LINE = { border: '1px solid rgb(0, 0, 0)', dashes: '1px dashed rgb(255, 255, 255) -1px', shadow: 'none', animation: 'none' };

test('the Select rectangle is drawn with the Magic Wand\'s line, in both views', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('m');
  await drag(page, await cellPoint(page, 3, 3), await cellPoint(page, 8, 6));
  expect(await line(page, '.marquee')).toEqual(WAND_LINE);

  await tab(page, 'PIXEL').click();
  await settled(page);
  await page.keyboard.press('m');
  await drag(page, await pixelPoint(page, 5, 10), await pixelPoint(page, 9, 15));
  expect(await line(page, '.pixel-marquee')).toEqual(WAND_LINE);
});
