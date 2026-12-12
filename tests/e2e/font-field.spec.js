import { readFile } from 'node:fs/promises';
import { test, expect } from './support.js';
import { openApp, store, fixture, tab, editAt, settled, screenPixels, fontsPage, loadFont } from './support.js';

// The grid's CSS width (the canvas view's sizer): 2px borders on each side of its cells.
const canvasWidth = (page) => page.locator('.ansi-editor div.display').evaluate((c) => c.getBoundingClientRect().width);

// Manage fonts first, on the PIXEL tab; the rest on the ANSI tab, each of them opening the app again to see what's kept,
// and leaving the DOM view showing, so the canvas view comes back before a step that measures it. The font and size come
// back to IBM VGA, and a font of your own is removed again at the end.
test('the Font field and the status bar\'s Smooth: the Fonts page, Smooth, the font and its size, and a font of your own', async ({ page }) => {
  await openApp(page);
  await test.step('Manage fonts opens the Fonts page with any tool, and Escape gives the keys back', async () => {
    await tab(page, 'PIXEL').click();
    await page.keyboard.press('h');
    await expect.poll(() => store(page, 'workspace', (w) => w.activeTool)).toBe('hand');
    const layer = await fontsPage(page);
    await expect(layer.getByRole('button', { name: '+ Load' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Manage fonts' })).toBeVisible(); // a second click leaves it open
    await page.getByRole('button', { name: 'Manage fonts' }).click();
    await expect(layer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(layer).toHaveCount(0);
    await page.keyboard.press('b');
    await expect.poll(() => store(page, 'workspace', (w) => w.activeTool)).toBe('brush');
  });

  await tab(page, 'ANSI').click();
  await test.step('the status bar\'s Smooth button turns anti-aliasing off and on, in both views, and keeps it', async () => {
    const smooth = page.getByRole('button', { name: 'Smooth' });
    await expect(smooth).toHaveAttribute('aria-pressed', 'true'); // on by default
    await smooth.click();
    await expect(smooth).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--display-font-smoothing').trim())).toBe('none');
    await page.getByRole('button', { name: 'DOM', exact: true }).click();
    await expect(page.locator('.ansi-editor pre.display')).toHaveCSS('-webkit-font-smoothing', 'none');
    await openApp(page);
    await expect(page.getByRole('button', { name: 'Smooth' })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Smooth' }).click();
    await expect(page.locator('.ansi-editor pre.display')).toHaveCSS('-webkit-font-smoothing', 'antialiased');
  });

  await page.getByRole('button', { name: 'Canvas', exact: true }).click(); // the canvas view, measured next
  await test.step('the Font field sets the font the art is drawn in, in both views, at its size, and keeps them', async () => {
    const cols = await store(page, 'project', (p) => p.cols);
    const font = page.getByLabel('Font', { exact: true }), size = page.getByLabel('Font size');
    await expect(font).toHaveValue('vga'); // the default
    await expect(size).toHaveValue('16');
    await expect.poll(() => canvasWidth(page)).toBeCloseTo(cols * 8 + 4, 0); // 8x16 cells
    await size.fill('32');
    await size.press('Enter');
    await expect.poll(() => canvasWidth(page)).toBeCloseTo(cols * 16 + 4, 0); // twice that
    await page.getByRole('button', { name: 'DOM', exact: true }).click();
    const pre = page.locator('.ansi-editor pre.display');
    await expect(pre).toHaveCSS('font-family', /IBM VGA 8x16/);
    await expect(pre).toHaveCSS('line-height', '32px');
    // JetBrains Mono is still offered, at its own size; the choice is kept when the app opens again, and VGA's size with it.
    await font.selectOption({ label: 'JetBrains Mono' });
    await expect(size).toHaveValue('17');
    await openApp(page);
    await expect(page.getByLabel('Font', { exact: true })).toHaveValue('jetbrains');
    await expect(page.getByLabel('Font size')).toHaveValue('17');
    await page.getByLabel('Font', { exact: true }).selectOption({ label: 'IBM VGA' });
    await expect(page.getByLabel('Font size')).toHaveValue('32');
  });

  await page.getByRole('button', { name: 'Canvas', exact: true }).click(); // the canvas view, measured next
  await test.step('a monospaced font from your computer is used and kept; a proportional one is refused', async () => {
    const cols = await store(page, 'project', (p) => p.cols);
    await loadFont(page, fixture('fonts/proportional.ttf'));
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Font', { exact: true })).toHaveValue('vga');
    // tests/fixtures/fonts/tall.ttf: every glyph 0.6em wide, 1.2em tall; a loaded font starts at 16px.
    await loadFont(page, fixture('fonts/tall.ttf'));
    await expect(page.getByRole('alert')).toHaveCount(0);
    const font = page.getByLabel('Font', { exact: true });
    await expect(font.locator('option:checked')).toHaveText('tall');
    await expect.poll(() => canvasWidth(page)).toBeCloseTo(cols * 10 + 4, 0); // 0.6 × 16 = 9.6, to whole pixels
    await openApp(page);
    await expect(page.getByLabel('Font', { exact: true }).locator('option:checked')).toHaveText('tall');
    // Removed on the Fonts page: back to the default.
    const fonts = await fontsPage(page);
    await fonts.getByRole('button', { name: 'More font actions' }).click(); // Remove is in the head's … menu
    await fonts.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.getByLabel('Font', { exact: true })).toHaveValue('vga');
    await expect(page.getByLabel('Font', { exact: true }).locator('option', { hasText: 'tall' })).toHaveCount(0);
  });
});

test('a bitmap font loaded on the start screen stays through a reload, is the blank canvas\'s font, and the art is drawn in it', async ({ page }) => {
  await page.goto('/');
  // An 8×16 font whose only lit glyph is A, every other row of it: stripes, which no block is (a solid A would be read as
  // the font's █, findBlocks, and moved to slot 219).
  const bytes = new Uint8Array(256 * 16);
  for (let row = 0; row < 16; row += 2) bytes[65 * 16 + row] = 0xff;
  const layer = await fontsPage(page);
  await expect(layer).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), layer.getByRole('button', { name: '+ Load' }).click()]);
  await chooser.setFiles({ name: 'Striped A.F16', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await expect(page.getByLabel('Font', { exact: true }).locator('option:checked')).toHaveText('Striped A');
  await page.keyboard.press('Escape');
  await expect(layer).toHaveCount(0);
  await page.reload(); // a reload keeps the font picked
  await expect(page.getByLabel('Font', { exact: true }).locator('option:checked')).toHaveText('Striped A');
  await page.getByRole('button', { name: 'Start with a blank canvas' }).click();
  await settled(page);
  await expect(page.getByLabel('Font', { exact: true }).locator('option:checked')).toHaveText('Striped A');
  const cols = await store(page, 'project', (p) => p.cols);
  await expect.poll(() => canvasWidth(page)).toBeCloseTo(cols * 8 + 4, 0); // 8×16 cells
  // A typed A is striped: drawn in the font's glyph, not a letter's. (The second one: the caret's mark is on the first.)
  await editAt(page, 1, 1);
  await page.keyboard.insertText('AA');
  await page.keyboard.press('Escape');
  const box = await page.locator('.ansi-editor div.display').boundingBox();
  await expect.poll(async () => {
    const data = await screenPixels(page, { x: box.x + 2 + 2 * 8 + 1, y: box.y + 2 + 16 + 2, width: 6, height: 12 }); // inside its edges
    return [...Array(12).keys()].map((y) => data.filter((v, i) => i % 4 === 0 && v > 128 && Math.floor(i / 4 / 6) === y).length);
  }).toEqual([6, 0, 6, 0, 6, 0, 6, 0, 6, 0, 6, 0]); // its rows 2 to 13: the even ones lit
});

// A built-in font's blocks take any character (src/lib/charSetup.js): typed into the Fonts page's field, kept through a
// reload, and written by a .utf8ans where the gradient's half blocks are.
test('a character typed for a built-in font\'s Lower block is kept and is what a .utf8ans writes for it', async ({ page }) => {
  await openApp(page);
  const fonts = await fontsPage(page);
  await fonts.getByRole('button', { name: /Lower/ }).click();
  const field = fonts.getByLabel('Character for Lower');
  await field.selectText(); // the field keeps the last character typed: ▄ replaced
  await page.keyboard.insertText('⣤');
  await expect(field).toHaveValue('⣤');
  await expect(fonts.getByRole('button', { name: /Lower/ })).toContainText('⣤');
  await openApp(page);
  await page.getByRole('button', { name: 'Export…' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('button', { name: /^UTF-8 ANS/ }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export UTF-8 ANS/ }).click()]);
  const text = (await readFile(await download.path())).toString('utf8');
  expect(text).toContain('⣤');
  expect(text).not.toContain('▄');
});

// In a vector font: a bitmap font at its own size (the default, IBM VGA) can draw no gray edge however it's smoothed.
test.describe('in JetBrains Mono', () => {
  test.use({ displayFont: 'jetbrains' });

  test('the canvas follows the Smooth button: white text on black has gray edges when smooth, none when sharp', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start with a blank canvas' }).click();
    await tab(page, 'ANSI').click();
    await settled(page);
    await editAt(page, 1, 1);
    await page.keyboard.insertText('Rag@&%3sw');
    await page.keyboard.press('Escape');
    // Gray pixels (neither black nor white) in the typed cells: col 1 on, row 1 (inside its 2px border).
    const box = await page.locator('.ansi-editor div.display').boundingBox();
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    const cw = (box.width - 4) / cols, ch = (box.height - 4) / rows;
    const grays = async () => {
      const data = await screenPixels(page, { x: box.x + 2 + cw, y: box.y + 2 + ch, width: cw * 9, height: ch });
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 16 && data[i] < 240 && data[i] === data[i + 1]) n++;
      return n;
    };
    await expect.poll(grays).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Smooth', exact: true }).click();
    await expect.poll(grays).toBe(0);
  });
});
