import { test, expect, openApp, settled, cellColors } from './support.js';

const adjustments = (page) => page.getByRole('group', { name: /Adjustments/ });
const readout = (page, name) => adjustments(page).locator('.field').filter({ has: page.getByRole('slider', { name, exact: true }) }).locator('.value');

// Threshold's two colors are what the picture splits into.
test('Threshold splits the picture into its dark and light colors', async ({ page }) => {
  await openApp(page);
  await adjustments(page).getByLabel('Dark color').fill('#331100');
  await adjustments(page).getByLabel('Light color').fill('#ffaa00');
  await adjustments(page).getByRole('slider', { name: 'Threshold', exact: true }).fill('128');
  await expect(readout(page, 'Threshold')).toHaveText('128');
  await settled(page);
  await expect.poll(() => cellColors(page)).toEqual(['#331100', '#ffaa00']);

  await adjustments(page).getByRole('slider', { name: 'Posterize' }).fill('4');
  await expect(readout(page, 'Posterize')).toHaveText('4');
});
