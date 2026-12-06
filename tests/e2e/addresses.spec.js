// The address, and the browser's Back, Forward and reload; with them, the editor's tabs and the keys that move them.
import { test, expect, openApp, tab, store, imageInput, fixture, startScreen, autosaved, cellPoint, drag, projectMenu } from './support.js';
import { fakeServer, shown, openLobby, addressIs, selected } from './social-support.js';

const editorTabs = (page) => page.locator('.tab-list');

// history.length as each page load found it, to compare with what it is now.
const noteHistoryAtLoad = (page) => page.addInitScript(() => { window.historyAtLoad = history.length; });
const stepsSinceLoad = (page) => page.evaluate(() => history.length - window.historyAtLoad);

// With nothing open, each its own load: / and /ansi are the start screen with no step of their own; then a file opened
// is a step, and Back from it the start screen again, where the tabs are off until a blank canvas opens on ANSI, and
// Close project goes back.
test('with nothing open: the start screen\'s address, a file opened as a step, and the tabs off until something opens', async ({ page }) => {
  await noteHistoryAtLoad(page);

  await test.step('/ with nothing open is the start screen, and no step of its own', async () => {
    await page.goto('/');
    await startScreen(page);
    await addressIs(page, '/');
    expect(await stepsSinceLoad(page)).toBe(0);
  });

  await test.step('reloading /ansi with nothing saved lands on the start screen at / with no extra step', async () => {
    await page.goto('/ansi');
    await startScreen(page);
    await addressIs(page, '/');
    expect(await stepsSinceLoad(page)).toBe(0);
  });

  await test.step('opening a file from the start screen is a step: Back is the start screen again, with the drawing to resume', async () => {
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

  await test.step('with nothing open no tab is selected; whatever opens lands on ANSI, and Close project goes back', async () => {
    await expect(page.getByRole('button', { name: 'Start with a blank canvas' })).toBeVisible();
    for (const name of ['PIXEL', 'ANSI', 'SAUCE']) await expect(tab(page, name)).toBeDisabled();
    await expect(editorTabs(page).getByRole('tab', { selected: true })).toHaveCount(0);
    await expect(editorTabs(page).locator('[tabindex="0"]')).toHaveCount(0); // no tab to choose, so no Tab stop
    expect(new URL(page.url()).pathname).toBe('/');

    await page.getByRole('button', { name: 'Start with a blank canvas' }).click();
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'PIXEL')).toBeEnabled();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/ansi');

    await projectMenu(page, 'Close project'); // nothing drawn: no question
    await expect(page.getByRole('button', { name: 'Start with a blank canvas' })).toBeVisible();
    await expect(editorTabs(page).getByRole('tab', { selected: true })).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  });
});

// One drawing open: Back and Forward over clicked tabs first, ending on SAUCE; then from ANSI, Alt and a digit; then
// the tablist's own keys, with a selection the arrows must leave alone; the reload on PIXEL goes last.
test('the editor\'s tabs over a drawing: Back and Forward, Alt and a digit, the tablist\'s keys, and a reload on PIXEL', async ({ page }) => {
  await fakeServer(page);
  await openApp(page);

  await test.step('Back and Forward walk the tabs, inside Phosphor; the lobby opening is no step', async () => {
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

  // The editor's tabs by key on the page: Alt+1 with the art focused shows PIXEL as a click on its tab does, so the
  // address follows and Back goes back to ANSI; Alt+3 SAUCE.
  await test.step('Alt+1 with the art focused shows PIXEL, a step Back undoes, and Alt+3 shows SAUCE', async () => {
    await tab(page, 'ANSI').click();
    await addressIs(page, '/ansi');
    await store(page, 'workspace', (w) => w.setActiveTool('hand')); // a click on the art that draws nothing
    const at = await cellPoint(page, 4, 4);
    await page.mouse.click(at.x, at.y);
    expect(await page.evaluate(() => document.activeElement?.closest('input, textarea, select, [role=tab]'))).toBe(null);

    await page.keyboard.press('Alt+Digit1');
    await expect(tab(page, 'PIXEL')).toHaveAttribute('aria-selected', 'true');
    expect(await store(page, 'workspace', (w) => w.editorTab)).toBe('input');
    await addressIs(page, '/pixel');
    await page.goBack();
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    await addressIs(page, '/ansi');

    await page.keyboard.press('Alt+Digit3');
    await expect(tab(page, 'SAUCE')).toHaveAttribute('aria-selected', 'true');
    await addressIs(page, '/sauce');
  });

  await test.step('the editor tabs are a tablist: Tab reaches the selected one, arrows move and select', async () => {
    await expect(page.getByRole('tablist', { name: 'Workspace views' })).toBeVisible();
    await tab(page, 'ANSI').click();
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await drag(page, await cellPoint(page, 2, 4), await cellPoint(page, 5, 7)); // below the edge zone, where the drag would scroll
    const selection = await store(page, 'workspace', (w) => w.selection);
    expect(selection).toEqual({ c0: 2, r0: 4, c1: 5, r1: 7 }); // room to nudge, if an arrow got through

    await tab(page, 'PIXEL').focus(); // the order: PIXEL, ANSI, SAUCE (VECTOR takes their place when the vector layer is picked)
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'ANSI')).toBeFocused();
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    expect(await store(page, 'workspace', (w) => w.editorTab)).toBe('output');
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'SAUCE')).toBeFocused();
    await expect(tab(page, 'SAUCE')).toHaveAttribute('aria-selected', 'true');
    expect(await store(page, 'workspace', (w) => w.editorTab)).toBe('sauce');
    await page.keyboard.press('ArrowRight'); // wraps
    await expect(tab(page, 'PIXEL')).toBeFocused();
    await page.keyboard.press('ArrowLeft'); // and back
    await expect(tab(page, 'SAUCE')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual(selection); // the arrows stayed with the tabs
    await expect(tab(page, 'PIXEL')).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(tab(page, 'ANSI')).toBeFocused(); // the selected tab is the one Tab stop

    // Home and End aren't a tab's: after a click on PIXEL, then ANSI, End scrolls the art, which takes the focus.
    await tab(page, 'PIXEL').click();
    await tab(page, 'ANSI').click();
    await page.keyboard.press('End');
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('article[tabindex="0"]:has(textarea[data-text-input])')).toBeFocused();
  });

  // ANSI and SAUCE land by the same rule as PIXEL.
  await test.step('reloading on PIXEL stays on it, with the autosaved document back', async () => {
    await tab(page, 'PIXEL').click();
    await addressIs(page, '/pixel');
    await autosaved(page);

    await page.reload();
    await expect.poll(() => store(page, 'project', (p) => !!p.image)).toBe(true);
    await selected(page, 'PIXEL');
    await addressIs(page, '/pixel');
  });
});

// A dialog over the drawing is an entry: Back (a phone's swipe) closes it and stays in Phosphor. Settings, About, the
// keyboard shortcuts and the legal pages are in the address (?dialog=), so a link opens one.
test('dialogs over a drawing: Back closes them inside Phosphor, and a link opens one', async ({ page }) => {
  await openApp(page);
  const dialog = page.locator('dialog[open]');

  await test.step('Settings is a step in the address, and Back closes it', async () => {
    await page.getByRole('button', { name: 'Settings…' }).click();
    await expect(dialog).toBeVisible();
    await addressIs(page, '/ansi?dialog=settings');
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await addressIs(page, '/ansi');
    expect(await store(page, 'project', (p) => !!p.image)).toBe(true);   // the same page all along
  });

  await test.step('closed by Escape, it leaves nothing behind for Back: the step before it is next', async () => {
    await tab(page, 'SAUCE').click();
    await page.getByRole('button', { name: 'Settings…' }).click();
    await addressIs(page, '/sauce?dialog=settings');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await addressIs(page, '/sauce');
    await page.goBack();
    await selected(page, 'ANSI');
    await addressIs(page, '/ansi');
  });

  await test.step('a dialog that asks (Export) is an entry at the same address, and Back closes it', async () => {
    await store(page, 'workspace', (w) => { w.exportModal = true; });
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => history.state.dialogs)).toBe(1);
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await addressIs(page, '/ansi');
    await selected(page, 'ANSI');
  });

  await test.step('a dialog whose answer moves the address leaves no entry of its own under the new place', async () => {
    await store(page, 'workspace', (w) => { w.exportModal = true; });
    await expect.poll(() => page.evaluate(() => history.state.dialogs)).toBe(1);
    await store(page, 'workspace', (w) => { w.editorTab = 'sauce'; w.exportModal = false; });
    await addressIs(page, '/sauce');
    expect(await page.evaluate(() => history.state.dialogs ?? 0)).toBe(0);
    await page.goBack();
    await selected(page, 'ANSI');
    await addressIs(page, '/ansi');
  });

  await test.step('a link to About opens it over the tab it names', async () => {
    await autosaved(page);
    await page.goto('/sauce?dialog=about');
    await expect(page.getByRole('dialog', { name: 'About Phosphor' })).toBeVisible();
    await selected(page, 'SAUCE');
  });
});

// On a phone, a dialog opened from the settings drawer opens over it: Back, or its ×, finds the drawer still open.
test('on a phone, Settings opened from the drawer goes back to the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle settings' }).click();
  await expect.poll(() => store(page, 'workspace', (w) => w.settingsOpen)).toBe(true);

  await page.getByRole('button', { name: 'Settings…' }).click();
  await addressIs(page, '/?dialog=settings');
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await addressIs(page, '/');
  expect(await store(page, 'workspace', (w) => w.settingsOpen)).toBe(true);

  await page.getByRole('button', { name: 'Settings…' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(await store(page, 'workspace', (w) => w.settingsOpen)).toBe(true);
});
