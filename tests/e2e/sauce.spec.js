// The SAUCE tab with real keys and a real paste: a field that's full says so under it, so nothing is dropped silently.
import { test, expect, openApp, store } from './support.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('a pasted title keeps the 35 characters the record holds, an emoji as one, and notes when it is full', async ({ page }) => {
  await openApp(page);
  await page.getByRole('tab', { name: /sauce/i }).click();
  const title = page.getByLabel('Title', { exact: true });
  await title.click();
  await page.evaluate(() => navigator.clipboard.writeText('Café € 🎨 Restaurée par Walt, été 1996 xyz'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(title).toHaveValue('Café € 🎨 Restaurée par Walt, été 19');
  await expect(page.locator('#sauce-title-note')).not.toBeEmpty();
  await page.keyboard.press('Backspace'); // the next change clears it
  await expect(page.locator('#sauce-title-note')).toHaveText('');
  await page.keyboard.type('XY');
  await expect(title).toHaveValue('Café € 🎨 Restaurée par Walt, été 1X');
  await expect(page.locator('#sauce-title-note')).not.toBeEmpty();
  await expect(title).toBeFocused();
  expect(await store(page, 'project', (p) => p.sauceTitle)).toBe('Café € 🎨 Restaurée par Walt, été 1X');
});
