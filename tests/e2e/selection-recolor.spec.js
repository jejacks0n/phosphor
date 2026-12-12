// Recoloring a selection through the toolbar: Set FG and Set BG in the ANSI view (no Set BG in the
// ASCII styles), Fill in the pixel view, for the Magic Wand's selection and the Select tool's. Layer 1 is picked and
// these read the picture under it, so All layers is on.
import { test, expect, openApp, store, cellPoint, pixelPoint, drag, tab, settled } from './support.js';

// Wide enough that the Magic Wand's options row (Grid, Match, Tolerance, Contiguous) leaves Set FG and Set BG out of ⋯.
test.use({ viewport: { width: 1600, height: 900 } });

const base = (page, x, y) => store(page, 'project', `(p) => p.baseColorAt(${x}, ${y})`);

// On the ANSI view, with nothing selected: Select's buttons off and then on; the wand's next, since its Set BG starts off
// while BG is None (set back after Select's step), and it ends in an ASCII style, set back for the PIXEL view's Fill, last
// and on a pixel of its own.
test('recoloring a selection: Set FG and Set BG in the ANSI view, Fill in the PIXEL view', async ({ page }) => {
  await openApp(page);
  await test.step('with Select and nothing selected, Set FG and Set BG are there and off; a click selects its cell and they recolor it', async () => {
    await store(page, 'workspace', (w) => { w.editFgColor = '#ff00ff'; w.editBgColor = '#008080'; w.editBgNone = false; w.selectAllLayers = true; });
    await page.keyboard.press('m');
    const setFg = page.getByRole('button', { name: 'Set FG', exact: true }), setBg = page.getByRole('button', { name: 'Set BG', exact: true });
    await expect(setFg).toBeDisabled();
    await expect(setBg).toBeDisabled();

    const at = await cellPoint(page, 6, 3);
    await page.mouse.click(at.x, at.y);
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 6, r0: 3, c1: 6, r1: 3 });
    await setBg.click();
    await setFg.click();
    expect([await base(page, 6, 6), await base(page, 6, 7)]).toEqual(['#008080', '#ff00ff']);
    expect(await base(page, 7, 7)).not.toBe('#ff00ff'); // the cell beside it is left alone
  });

  await page.keyboard.press('Escape');
  await store(page, 'workspace', (w) => { w.editBgNone = true; });
  await test.step('the wand\'s Set BG and Set FG recolor the cells it selected; Select\'s do the rectangle', async () => {
    await store(page, 'workspace', (w) => { w.editFgColor = '#ff00ff'; w.editBgColor = '#008080'; w.selectAllLayers = true; });
    await page.keyboard.press('w');
    await expect(page.getByRole('button', { name: 'Set BG', exact: true })).toHaveCount(0); // nothing selected yet
    const at = await cellPoint(page, 4, 4);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByRole('button', { name: 'Set BG', exact: true })).toBeDisabled(); // BG is None to begin with
    await store(page, 'workspace', (w) => { w.editBgNone = false; });
    await page.getByRole('button', { name: 'Set BG', exact: true }).click();
    await page.getByRole('button', { name: 'Set FG', exact: true }).click();
    expect([await base(page, 4, 8), await base(page, 4, 9)]).toEqual(['#008080', '#ff00ff']);

    // The wand's selection set down first: its cells depend on the random characters, and when they reach (10, 4) a Select
    // drag from there would move the selection instead of making a new one.
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    // Row 4, below the view's edge zone, where a Select drag scrolls it by how long the drag takes.
    await drag(page, await cellPoint(page, 10, 4), await cellPoint(page, 11, 4));
    await page.getByRole('button', { name: 'Set FG', exact: true }).click();
    expect([await base(page, 10, 9), await base(page, 11, 9)]).toEqual(['#ff00ff', '#ff00ff']);

    await store(page, 'project', (p) => { p.renderStyle = 'colorAscii'; });
    await expect(page.getByRole('button', { name: 'Set BG', exact: true })).toHaveCount(0);
  });

  await page.keyboard.press('Escape');
  await store(page, 'project', (p) => { p.renderStyle = 'ansi'; });
  await test.step('in the PIXEL view, Fill paints the pixels selected your foreground color', async () => {
    await store(page, 'workspace', (w) => { w.editFgColor = '#ff00ff'; w.selectAllLayers = true; });
    await tab(page, 'PIXEL').click();
    await settled(page);
    await page.keyboard.press('w');
    const at = await pixelPoint(page, 6, 20);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByRole('button', { name: 'Set FG', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Fill', exact: true }).click();
    expect(await base(page, 6, 20)).toBe('#ff00ff');
  });
});
