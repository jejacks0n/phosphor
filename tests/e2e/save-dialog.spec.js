import { readFile } from 'node:fs/promises';
import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag, editAt, settled, saveAs, imageInput, zeroState } from './support.js';

const dialog = (page) => page.getByRole('dialog');
const nameField = (page) => dialog(page).getByRole('textbox', { name: 'File name' });

// The keys step leaves the dialog open, which the closing step's Escape shuts. The project saved and loaded back is
// still named gradient, so Cmd+S then offers that name to type over, and the rename comes last.
test('the Save dialog: keys stay inside it, it closes without saving, a saved project loads back, and a new name renames the download', async ({ page }) => {
  await openApp(page);

  await test.step('keys stay inside it: Cmd+Z in the name field undoes nothing on the canvas', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    await drag(page, await cellPoint(page, 4, 5, 0), await cellPoint(page, 14, 5, 0));
    await page.keyboard.press('ControlOrMeta+s');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('Backspace');
    expect(await store(page, 'project', (p) => p.hasEdits)).toBe(true);
    await expect(dialog(page)).toBeVisible();
  });

  await test.step('Escape, Cancel and the backdrop close it without saving; an empty name can\'t be saved', async () => {
    let downloads = 0;
    const count = () => downloads++;
    page.on('download', count);
    const open = () => page.getByRole('button', { name: 'Save project (.pho)' }).click();

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await open();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog(page)).toBeHidden();
    await open();
    await page.mouse.click(5, 5);
    await expect(dialog(page)).toBeHidden();

    await open();
    await nameField(page).fill('   ');
    await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeDisabled();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    expect(downloads).toBe(0);
    expect(await store(page, 'project', (p) => p.filename)).toBe('gradient');
    page.off('download', count);
    await page.keyboard.press('Escape');
  });

  await test.step('save a project and load it back through the file input', async () => {
    await editAt(page, 3, 3);
    await page.keyboard.insertText('saved 漢');
    await settled(page);
    const before = await store(page, 'project', (p) => JSON.stringify(p.cells.map((c) => c.char + c.fg.hex + c.bg.hex)));

    const download = await saveAs(page, 'Save project (.pho)');
    expect(download.suggestedFilename()).toMatch(/^gradient-\d{8}-\d{6}\.pho$/);
    const path = await download.path();
    expect((await readFile(path)).subarray(1, 4).toString()).toBe('PNG'); // a .pho is a PNG

    page.on('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'New project' }).click();
    await expect(zeroState(page)).toBeAttached();
    expect(await store(page, 'project', (p) => p.image)).toBe(null);
    await imageInput(page).setInputFiles({ name: 'gradient.pho', mimeType: 'image/png', buffer: await readFile(path) });
    await settled(page);
    expect(await store(page, 'project', (p) => JSON.stringify(p.cells.map((c) => c.char + c.fg.hex + c.bg.hex)))).toBe(before);
  });

  await test.step('Cmd+S opens it with the name ready to type over; a new name renames the download and the document', async () => {
    await page.keyboard.press('ControlOrMeta+s');
    await expect(dialog(page)).toHaveAccessibleName('Save project');
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveValue(/^gradient-\d{8}-\d{6}$/);
    expect(await nameField(page).evaluate((el) => [el.selectionStart, el.selectionEnd])).toEqual([0, 24]);

    await page.keyboard.type('my art.pho'); // a typed extension isn't doubled
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    expect(download.suggestedFilename()).toBe('my art.pho');
    await expect(dialog(page)).toBeHidden();
    expect(await store(page, 'project', (p) => p.filename)).toBe('my art');

    await page.getByRole('button', { name: 'Export…' }).click();
    await dialog(page).getByRole('button', { name: /^UTF-8 ANS/ }).click();
    await expect(nameField(page)).toHaveValue(/^my art-\d{8}-\d{6}$/);
  });
});
