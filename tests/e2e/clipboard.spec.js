import { readFileSync } from 'node:fs';
import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag, chars, editAt, fixture } from './support.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

// Rows 4 and on: the top rows are in the view's edge zone, where a Select drag scrolls it by how long the drag takes.
async function select(page, c0, r0, c1, r1) {
  await drag(page, await cellPoint(page, c0, r0), await cellPoint(page, c1, r1));
  await expect.poll(() => store(page, 'workspace', (w) => w.selection)).toEqual({ c0, r0, c1, r1 });
}

// Whole rows' colors, cols c0..c1: what a block pasted from elsewhere must show.
const colors = (page, row, c0, c1) => store(page, 'project', `(p) => p.cells.slice(${row} * p.cols + ${c0}, ${row} * p.cols + ${c1} + 1).map((c) => c.fg.hex + c.bg.hex)`);

// This tab's copy and paste first, from an empty clipboard; Escape sets down each step's pasted block before the next.
// Moebius's block lands at rows 5 and 6; the copy into another tab comes last, typing over row 4 and copying rows 4 and 5
// as they are by then, with All layers on.
test('copy and paste: a block and text in this tab, a block from Moebius, and a block into another tab', async ({ page }) => {
  await openApp(page);
  // The Paste button pastes only what was copied in this tab; in Edit Mode a paste lands at the cursor.
  await test.step('copy and paste a block, in Edit Mode at the cursor, then paste text copied elsewhere; with nothing copied in this tab, the Paste button says to use the shortcut', async () => {
    await editAt(page, 2, 4);
    await page.keyboard.type('Copy me');
    await page.getByRole('button', { name: 'Select', exact: true }).click();

    await select(page, 2, 4, 8, 5);
    const paste = page.getByRole('button', { name: /^Clipboard is empty in this tab\. To paste from another tab or app, press (⌘V|Ctrl\+V)$/ });
    await expect(paste).toBeDisabled();
    await page.keyboard.press('ControlOrMeta+c');
    await expect(page.getByRole('button', { name: 'Paste copied cells at the selection' })).toBeEnabled();
    // The characters as they show: the text, and the picture's under it (the picked layer is blank there).
    const under = await store(page, 'project', (p) => p.cells.slice(5 * p.cols + 2, 5 * p.cols + 9).map((cell) => cell.char).join(''));
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`Copy me\n${under}`);

    await select(page, 20, 10, 21, 11);
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => chars(page, 10, 20, 26)).toBe('Copy me');
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 20, r0: 10, c1: 26, r1: 11 });

    await editAt(page, 30, 14); // not at the kept selection
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => chars(page, 14, 30, 36)).toBe('Copy me');

    await page.evaluate(() => navigator.clipboard.writeText('from elsewhere'));
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await select(page, 10, 20, 11, 21);
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => chars(page, 20, 10, 23)).toBe('from elsewhere');
  });

  await page.keyboard.press('Escape');
  // The 16-color Moebius block, and both kinds' colors in detail: tests/browser/clipboard.test.js.
  await test.step('a block copied in Moebius pastes with its colors (moebius-24-bit)', async () => {
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await select(page, 5, 5, 6, 6);
    const html = readFileSync(fixture('clipboard/moebius-24-bit.html'), 'utf8');
    await page.evaluate((html) => navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob(['123456\r\n123456'], { type: 'text/plain' }),
    })]), html);
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => chars(page, 5, 5, 10)).toBe('123456');
    expect(await chars(page, 6, 5, 10)).toBe('123456');
    const row = await colors(page, 5, 5, 10);
    expect(row.slice(0, 2)).toEqual(['#ff5555#000000', '#ff5555#aa0000']);
    expect(row[4]).toBe('#87ff5f#000000');
  });

  await page.keyboard.press('Escape');
  await test.step('a block copied in one tab pastes into another with its colors', async () => {
    await editAt(page, 2, 4);
    await page.evaluate(() => { document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('workspace').editFgColor = '#ff3300'; });
    await page.keyboard.type('Red ink');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await select(page, 2, 4, 8, 5);
    await store(page, 'workspace', (w) => { w.selectAllLayers = true; }); // All layers: the picture under the typed row comes too
    await page.keyboard.press('ControlOrMeta+c');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Red ink');
    const copied = [await colors(page, 4, 2, 8), await colors(page, 5, 2, 8)];
    expect(copied[0][0]).toMatch(/^#ff3300/);

    const other = await page.context().newPage();
    await openApp(other);
    await other.getByRole('button', { name: 'Select', exact: true }).click();
    await select(other, 20, 10, 21, 11);
    await other.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => chars(other, 10, 20, 26)).toBe('Red ink');
    expect([await colors(other, 10, 20, 26), await colors(other, 11, 20, 26)]).toEqual(copied);
    expect(await store(other, 'workspace', (w) => w.selection)).toEqual({ c0: 20, r0: 10, c1: 26, r1: 11 });
  });
});
