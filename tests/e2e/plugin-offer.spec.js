// A file Phosphor can't read, when a plugin can, through the whole page: a Ctrl-A menu.msg chosen with the open box's
// real file input on a fresh page with no plugin, the question to install the official Synchronet plugin from the
// Marketplace (answered here), Install and open, the open-as choice, the drawing.
import { test, expect, imageInput, chars, store, settled, routeMarket, MARKET_LIST, SYNCHRONET_FILES } from './support.js';

const menu = Buffer.from('\x01hMENU\x01n word', 'latin1'); // bright "MENU", then normal " word"

test('a .msg on a fresh page asks to install Synchronet, then opens as a Ctrl-A drawing', async ({ page }) => {
  await routeMarket(page, MARKET_LIST, SYNCHRONET_FILES);
  await page.goto('/');
  await imageInput(page).setInputFiles({ name: 'menu.msg', mimeType: 'application/octet-stream', buffer: menu });
  const question = page.getByRole('dialog');
  await expect(question).toContainText('Synchronet');
  await expect(question).toContainText('menu.msg');
  await expect(question).toContainText('Official');
  await question.getByRole('button', { name: /^Install and open/ }).click();
  await question.getByRole('button', { name: /Edit artwork/ }).click(); // the open-as choice, now that a plugin reads it
  await settled(page);
  expect(await chars(page, 0, 0, 3)).toBe('MENU');
  expect(await store(page, 'plugins', (s) => s.pluginState('phosphor.synchronet'))).toBe('on');
});
