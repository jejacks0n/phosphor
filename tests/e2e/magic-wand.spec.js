// The Magic Wand through the real UI: W and a click; the selection stays for the Paint Bucket, which fills only what's
// selected, and with another tool and the other view; Escape drops it.
import { test, expect, openApp, store, cellPoint, screenPixel, settled } from './support.js';

const MAGENTA = [255, 0, 255];
const wandCount = (page) => store(page, 'workspace', (w) => w.selection?.mask && [...w.selection.mask.mask].filter(Boolean).length);

// The Bucket's fill first; the wand's Contiguous and Match go back to how they start before the undo step, which ends
// with nothing selected; Delete on every shown layer last, since it blacks the picture out.
test('the Magic Wand: a selection by character for the Bucket, undo and the selection kept, and Delete on every shown layer', async ({ page }) => {
  await openApp(page);
  await test.step('W selects every cell with the character clicked; the Bucket then fills only those; Escape deselects', async () => {
    await page.keyboard.press('w');
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('wand');
    await page.getByRole('checkbox', { name: 'Contiguous' }).uncheck();
    await page.getByRole('button', { name: 'FG', exact: true }).click(); // Match: the character only
    const at = await cellPoint(page, 4, 4);
    await page.mouse.click(at.x, at.y);
    expect(await wandCount(page)).toBeGreaterThan(1);

    await page.keyboard.press('g');
    expect(await wandCount(page)).toBeGreaterThan(1);
    await store(page, 'workspace', (w) => { w.editFgColor = '#ff00ff'; w.editFillTolerance = 100; });
    await page.getByRole('checkbox', { name: 'Contiguous' }).uncheck();
    // A cell in the same row the wand didn't select, to check after the fill.
    const col = await store(page, 'workspace', (w) => [...Array(20).keys()].find((c) => !w.selection.mask.mask[4 * w.selection.mask.width + c]));
    const out = await cellPoint(page, col, 4);
    await page.mouse.click(at.x, at.y);

    await page.keyboard.press('Escape'); // the selection's tint off the screen
    expect(await store(page, 'workspace', (w) => w.selection)).toBe(null);
    await expect.poll(() => screenPixel(page, at.x, at.y)).toEqual(MAGENTA);
    expect(await screenPixel(page, out.x, out.y)).not.toEqual(MAGENTA);
  });

  await store(page, 'workspace', (w) => { w.wandContiguous = true; w.wandMatch = { fg: true, bg: false, char: true }; });
  await test.step('undo takes back a wand click to the selection before it, and an Escape too; it stays with another tool and when you switch views; the Select tool offers Deselect too', async () => {
    await page.keyboard.press('w');
    const at = await cellPoint(page, 4, 4), b = await cellPoint(page, 20, 10);
    const mask = () => store(page, 'workspace', (w) => [...w.selection.mask.mask].join(''));
    await page.mouse.click(at.x, at.y);
    const first = await mask();
    await page.mouse.click(b.x, b.y);
    expect(await mask()).not.toBe(first);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await mask()).toBe(first);
    await page.keyboard.press('Escape');
    expect(await store(page, 'workspace', (w) => w.selection)).toBe(null);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await mask()).toBe(first);

    const count = await wandCount(page);
    expect(count).toBeGreaterThan(0);
    await page.keyboard.press('b');
    expect(await wandCount(page)).toBe(count);
    await page.keyboard.press('w');

    await page.getByRole('tab', { name: 'PIXEL' }).click();
    expect(await wandCount(page)).toBe(count);
    await page.getByRole('tab', { name: 'ANSI' }).click();
    expect(await wandCount(page)).toBe(count);
    await page.keyboard.press('m'); // Select's own row for it, whose end folds into ⋯ at this width, as for a rectangle
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('button', { name: 'Deselect' }).click();
    expect(await store(page, 'workspace', (w) => w.selection)).toBe(null);
  });

  await test.step('with All layers on, the wand\'s Delete takes away every shown layer: with the base hidden it is left alone, shown the picture goes black', async () => {
    await store(page, 'workspace', (w) => { w.selectAllLayers = true; });
    await page.keyboard.press('w');
    const base = (col, row) => store(page, 'project', `(p) => [p.baseColorAt(${col}, ${2 * row}), p.baseColorAt(${col}, ${2 * row + 1})]`);
    const at = await cellPoint(page, 4, 4);
    await page.mouse.click(at.x, at.y);
    await store(page, 'project', (p) => p.setLayerHidden('base', true));
    const remove = async () => { // the row's end folds into ⋯ at this width, Delete with it
      await page.getByRole('button', { name: 'More options' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
    };
    await remove(); // the edit layer is picked
    await store(page, 'project', (p) => p.setLayerHidden('base', false));
    await settled(page); // the picture reads black while it redraws after an edit
    expect(await base(4, 4)).not.toEqual(['#000000', '#000000']); // the hidden base was left alone
    await remove();
    await expect.poll(() => base(4, 4)).toEqual(['#000000', '#000000']);
  });
});
