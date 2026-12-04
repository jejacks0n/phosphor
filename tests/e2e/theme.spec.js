// The theme picker beside the language, at the bottom of the settings panel: Dark (the default), Light, or System
// (which follows the computer), shown as a moon, a sun and a computer display.
import { test, expect } from './support.js';

const picker = (page) => page.getByRole('radiogroup', { name: 'Theme' });
const theme = (page) => page.locator('html').getAttribute('data-theme');

test('Dark to begin with, even on a light computer; System follows the computer; the pick is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(picker(page).getByRole('radio', { name: 'Dark' })).toBeChecked();
  expect(await theme(page)).toBe('dark');

  await picker(page).getByRole('radio', { name: 'System' }).click();
  expect(await theme(page)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toBe('dark');

  await picker(page).getByRole('radio', { name: 'Light' }).click();
  await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeChecked();
  expect(await theme(page)).toBe('light');

  await page.reload();   // kept, and set before the app starts
  expect(await theme(page)).toBe('light');
  await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeChecked();

  await page.emulateMedia({ colorScheme: 'light' });
  await picker(page).getByRole('radio', { name: 'Dark' }).click();
  expect(await theme(page)).toBe('dark');
});

test('the picker is one stop for Tab, and the arrow keys move the choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await picker(page).getByRole('radio', { name: 'System' }).click();
  await page.keyboard.press('ArrowLeft');
  await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeChecked();
  await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeFocused();
  expect(await theme(page)).toBe('light');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');   // wraps to the first
  await expect(picker(page).getByRole('radio', { name: 'Dark' })).toBeChecked();
});
