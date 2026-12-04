import { readFile } from 'node:fs/promises';
import { test, expect, openApp, store, settled } from './support.js';

// The color layer's Palettes page and the Custom color list's editor, This drawing's details there, where only the whole
// page can go wrong: a real drag, a file chosen and a download, Get from Lospec under the built page's
// Content-Security-Policy (which the harness fails a test on refusing; Lospec is answered here, no test reaches it), and a
// phone's window, its finger and its width.

const LIST = '#ff0000 #00ff00 #0000ff';
const shipped = JSON.parse(await readFile(new URL('../../src/lib/colorPalettes.json', import.meta.url), 'utf8'));
const SWEETIE = shipped.find((p) => p.slug === 'sweetie-16').colors;

// The Custom color list chosen, the layer opened on Palettes (it opens on This drawing, the editor), and a list typed into
// its hex field. On a phone the settings drawer is open for the choice and shuts as the layer opens.
const field = (page) => page.locator('.color-layer').getByRole('textbox', { name: 'Hex of the picked color' });
async function customList(page, list = LIST) {
  await page.getByRole('combobox', { name: 'Color palette' }).selectOption('palette');
  await page.getByRole('button', { name: 'Manage color palettes' }).click();
  await field(page).fill(list);
  await field(page).press('Enter');
  await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe(list);
  await settled(page);
}

const swatches = (page) => page.locator('.color-list button.swatch');
// Every color the cells show is one of the list's.
const cellColors = (page) => store(page, 'project', (p) => [...new Set(p.cells.flatMap((c) => [c.fg.hex, c.bg.hex]))].sort());

// The list typed once, and the layer left open on it: the keys first, which change nothing; Import and Put back, which
// end on the list as typed; then the drag, which reorders it. The layer closes before Lospec's step, which opens it
// again and ends on another palette.
test('the Custom color list\'s editor: its Tab stop and arrows, Import, Put back and Export, a drag, and a palette from Lospec', async ({ page }) => {
  await openApp(page);
  await customList(page);
  await test.step('the swatches are one Tab stop, and the arrows walk them, with the art in the page beside them', async () => {
    await field(page).focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab'); // past the chip and + to the picked swatch
    await expect(swatches(page).nth(0)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(swatches(page).nth(1)).toBeFocused();
    await expect(swatches(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('End');
    await expect(swatches(page).nth(2)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(swatches(page).nth(1)).not.toBeFocused(); // the others aren't stops
    expect(await store(page, 'project', (p) => p.palette)).toBe(LIST);
  });

  await test.step('Import takes a .hex file and Put back restores the list; Export downloads it', async () => {
    await page.locator('.color-list input.hex-file').setInputFiles({ name: 'two.hex', mimeType: 'text/plain', buffer: Buffer.from('1a1c2c\r\n5d275d\r\n') });
    await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe('#1a1c2c #5d275d');
    await page.getByRole('button', { name: 'Put back' }).click();
    await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe(LIST);

    const name = await store(page, 'project', (p) => p.filename);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.color-list .actions button.export').click()]);
    expect(download.suggestedFilename()).toBe(`${name}.hex`);
    expect(await readFile(await download.path(), 'utf8')).toBe('ff0000\n00ff00\n0000ff\n');
  });

  await test.step('a swatch dragged with the mouse onto another moves there, and the picture recolors', async () => {
    const from = await swatches(page).nth(0).boundingBox(), to = await swatches(page).nth(2).boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe('#00ff00 #0000ff #ff0000');
    await settled(page);
    for (const hex of await cellColors(page)) expect(LIST.split(' ')).toContain(hex);
  });

  await page.keyboard.press('Escape');
  await expect(page.locator('.color-layer')).toHaveCount(0);
  await test.step('Search Lospec works under the built page\'s policy: the palette is kept, used, and the picture recolors', async () => {
    const asked = [];
    await page.route('https://lospec.com/palette-list/sweetie-16.json', (route) => {
      asked.push(route.request().url());
      return route.fulfill({
        json: { name: 'Sweetie 16', author: '', colors: SWEETIE.map((c) => c.slice(1)) },
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await page.getByRole('button', { name: 'Manage color palettes' }).click();
    const layer = page.locator('.color-layer');
    await layer.getByRole('textbox', { name: "A palette's name or id" }).fill('https://lospec.com/palette-list/sweetie-16');
    await layer.getByRole('button', { name: 'Search Lospec' }).click();

    await expect(layer.locator('div.edit-side span.title')).toHaveText('Sweetie 16'); // kept and chosen
    await expect(layer.locator('div.row.current div.name > span').first()).toHaveText('Sweetie 16');
    await layer.getByRole('button', { name: 'Use this palette' }).click();
    await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe(SWEETIE.join(' '));
    expect(asked).toEqual(['https://lospec.com/palette-list/sweetie-16.json']);

    await settled(page);
    const shown = await store(page, 'project', (p) => [...new Set(p.cells.flatMap((c) => [c.fg.hex, c.bg.hex]))]);
    for (const hex of shown) expect(SWEETIE).toContain(hex);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // Palettes from the settings drawer first, closed again by its button; then the drawer opens for the Custom list, and
  // the layer opens on its editor.
  test('on a phone, the color layer: Palettes from the settings drawer, and the Custom list\'s editor', async ({ page }) => {
    await openApp(page);
    await test.step('on a phone, Palettes in the settings drawer shuts it and opens the color layer over the whole window, focus in it', async () => {
      await page.getByRole('button', { name: 'Toggle settings' }).tap();
      await page.getByRole('button', { name: 'Manage color palettes' }).tap();

      const layer = page.locator('.color-layer');
      await expect(layer).toBeVisible();
      await expect.poll(() => store(page, 'workspace', (w) => w.settingsOpen)).toBe(false);
      await expect(layer.getByRole('tab', { name: 'Palettes' })).toHaveAttribute('aria-selected', 'true');
      expect(await layer.evaluate((el) => el.contains(document.activeElement))).toBe(true);

      await layer.getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(layer).toHaveCount(0);
      expect(await store(page, 'workspace', (w) => w.colorBox)).toBe(null);
    });

    await test.step('on a phone the editor fits the window, its swatches aren\'t draggable, and ◂ ▸ reorder', async () => {
      const drawer = page.getByRole('button', { name: 'Toggle settings' });
      await drawer.tap();
      await customList(page);

      const panel = page.locator('.color-layer');
      await panel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})))); // the layer's own opening is done, so nothing is measured mid-motion
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); // nothing runs off to the side
      for (const swatch of await swatches(page).all()) expect(await swatch.getAttribute('draggable')).not.toBe('true');
      await expect(field(page)).toHaveValue('#ff0000');
      // Under a finger the whole hex shows.
      expect(await page.locator('.color-list #palette').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

      await page.locator('.color-list button.later').tap();
      await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe('#00ff00 #ff0000 #0000ff');
      await expect(swatches(page).nth(1)).toHaveAttribute('aria-pressed', 'true'); // the picked color went with it
      await page.locator('.color-list button.earlier').tap();
      await expect.poll(() => store(page, 'project', (p) => p.palette)).toBe(LIST);
    });
  });
});
