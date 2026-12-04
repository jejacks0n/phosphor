// Dithering, under Color palette: turning it up changes the art.
import { test, expect, openApp, pickLayer, settled, store } from './support.js';

const panel = (page) => page.locator('aside.control-panel');
const cells = (page) => store(page, 'project', (p) => p.cells.map((c) => `${c.char}${c.fg.hex}${c.bg.hex}`).join());

test('the Dither slider breaks up a palette\'s bands', async ({ page }) => {
  await openApp(page);
  await pickLayer(page, 'Base'); // the picture's Dither is its layer's
  const dither = panel(page).getByRole('slider', { name: 'Dither' });
  await panel(page).locator('#quantize').selectOption('cga');
  await settled(page);
  const banded = await cells(page);
  await dither.fill('100');
  await expect.poll(() => cells(page)).not.toBe(banded);
});
