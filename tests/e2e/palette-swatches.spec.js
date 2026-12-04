import { test, expect, openApp, store, editAt, settled } from './support.js';

// With the color adjustments moved, what you type with a palette swatch comes out in its palette color (it used to be run through the adjustments again and land on
// another palette color, so some palette colors couldn't be painted with at all).
const LIST = ['#ffffff', '#aa5601', '#e03020', '#000000', '#4a4a4a'];

test('Color list with Contrast moved: each swatch types its own color', async ({ page }) => {
  await openApp(page);
  await page.getByRole('combobox', { name: 'Color palette' }).selectOption('palette');
  await page.getByRole('button', { name: 'Manage color palettes' }).click(); // the layer opens on the list's editor
  const hex = page.locator('.color-layer').getByRole('textbox', { name: 'Hex of the picked color' });
  await hex.fill(LIST.join(' '));
  await hex.press('Enter');
  await page.keyboard.press('Escape'); // the field's own, then the layer's
  await page.keyboard.press('Escape');
  await expect(page.locator('.color-layer')).toHaveCount(0);
  const contrast = page.getByRole('group', { name: /Adjustments/ }).getByRole('slider').nth(1);
  await contrast.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp');
  await expect.poll(() => store(page, 'project', (p) => p.contrast)).toBeGreaterThan(200);
  await settled(page);

  await editAt(page, 2, 2);
  for (const [i, hex] of LIST.entries()) {
    await page.keyboard.press('Alt+f');
    const swatch = page.getByRole('dialog', { name: 'Color picker' }).locator('.swatches .swatch').nth(i);
    await swatch.click();
    await page.keyboard.press('Escape');
    await page.keyboard.type('a');
    await expect.poll(() => store(page, 'project', `(p) => p.cells[2 * p.cols + ${2 + i}].fg.hex`)).toBe(hex);
  }
});
