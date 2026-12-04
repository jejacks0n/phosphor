import { test, expect } from './support.js';
import { openApp, pickLayer, store, settled } from './support.js';

const cellsOf = (page) => store(page, 'project', (p) => JSON.stringify(p.cells));

async function raiseContrast(page) {
  const contrast = page.getByRole('group', { name: /Adjustments/ }).getByRole('slider').nth(1);
  await contrast.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => store(page, 'project', (p) => p.contrast)).toBeGreaterThan(100);
  await settled(page);
}

// Bake under CGA. Without Dither, CGA asks first, so that step runs on the picture as opened; its Snap bakes and puts the
// contrast back at 100, so the Dither step can raise it again. Dither changes the picture, so it's last.
test('Bake under CGA: it asks first without Dither, and nothing with it', async ({ page }) => {
  await openApp(page);
  await test.step('Bake under CGA asks first: Keep full color is the default, Lock changes nothing on the canvas', async () => {
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    await raiseContrast(page);
    const cells = await cellsOf(page);
    const dialog = page.getByRole('dialog', { name: 'Bake with CGA palette' });

    await page.getByTitle(/^Apply all current slider adjustments/).click();
    await expect(dialog.getByRole('button', { name: /^Keep full color/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await store(page, 'project', (p) => p.contrast)).toBeGreaterThan(100); // nothing baked

    await page.getByTitle(/^Apply all current slider adjustments/).click();
    await dialog.getByRole('button', { name: /^Snap to CGA colors/ }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => store(page, 'project', (p) => p.contrast)).toBe(100);
    await settled(page);
    expect(await cellsOf(page)).toBe(cells);
  });
  await test.step('Bake under CGA with Dither on asks nothing: dithered, CGA snaps on the grid, so it bakes exactly', async () => {
    await pickLayer(page, 'Base'); // the picture's Dither is its layer's
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    await page.getByRole('slider', { name: 'Dither' }).fill('100');
    await raiseContrast(page);
    const cells = await cellsOf(page);

    await page.getByTitle(/^Apply all current slider adjustments/).click();
    await expect.poll(() => store(page, 'project', (p) => p.contrast)).toBe(100);
    await expect(page.getByRole('dialog', { name: 'Bake with CGA palette' })).toHaveCount(0);
    await settled(page);
    expect(await cellsOf(page)).toBe(cells);
  });
});
