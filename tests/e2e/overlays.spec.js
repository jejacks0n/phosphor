// The Shapes tool's drags in the ANSI view: a Line, and mirror mode's.
import { test, expect } from './support.js';
import { openApp, store, cellPoint, chars } from './support.js';

// The Line first, with mirror mode off; the mirror step turns it on and off again, and its drag (with the Line still
// chosen) lands on rows 4 to 8, clear of the Line's row 10.
test('the Shapes tool\'s drags in the ANSI view: a Line, and mirror mode\'s', async ({ page }) => {
  await openApp(page);
  await test.step('a Line drag closer to across than down draws a box line straight across on release', async () => {
    await page.getByRole('button', { name: 'Shapes' }).click();
    await page.getByRole('button', { name: 'Line', exact: true }).click();
    const from = await cellPoint(page, 5, 10), to = await cellPoint(page, 20, 12);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('.ansi-editor .shape-drag')).toHaveCount(0);
    expect(await chars(page, 10, 5, 20)).toBe('═'.repeat(16));
  });

  await test.step('mirror mode draws its axis over the art and a Shapes drag outline on each side, and the shape lands on both', async () => {
    await store(page, 'workspace', (w) => w.setActiveTool('hand')); // a click on the art that draws nothing
    const focus = await cellPoint(page, 4, 4);
    await page.mouse.click(focus.x, focus.y);
    await page.keyboard.press('Alt+KeyM');
    await expect(page.locator('.app-toast')).toBeVisible();
    await expect(page.locator('.ansi-editor .mirror-axis')).toHaveCount(1);

    await page.getByRole('button', { name: 'Shapes' }).click();
    const start = await cellPoint(page, 10, 4), far = await cellPoint(page, 16, 8);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(far.x, far.y, { steps: 4 });
    const outlines = page.locator('.ansi-editor .shape-drag');
    await expect(outlines).toHaveCount(2);
    await page.mouse.up();
    const { cols } = await store(page, 'project', (p) => ({ cols: p.cols }));
    const at = (col, row) => store(page, 'project', `(p) => p.editCellAt(${col}, ${row})`);
    expect(await at(10, 4)).toBeTruthy();
    expect(await at(cols - 11, 4)).toBeTruthy();

    await page.keyboard.press('Alt+KeyM');
    await expect(page.locator('.ansi-editor .mirror-axis')).toHaveCount(0);
  });
});
