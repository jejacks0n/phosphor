// A host whose tab closed goes back to the room from a new tab in the same browser: the lobby's card or a plain
// line offers it, or the question a link asks, and pressing it reloads the tab into the room as a host's reload would.
import { test, expect, tab, store, chars, editAt, settled, openApp, otherBrowser } from './support.js';
import { fakeRoom, fakeServer, member, ROOM_ID, shown, goLive, chat, live, joins, artistPage, asked, mayDraw as mayDrawOf, openLobby } from './social-support.js';

const BACK = 'Back to your room';
const LOOKS = 4500;   // long enough for two looks to have passed
const OFFERED = 15_000;   // how long an offer that's coming may take on a busy machine; a wait for one that isn't stays LOOKS

const listing = () => [{ id: ROOM_ID, name: 'neon harbor', host: 'ansi-fan', count: 0, max: 12, allowGuests: true, signal: null, liveSince: Date.now(), thumbnail: null, blockedInside: false }];
const card = (page) => shown(page, 'lobby').getByRole('article').filter({ hasText: 'neon harbor' });
const back = (page) => page.getByRole('button', { name: BACK });
const chatTab = (page) => page.locator('.side-panel').getByRole('tab', { name: 'Chat' });

// The same browser's next tab, signed in as `me`, on the lobby.
async function newTab(context, room, { me = member(), rooms = listing(), open = async (page) => { await page.goto('/'); } } = {}) {
  const page = await context.newPage();
  await fakeServer(page, { me, room, rooms });
  page.on('dialog', () => { throw new Error('Going back asked about leaving the page'); });
  await open(page);
  await openLobby(page);
  return page;
}

async function say(page, text) {
  const box = chat(page).getByRole('textbox', { name: 'Message' });
  await box.fill(text);
  await box.press('Enter');
  await expect(chat(page).getByRole('log').locator('.message')).toHaveCount(1);
}

// Long enough for the regular keep to have written what just changed.
const kept = (page) => page.waitForTimeout(1500);

// Pressed, and the tab has reloaded.
const press = (page, button) => Promise.all([page.waitForEvent('load'), button.click()]);

// Back to your room on the lobby's card, then from a link: each goes back from the tab the step before went back in,
// closed in its turn, so the room is set up once.
test('Back to your room from the card and from a link: each a host\'s reload', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  await say(host, 'hello room');
  await kept(host);
  const art = await chars(host, 0, 0, 20);
  await host.close();
  let again;
  await test.step('a closed tab\'s room: its card offers Back to your room in Join\'s place, and pressing it is a host\'s reload', async () => {
    again = await newTab(context, room);
    await expect(back(again)).toBeVisible({ timeout: OFFERED });
    await expect(card(again).getByRole('button', { name: BACK })).toHaveClass(/primary/);
    await expect(card(again).getByRole('button', { name: /^Join/ })).toHaveCount(0);

    await press(again, back(again));
    await live(again);
    expect(await store(again, 'room', (r) => r.role)).toBe('host');
    expect(await chars(again, 0, 0, 20)).toBe(art);
    await expect(chatTab(again)).toHaveAttribute('aria-selected', 'true');   // in the room: the panel on its chat
    await expect(chat(again).getByRole('log').locator('.message').first()).toContainText('hello room');
    expect(joins(room)).toBe(0);
    await expect(back(again)).toHaveCount(0);
  });
  await test.step('a link to your own room offers it as well as the question', async () => {
    await kept(again);
    await again.close();

    const link = await context.newPage();
    await fakeServer(link, { me: member(), room, rooms: [] });
    await link.goto(`/?room=${ROOM_ID}`);
    await expect(asked(link)).toBeVisible();
    await expect(asked(link).getByRole('button', { name: BACK })).toBeVisible({ timeout: OFFERED });
    await expect(asked(link).getByRole('button', { name: 'Join', exact: true })).toBeVisible();
    await press(link, asked(link).getByRole('button', { name: BACK }));
    await live(link);
    expect(await store(link, 'room', (r) => r.role)).toBe('host');
    await expect(asked(link)).toHaveCount(0);
    expect(joins(room)).toBe(0);
  });
});

test('a room that isn\'t listed is offered in a line at the top of the lobby', async ({ page: host, context }) => {
  const room = fakeRoom({ password: 'a good password' });
  await goLive(host, room, { password: 'a good password' });
  await kept(host);
  await host.close();

  const again = await newTab(context, room, { rooms: [] });
  await expect(back(again)).toBeVisible({ timeout: OFFERED });
  await expect(shown(again, 'lobby').locator('p.yours')).toContainText('neon harbor');
  await press(again, back(again));
  await live(again);
  expect(await store(again, 'room', (r) => [r.role, r.hasPassword])).toEqual(['host', true]);
  expect(room.from('host').filter((m) => m.type === 'host')).toHaveLength(2);
});

// A tab with unsaved art of its own goes back in, then closes with the room's wait cut short, and Back from the next
// tab is pressed once the room is over: the room ending last, as it can only happen once.
test('Back to your room over unsaved art, then pressed once the room is over', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const art = await chars(host, 0, 0, 20);
  await kept(host);
  await host.close();
  let again;
  await test.step('unsaved art in the new tab: it says it\'s replaced, on the card and as its Back to your room\'s description, and what was open stays in the browser\'s list', async () => {
    again = await newTab(context, room, { open: (page) => openApp(page, 'images/gradient.png') });
    const own = await store(again, 'project', (p) => p.documentId);
    await tab(again, 'ANSI').click();
    await editAt(again, 3, 3);
    await again.keyboard.type('m');
    await openLobby(again);
    await expect(card(again).locator('.reason')).toBeVisible({ timeout: OFFERED });
    await expect(card(again).getByRole('button', { name: BACK })).toHaveAccessibleDescription(/\S/, { timeout: OFFERED });
    await press(again, back(again));
    await live(again);
    expect(await store(again, 'project', (p) => p.documentId)).not.toBe(own);
    expect(await chars(again, 0, 0, 20)).toBe(art);
    const documents = await again.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open('phosphor-autosave', 1);
      open.onsuccess = () => {
        const all = open.result.transaction('documents').objectStore('documents').getAllKeys();
        all.onsuccess = () => { open.result.close(); resolve(all.result); };
      };
    }));
    expect(documents).toContain(own);
  });
  await test.step('pressed once the room is over: it says so, and it isn\'t offered again', async () => {
    room.hostWaitMs = 500;   // read as the host's tab closes: the room is over by the time Back is pressed
    await kept(again);
    await again.close();
    const over = await newTab(context, room);
    await expect(back(over)).toBeVisible({ timeout: OFFERED });
    await press(over, back(over));
    await expect(over.locator('.app-toast')).toBeVisible();   // a toast, and the lobby's notice
    await openLobby(over);
    await expect(shown(over, 'lobby').getByRole('button', { name: /^Join/ })).toBeVisible();
    await expect(shown(over, 'lobby').locator('p.notice')).toBeVisible();
    expect(await store(over, 'room', (r) => r.role)).toBe(null);
    await over.waitForTimeout(LOOKS);
    await expect(back(over)).toHaveCount(0);
  });
});

// An artist in the room: the host goes back in while they wait, then closes again with a wait that runs out, and
// pressing Back after the role moved to the artist comes last, as the host is no longer the host after it.
test('Back to your room with an artist in the room, then after the role moved to them', async ({ page: host, context, browser }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const artist = await artistPage(await otherBrowser(browser), host, room);   // their own browser
  await kept(host);
  await host.close();
  let again;
  await test.step('with an artist in the room, they wait and then draw on with the host back', async () => {
    await expect.poll(() => store(artist, 'drawing', (d) => d.paused)).toBe(true);

    again = await newTab(context, room);
    await expect(back(again)).toBeVisible({ timeout: OFFERED });
    await press(again, back(again));
    await live(again);
    await expect.poll(() => store(artist, 'drawing', (d) => d.paused), { timeout: 15_000 }).toBe(false);
    await settled(again);
    expect(await store(again, 'drawing', (d) => d.artists.length)).toBe(1);
    expect(await store(artist, 'room', (r) => r.role)).toBe('watch');
  });
  await test.step('pressed after the role moved: back in as an artist, and the chat says so', async () => {
    room.hostWaitMs = 2000;   // read as the host's tab closes: the artist is made host after it
    await kept(again);
    await again.close();
    const moved = await newTab(context, room);
    await expect(back(moved)).toBeVisible({ timeout: OFFERED });
    await expect.poll(() => store(artist, 'room', (r) => r.role), { timeout: 10_000 }).toBe('host');
    await press(moved, back(moved));
    await expect.poll(() => store(moved, 'room', (r) => r.role), { timeout: 10_000 }).toBe('watch');
    await expect(chatTab(moved)).toHaveAttribute('aria-selected', 'true');
    await expect(chat(moved).locator('.drawing-notice')).toBeVisible();
    await mayDrawOf(moved).toBe(true);
  });
});

test.describe(() => {
  test.use({ consented: false });
  test('a closed tab\'s old copy goes from the disk when the app next starts, before anything from SOCIAL', async ({ page }) => {
    await page.goto('/');
    const rows = (fill) => page.evaluate((fill) => new Promise((resolve, reject) => {
      const open = indexedDB.open('phosphor-host-records', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('rooms', { keyPath: 'id' });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('rooms', 'readwrite'), rooms = tx.objectStore('rooms');
        if (fill) rooms.put({ id: 'old', sub: 'u_1', at: 0, record: '{}' });
        const all = rooms.getAllKeys();
        tx.oncomplete = () => { open.result.close(); resolve(all.result); };
      };
    }), fill);
    expect(await rows(true)).toEqual(['old']);
    await page.reload();
    await expect.poll(() => rows(false)).toEqual([]);
  });
});
