// The address, and the browser's Back, Forward and reload.
import { test, expect, openApp, tab, store, imageInput, fixture, startScreen, autosaved } from './support.js';
import { fakeServer, shown, openLobby, addressIs } from './social-support.js';

const selected = (page, label) => expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');

// history.length as each page load found it, to compare with what it is now.
const noteHistoryAtLoad = (page) => page.addInitScript(() => { window.historyAtLoad = history.length; });
const stepsSinceLoad = (page) => page.evaluate(() => history.length - window.historyAtLoad);

test('Back and Forward walk the tabs, inside Phosphor; the lobby opening is no step', async ({ page }) => {
  await fakeServer(page);
  await openApp(page);
  await addressIs(page, '/ansi');
  await tab(page, 'SAUCE').click();
  await addressIs(page, '/sauce');
  await tab(page, 'PIXEL').click();
  await addressIs(page, '/pixel');
  await openLobby(page);
  await expect(shown(page, 'lobby')).toBeVisible();
  await addressIs(page, '/pixel');

  await page.goBack();
  await selected(page, 'SAUCE');
  await addressIs(page, '/sauce');
  await page.goBack();
  await selected(page, 'ANSI');
  await addressIs(page, '/ansi');
  await page.goForward();
  await selected(page, 'SAUCE');
  await addressIs(page, '/sauce');
  expect(await store(page, 'project', (p) => !!p.image)).toBe(true);   // the same page all along
});

// ANSI and SAUCE land by the same rule as PIXEL.
test('reloading on PIXEL stays on it, with the autosaved document back', async ({ page }) => {
  await openApp(page);
  await tab(page, 'PIXEL').click();
  await addressIs(page, '/pixel');
  await autosaved(page);

  await page.reload();
  await expect.poll(() => store(page, 'project', (p) => !!p.image)).toBe(true);
  await selected(page, 'PIXEL');
  await addressIs(page, '/pixel');
});

test('reloading /ansi with nothing saved lands on the start screen at / with no extra step', async ({ page }) => {
  await noteHistoryAtLoad(page);
  await page.goto('/ansi');
  await startScreen(page);
  await addressIs(page, '/');
  expect(await stepsSinceLoad(page)).toBe(0);
});

test('/ with nothing open is the start screen, and no step of its own', async ({ page }) => {
  await noteHistoryAtLoad(page);
  await page.goto('/');
  await startScreen(page);
  await addressIs(page, '/');
  expect(await stepsSinceLoad(page)).toBe(0);
});

test('opening a file from the start screen is a step: Back is the start screen again, with the drawing to resume', async ({ page }) => {
  await noteHistoryAtLoad(page);
  await page.goto('/');
  await addressIs(page, '/');
  await imageInput(page).setInputFiles(fixture('images/gradient.png'));
  await selected(page, 'ANSI');
  await addressIs(page, '/ansi');
  expect(await stepsSinceLoad(page)).toBe(1);
  await autosaved(page);

  await tab(page, 'PIXEL').click();
  await addressIs(page, '/pixel');
  await page.goBack();
  await selected(page, 'ANSI');
  await page.goBack();
  await startScreen(page);
  await addressIs(page, '/');
  await page.getByRole('button', { name: 'Resume gradient.png' }).click();   // and resuming it is a step too
  await selected(page, 'ANSI');
  await page.goBack();
  await startScreen(page);
});
