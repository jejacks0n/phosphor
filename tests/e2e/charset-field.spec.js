import { test, expect } from './support.js';
import { openApp, pickLayer, store, settled } from './support.js';

// The Characters section: Choose characters, where each choice shows only its own options; the Characters field, where
// you type your own or pick a ready-made set from the ▾, a native select (the system's own menu, like the other menus)
// laid invisibly over it; and Dither, under Color palette, which changes the art when turned up. The Blocks & shades
// preset (▄░▒▓█): tests/unit/settings.test.js.
const panel = (page) => page.locator('aside.control-panel');
const field = (page) => page.getByRole('textbox', { name: 'Characters' });
const sets = (page) => page.getByRole('combobox', { name: 'Character presets' });
const charsInCells = (page) => store(page, 'project', (p) => [...new Set(p.cells.map((c) => c.char))].sort().join(''));
const cells = (page) => store(page, 'project', (p) => p.cells.map((c) => `${c.char}${c.fg.hex}${c.bg.hex}`).join());

// A photo, which gives By shape shapes to find (a gradient's grid pixels are near solid, as Best match picks them). Layer 1
// is picked first, for the steps that set its own characters and leave the picture's alone; the Art Style goes back to
// ANSI after its step. Then the Base, the picture's layer: its Characters field, set back to Default after; Dither, its
// palette set back to Full color after; and Choose characters last, since it leaves a palette and an ASCII style.
test('the Characters section: Choose characters\' options, the Characters field\'s sets, and Dither', async ({ page }) => {
  await openApp(page, 'images/photo.jpg');
  await test.step('an unknown choice (from an old file or a room) shows its options as Random, the way it converts', async () => {
    await store(page, 'project', (p) => p.setLayerChars('edit', { charChoice: 'bogus' })); // the layer picked, Layer 1
    await expect(panel(page).locator('#seed')).toBeVisible();
    await expect(panel(page).getByRole('slider', { name: 'Solids' })).toHaveCount(0);
    await expect(panel(page).getByRole('slider', { name: 'Pattern light' })).toHaveCount(0);
  });

  await test.step('the ASCII styles have their own sets', async () => {
    await page.getByRole('combobox', { name: 'Art Style' }).selectOption('ascii');
    await sets(page).selectOption({ label: 'Classic ramp · .:-=+*#%@' });
    expect(await store(page, 'project', (p) => p.charsOf('edit').charsAscii)).toBe(' .:-=+*#%@'); // the layer picked, Layer 1
  });

  await page.getByRole('combobox', { name: 'Art Style' }).selectOption('ansi');
  await pickLayer(page, 'Base'); // the picture's characters and Dither are its layer's
  await test.step('the Characters field: pick a ready-made set, or type your own', async () => {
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

  await sets(page).selectOption('0'); // Default, the first set
  await test.step('the dither fields show with a palette, and the slider and the style break up its bands', async () => {
    const style = panel(page).getByLabel('Dither style', { exact: true });
    const dither = panel(page).getByRole('slider', { name: 'Dither' });
    await expect(style).toHaveCount(0);
    await expect(dither).toHaveCount(0);
    await panel(page).locator('#quantize').selectOption('cga');
    await settled(page);
    const banded = await cells(page);
    await dither.fill('100');
    await expect.poll(() => cells(page)).not.toBe(banded);
    await settled(page);
    const floyd = await cells(page);
    await style.selectOption('bayer');
    await expect.poll(() => cells(page)).not.toBe(floyd);
    await panel(page).locator('#quantize').selectOption('none');
    await expect(style).toHaveCount(0);
  });

  await test.step('each choice of Choose characters shows its own options', async () => {
    const choice = panel(page).locator('#charChoice');
    const seed = panel(page).locator('#seed');
    const solids = panel(page).getByRole('slider', { name: 'Solids' });
    const light = panel(page).getByRole('slider', { name: 'Pattern light' });

    await expect(choice).toHaveValue('random');
    await expect(seed).toBeVisible();
    await expect(solids).toHaveCount(0);
    await expect(light).toHaveCount(0);

    // Best match: no seed; Solids; the cells change. On Full color no Pattern light (▄ shows both
    // halves exactly, whatever it says); on a palette it shows.
    const random = await cells(page);
    await choice.selectOption('best');
    await expect(seed).toHaveCount(0);
    await expect(solids).toHaveValue('25');
    await expect(light).toHaveCount(0);
    await expect.poll(() => cells(page)).not.toBe(random);
    await panel(page).locator('#quantize').selectOption('cga');
    await expect(light).toHaveValue('100');
    await settled(page);
    const best = await cells(page);

    await choice.selectOption('shape');
    await expect(seed).toHaveCount(0);
    await expect(solids).toBeVisible();
    await expect(light).toBeVisible();
    await expect.poll(() => cells(page)).not.toBe(best);

    // Color ASCII: By intensity or By shape; no Solids, and Pattern light only By shape
    await panel(page).locator('#renderStyle').selectOption('colorAscii');
    const ascii = panel(page).locator('#charChoiceAscii');
    await expect(choice).toHaveCount(0);
    await expect(seed).toHaveCount(0);
    await expect(solids).toHaveCount(0);
    await expect(light).toHaveCount(0);
    await ascii.selectOption('shape');
    await expect(light).toBeVisible();
    await expect(solids).toHaveCount(0);

    // Monochrome ASCII
    await panel(page).locator('#renderStyle').selectOption('ascii');
    await expect(ascii).toHaveValue('shape');
    await expect(light).toBeVisible();
    await expect(solids).toHaveCount(0);
    await ascii.selectOption('weight');
    await expect(light).toHaveCount(0);
  });
});
