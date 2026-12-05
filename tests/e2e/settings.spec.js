// Settings (SettingsDialog) on the whole page: a key changed there by a real press works after a reload, and a settings
// file downloaded from General's Import/export brings it to a browser that's never seen it.
import { readFile } from 'node:fs/promises';
import { test, expect, openApp, store, settled } from './support.js';

const KEY = 'Shift+ControlOrMeta+KeyE'; // Export's second key: Shift+Cmd+E on a Mac, Shift+Ctrl+E elsewhere

async function settings(page, tabName) {
  await page.getByRole('button', { name: 'Settings…' }).click();
  await page.getByRole('tab', { name: tabName }).click();
  return page.locator('dialog[open]');
}
async function exportOpens(page) {
  await page.keyboard.press(KEY);
  await expect.poll(() => store(page, 'workspace', (w) => w.exportModal)).toBe(true);
  await store(page, 'workspace', (w) => { w.exportModal = false; });
}

test('a key changed in Settings works after a reload, and an exported settings file brings it to another browser', async ({ page, browser }) => {
  await openApp(page);
  let file;

  await test.step('+ Add on Export, a key pressed, and it opens Export after a reload', async () => {
    const dialog = await settings(page, 'Keyboard');
    await dialog.locator('.key-row', { hasText: 'Export…' }).getByRole('button', { name: '+ Add' }).click();
    await page.keyboard.press(KEY);
    await expect(dialog.locator('.key-row', { hasText: 'Export…' }).locator('.chip')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await settled(page);
    await exportOpens(page);
  });

  await test.step('General\'s Import/export: Export settings… downloads phosphor-settings.json with the key in it', async () => {
    const dialog = await settings(page, 'General');
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Export settings…' }).click()]);
    expect(download.suggestedFilename()).toBe('phosphor-settings.json');
    file = await readFile(await download.path(), 'utf8');
    expect(JSON.parse(file)).toMatchObject({ phosphor: 'settings', format: 1 });
  });

  await test.step('another browser imports it, and the key opens Export there', async () => {
    const context = await browser.newContext();
    const other = await context.newPage();
    try {
      await openApp(other);
      const dialog = await settings(other, 'General');
      await dialog.locator('input[type="file"]').setInputFiles({ name: 'phosphor-settings.json', mimeType: 'application/json', buffer: Buffer.from(file) });
      await expect(dialog.locator('.import-result')).toBeVisible();
      await dialog.getByRole('button', { name: 'Close' }).click();
      await exportOpens(other);
    } finally {
      await context.close();
    }
  });
});
