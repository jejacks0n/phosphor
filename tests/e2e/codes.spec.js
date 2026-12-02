// A Synchronet screen's codes on the ANSI tab, with a real pointer and keyboard: a chip opened, typed in and kept, then
// typing in the art again; a chip dragged to another cell, and one pressed without moving opened.
import { test, expect } from './support.js';
import { imageInput, store, settled, cellPoint, editAt, chars, installSynchronet } from './support.js';

// "hi", a code before the space, then " there".
const screen = Buffer.from('hi\x01, there', 'latin1');

// With the official Synchronet plugin, installed from the Marketplace first: it reads and keeps the codes.
async function openScreen(page) {
  await page.goto('/');
  await installSynchronet(page);
  await imageInput(page).setInputFiles({ name: 'screen.msg', mimeType: 'application/octet-stream', buffer: screen });
  await page.getByRole('dialog').getByRole('button', { name: /Edit artwork/ }).click();
  await settled(page);
  await page.locator('.app-toast').getByRole('button', { name: 'Show codes' }).click();
  await expect(page.locator('.code-chip.kept')).toBeVisible();
}

test('a chip is opened, typed in and kept with the keyboard, and the art has the keys again after', async ({ page }) => {
  await openScreen(page);
  expect(await store(page, 'project', (p) => p.codes['2,0']?.text)).toBe('^A,');
  await page.locator('.code-chip.kept').click();
  const box = page.locator('.code-chip input');
  await expect(box).toBeFocused();
  await page.keyboard.type('^AP');
  await page.keyboard.press('Enter');
  await expect(box).toBeHidden();
  expect(await store(page, 'project', (p) => p.codes['2,0']?.text)).toBe('^AP');

  await editAt(page, 9, 0);
  await page.keyboard.press('z');
  await expect.poll(() => chars(page, 0, 9, 9)).toBe('z');
  await expect(box).toBeHidden();
});

test('a chip is dragged to another cell with a real pointer, and a press that doesn\'t move opens it instead', async ({ page }) => {
  await openScreen(page);
  // Four cell widths right, held a little off the row: the code goes four columns over, on its own row.
  const chip = await page.locator('.code-chip.kept').boundingBox();
  const cellWidth = (await cellPoint(page, 1, 0)).x - (await cellPoint(page, 0, 0)).x;
  const from = { x: chip.x + chip.width / 2, y: chip.y + chip.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 4 * cellWidth, from.y + 3, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => store(page, 'project', (p) => Object.keys(p.codes))).toEqual(['6,0']);
  await expect(page.locator('.code-chip input')).toBeHidden();

  await page.locator('.code-chip[data-place="6,0"]').click();
  await expect(page.locator('.code-chip input')).toBeVisible();
  await expect(page.locator('.code-chip input')).toHaveValue('^A,');
});
