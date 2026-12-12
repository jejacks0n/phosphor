import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag, chars, colors, tab, settled, pixelBox } from './support.js';

// Draw with: Shade (docs/model.md R16) with real presses: the menu picks it, the options row trades the Brush's paint
// sliders for Darker and Lighter, each click steps a cell one shade on, and Cmd held as you press steps it back.
const char = (page, col, row) => store(page, 'project', `(p) => p.cells[${row} * p.cols + ${col}].char`);
const version = (page) => store(page, 'project', (p) => p.historyVersion);

// Each step paints cells of its own: the strokes rows 5, 9 and 2, the box line row 3 and column 12 down to row 7, Shade
// column 10 of row 12, Half-block column 7 of row 4. Draw with stays as each step leaves it, so it goes back to Colors
// only before the Half-block step, which ends on the PIXEL tab.
test('the Pencil and the Brush in the ANSI view: strokes, and Draw with\'s box lines, Shade and Half-block', async ({ page }) => {
  await openApp(page);
  for (const [tool, r] of [['Pencil', 5], ['Brush', 9]]) {
    await test.step(`${tool}: a right-click paints nothing, and strokes change the cells under them`, async () => {
      const before = await colors(page, r, 0, 19), was = await version(page);
      await page.getByRole('button', { name: tool }).click();
      const at = await cellPoint(page, 4, r - 1);
      await page.mouse.click(at.x, at.y, { button: 'right' });
      expect(await version(page)).toBe(was);
      await drag(page, await cellPoint(page, 4, r, 0), await cellPoint(page, 14, r, 0));
      const after = await colors(page, r, 0, 19);
      const changed = after.map((v, i) => v !== before[i]);
      expect(changed.slice(5, 14).every(Boolean)).toBe(true);
      expect(changed.slice(17).some(Boolean)).toBe(false);
      expect(await version(page)).not.toBe(was);
    });
  }

  await test.step('each pointer move of a stroke paints once', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    await page.evaluate(() => {
      const p = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('project');
      const paintStroke = p.paintStroke;
      window.strokes = 0;
      p.paintStroke = (...args) => { window.strokes++; return paintStroke(...args); };
    });
    const a = await cellPoint(page, 2, 2), b = await cellPoint(page, 12, 2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
    expect(await page.evaluate(() => window.strokes)).toBe(11); // the press, then the 10 moves
  });

  await test.step('the Pencil\'s Single draws lines of box characters: drag across, then down, and it turns the corner', async () => {
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'Colors only' }).click();
    await page.getByRole('button', { name: 'Single line' }).click();
    await expect(page.getByRole('checkbox', { name: 'Connect' })).toBeChecked();
    const a = await cellPoint(page, 4, 3), b = await cellPoint(page, 12, 3), c = await cellPoint(page, 12, 7);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.move(c.x, c.y, { steps: 6 });
    await page.mouse.up();
    expect(await chars(page, 3, 4, 12)).toBe('────────┐');
    expect(await chars(page, 7, 12, 12)).toBe('│');
  });

  await test.step('Shade from the Brush\'s Draw with: each press steps a cell, and Cmd held steps it back', async () => {
    await page.getByRole('button', { name: 'Brush' }).click();
    await store(page, 'workspace', (w) => { w.editBrushSize = 1; });
    await page.getByRole('button', { name: 'Colors only' }).click();
    await page.getByRole('button', { name: 'Shade' }).click();
    const row = page.locator('.secondary-row');
    await expect(row.getByRole('button', { name: 'Darker' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Lighter' })).toBeVisible();
    await expect(row.getByText('Opacity')).toHaveCount(0);

    const at = await cellPoint(page, 10, 12);
    const steps = [];
    for (let i = 0; i < 3; i++) {
      await page.mouse.click(at.x, at.y);
      steps.push(await char(page, 10, 12));
    }
    await page.keyboard.down('Meta');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up('Meta');
    steps.push(await char(page, 10, 12));
    expect(steps).toEqual(['░', '▒', '▓', '▒']);
    expect(await store(page, 'project', (p) => p.editCellAt(10, 12)?.char)).toBe('▒');
  });

  await store(page, 'workspace', (w) => { w.pencilDrawWith = 'normal'; w.brushDrawWith = 'normal'; }); // Colors only again
  await test.step('Half-block: the Pencil\'s and Brush\'s Draw with offer it in the ANSI view, and a cell painted with it becomes a ▄', async () => {
    for (const tool of ['Brush', 'Pencil']) {
      await page.getByRole('button', { name: tool }).click();
      await page.getByRole('button', { name: 'Colors only' }).click(); // the default
      await page.getByRole('button', { name: 'Half-block' }).click();
    }
    const at = await cellPoint(page, 7, 4, 0);
    await page.mouse.click(at.x, at.y);
    expect(await chars(page, 4, 7, 7)).toBe('▄');
    await page.getByRole('button', { name: 'Brush' }).click();
    await expect(page.getByRole('button', { name: 'Half-block' })).toBeVisible(); // its own setting, kept
    await tab(page, 'PIXEL').click();
    await expect(page.getByRole('button', { name: 'Half-block' })).toHaveCount(0); // the Pixel view has no characters
  });
});

// The report (bug bash 2): with the Eraser the pointer vanished off the canvas. The pointer itself is hidden for the
// Brush and the Eraser, which draw their own outline, and the Eraser's was drawn only over what it would erase.
test('the Eraser\'s outline follows the pointer off the canvas too, and Soft brings its Flow', async ({ page }) => {
  await openApp(page);
  await tab(page, 'PIXEL').click();
  await settled(page);
  await page.keyboard.press('e');
  const outline = () => page.locator('.canvas-viewport:has(.pixel-display) .tool-preview').evaluate((el) => {
    const box = el.getBoundingClientRect(), style = getComputedStyle(el);
    return { shown: style.display !== 'none', x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  const art = await pixelBox(page);

  await page.mouse.move(art.x + 50, art.y + 50);
  expect(await outline()).toMatchObject({ shown: true }); // over the art

  const off = { x: art.x - 30, y: art.y + 50 }; // in the view, left of the art
  await page.mouse.move(off.x, off.y);
  const there = await outline();
  expect(there.shown).toBe(true);
  expect([Math.abs(there.x - off.x), Math.abs(there.y - off.y)].every((d) => d < 1.5)).toBe(true); // on the pointer

  await expect(page.getByRole('slider', { name: 'Flow' })).toHaveCount(0);
  await page.getByRole('group', { name: 'Eraser edge' }).getByRole('button', { name: 'Soft' }).click();
  await expect.poll(() => store(page, 'workspace', (w) => w.editEraserSoft)).toBe(true);
  await expect(page.getByRole('slider', { name: 'Flow' })).toBeVisible(); // Soft has a Flow
});

// Grid's Pixel on the ANSI view's Hard Eraser: real presses take the half cell under the pointer, as PIXEL's Eraser did,
// and its outline is that half, not the cell.
test('the Hard Eraser on Grid\'s Pixel in the ANSI view erases the half cell under the pointer, and outlines it', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('e');
  await page.locator('.tool-setting-group').getByRole('group', { name: 'Grid' }).getByRole('button', { name: 'Pixel' }).click();
  await expect.poll(() => store(page, 'workspace', (w) => w.eraserGrid.pixel)).toBe(true);
  await page.getByRole('slider', { name: 'Size · px' }).fill('1');
  const pixel = (x, y) => store(page, 'project', `(p) => p.rawColorAt(${x}, ${y})`);
  const under = await pixel(10, 6);   // the picture, under Layer 1's paint
  await store(page, 'project', (p) => { p.paintStroke([{ x: 10, y: 6, alpha: 1 }, { x: 10, y: 7, alpha: 1 }], '#ff0000'); p.commitEdit(); });
  expect([await pixel(10, 6), await pixel(10, 7)]).toEqual(['#ff0000', '#ff0000']);
  const top = await cellPoint(page, 10, 3, 0);
  await page.mouse.move(top.x, top.y);
  const box = await page.locator('.ansi-editor .tool-preview').boundingBox();
  const cell = (await cellPoint(page, 10, 3, 1)).y - top.y;   // half a cell, from the upper half's middle to the lower's
  expect(Math.abs(box.height - cell)).toBeLessThan(1.5);
  await page.mouse.click(top.x, top.y);
  expect([await pixel(10, 6), await pixel(10, 7)]).toEqual([under, '#ff0000']);   // the upper pixel's paint alone
});
