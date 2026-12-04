// The lobby picture in the host's Settings and stats (and in Set up your room): a listed room's small frame of the art, up to 80 columns of
// it. It follows the host's view (the ANSI or PIXEL view last shown); scrolling it only looks, until
// "Use this exact position" pins the cells it shows. A link-only room has no lobby card, so no picture.
import { test, expect, store, openApp } from './support.js';
import { fakeServer, fakeRoom, member, shown, openLobby, openStats } from './social-support.js';

const picture = (page) => page.getByRole('region', { name: 'Lobby picture' });
const frame = (page) => picture(page).getByLabel('The room\'s art');
const pin = (page) => store(page, 'room', (r) => r.lobbyPin);
const exact = (page) => picture(page).getByRole('checkbox', { name: 'Use this exact position' });
// The frame's top line, in the art's lines.
const topLine = (page, lines) => frame(page).evaluate((el, lines) => el.scrollTop / (el.firstElementChild.getBoundingClientRect().height / lines), lines);

// Pinned in Set up your room first, as the step after needs a pin: going live keeps it, and Settings and stats opened
// again finds its frame at the pinned line.
test('the lobby picture pinned in Set up your room: going live keeps it, and it opens again at its line', async ({ page }) => {
  let pinned;
  await test.step('the lobby picture is picked in Set up your room too, for a listed room only, and going live keeps the pin', async () => {
    const server = await fakeServer(page, { me: member(), room: fakeRoom() });
    await openApp(page, 'images/tall.png');
    await openLobby(page);
    await page.getByRole('button', { name: 'Start a room' }).click();
    const setup = shown(page, 'start-room');
    await expect(picture(page)).toBeVisible();
    await setup.getByRole('radio', { name: 'Unlisted (link only)' }).check();
    await expect(picture(page)).toHaveCount(0);   // no lobby card, so no picture
    await setup.getByRole('radio', { name: 'Public in the lobby' }).check();

    await frame(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 3; });
    await exact(page).check();
    await expect.poll(() => pin(page)).not.toBe(null);
    pinned = await pin(page);
    await setup.getByRole('textbox', { name: 'Room name' }).fill('neon harbor');
    await setup.getByRole('button', { name: 'Go live' }).click();
    await expect.poll(() => store(page, 'room', (r) => r.status)).toBe('live');
    expect(server.sent('POST', '/api/rooms')).toHaveLength(1);
    await openStats(page);
    await expect(exact(page)).toBeChecked();
    expect(await pin(page)).toEqual(pinned);
  });
  await test.step('a listed room\'s lobby picture, pinned, stays at its line when the view moves and when you open it again; scrolling it moves the pin, and unchecked it follows the view again', async () => {
    await page.keyboard.press('Escape');
    await expect(picture(page)).toHaveCount(0);
    await page.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.8; });
    await expect.poll(() => store(page, 'workspace', (w) => w.sharedView.row)).toBeGreaterThan(900);   // the view has moved
    await openStats(page);
    await expect(exact(page)).toBeChecked();
    await expect.poll(async () => Math.round(await topLine(page, 1200))).toBe(pinned.row);   // tall.png is 1,200 lines
    expect(await pin(page)).toEqual(pinned);

    await frame(page).focus();
    await page.keyboard.press('PageDown');
    await expect.poll(async () => (await pin(page)).row).toBeGreaterThan(pinned.row);
    await exact(page).uncheck();
    expect(await pin(page)).toBe(null);
    await expect.poll(() => topLine(page, 1200)).toBeGreaterThan(900);
  });
});
