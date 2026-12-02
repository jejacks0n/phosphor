// A file Phosphor can't read, when a plugin can, through the whole page: a Ctrl-A menu.msg chosen with the open box's
// real file input on a fresh page with no plugin, the question to install the official Synchronet plugin from the
// Marketplace (answered here), Install and open, the open-as choice, the drawing.
import { readFile } from 'node:fs/promises';
import { test, expect, imageInput, chars, store, settled } from './support.js';

const FIXTURES = new URL('../fixtures/', import.meta.url);
const LIST = JSON.parse(await readFile(new URL('plugin-list.json', FIXTURES), 'utf8'));
const RAW = 'https://raw.githubusercontent.com/';
const SHA = '0123456789abcdef0123456789abcdef01234567';
const FILES = {
  [`jejacks0n/phosphor/${SHA}/plugins/synchronet/phosphor-plugin.json`]: await readFile(new URL('../../plugins/synchronet/phosphor-plugin.json', import.meta.url), 'utf8'),
  [`jejacks0n/phosphor/${SHA}/plugins/synchronet/synchronet.js`]: await readFile(new URL('../../plugins/synchronet/synchronet.js', import.meta.url), 'utf8'),
};
const menu = Buffer.from('\x01hMENU\x01n word', 'latin1'); // bright "MENU", then normal " word"

test('a .msg on a fresh page asks to install Synchronet, then opens as a Ctrl-A drawing', async ({ page }) => {
  await page.route('**/plugins.json', (route) => route.fulfill({ json: LIST }));
  await page.route(`${RAW}**`, (route) => {
    const body = FILES[route.request().url().slice(RAW.length)];
    return body === undefined ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ body, contentType: 'text/plain' });
  });
  await page.goto('/');
  await imageInput(page).setInputFiles({ name: 'menu.msg', mimeType: 'application/octet-stream', buffer: menu });
  const question = page.getByRole('dialog');
  await expect(question).toContainText('Install Synchronet to open menu.msg?');
  await expect(question).toContainText('Official');
  await question.getByRole('button', { name: /^Install and open/ }).click();
  await expect(question).toContainText('Open menu.msg?'); // the open-as choice, now that a plugin reads it
  await question.getByRole('button', { name: /Edit artwork/ }).click();
  await settled(page);
  expect(await chars(page, 0, 0, 3)).toBe('MENU');
  expect(await store(page, 'plugins', (s) => s.pluginState('phosphor.synchronet'))).toBe('on');
});
