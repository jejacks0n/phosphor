// The theme picker beside the language, at the bottom of the settings panel: Dark (the default), Light, or System
// (which follows the computer), shown as a moon, a sun and a computer display; and the language beside it.
import { test, expect } from './support.js';

const picker = (page) => page.getByRole('radiogroup', { name: 'Theme' });
const theme = (page) => page.locator('html').getAttribute('data-theme');

// The Dark default is read first, before any pick; the keys' step then picks from System on a dark computer, so a move
// to Light shows; the language goes last, since French renames the controls the theme's steps find.
test('the settings panel\'s foot: the theme picked by click and by key, kept, and the language switched and kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');

  await test.step('Dark to begin with, even on a light computer; System follows the computer; the pick is kept', async () => {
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

  await test.step('the picker is one stop for Tab, and the arrow keys move the choice', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await picker(page).getByRole('radio', { name: 'System' }).click();
    await page.keyboard.press('ArrowLeft');
    await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeChecked();
    await expect(picker(page).getByRole('radio', { name: 'Light' })).toBeFocused();
    expect(await theme(page)).toBe('light');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');   // wraps to the first
    await expect(picker(page).getByRole('radio', { name: 'Dark' })).toBeChecked();
  });

  await test.step('switching language to French updates the document locale and persists across reload', async () => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const langSelect = page.getByRole('combobox', { name: 'Language' });
    await expect(langSelect).toHaveValue('en');

    await langSelect.selectOption('fr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

    await page.reload();   // kept from localStorage
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('combobox', { name: 'Langue' })).toHaveValue('fr');

    await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
