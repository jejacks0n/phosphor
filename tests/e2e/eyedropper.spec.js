import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag, tab, settled, editAt } from './support.js';

const workspace = (page, read) => store(page, 'workspace', read);

// The ANSI view's picks first: the wide character typed in Edit Mode (its cursor put away after), the Alt-held pick off
// the canvas, then Recent, which reads the colors and the Recent row as the steps before left them and ends with the
// color box open; the PIXEL view's last, since it leaves that tab showing.
test('the Eyedropper: a wide character, a pick off the canvas, Recent, and the PIXEL view\'s Pick FG or BG', async ({ page }) => {
  await openApp(page);
  await test.step('the picker on the right half of a wide character picks the wide character\'s colors', async () => {
    await editAt(page, 5, 3);
    await page.keyboard.insertText('漢');
    const wide = await store(page, 'project', (p) => p.underlyingAt(5, 3));
    await page.getByRole('button', { name: 'Eyedropper' }).click();
    const elsewhere = await cellPoint(page, 20, 10);
    await page.mouse.click(elsewhere.x, elsewhere.y);
    expect(await workspace(page, (w) => w.editFgColor)).not.toBe(wide.fg);
    const trail = await cellPoint(page, 6, 3);
    await page.mouse.click(trail.x, trail.y);
    expect(await workspace(page, (w) => [w.editFgColor, w.editBgColor])).toEqual([wide.fg, wide.bg]);
  });

  await page.keyboard.press('Escape');
  await test.step('ANSI view: an Alt-held pick off the canvas leaves the color alone', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    const box = await page.locator('.ansi-editor .display').boundingBox();
    const inside = await cellPoint(page, 30, 5, 1);
    await page.mouse.move(inside.x, inside.y);
    await page.keyboard.down('Alt');
    await page.mouse.click(inside.x, inside.y);
    const picked = await workspace(page, (w) => w.editFgColor);
    expect(picked).not.toBe('#000000');
    await page.mouse.click(box.x + box.width + 20, inside.y);
    await page.keyboard.up('Alt');
    expect(await workspace(page, (w) => w.editFgColor)).toBe(picked);
  });

  await test.step('an eyedropper pick puts the color it replaced and the color it picked in Recent, once', async () => {
    // A slot set to None has no color to remember.
    const colors = (w) => ({ fg: w.editFgNone ? null : w.editFgColor, bg: w.editBgNone ? null : w.editBgColor, recent: [...w.recentColors] });
    const before = await workspace(page, colors);
    await page.getByRole('button', { name: 'Eyedropper' }).click();
    await drag(page, await cellPoint(page, 5, 5), await cellPoint(page, 30, 20)); // picks all along the way

    const after = await workspace(page, colors);
    expect(after.fg).not.toBe(before.fg);
    // Newest first: each picked color just ahead of the color it replaced (fg, then bg), the same
    // color only once; nothing from along the drag.
    const expected = [];
    const remember = (hex) => {
      if (!hex) return;
      if (expected.includes(hex)) expected.splice(expected.indexOf(hex), 1);
      expected.unshift(hex);
    };
    for (const slot of ['fg', 'bg']) {
      if (after[slot] !== before[slot]) [before[slot], after[slot]].forEach(remember);
    }
    expect(after.recent.slice(0, expected.length)).toEqual(expected);
    expect(after.recent).toEqual([...expected, ...before.recent.filter((c) => !expected.includes(c))].slice(0, 12));

    // Getting the old color back: one click in the color box's Recent row.
    await page.getByRole('button', { name: 'Foreground color' }).click();
    await page.getByTitle(`Recent: ${before.fg}`).click();
    expect(await workspace(page, (w) => w.editFgColor)).toBe(before.fg);
  });

  await page.keyboard.press('Escape');
  await test.step('PIXEL view: Pick FG or BG, one lit, chooses which color a click sets, and Shift the other; a click off the canvas leaves the color alone', async () => {
    await tab(page, 'PIXEL').click();
    await settled(page);
    await page.getByRole('button', { name: 'Eyedropper' }).click();
    const row = page.locator('.tool-setting-group').filter({ has: page.getByRole('button', { name: 'BG', exact: true }) });
    // Shift held: the one it'll pick into is lit.
    await page.keyboard.down('Shift');
    await expect(row.getByRole('button', { name: 'BG', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(row.getByRole('button', { name: 'FG', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.up('Shift');
    await expect(row.getByRole('button', { name: 'FG', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const box = await page.locator('article .display').first().boundingBox();
    const at = (fx) => [box.x + box.width * fx, box.y + box.height * 0.5];
    const colors = () => workspace(page, (w) => [w.editFgColor, w.editBgColor]);

    await page.mouse.click(...at(0.8));
    const picked = await workspace(page, (w) => w.editFgColor);
    expect(picked).not.toBe('#000000');
    await page.mouse.click(box.x + box.width + 30, box.y + box.height * 0.5); // in the padding right of the canvas
    expect(await workspace(page, (w) => w.editFgColor)).toBe(picked);

    await row.getByRole('button', { name: 'BG', exact: true }).click();
    await expect(row.getByRole('button', { name: 'FG', exact: true })).toHaveAttribute('aria-pressed', 'false'); // one lit
    const [fg] = await colors();
    await page.mouse.click(...at(0.8));
    const [fgAfter, bg] = await colors();
    expect(fgAfter).toBe(fg);
    await page.keyboard.down('Shift');
    await page.mouse.click(...at(0.2));
    await page.keyboard.up('Shift');
    const [fgShift, bgAfter] = await colors();
    expect(bgAfter).toBe(bg);
    expect(fgShift).not.toBe(fg);
  });
});
