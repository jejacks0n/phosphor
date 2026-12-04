// SOCIAL's first question: nothing of SOCIAL runs until it's answered, however you arrive (the Social tab, a page, a link).
import { test, expect, tab, store, openApp, startScreen } from './support.js';
import { fakeServer, fakeRoom, goLive, shown, asked, addressIs, selected, live, chat, ROOM_ID, openLobby } from './social-support.js';
import { CONSENT_KEY } from '../../src/social/consent.js';

test.use({ consented: false });

const TERMS = /^I am 13 or older and agree to the Terms\s*, Privacy Policy\s*, and Community Guidelines$/;
const consent = (page) => page.getByRole('dialog', { name: 'Before you use Social rooms' });
const lobbyTab = (page) => page.locator('.side-panel').getByRole('tab', { name: 'Social' });
const agree = (page) => consent(page).getByRole('checkbox', { name: TERMS });
const notNow = (page) => consent(page).getByRole('button', { name: 'Not now' });
const accept = (page) => consent(page).getByRole('button', { name: 'Accept' });
async function accepted(page) {
  await agree(page).check();
  await accept(page).click();
  await expect(consent(page)).toHaveCount(0);
}
// Everything the page asked of anywhere but the app's own origin.
const elsewhere = (page) => {
  const seen = [];
  page.on('request', (request) => { if (!/^https?:\/\/localhost(:\d+)?\//.test(request.url()) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) seen.push(request.url()); });
  page.on('websocket', (socket) => seen.push(socket.url()));
  return seen;
};
const databases = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
// Nothing from SOCIAL ran: no request or socket, no key, no pass.
async function nothingRan(page, server, seen) {
  await page.waitForLoadState('networkidle');
  expect(seen).toEqual([]);
  expect(server.requests).toEqual([]);
  expect(server.lobby.received).toEqual([]);
  expect(await databases(page)).not.toContain('phosphor-social');
  expect(await store(page, 'social', (s) => [s.supported, s.pass, s.lobbyWanted])).toEqual([null, null, false]);
}

// The question as the Social tab asks it, on one load. Focus first, which Escape ends by declining; then the legal
// pages over it, declined again; neither runs anything of SOCIAL, so the tab that asks next still finds nothing ran,
// and accepting goes on to the lobby.
test('SOCIAL\'s question from the Social tab: focus kept in it, the legal pages over it, and nothing run until it\'s accepted', async ({ page }) => {
  const seen = elsewhere(page);
  const server = await fakeServer(page);
  await page.goto('/');

  await test.step('focus starts in the modal and stays there; a click on its text or backdrop neither loses it nor declines', async () => {
    await openLobby(page);
    const inside = () => page.evaluate(() => !!document.activeElement.closest('dialog'));
    await expect.poll(inside).toBe(true);
    const stops = new Set();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await inside()).toBe(true);
      stops.add(await page.evaluate(() => document.activeElement.textContent.slice(0, 20) || document.activeElement.type));
    }
    expect(stops.size).toBeGreaterThan(3);
    await page.keyboard.press('Shift+Tab');
    expect(await inside()).toBe(true);

    await consent(page).getByRole('heading', { name: 'The lobby' }).click();
    expect(await inside()).toBe(true);
    await page.mouse.click(5, 5);
    await expect(consent(page)).toBeVisible();
    expect(await inside()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(consent(page)).toHaveCount(0);
    await expect(lobbyTab(page)).toBeFocused();   // back on the tab that asked, not dropped on the page
  });

  await test.step('the Terms, Privacy Policy and Guidelines open over the modal, and coming back leaves it and its tick as they were', async () => {
    await openLobby(page);
    await agree(page).check();
    for (const name of ['Terms', 'Privacy Policy', 'Community Guidelines']) {
      const link = consent(page).getByRole('button', { name, exact: true });
      await link.click();
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Close' }).click();   // on top: a click on the wrong layer would fail
      await expect(dialog).toHaveCount(0);
      await expect(agree(page)).toBeChecked();
      await expect(link).toBeFocused();
    }
    await consent(page).getByRole('button', { name: 'Terms', exact: true }).click();
    await page.keyboard.press('Escape');   // that dialog's Escape, not this one's
    await expect(page.getByRole('dialog', { name: 'Terms' })).toHaveCount(0);
    await expect(consent(page)).toBeVisible();
    await expect(agree(page)).toBeChecked();
    await notNow(page).click();
  });

  await test.step('the Social tab first shown asks, Accept off until the 13-or-older box is ticked, and nothing reaches the network until it\'s accepted', async () => {
    await expect(consent(page)).toHaveCount(0);   // only the lobby asks: Layers isn't SOCIAL
    await lobbyTab(page).click();
    await expect(consent(page)).toBeVisible();
    await nothingRan(page, server, seen);
    await expect(shown(page, 'lobby')).toHaveCount(0);

    // Accept stays off until the box is ticked.
    await expect(accept(page)).toBeDisabled();
    await agree(page).check();
    await expect(accept(page)).toBeEnabled();
    await agree(page).uncheck();
    await expect(accept(page)).toBeDisabled();

    await accepted(page);
    await expect(shown(page, 'lobby')).toBeVisible();
    await selected(page, 'Social');
    await expect.poll(() => server.lobby.received.map((m) => m.type)).toEqual(['hello']);
    expect(server.sent('GET', '/api/me')).toHaveLength(1);
  });
});

test('Not now puts the panel back on Layers, leaves the tab you were on as it was, and asks again next time', async ({ page }) => {
  const seen = elsewhere(page);
  const server = await fakeServer(page);
  await openApp(page);   // on ANSI
  await tab(page, 'SAUCE').click();
  await openLobby(page);
  await notNow(page).click();
  await expect(consent(page)).toHaveCount(0);
  await selected(page, 'Layers');
  await selected(page, 'SAUCE');
  await addressIs(page, '/sauce');
  await nothingRan(page, server, seen);
  await page.goBack();   // no SOCIAL left to land on: the step before SAUCE
  await selected(page, 'ANSI');
  await expect(consent(page)).toHaveCount(0);

  await openLobby(page);
  await expect(consent(page)).toBeVisible();
  await expect(agree(page)).not.toBeChecked();
});

test('Not now over a page or a link with nothing open leaves the start screen at a clean address, with no room asked', async ({ page }) => {
  const seen = elsewhere(page);
  const server = await fakeServer(page);
  await page.goto('/social/sign-in');
  await notNow(page).click();
  await startScreen(page);
  await addressIs(page, '/');
  await page.goto(`/?room=${ROOM_ID}`);
  await notNow(page).click();
  await startScreen(page);
  await addressIs(page, '/');
  expect(new URL(page.url()).search).toBe('');
  await selected(page, 'Layers');   // the lobby the link opened, closed
  await nothingRan(page, server, seen);
  await expect(asked(page)).toHaveCount(0);

  // Accepted later, the link it turned down stays turned down.
  await openLobby(page);
  await accepted(page);
  await expect(shown(page, 'lobby')).toBeVisible();
  await expect.poll(() => server.lobby.received.map((m) => m.type)).toEqual(['hello']);
  await expect(asked(page)).toHaveCount(0);
});

// Six arrivals, each a load of its own from about:blank with the answer forgotten first, so each asks again; nothing
// may reach the server from that load before the answer.
test('a link or a page arrived at waits for SOCIAL\'s answer, then goes on to where it was going', async ({ page }) => {
  const server = await fakeServer(page);
  const arrive = async (address, there) => {
    if (page.url() !== 'about:blank') await page.evaluate((key) => localStorage.removeItem(key), CONSENT_KEY);
    await page.goto('about:blank');
    const before = server.requests.length;
    await page.goto(address);
    await expect(consent(page)).toBeVisible();
    expect(server.requests.slice(before)).toEqual([]);
    await accepted(page);
    await there();
  };

  await test.step(`/?room=${ROOM_ID} waits for the answer, then goes on to where it was going`, () => arrive(`/?room=${ROOM_ID}`, () => expect(asked(page)).toBeVisible()));
  await test.step(`/pixel?room=${ROOM_ID} waits for the answer, then goes on to where it was going`, () => arrive(`/pixel?room=${ROOM_ID}`, () => expect(asked(page)).toBeVisible()));
  await test.step('/?reset=tok waits for the answer, then goes on to where it was going', () => arrive('/?reset=tok', () => expect(shown(page, 'reset')).toBeVisible()));
  await test.step('/?verified=1 waits for the answer, then goes on to where it was going', () => arrive('/?verified=1', () => expect(shown(page, 'lobby').locator('p.notice')).toBeVisible()));
  await test.step('/?social=two-factor waits for the answer, then goes on to where it was going', () => arrive('/?social=two-factor', () => expect(shown(page, 'two-factor')).toBeVisible()));
  await test.step('/social/sign-in waits for the answer, then goes on to where it was going', () => arrive('/social/sign-in', () => expect(shown(page, 'sign-in')).toBeVisible()));
});

test('a host\'s reload from a session before the question keeps the room, unasked; the next plain load asks', async ({ page: host }) => {
  const room = fakeRoom();
  await fakeServer(host);
  await host.goto('/');
  await openLobby(host);
  await accepted(host);
  const server = await goLive(host, room);
  host.on('dialog', (dialog) => dialog.accept());
  await host.evaluate((key) => localStorage.removeItem(key), CONSENT_KEY);   // what a session from before looks like
  await host.reload();
  await live(host);
  await expect(consent(host)).toHaveCount(0);
  await selected(host, 'ANSI');   // on their art
  expect(server.sent('POST', '/api/pass').length).toBeGreaterThan(0);
  await selected(host, 'Chat');   // the panel back on the room's chat, with End room in its header
  await expect(chat(host)).toBeVisible();
  await host.getByRole('button', { name: 'End room' }).click();
  await host.getByRole('dialog').getByRole('button', { name: 'End room' }).click();
  await expect.poll(() => store(host, 'room', (r) => r.role)).toBe(null);
  await selected(host, 'Social');   // out of the room, the lobby shows there
  await expect(consent(host)).toHaveCount(0);   // and doesn't ask, not in that load
  await host.reload();
  await openLobby(host);
  await expect(consent(host)).toBeVisible();
});

test('in a window too short for it, the modal scrolls and its buttons stay reachable', async ({ page }) => {
  await fakeServer(page);
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.goto('/');
  await openLobby(page);
  await expect(accept(page)).toBeInViewport({ ratio: 1 });
  await expect(notNow(page)).toBeInViewport({ ratio: 1 });
  await expect(agree(page)).toBeInViewport({ ratio: 1 });
  const body = consent(page).getByRole('region', { name: 'Privacy and community information for Social rooms' });
  const scrolls = await body.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);
  await body.focus();
  await page.keyboard.press('End');
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test('a narrow screen asks first too: an address for SOCIAL opens the panel over the art, with the question', async ({ page }) => {
  await fakeServer(page);
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto('/social');
  await expect(consent(page)).toBeVisible();
  await expect(page.locator('.side-panel')).toHaveCSS('position', 'fixed');
});
