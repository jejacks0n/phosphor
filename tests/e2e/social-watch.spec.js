// Watching a room: two pages in one fake Room, the host (signed in, art open, live through the UI) and
// a watcher (a guest unless said otherwise). Joining from a lobby card or a ?room= link, the host's art
// live with the host's view, Tracking, Leave, refusals, and the watcher's own art left as it was.
import { test, expect, openApp, tab, store, editAt, cellPoint, screenPixel, settled } from './support.js';
import { fakeRoom, ROOM_ID, shown, tile, goLive, watcherPage, joinFromCard, followLink, openStats, selected } from './social-support.js';

const watching = (page) => shown(page, 'watch-room');
const chat = (page) => page.getByRole('complementary', { name: 'Chat' });   // its top has the room's name, the host and Leave
const trackTag = (page) => watching(page).getByRole('button', { name: 'Track ansi-fan' });   // the tag on the host's box
const hostCells = (host) => store(host, 'project', (p) => p.cells.map((c) => [c.char, c.fg.hex, c.bg.hex]));
const watcherCells = (watcher) => store(watcher, 'room', (r) => r.art?.cells.map((c) => [c.char, c.fg.hex, c.bg.hex]) ?? null);

test('Join from a lobby card: the room\'s name, its welcome, and the host\'s art, changes and all; Exit returns the watcher to the lobby, and the host\'s count goes to 0', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room, { welcome: 'hi all' });
  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);

  await expect(chat(watcher).getByRole('heading', { name: 'neon harbor' })).toBeVisible();
  await expect(chat(watcher).getByText('hi all')).toBeVisible();
  const page = watching(watcher);
  await expect(page.getByLabel('The room\'s art')).toBeVisible();
  await expect.poll(() => watcherCells(watcher)).toEqual(await hostCells(host));

  await tab(host, 'ANSI').click();
  await editAt(host, 3, 2);
  await host.keyboard.type('Z');
  const at = await store(host, 'project', (p) => 2 * p.cols + 3);
  expect((await hostCells(host))[at][0]).toBe('Z');
  await expect.poll(async () => (await watcherCells(watcher))[at], { timeout: 2000 }).toEqual((await hostCells(host))[at]);

  await openStats(host);
  await expect(tile(shown(host, 'host-room'), 'Here now')).toHaveText('1');
  await chat(watcher).getByRole('button', { name: 'Exit' }).click();
  await expect(shown(watcher, 'lobby').getByRole('heading', { name: 'Public rooms', exact: true })).toBeFocused();
  expect(await store(watcher, 'room', (r) => r.role)).toBe(null);
  await expect(tile(shown(host, 'host-room'), 'Here now')).toHaveText('0');
});

// Where the watcher's art is scrolled, against where centering the host's view (the box) puts it.
// (Down only: the art's 80 columns fit across.)
const scrolls = (watcher) => watcher.locator('.room-art').evaluate((el) => {
  const box = el.querySelector('.host-view');
  const centered = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, box.offsetTop + box.offsetHeight / 2 - el.clientHeight / 2));
  return { at: el.scrollTop, off: Math.abs(el.scrollTop - centered) };
});
const centered = async (watcher) => (await scrolls(watcher)).off <= 1;

// One room on tall art with the host partway down it, and a watcher: the host sees them tracking and looking around,
// then the watcher's own zoom (the host back at 100% first), then their window changing size, and the short window
// last, as it fits the art to that window (Track pressed first, as the step before left them looking around).
test('a watcher of tall art: tracking and looking around, their own zoom, their window resized and a short window', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room, { image: 'images/tall.png' });   // 1,200 lines: the watcher's art scrolls
  await tab(host, 'ANSI').click();
  await settled(host);
  await store(host, 'workspace', (w) => { w.ansiZoom = 1; });
  await host.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect.poll(() => store(host, 'workspace', (w) => w.ansiViewOrigin.row)).toBeGreaterThan(400);

  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);
  await test.step('the host sees the watcher tracking; a wheel is looking around, and Track brings the host\'s view back to the center; the host zooms ANSI out to 50% and the cells are half as wide', async () => {
    await chat(host).getByRole('button', { name: /^\d+ here$/ }).click();
    const list = chat(host).getByRole('list', { name: 'Who is here' });
    await expect(list.getByRole('listitem')).toHaveText([/quiet-amber-fox\s*guest\s*tracking/]);
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'true');
    await expect(chat(watcher).getByRole('button', { name: /^Track/ })).toHaveCount(0);   // the tag is the only Track
    await expect.poll(async () => (await scrolls(watcher)).at > 0 && await centered(watcher)).toBe(true);

    const art = watching(watcher).getByLabel('The room\'s art');
    const box = await art.boundingBox();
    await watcher.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await watcher.mouse.wheel(0, 2000);
    const track = trackTag(watcher);
    await expect(track).toHaveAttribute('aria-pressed', 'false');
    await expect(track).toBeInViewport();   // the box is scrolled away, the tag isn't
    await expect(list.getByRole('listitem')).toHaveText([/quiet-amber-fox\s*guest\s*looking around/]);
    await expect.poll(() => centered(watcher)).toBe(false);

    await track.click();
    await expect(track).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => centered(watcher)).toBe(true);
    await expect(list.getByRole('listitem')).toHaveText([/quiet-amber-fox\s*guest\s*tracking/]);

    // The width of a cell in the watcher's box: its width over the columns the host's view holds.
    const cellWidth = async () => ((await watcher.locator('.host-view').boundingBox())?.width ?? 0) / await store(watcher, 'room', (r) => r.hostView.cols);
    await expect.poll(cellWidth).toBeGreaterThan(0);
    const whole = await cellWidth();
    await tab(host, 'ANSI').click();
    await store(host, 'workspace', (w) => { w.ansiZoom = 0.5; });
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView.zoom)).toBe(0.5);
    await expect.poll(async () => (await cellWidth()) / whole).toBeCloseTo(0.5, 1);
  });
  await test.step('a watcher zooms the art themselves: it stops tracking, and Track goes back to the host\'s zoom', async () => {
    await store(host, 'workspace', (w) => { w.ansiZoom = 1; });   // back from the step before's 50%
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView.zoom)).toBe(1);
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'true');
    const zoom = watcher.getByRole('group', { name: 'Zoom' });
    const width = async () => (await watcher.locator('.room-art .sizer').boundingBox())?.width ?? 0;   // 0 while it isn't laid out, so a poll asks again
    await expect(zoom).toContainText('100%');
    await expect.poll(width).toBeGreaterThan(0);
    const whole = await width();
    await expect(zoom.getByRole('button', { name: 'Zoom in' })).toBeDisabled();

    await zoom.getByRole('button', { name: 'Zoom out' }).click();
    await zoom.getByRole('button', { name: 'Zoom out' }).click();
    await expect(zoom).toContainText('50%');
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await width()) / whole).toBeCloseTo(0.5, 1);

    await watcher.locator('.room-art').hover();
    await watcher.keyboard.down('Control');
    await watcher.mouse.wheel(0, 500);
    await watcher.keyboard.up('Control');
    await expect(zoom).toContainText('25%');
    await expect(zoom.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

    await trackTag(watcher).click();
    await expect(zoom).toContainText('100%');
    await expect.poll(width).toBe(whole);
  });
  await test.step('a tracking watcher\'s art stays centered when their own view changes size; looking around, it stays put', async () => {
    await watcher.setViewportSize({ width: 830, height: 500 });
    const art = watching(watcher).getByLabel('The room\'s art');
    const offCenter = () => art.evaluate((el) => {
      const box = el.querySelector('.host-view').getBoundingClientRect(), seen = el.getBoundingClientRect();
      return box.height ? Math.abs(box.top + box.height / 2 - (seen.top + seen.height / 2)) : Infinity;
    });
    await expect.poll(offCenter).toBeLessThanOrEqual(1);

    await watcher.getByRole('button', { name: 'Collapse panel' }).click();
    await expect.poll(offCenter).toBeLessThanOrEqual(1);
    await watcher.setViewportSize({ width: 950, height: 500 });
    await expect.poll(offCenter).toBeLessThanOrEqual(1);

    await art.hover();
    await watcher.mouse.wheel(0, 40);
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(offCenter).toBeGreaterThan(1);
    const at = await art.evaluate((el) => el.scrollTop), height = await art.evaluate((el) => el.clientHeight);
    await watcher.setViewportSize({ width: 950, height: 450 });
    await expect.poll(() => art.evaluate((el) => el.clientHeight)).toBeLessThan(height);
    expect(await art.evaluate((el) => el.scrollTop)).toBe(at);
  });
  await test.step('a tracking watcher in a short window, on a phone held sideways, is drawn small enough to see all of the host\'s view; looking around keeps that zoom, and Track fits again', async () => {
    const hostArt = host.locator('.ansi-editor > article');
    await watcher.setViewportSize({ width: 844, height: 390 });
    await watcher.getByRole('button', { name: 'Expand panel' }).click();   // as the step before left it: the panel folded, looking around
    await trackTag(watcher).click();
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'true');
    const art = watching(watcher).getByLabel('The room\'s art');
    await expect(art).toBeInViewport({ ratio: 1 });   // nothing of the art's own window is cut off
    const fits = () => art.evaluate((el) => {
      const box = el.querySelector('.host-view').getBoundingClientRect(), seen = el.getBoundingClientRect();
      return box.height > 0 && box.top >= seen.top - 1 && box.bottom <= seen.bottom + 1 && box.left >= seen.left - 1 && box.right <= seen.right + 1;
    });
    await expect.poll(fits).toBe(true);
    const zoom = () => store(watcher, 'room', (r) => r.artZoom);
    expect(await zoom()).toBeLessThan(1);
    expect(await store(watcher, 'room', (r) => r.hostView.zoom)).toBe(1);

    // Wherever the host goes, the box stays whole in the window, up to the art's very ends.
    await hostArt.evaluate((el) => { el.scrollTop = 0; });
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView.row)).toBe(0);
    await expect.poll(fits).toBe(true);
    await hostArt.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => art.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    await expect.poll(fits).toBe(true);
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'true');   // still tracking, not looking around

    const fitted = await zoom();
    await art.hover();
    await watcher.mouse.wheel(0, -400);
    await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'false');
    expect(await zoom()).toBe(fitted);
    await watcher.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(zoom).toBeGreaterThan(fitted);
    await trackTag(watcher).click();
    await expect.poll(zoom).toBe(fitted);
    await expect.poll(fits).toBe(true);
  });
});

test('a ?room= link to a private room asks for the password: a wrong one is refused with an alert, the right one joins', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room, { password: 'hunter22' });
  const watcher = await watcherPage(context, room);
  await followLink(watcher);

  const page = watching(watcher);
  await expect(page.getByRole('alert')).toHaveCount(0);   // the link's first try goes without one
  await page.getByLabel('Password').fill('swordfish');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  const field = page.getByLabel('Password');
  await expect(field).toBeFocused();   // not lost with the Join button the try took away
  expect(await field.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([0, 'swordfish'.length]);

  await field.fill('hunter22');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'neon harbor' })).toBeFocused({ timeout: 20_000 });
  await expect.poll(() => watcherCells(watcher)).toEqual(await hostCells(host));
});

// Review focus 5: watching never touches the watcher's own document, and the ANSI tab still shows it.
test('a watcher\'s own unsaved art is as it was after joining, watching and leaving', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room);
  await openApp(watcher, 'images/photo.jpg');
  await watcher.keyboard.press('p');
  const painted = await cellPoint(watcher, 5, 3, 0);
  await watcher.mouse.click(painted.x, painted.y);
  await settled(watcher);
  const own = () => store(watcher, 'project', (p) => ({
    cells: p.cells.map((c) => [c.char, c.fg.hex, c.bg.hex]), version: p.history.version, dirty: p.isDirty,
  }));
  const before = await own();
  expect(before.dirty).toBe(true);
  // A view shown again can sit out of place for a moment while it settles, even off the window, where a screenshot
  // can't be taken: a point off the window reads as null, so a poll asks again rather than failing at once.
  const pixelAt = ({ x, y }) => {
    const { width, height } = watcher.viewportSize();
    return x >= 0 && y >= 0 && x < width && y < height ? screenPixel(watcher, x, y) : null;
  };
  // (the chat panel narrows the view while in the room, so the cells are found again each time)
  const pixels = async () => [await pixelAt(await cellPoint(watcher, 5, 3, 0)), await pixelAt(await cellPoint(watcher, 20, 6))];
  const shownBefore = await pixels();
  await tab(watcher, 'PIXEL').click();
  await settled(watcher);
  const pixelViewPixel = async () => {   // the middle of the picture, wherever the view puts it once it stays there
    const canvas = watcher.locator('article[tabindex="0"] .display canvas');
    const view = await canvas.boundingBox();
    await watcher.evaluate(() => new Promise(requestAnimationFrame));
    if (JSON.stringify(await canvas.boundingBox()) !== JSON.stringify(view)) return null;   // still moving
    return pixelAt({ x: view.x + view.width / 2, y: view.y + view.height / 2 });
  };
  let pixelBefore = null;
  await expect.poll(async () => (pixelBefore = await pixelViewPixel())).not.toBe(null);

  await joinFromCard(watcher);
  await tab(host, 'ANSI').click();
  await editAt(host, 5, 3);
  await host.keyboard.type('Q');
  await expect.poll(() => watcherCells(watcher)).toEqual(await hostCells(host));
  expect(await watcherCells(watcher)).not.toEqual(before.cells);
  const art = await watching(watcher).getByLabel('The room\'s art').boundingBox();
  await watcher.mouse.move(art.x + art.width / 2, art.y + art.height / 2);
  await watcher.mouse.wheel(0, 200);   // looking around, then tracking again
  await trackTag(watcher).click();
  await expect(trackTag(watcher)).toHaveAttribute('aria-pressed', 'true');

  await tab(watcher, 'ANSI').click();
  await settled(watcher);
  await expect.poll(pixels).toEqual(shownBefore);   // the canvas draws after the tab shows
  await tab(watcher, 'PIXEL').click();
  await settled(watcher);
  await expect.poll(pixelViewPixel).toEqual(pixelBefore);
  expect(await own()).toEqual(before);
  expect(await store(watcher, 'room', (r) => r.status)).toBe('live');   // still watching

  // Exit from ROOM: the tab goes, and the watcher is back on PIXEL, where they were.
  await tab(watcher, 'ROOM').click();
  await chat(watcher).getByRole('button', { name: 'Exit' }).click();
  await expect(shown(watcher, 'lobby')).toBeVisible();
  await selected(watcher, 'PIXEL');
  await expect(tab(watcher, 'ROOM')).toHaveCount(0);
  expect(await own()).toEqual(before);
});

test('a ?room= link asks first: nothing reaches the room, and Not now or Escape leaves you in the lobby', async ({ context }) => {
  const room = fakeRoom();
  const watcher = await watcherPage(context, room);
  const asked = watcher.getByRole('dialog', { name: 'Join this room?' });
  for (const decline of [() => asked.getByRole('button', { name: 'Not now' }).click(), () => watcher.keyboard.press('Escape')]) {
    await watcher.goto(`/?room=${ROOM_ID}`);
    await expect(asked).toBeVisible();
    expect(await store(watcher, 'room', (r) => r.role)).toBe(null);
    await decline();
    await expect(asked).toHaveCount(0);
    await expect(shown(watcher, 'lobby')).toBeVisible();
    expect(await store(watcher, 'room', (r) => r.role)).toBe(null);
  }
  expect(room.received).toEqual([]);
});
