import { test, expect } from './support.js';
import { openApp, store, ws, cellPoint, scroller, dropFile } from './support.js';

test.use({ displayFont: 'jetbrains' }); // the view's scrolling and sizes here were measured in its cells

// Held keys: Alt (Option) swaps a drawing tool for the color picker, Alt+Shift picks the background,
// Space pans with any tool.
const colorAt = (page, col, row, slot) => store(page, 'project', `(p) => p.underlyingAt(${col}, ${row}).${slot}`); // what the Eyedropper reads

// None of these steps draws, so each one's check that nothing was drawn holds for the steps before it too. The Space
// step leaves Select's selection, which Escape drops before the focused button's step.
test('held keys: Alt picks colors from a drawing tool, Space pans with any tool, and neither draws', async ({ page }) => {
  await openApp(page);
  await test.step('Alt picks the foreground and Alt+Shift the background, from Pencil and Shapes; letting go brings the tool back', async () => {
    for (const tool of ['Pencil', 'Shapes']) {
      await page.getByRole('button', { name: tool }).click();
      const id = await ws(page, (w) => w.activeTool);

      const at = await cellPoint(page, 10, 3, 0);
      await page.keyboard.down('Alt');
      await page.mouse.click(at.x, at.y);
      expect(await ws(page, (w) => w.editFgColor)).toBe(await colorAt(page, 10, 3, 'fg'));

      const bgAt = await cellPoint(page, 60, 20, 0);
      await page.keyboard.down('Shift');
      await page.mouse.click(bgAt.x, bgAt.y);
      await page.keyboard.up('Shift');
      await page.keyboard.up('Alt');
      expect(await ws(page, (w) => [w.editBgNone, w.editBgColor])).toEqual([false, await colorAt(page, 60, 20, 'bg')]);
      expect(await ws(page, (w) => w.editFgColor)).toBe(await colorAt(page, 10, 3, 'fg'));

      expect(await ws(page, (w) => w.activeTool)).toBe(id);
      expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false); // nothing was drawn
    }
  });

  await test.step('the Eyedropper From Pixel picks the pixel under the pointer, as on PIXEL: its FG or BG, Shift the other', async () => {
    await page.getByRole('button', { name: 'Eyedropper' }).click();
    const from = page.locator('.tool-setting-group').getByRole('group', { name: 'From' });
    await from.getByRole('button', { name: 'Pixel' }).click();
    const pixel = (col, y) => store(page, 'project', `(p) => p.rawColorAt(${col}, ${y})`);
    const top = await cellPoint(page, 10, 3, 0), bottom = await cellPoint(page, 10, 3, 1);
    await page.mouse.click(top.x, top.y);
    expect(await ws(page, (w) => w.editFgColor)).toBe(await pixel(10, 6));
    await page.keyboard.down('Shift');
    await page.mouse.click(bottom.x, bottom.y);
    await page.keyboard.up('Shift');
    expect(await ws(page, (w) => [w.editFgColor, w.editBgColor])).toEqual([await pixel(10, 6), await pixel(10, 7)]);
    await from.getByRole('button', { name: 'Cell' }).click();
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);
  });

  await test.step('letting go of Alt mid-drag doesn\'t turn the pick into a stroke', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    const from = await cellPoint(page, 5, 5), to = await cellPoint(page, 25, 5);
    await page.keyboard.down('Alt');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.keyboard.up('Alt');
    await page.mouse.move(to.x, to.y, { steps: 6 });
    expect(await ws(page, (w) => w.activeTool)).toBe('picker'); // until the drag ends
    await page.mouse.up();
    expect(await ws(page, (w) => w.activeTool)).toBe('pencil');
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);
  });

  await test.step('Space pans with any tool, keeps a selection, and never paints', async () => {
    await page.getByRole('button', { name: 'Brush' }).click();
    const from = await cellPoint(page, 30, 20);
    await page.mouse.move(from.x, from.y);
    const top = await scroller(page).evaluate((el) => el.scrollTop);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 120, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(top);
    expect(await ws(page, (w) => w.activeTool)).toBe('brush');
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(false);

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.keyboard.press('ControlOrMeta+a');
    const selection = await ws(page, (w) => w.selection);
    await page.mouse.move(from.x, from.y); // over the canvas (the Select button still has focus)
    await page.keyboard.down('Space');
    expect(await ws(page, (w) => w.activeTool)).toBe('hand');
    await page.keyboard.up('Space');
    expect(await ws(page, (w) => [w.activeTool, w.selection])).toEqual(['select', selection]);
  });

  await page.keyboard.press('Escape');
  await test.step('with a button focused and the pointer over the canvas, Space pans and doesn\'t press the button', async () => {
    const lock = page.getByRole('button', { name: 'Lock aspect ratio' });
    const pressed = await lock.getAttribute('aria-pressed');
    await lock.focus();
    const at = await cellPoint(page, 30, 20);
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down('Space');
    expect(await ws(page, (w) => w.activeTool)).toBe('hand');
    await page.keyboard.up('Space');
    await expect(lock).toHaveAttribute('aria-pressed', pressed);

    // Away from the canvas, Space presses the focused button as usual.
    await page.mouse.move(5, 5);
    await lock.focus();
    await page.keyboard.press('Space');
    await expect(lock).not.toHaveAttribute('aria-pressed', pressed);
  });
});

// An opened .ans with Edit artwork: gray "!" over red "!" cells, nothing but black under them.
const bang = Buffer.from('\x1b[37m!!\r\n\x1b[31m!!', 'latin1');

test('Alt+click with the Pencil picks what the Eyedropper picks on an opened .ans, not the black picture under it', async ({ page }) => {
  await page.goto('/');
  await dropFile(page, bang, 'bang.ans');
  await page.getByRole('dialog').getByRole('button', { name: /Edit artwork/ }).click();
  await expect(page.locator('.ansi-editor .display')).toBeVisible();
  await page.waitForTimeout(500); // the picture redraws
  const colors = (w) => [w.editFgColor, w.editBgColor];
  for (const row of [0, 1]) {
    const at = await cellPoint(page, 0, row);
    await page.getByRole('button', { name: 'Eyedropper' }).click();
    await page.mouse.click(at.x, at.y);
    const [fg, bg] = await ws(page, colors);
    expect(fg).not.toBe('#000000');
    await page.getByRole('button', { name: 'Pencil' }).click();
    await page.keyboard.down('Alt');
    await page.mouse.click(at.x, at.y);
    expect((await ws(page, colors))[0]).toBe(fg);
    await page.keyboard.down('Shift');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Shift');
    await page.keyboard.up('Alt');
    expect((await ws(page, colors))[1]).toBe(bg);
  }
});
