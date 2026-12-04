// Where SOCIAL lives, desktop only: the side panel's Social tab (Beta), and the ROOM tab while you watch a room,
// where your art isn't showing and the editor's shortcuts are off.
import { test, expect, openApp, tab, store, cellPoint, drag, settled, startScreen } from './support.js';
import { fakeServer, fakeRoom, goLive, watcherPage, joinFromCard, openLobby, shown, selected, addressIs } from './social-support.js';

const databases = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
const lobbyTab = (page) => page.locator('.side-panel').getByRole('tab', { name: 'Social' });

// One load with nothing open: nothing runs until the lobby is first shown; then a file dropped on it, and the content
// blocker's style last, since it stays on the page.
test('the Social tab over the start screen: nothing runs until the lobby shows, a file dropped on it, and a content blocker', async ({ page }) => {
  const server = await fakeServer(page);
  await page.goto('/');

  await test.step('the Social tab is there before any image; nothing SOCIAL runs until the lobby is first shown, then it connects', async () => {
    await expect(lobbyTab(page)).toBeEnabled();
    await selected(page, 'Layers');   // the panel opens on Layers, which isn't SOCIAL
    await page.waitForLoadState('networkidle');
    expect(await store(page, 'social', (s) => [s.started, s.supported, s.lobbyStatus])).toEqual([true, null, null]);
    expect(server.requests).toEqual([]); // not even /api/me
    expect(await databases(page)).not.toContain('phosphor-social'); // no key made

    await lobbyTab(page).click();
    await selected(page, 'Social');
    await expect(shown(page, 'lobby')).toBeVisible();
    await startScreen(page);   // beside the start screen, not in place of it
    await expect.poll(() => server.lobby.received.map((m) => m.type)).toEqual(['hello']);
    expect(await store(page, 'social', (s) => s.lobbyStatus)).toBe('live');
    expect(server.sent('GET', '/api/me')).toHaveLength(1);
    expect(await databases(page)).toContain('phosphor-social');

    await tab(page, 'Layers').click(); // and it stays connected
    await lobbyTab(page).click();
    await expect(shown(page, 'lobby')).toBeVisible();
    expect(server.lobby.received.map((m) => m.type)).toEqual(['hello']);
  });

  await test.step('a file dropped on the lobby is ignored, not opened by the browser', async () => {
    const prevented = await shown(page, 'lobby').evaluate((el) => ['dragover', 'drop'].map((type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'art.png', { type: 'image/png' }));
      const event = new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    }));
    expect(prevented).toEqual([true, true]);
    expect(await store(page, 'project', (p) => p.image)).toBe(null);
  });

  // Content blockers hide anything whose class or id says "social", as they do share buttons; the page loads, and is blank.
  await test.step('a content blocker that hides social widgets leaves the lobby and its pages showing', async () => {
    await page.addStyleTag({ content: '[class*="social" i], [id*="social" i] { display: none !important; }' });
    await openLobby(page);
    await expect(page.getByRole('heading', { name: 'Public rooms', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});

// The e2e default (support.js): with no fakeServer, the SOCIAL server's requests are aborted rather
// than sent to whatever answers on localhost:8787; the test's own page first, then a second page in its context.
test('without a fake server, nothing reaches localhost:8787, from the test\'s page or another', async ({ page, context }) => {
  await test.step('without a fake server, nothing reaches localhost:8787', async () => {
    const failed = page.waitForEvent('requestfailed', (r) => r.url() === 'http://localhost:8787/api/me');
    await page.goto('/');
    await openLobby(page);
    expect((await failed).failure().errorText).toBe('net::ERR_FAILED'); // aborted, not ERR_CONNECTION_REFUSED
    await expect.poll(() => store(page, 'social', (s) => s.lobbyStatus)).toBe('reconnecting');
  });

  await test.step('a second page in the context is cut off from localhost:8787 too', async () => {
    const other = await context.newPage();
    const failed = other.waitForEvent('requestfailed', (r) => r.url() === 'http://localhost:8787/api/me');
    await other.goto('/');
    await openLobby(other);
    expect((await failed).failure().errorText).toBe('net::ERR_FAILED');
  });
});

// A watcher with art of their own, two strokes made and one undone before joining. On ROOM, the keys that would
// change that art first, with the save dialog they leave open closed after; then the tabs' arrows, and narrowing last.
// Review focus 5: typing in a SOCIAL field (a password, a message) never reaches the art; on ROOM, where your own
// art isn't showing, nor do its keys.
test('the ROOM tab while you watch: your art\'s keys off there, the tablist\'s arrows reaching it, and narrowed', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room);
  await openApp(watcher);
  await watcher.getByRole('button', { name: 'Pencil' }).click();
  await drag(watcher, await cellPoint(watcher, 4, 5, 0), await cellPoint(watcher, 14, 5, 0));
  await drag(watcher, await cellPoint(watcher, 4, 8, 0), await cellPoint(watcher, 14, 8, 0));
  await watcher.keyboard.press('ControlOrMeta+z'); // the second stroke, undone here: something to redo
  const snapshot = () => store(watcher, 'project', (p) => JSON.stringify(p.cells));
  await settled(watcher); // the undo's render lands a moment later
  const cells = await snapshot();

  await test.step('on the ROOM tab, letters, X, Space and Ctrl+Z leave your art and its tools alone', async () => {
    await joinFromCard(watcher);
    await selected(watcher, 'ROOM');   // the card's Join shows it
    await shown(watcher, 'watch-room').evaluate((el) => el.prepend(Object.assign(document.createElement('input'), { ariaLabel: 'Password' })));
    const field = watcher.getByRole('textbox', { name: 'Password' });
    await field.click();
    await watcher.keyboard.type('b g');
    await expect(field).toHaveValue('b g');
    await watcher.keyboard.press('ControlOrMeta+z');

    await field.blur(); // out of the field too
    await watcher.keyboard.press('b');
    const colors = (w) => [w.editFgColor, w.editBgColor];
    const before = await store(watcher, 'workspace', colors);
    await watcher.keyboard.press('x');
    expect(await store(watcher, 'workspace', colors)).toEqual(before); // no swap
    await watcher.keyboard.down('Space');
    expect(await store(watcher, 'workspace', (w) => w.heldTool)).toBe(null); // no pan
    await watcher.keyboard.up('Space');
    await watcher.keyboard.press('ControlOrMeta+z');
    expect(await store(watcher, 'workspace', (w) => w.outputActiveTool)).toBe('pencil');
    expect(await store(watcher, 'project', (p) => [p.canUndo, p.canRedo])).toEqual([true, true]); // nothing undone
    await watcher.keyboard.press('ControlOrMeta+Shift+z');
    expect(await store(watcher, 'project', (p) => [p.canUndo, p.canRedo])).toEqual([true, true]); // nor redone
    expect(await snapshot()).toBe(cells); // the stroke made before stays

    await watcher.keyboard.press('ControlOrMeta+s'); // save still opens
    await expect(watcher.getByRole('dialog')).toBeVisible();
    await watcher.keyboard.press('Escape');
    await expect(watcher.getByRole('dialog')).toHaveCount(0);
  });

  await test.step('while you watch a room, ROOM is the last tab and the tablist\'s arrow keys reach it; the host has none; narrowed, it stays', async () => {
    await selected(watcher, 'ROOM');
    await expect(tab(host, 'ROOM')).toHaveCount(0);   // the host stays on their art
    await tab(watcher, 'SAUCE').click();
    await watcher.keyboard.press('ArrowRight');
    await expect(tab(watcher, 'ROOM')).toBeFocused();
    await selected(watcher, 'ROOM');
    await expect(shown(watcher, 'watch-room')).toBeVisible();
    await watcher.keyboard.press('ArrowRight'); // wraps
    await selected(watcher, 'PIXEL');

    await tab(watcher, 'ROOM').click();
    await watcher.setViewportSize({ width: 700, height: 900 });
    await selected(watcher, 'ROOM');
    await expect(shown(watcher, 'watch-room')).toBeVisible();
  });
});

// A narrow window with nothing open: the panel shut over the art, widened and narrowed again; then a fresh load with a
// return from the server, read once.
test('a narrow window: the side panel shut over the art until « opens it, and a return read once', async ({ page }) => {
  await fakeServer(page);

  await test.step('a narrow screen\'s panel is shut over the art until « opens it, the lobby in it; narrowing while it shows shuts it behind «', async () => {
    await page.setViewportSize({ width: 700, height: 900 });
    await page.goto('/');
    await expect(tab(page, 'PIXEL')).toBeVisible();
    await expect(page.locator('.side-panel')).toBeHidden();
    await openLobby(page);
    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(page.locator('.side-panel')).toHaveCSS('position', 'fixed');

    await page.setViewportSize({ width: 1400, height: 900 });
    await expect(page.locator('.side-panel')).toHaveCSS('position', 'relative');
    await expect(shown(page, 'lobby')).toBeVisible();
    await page.setViewportSize({ width: 700, height: 900 });
    await expect(page.locator('.side-panel')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Expand panel' })).toBeVisible();
    await startScreen(page);
  });

  await test.step('a narrow window reads a return as a wide one does: once, and it doesn\'t come back', async () => {
    const notice = shown(page, 'lobby').locator('p.notice');
    await page.setViewportSize({ width: 500, height: 800 });
    await page.goto('/?verified=1');
    await openLobby(page);
    await expect(notice).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await shown(page, 'lobby').getByRole('button', { name: 'Sign in' }).click();   // a step away and back, with nothing open
    await addressIs(page, '/social/sign-in');
    await page.keyboard.press('Escape');
    await addressIs(page, '/');
    await page.reload();
    await openLobby(page);
    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(notice).toHaveCount(0);
  });
});
