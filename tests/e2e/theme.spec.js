// The theme and the language, in Settings > General: Dark (the default), Light, or System (which follows the computer),
// each a button with its moon, sun or computer display; and the language above them.
import { test, expect, theme } from './support.js';

const general = async (page) => {
  await page.getByRole('button', { name: /^(Settings|Réglages)…$/ }).click();
  return page.locator('dialog[open]');
};
const picker = (dialog) => dialog.getByRole('group', { name: 'Theme' });
const lit = (dialog, name) => expect(picker(dialog).getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');

// The Dark default is read first, before any pick; the language goes last, since French renames the controls the
// theme's steps find.
test('Settings > General: the theme picked and kept, and the language switched and kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');

  await test.step('Dark to begin with, even on a light computer; System follows the computer; the pick is kept', async () => {
    let dialog = await general(page);
    await lit(dialog, 'Dark');
    expect(await theme(page)).toBe('dark');

    await picker(dialog).getByRole('button', { name: 'System' }).click();
    expect(await theme(page)).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => theme(page)).toBe('dark');

    await picker(dialog).getByRole('button', { name: 'Light' }).click();
    await lit(dialog, 'Light');
    expect(await theme(page)).toBe('light');

    await page.reload();   // kept, and set before the app starts; Settings is in the address, so it's open again
    expect(await theme(page)).toBe('light');
    dialog = page.locator('dialog[open]');
    await lit(dialog, 'Light');

    await page.emulateMedia({ colorScheme: 'light' });
    await picker(dialog).getByRole('button', { name: 'Dark' }).click();
    expect(await theme(page)).toBe('dark');
  });

  await test.step('switching language to French updates the document locale and persists across reload', async () => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const dialog = page.locator('dialog[open]');
    const langSelect = dialog.getByRole('combobox', { name: 'Language' });
    await expect(langSelect).toHaveValue('en');

    await langSelect.selectOption('fr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

    await page.reload();   // kept from localStorage, with Settings open again
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    const french = page.locator('dialog[open]').getByRole('combobox', { name: 'Langue' });
    await expect(french).toHaveValue('fr');

    await french.selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
