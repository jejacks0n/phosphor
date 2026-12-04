import { test, expect } from './support.js';
import { openApp, store, cellPoint, editAt, settled } from './support.js';

// Moebius-style color keys: Alt+F / Alt+A open the color box on the foreground, Alt+B on the
// background, Shift+Cmd/Ctrl+X swaps the two.
const box = (page) => page.getByRole('dialog', { name: 'Color picker' });
const ws = (page, read) => store(page, 'workspace', read);
const LIST = ['#ffffff', '#aa5601', '#e03020', '#000000', '#4a4a4a'];

// Each step reads the colors as it finds them, and Escape closes what a step leaves open (the selection, the box, the
// text cursor) before the next. The box's arrows come first, from the white the picture opens with; the swatches typing
// their own colors last, since they change the palette and the Contrast slider.
test('the color keys and the color box: its arrows, swapping, opening on a slot, stepping, and its swatches typing their colors', async ({ page }) => {
  await openApp(page);
  await test.step('in the color box the arrow keys move between swatches, Space picks, Enter picks and closes, and nothing else moves', async () => {
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.keyboard.press('ControlOrMeta+a');
    const selection = await ws(page, (w) => w.selection);
    await page.keyboard.press('Alt+f');
    const focused = () => page.evaluate(() => document.activeElement.title);
    const fg = await ws(page, (w) => w.editFgColor);
    expect(await focused()).toBe(fg); // starts on the current color (white: the grid's last swatch)
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe(fg); // the row's end: stays
    await page.keyboard.press('ArrowLeft');
    expect(await focused()).not.toBe(fg);
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe(fg);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    const picked = await focused();
    expect(picked).toMatch(/^#[0-9a-f]{6}$/i);
    expect(picked).not.toBe(fg);
    await page.keyboard.press('Space'); // picks, and the box stays open
    expect(await ws(page, (w) => w.editFgColor)).toBe(picked);
    await expect(box(page)).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    const entered = await focused();
    await page.keyboard.press('Enter'); // picks and closes
    await expect(box(page)).toBeHidden();
    expect(await ws(page, (w) => w.editFgColor)).toBe(entered);
    expect(await ws(page, (w) => w.selection)).toEqual(selection); // the arrows didn't nudge it
  });

  await page.keyboard.press('Escape');
  await test.step('Shift+Cmd/Ctrl+X swaps the colors; Alt+F, Alt+A and Alt+B open the color box on the right slot; Escape closes it', async () => {
    const before = await ws(page, (w) => [w.editFgColor, w.editBgColor]);
    await page.keyboard.press('ControlOrMeta+Shift+x');
    expect(await ws(page, (w) => [w.editFgColor, w.editBgColor])).toEqual([before[1], before[0]]);
    for (const [key, slot] of [['Alt+f', 'fg'], ['Alt+a', 'fg'], ['Alt+b', 'bg']]) {
      await page.keyboard.press(key);
      await expect(box(page)).toBeVisible();
      expect(await ws(page, (w) => w.colorBox)).toBe(slot);
      await page.keyboard.press('Escape');
      await expect(box(page)).toBeHidden();
    }
    await page.keyboard.press('Alt+f');
    await page.keyboard.press('Alt+b'); // switches the open box to the background
    expect(await ws(page, (w) => w.colorBox)).toBe('bg');
  });

  await page.keyboard.press('Escape');
  await test.step('from a drawing tool the held eyedropper gives way to the box, and the tool stays', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    await page.keyboard.down('Alt');
    expect(await ws(page, (w) => w.activeTool)).toBe('picker');
    await page.keyboard.press('f');
    await page.keyboard.up('Alt');
    await expect(box(page)).toBeVisible();
    expect(await ws(page, (w) => w.activeTool)).toBe('pencil');
  });

  await page.keyboard.press('Escape');
  // The color steps: Ctrl+arrows (Ctrl+Option on a Mac, which keeps Ctrl+arrows), with any tool and while typing, the
  // view not scrolling; Alt+← elsewhere is taken, so the page stays.
  await test.step('Ctrl+↓ and Ctrl+→ step the colors through the palette with the Pencil and while typing; Alt+← with the Pencil leaves the page', async () => {
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    const step = (arrow) => page.keyboard.press(`${process.platform === 'darwin' ? 'Control+Alt' : 'Control'}+${arrow}`);
    await page.getByRole('button', { name: 'Pencil' }).click();
    const fg = await ws(page, (w) => w.editFgColor);
    await step('ArrowUp');
    const stepped = await ws(page, (w) => w.editFgColor);
    expect(stepped).not.toBe(fg);
    await step('ArrowDown');
    expect(await ws(page, (w) => w.editFgColor)).toBe(fg);
    const url = page.url();
    await page.keyboard.press('Alt+ArrowLeft');
    expect(page.url()).toBe(url);
    expect(await ws(page, (w) => w.activeTool)).toBe('pencil');

    await page.getByRole('button', { name: 'Edit Mode' }).click();
    const at = await cellPoint(page, 2, 2);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    const bg = await ws(page, (w) => w.editBgColor);
    await step('ArrowRight');
    expect(await ws(page, (w) => w.editBgColor)).not.toBe(bg);
    await step('ArrowUp');
    expect(await ws(page, (w) => w.editFgColor)).toBe(stepped);
    expect(await ws(page, (w) => w.textCursor)).toEqual({ col: 2, row: 2 }); // still typing
  });

  await page.keyboard.press('Escape');
  // With the color adjustments moved, what you type with a palette swatch comes out in its palette color (it used to be
  // run through the adjustments again and land on another palette color, so some palette colors couldn't be painted with
  // at all).
  await test.step('Color list with Contrast moved: each swatch types its own color', async () => {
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
});
