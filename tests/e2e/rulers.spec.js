// The character rulers and guides: only the Hand (or Space held) drags a guide out of a ruler, moves it, or puts it
// back onto one, though the rulers keep the press from any tool and their triangles move zero with it; a guide stays on its character however the view scrolls or zooms; a drawing's guides and zero come
// back after a reload and with its saved file.
import { readFile } from 'node:fs/promises';
import { test, expect } from './support.js';
import { openApp, store, settled, cellPoint, drag, saveAs, autosaved, imageInput, zeroState, tab, pickLayer } from './support.js';

test.use({ displayFont: 'jetbrains' }); // the view's scrolling and sizes here were measured in its cells

const ws = (page, read) => store(page, 'workspace', read);
const guides = (page) => ws(page, (w) => w.guides);
const scroller = (page) => page.locator('.ansi-editor > article');
const rulersBox = (page) => page.getByRole('checkbox', { name: 'Rulers' });
const clearGuides = (page) => page.getByRole('button', { name: 'Clear guides' });

// The page x of the edge pos characters from the art's left, measured inside the display's border (cellPoint's cells
// take in the border, which puts its edges a pixel or two off).
async function edgeX(page, pos) {
  const display = page.locator('.ansi-editor .display');
  const { x } = await display.boundingBox();
  const inner = await display.evaluate((el) => ({ left: el.clientLeft, width: el.clientWidth }));
  return x + inner.left + pos * inner.width / await store(page, 'project', (p) => p.cols);
}
// The middle of a vertical guide's line on the page.
async function guideLine(page, index = 0) {
  const box = await page.locator(`.guide.v[data-index="${index}"]`).boundingBox();
  return { x: box.x + 5.5, y: box.y + box.height / 2 };
}
const middle = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// The Hand with the rulers on, and a guide dragged out of the left ruler to pos.
async function handWithRulers(page) {
  await page.keyboard.press('h');
  await rulersBox(page).check();
  await expect(page.locator('.guide-rulers.hand')).toBeVisible();
}
async function guideAt(page, pos) {
  const ruler = page.locator('.ruler.left');
  const from = await middle(ruler);
  const row = await cellPoint(page, 0, 10);
  await drag(page, from, { x: await edgeX(page, pos), y: row.y });
}

// The rulers lie over the view's top and left, so the view gives the art room beside them: scrolled to its
// top left, the art's first column and row are clear of them, and the triangles marking zero there can be
// grabbed. Zoomed in, the art is bigger than the view, so nothing centers it away from the rulers.
test('the art scrolls clear of the rulers, and its zero triangles at the top left drag', async ({ page }) => {
  await openApp(page);
  await handWithRulers(page);
  await store(page, 'workspace', (w) => w.setAnsiZoom(4));
  const view = scroller(page);
  await expect.poll(() => view.evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);
  await view.evaluate((el) => { el.scrollLeft = 0; el.scrollTop = 0; });
  const art = await page.locator('.ansi-editor .display').boundingBox();
  const top = await page.locator('.ruler.top').boundingBox(), left = await page.locator('.ruler.left').boundingBox();
  expect(art.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(art.y).toBeGreaterThanOrEqual(top.y + top.height);

  const middle3 = (await cellPoint(page, 0, 3)).y, edge3 = middle3 - (middle3 - art.y) / 7;   // row 3's middle, its top edge
  await drag(page, { x: await edgeX(page, 0), y: top.y + 4 }, { x: await edgeX(page, 5), y: middle3 });
  await drag(page, { x: left.x + 4, y: art.y + 1 }, { x: await edgeX(page, 2), y: edge3 });
  expect(await ws(page, (w) => w.rulerZero)).toEqual({ x: 5, y: 3 });

  // PIXEL pads the art by less than a ruler once the art is three times the view.
  await store(page, 'project', (p) => p.updateCols(300));
  await tab(page, 'PIXEL').click();
  await store(page, 'workspace', (w) => w.setEditZoom(16));
  const pixelView = page.locator('.pixel-display');
  await expect.poll(async () => (await pixelView.boundingBox())?.width ?? NaN).toBe(300 * 16);
  await page.locator('article[tabindex="0"]:has(.pixel-display)').evaluate((el) => { el.scrollLeft = 0; el.scrollTop = 0; });
  const pixels = await pixelView.boundingBox();
  expect(pixels.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(pixels.y).toBeGreaterThanOrEqual(top.y + top.height);
});

// The large Eraser first, which places no guide and leaves nothing to undo; the guide that follows the view's scroll and
// zoom is cleared again with the zoom and scroll put back, so Clear guides starts from none, and leaves none for the
// reload and the saved file, last since they reload the page and open the file saved.
test('guides and the rulers\' zero: a large Eraser on the rulers, a guide kept on its character, Clear guides, a reload and the saved file', async ({ page }) => {
  await openApp(page);
  // #315: a large Eraser over a ruler is the ruler's pointer, an arrow and no outline; a drag from it places no guide and
  // erases nothing, the art under the ruler's edge included, and its triangle moves zero with a closed hand.
  await test.step('with a large Eraser, the rulers keep their pointer, place nothing, erase nothing, and move zero', async () => {
    await handWithRulers(page);
    await pickLayer(page, 'Base');
    await page.keyboard.press('e');
    await store(page, 'workspace', (w) => { w.editEraserCells = 20; });
    const top = await page.locator('.ruler.top').boundingBox(), from = { x: await edgeX(page, 30), y: top.y + top.height / 2 };
    await page.mouse.move(from.x, from.y + 60, { steps: 4 });
    await expect(page.locator('.ansi-editor .tool-preview')).toBeVisible();
    await page.mouse.move(from.x, from.y, { steps: 4 });
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).matches('canvas.ruler.top'), from)).toBe(true);
    await expect(page.locator('.ansi-editor .tool-preview')).toBeHidden();
    const to = await cellPoint(page, 30, 5);
    await drag(page, from, to);
    expect(await guides(page)).toEqual([]);
    expect(await store(page, 'project', (p) => p.canUndo)).toBe(false);

    await page.mouse.move(await edgeX(page, 0), from.y, { steps: 4 });   // zero's triangle
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await expect(page.locator('.ansi-editor .tool-preview')).toBeHidden();
    await page.mouse.up();
    expect(await ws(page, (w) => w.rulerZero.x)).toBe(30.5);   // column 31's middle
    expect(await store(page, 'project', (p) => p.canUndo)).toBe(false);
  });

  await test.step('a guide stays on its character when the view scrolls and zooms', async () => {
    await handWithRulers(page);
    await guideAt(page, 10);
    const onEdge = async () => Math.abs((await guideLine(page)).x - 0.5 - await edgeX(page, 10));   // the line's left
    const view = scroller(page);
    const before = await view.evaluate((el) => el.scrollTop);
    await view.evaluate((el) => { el.scrollTop += 37; });   // the ANSI view starts at the art's top
    expect(await view.evaluate((el) => el.scrollTop)).not.toBe(before);
    await expect.poll(onEdge).toBeLessThanOrEqual(1);

    const at = await cellPoint(page, 20, 10);
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    expect(await ws(page, (w) => w.ansiZoom)).toBeGreaterThan(1);
    await view.evaluate((el) => { el.scrollLeft += 37; });
    expect(await view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect.poll(onEdge).toBeLessThanOrEqual(1);
  });

  await store(page, 'workspace', (w) => { w.setAnsiZoom(1); w.guides = []; });
  await scroller(page).evaluate((el) => { el.scrollLeft = 0; el.scrollTop = 0; });
  await test.step('Clear guides empties them', async () => {
    await handWithRulers(page);
    await guideAt(page, 10);
    await expect(page.locator('.guide')).toHaveCount(1);
    await expect(clearGuides(page)).toBeEnabled();
    await clearGuides(page).click();
    await expect(page.locator('.guide')).toHaveCount(0);
    expect(await guides(page)).toEqual([]);
    await expect(clearGuides(page)).toBeDisabled();
  });

  await test.step('guides come back after a reload, and with the saved file', async () => {
    await handWithRulers(page);
    await guideAt(page, 10);
    // Zero moved with the corner, to the middle of the character at column 5, row 3.
    await drag(page, await middle(page.locator('.ruler-corner')), await cellPoint(page, 5, 3));
    const kept = { guides: [{ axis: 'v', pos: 10 }], zero: { x: 5.5, y: 3.5 } };
    const shown = (page) => ws(page, (w) => ({ guides: w.guides, zero: w.rulerZero }));
    expect(await shown(page)).toEqual(kept);

    await autosaved(page);
    await page.reload();
    await settled(page);
    expect(await shown(page)).toEqual(kept);
    await expect(page.locator('.guide.v')).toHaveCount(1);

    const path = await (await saveAs(page, 'Save project (.pho)')).path();
    page.on('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'New project' }).click();
    await expect(zeroState(page)).toBeAttached();
    expect(await shown(page)).toEqual({ guides: [], zero: { x: 0, y: 0 } });
    await imageInput(page).setInputFiles({ name: 'gradient.pho', mimeType: 'image/png', buffer: await readFile(path) });
    await settled(page);
    expect(await shown(page)).toEqual(kept);
  });
});

// On a phone the workspace slides aside for the settings drawer (a transform), and the rulers, fixed over the view,
// slide with it. Measured mid-slide (iOS's keyboard coming up for the command list's field resizes the window
// then), they still lie over the view once it's back.
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the rulers stay over the view when it was measured mid-slide', async ({ page }) => {
    await openApp(page);
    await ws(page, (w) => { w.rulers = true; });
    await expect(page.locator('.guide-rulers')).toBeVisible();
    await page.getByRole('button', { name: 'Toggle settings' }).tap();
    await page.getByRole('button', { name: 'Commands' }).tap();
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));   // mid-slide
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    const gap = () => page.evaluate(() => document.querySelector('.guide-rulers').getBoundingClientRect().left - document.querySelector('.canvas-viewport').getBoundingClientRect().left);
    await expect.poll(gap).toBe(0);
  });
});
