// The colors, the tool on each tab and the tools' options come back with the page (store/kept.js), each tab its own.
import { test, expect, openApp, editAt, settled, store, chars, tab, cellPoint, autosaved } from './support.js';

const tools = (page) => store(page, 'workspace', (w) => ({ input: w.inputActiveTool, output: w.outputActiveTool }));

async function reload(page) {
  await autosaved(page);
  await page.reload();
  await expect(page.locator('.ansi-editor .display')).toBeVisible();
  await settled(page);
}

async function go(page, name) {
  await tab(page, name).click();
  await settled(page);
}

// The tools are set and kept first, since Edit Mode's step leaves the Text tool kept on ANSI where the first step
// expects the Pencil; that step ends on PIXEL, so the second goes back to ANSI.
test('a reload on ANSI keeps the choices: each tab\'s tool, the colors, an option, and Edit Mode typing where it\'s clicked', async ({ page }) => {
  await openApp(page);

  await test.step('a reload on ANSI brings back each tab\'s own tool, the colors and an option', async () => {
    await go(page, 'PIXEL');
    await page.keyboard.press('m'); // PIXEL: Select, which ANSI takes on the way
    await go(page, 'ANSI');
    await page.keyboard.press('p'); // ANSI: the Pencil
    await store(page, 'workspace', (w) => { w.setColor('fg', '#3366cc'); w.wandTolerance = 42; });
    expect(await tools(page)).toEqual({ input: 'select', output: 'pencil' });

    await reload(page);
    expect(await tools(page)).toEqual({ input: 'select', output: 'pencil' }); // landing on ANSI isn't leaving PIXEL
    expect(await store(page, 'workspace', (w) => [w.editFgColor, w.wandTolerance])).toEqual(['#3366cc', 42]);
    await go(page, 'PIXEL');
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('select');
  });

  await test.step('Edit Mode kept on ANSI types where it\'s clicked after a reload', async () => {
    await go(page, 'ANSI');
    await editAt(page, 2, 2);
    await page.keyboard.insertText('a');
    await page.keyboard.press('Escape');

    await reload(page);
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('text');
    const at = await cellPoint(page, 5, 4);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    await page.keyboard.insertText('z');
    await expect.poll(() => chars(page, 4, 5, 5)).toBe('z');
  });
});
