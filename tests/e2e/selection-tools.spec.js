// The Select tool's selection: in Edit Mode a drag inside it makes a new one.
import { test, expect, openApp, store, cellPoint, drag } from './support.js';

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
