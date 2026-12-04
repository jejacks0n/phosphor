import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag } from './support.js';

const dialog = (page) => page.getByRole('dialog');
const nameField = (page) => dialog(page).getByRole('textbox', { name: 'File name' });

test('Cmd+S opens it with the name ready to type over; a new name renames the download and the document', async ({ page }) => {
  await openApp(page);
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

test('Escape, Cancel and the backdrop close it without saving; an empty name can\'t be saved', async ({ page }) => {
  await openApp(page);
  let downloads = 0;
  page.on('download', () => downloads++);
  const open = () => page.getByRole('button', { name: 'Save project (.pho)' }).click();

  await open();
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
});

test('keys stay inside it: Cmd+Z in the name field undoes nothing on the canvas', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Pencil' }).click();
  await drag(page, await cellPoint(page, 4, 5, 0), await cellPoint(page, 14, 5, 0));
  await page.keyboard.press('ControlOrMeta+s');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('Backspace');
  expect(await store(page, 'project', (p) => p.hasEdits)).toBe(true);
  await expect(dialog(page)).toBeVisible();
});
