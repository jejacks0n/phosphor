// The language picker in the footer: switching to French updates the document locale,
// persists to localStorage, and restores on reload.
import { test, expect, openApp } from './support.js';

test('switching language to French updates the document locale and persists across reload', async ({ page }) => {
  await openApp(page);

  // Initial state is English
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const langSelect = page.getByRole('combobox', { name: 'Language' });
  await expect(langSelect).toBeVisible();
  await expect(langSelect).toHaveValue('en');

  // Select French
  await langSelect.selectOption('fr');

  // Document language updates
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

  // Reload keeps French from localStorage
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('combobox', { name: 'Langue' })).toHaveValue('fr');

  // Switch back to English
  await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
