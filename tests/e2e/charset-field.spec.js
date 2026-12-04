import { test, expect } from './support.js';
import { openApp, pickLayer, store, settled } from './support.js';

// The Characters field: type your own, or pick a ready-made set from the ▾, a native select (the
// system's own menu, like the other menus) laid invisibly over it.
const field = (page) => page.getByRole('textbox', { name: 'Characters' });
const sets = (page) => page.getByRole('combobox', { name: 'Character presets' });
const charsInCells = (page) => store(page, 'project', (p) => [...new Set(p.cells.map((c) => c.char))].sort().join(''));

test('the Characters field: pick a ready-made set, or type your own', async ({ page }) => {
  await openApp(page);
  await pickLayer(page, 'Base'); // the picture's characters are its layer's
  await expect(sets(page).locator('option:checked')).toHaveText(/^Default/);

  // A click on the ▾ lands on the select (the Characters section sits below the Drawing section's sliders).
  await page.locator('.charset-field').scrollIntoViewIfNeeded();
  const chevron = await page.locator('.charset-field svg.chevron').boundingBox();
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [chevron.x + chevron.width / 2, chevron.y + chevron.height / 2])).toBe('SELECT');

  await sets(page).selectOption({ label: 'Shades · ░▒▓█' });
  await expect(field(page)).toHaveValue('░▒▓█');
  await settled(page);
  expect(await charsInCells(page)).toBe([...'░▒▓█'].sort().join(''));

  await field(page).fill('#@');
  await field(page).press('Enter');
  await expect(sets(page).locator('option:checked')).toHaveText('Custom');
  await settled(page);
  expect(await charsInCells(page)).toBe('#@');

  await sets(page).selectOption({ label: 'Pixel · ▄' });
  await expect(field(page)).toHaveValue('▄');
  await expect(sets(page).locator('option', { hasText: 'Custom' })).toHaveCount(0);
});

test('the ASCII styles have their own sets', async ({ page }) => {
  await openApp(page);
  await page.getByRole('combobox', { name: 'Art Style' }).selectOption('ascii');
  await sets(page).selectOption({ label: 'Classic ramp · .:-=+*#%@' });
  expect(await store(page, 'project', (p) => p.charsOf('edit').charsAscii)).toBe(' .:-=+*#%@'); // the layer picked, Layer 1
});
