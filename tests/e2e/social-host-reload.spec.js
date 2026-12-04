// A host's reload keeps the room: it comes back at the same address with its art, chat and numbers, the
// watchers wait and see it, and a room that ended meanwhile says so. Every reload accepts the page-closing prompt.
import { test, expect, tab, store, chars, editAt, settled, autosaved } from './support.js';
import { fakeRoom, fakeServer, member, ROOM_ID, ARTIST, shown, tile, goLive, watching, selected, addressIs, asked, chat, outOfRoom, live, joins, invitedPage, invitation, mayDraw as mayDrawOf, openLobby, openStats } from './social-support.js';

const NUMBERS = ['Here now', 'Max', 'Total', 'Messages'];
const hosts = (room) => room.from('host').filter((m) => m.type === 'host').length;
const messages = (page) => chat(page).getByRole('log').locator('.message');
const joined = (page) => chat(page).getByRole('log').locator('.presence').filter({ hasText: 'joined' });

async function say(page, text) {
  const box = chat(page).getByRole('textbox', { name: 'Message' });
  await box.fill(text);
  await box.press('Enter');
}

// The host's numbers, read in Settings and stats (closed again after).
async function numbers(host) {
  await openStats(host);
  const read = {};
  for (const label of NUMBERS) read[label] = await tile(shown(host, 'host-room'), label).textContent();
  await host.keyboard.press('Escape');
  await expect(shown(host, 'host-room')).toHaveCount(0);
  return read;
}

// The side panel's tabs. A reload shows the one that showed before it, and keeps a fold.
const panelTab = (page, name) => page.locator('.side-panel').getByRole('tab', { name });
const chatShows = (page) => expect(panelTab(page, /^Chat/)).toHaveAttribute('aria-selected', 'true');
const toast = (page) => page.locator('.app-toast');
const lobbyNotice = (page) => shown(page, 'lobby').locator('p.notice');
const reconnecting = (watcher) => shown(watcher, 'watch-room').locator('p.status:not(.unseen)');   // the host coming back, said

// Hosting on PIXEL with a message said; the page-closing prompt is accepted.
async function hostingOnPixel(host, room, options) {
  const server = await goLive(host, room, options);
  await say(host, 'hello room');
  await expect(messages(host)).toHaveCount(1);
  await tab(host, 'PIXEL').click();
  await addressIs(host, `/pixel?room=${ROOM_ID}`);
  await autosaved(host);   // its tests reload
  host.on('dialog', (dialog) => dialog.accept());
  return server;
}

// Hosting on PIXEL with a message said, the host's page reloading (or going to the plain address) in each step: the
// chat checked before the side panel's step leaves LAYERS showing; the room gone last, as it ends it.
test('a host\'s reload keeps the room: its art, chat and numbers, a second reload while reconnecting, the plain address, the side panel, and a room gone meanwhile', async ({ page: host }) => {
  const room = fakeRoom();
  await hostingOnPixel(host, room);
  await test.step('a host\'s reload keeps the room: its art, chat and numbers, at the same address and tab', async () => {
    const art = await chars(host, 0, 0, 20);
    const liveSince = await store(host, 'room', (r) => r.session.liveSince);
    const before = await numbers(host);

    await host.reload();
    await live(host);
    await addressIs(host, `/pixel?room=${ROOM_ID}`);
    await selected(host, 'PIXEL');
    await expect(asked(host)).toHaveCount(0);
    expect(joins(room)).toBe(0);
    await expect.poll(() => hosts(room)).toBe(2);
    expect(await chars(host, 0, 0, 20)).toBe(art);
    await chatShows(host);
    await expect(messages(host)).toHaveCount(1);
    await expect(messages(host).first()).toContainText('hello room');
    expect(await store(host, 'room', (r) => r.session.liveSince)).toBe(liveSince);
    await expect.poll(() => numbers(host)).toEqual(before);
    expect(await store(host, 'room', (r) => r.role)).toBe('host');
  });
  await test.step('reloading again while reconnecting comes back the same', async () => {
    const liveSince = await store(host, 'room', (r) => r.session.liveSince);
    const art = await chars(host, 0, 0, 20);
    let slow = true;   // who you are is slow to answer, so the room is still reconnecting
    await host.route(/\/api\/(me|pass)$/, async (route) => {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fallback();
    });

    await host.reload();
    await expect.poll(() => store(host, 'room', (r) => r.status)).toBe('reconnecting');
    await host.reload();
    await expect.poll(() => store(host, 'room', (r) => r.status)).toBe('reconnecting');
    slow = false;
    await live(host);
    await addressIs(host, `/pixel?room=${ROOM_ID}`);
    await selected(host, 'PIXEL');
    expect(joins(room)).toBe(0);
    expect(await store(host, 'room', (r) => r.session.liveSince)).toBe(liveSince);
    expect(await chars(host, 0, 0, 20)).toBe(art);
    await chatShows(host);
    await expect(messages(host)).toHaveCount(1);
  });
  await test.step('the site\'s plain address in the hosting tab mounts, asks nothing and is still hosting', async () => {

    await host.goto('/');
    await live(host);
    await expect(asked(host)).toHaveCount(0);
    await expect(host.getByRole('dialog', { name: 'End this room?' })).toHaveCount(0);
    await expect.poll(() => new URL(host.url()).search).toContain(`room=${ROOM_ID}`);
    expect(await store(host, 'room', (r) => [r.role, r.id])).toEqual(['host', ROOM_ID]);
    expect(joins(room)).toBe(0);
  });
  await test.step('a host\'s reload shows the side panel as it was: CHAT stays CHAT, LAYERS stays LAYERS, and a fold stays folded', async () => {
    await chatShows(host);
    await host.reload();
    await live(host);
    await chatShows(host);
    await expect(messages(host)).toHaveCount(1);

    await panelTab(host, 'Layers').click();
    await host.reload();
    await live(host);
    await expect(panelTab(host, 'Layers')).toHaveAttribute('aria-selected', 'true');
    await expect(panelTab(host, /^Chat/)).toHaveAttribute('aria-selected', 'false');

    await host.getByRole('button', { name: 'Collapse panel' }).click();
    await host.reload();
    await live(host);
    await expect(host.getByRole('button', { name: 'Expand panel' })).toBeVisible();
    await expect(host.locator('.side-panel')).toBeHidden();
    await host.getByRole('button', { name: 'Expand panel' }).click();
    await expect(panelTab(host, 'Layers')).toHaveAttribute('aria-selected', 'true');
  });
  await test.step('a room gone while away: a notice, the art stays, the address loses ?room=', async () => {
    room.hostWaitMs = 0;   // the room doesn't wait for this reload
    await tab(host, 'PIXEL').click();
    const art = await chars(host, 0, 0, 20);

    await host.reload();
    await expect(toast(host)).toBeVisible();   // a toast, and the lobby's notice
    await addressIs(host, '/pixel');
    await selected(host, 'PIXEL');
    await outOfRoom(host);
    await expect.poll(() => chars(host, 0, 0, 20)).toBe(art);   // the reload's autosave brings it back; the notice can come first
    expect(await store(host, 'social', (s) => s.notice)).not.toBe(null);
    await openLobby(host);
    await expect(lobbyNotice(host)).toBeVisible();
  });
});

test('the watcher stays through it: a reconnecting status during the reload, then the art, no second join, the edits after, one joined line', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  host.on('dialog', (dialog) => dialog.accept());
  await expect(joined(host)).toHaveCount(1);
  const cells = (page) => store(page, 'room', (r) => r.art?.cells.map((c) => c.char).join('') ?? null);
  let release = null;
  const held = new Promise((resolve) => { release = resolve; });
  await host.route(/\/api\/me$/, async (route) => {   // who you are is held, so the host's return is too
    await held;
    await route.fallback().catch(() => {});   // the page may have gone on by now
  });

  await host.reload();
  await expect(reconnecting(watcher)).toBeVisible();
  await expect(watcher.getByLabel('The room\'s art')).toBeVisible();   // the art as it was
  release();
  await live(host);
  await expect(reconnecting(watcher)).toHaveCount(0);
  await expect.poll(() => store(watcher, 'room', (r) => r.status)).toBe('live');
  await expect.poll(() => hosts(room)).toBe(2);
  expect(joins(room)).toBe(1);
  expect(await store(watcher, 'room', (r) => r.role)).toBe('watch');
  await expect(watcher.getByLabel('The room\'s art')).toBeVisible();

  await tab(host, 'ANSI').click();
  await editAt(host, 3, 2);
  await host.keyboard.type('Z');
  const at = await store(host, 'project', (p) => 2 * p.cols + 3);
  await expect.poll(async () => (await cells(watcher))?.[at]).toBe('Z');
  await chatShows(host);
  await expect(joined(host)).toHaveCount(1);
  await expect(chat(watcher).getByRole('log').locator('p.joined')).toHaveCount(1);
  await expect(joined(watcher)).toHaveCount(0);
});

test('closing the host\'s page ends the room for the watcher after the wait', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 3000 });
  const watcher = await watching(host, context, room);
  host.on('dialog', (dialog) => dialog.accept());

  await host.close({ runBeforeUnload: true });
  await expect.poll(() => host.isClosed()).toBe(true);   // the close returns before the page has gone
  await expect(reconnecting(watcher)).toBeVisible();   // the room outlasts the close
  await expect(toast(watcher)).toHaveCount(0);
  await expect(toast(watcher)).toBeVisible({ timeout: 10_000 });   // that it ended
  await outOfRoom(watcher);
});

test('signed out while away: no room, no notice', async ({ page: host }) => {
  const room = fakeRoom();
  const server = await hostingOnPixel(host, room);
  const art = await chars(host, 0, 0, 20);
  server.me = null;   // /api/me answers 401 and /api/pass a guest pass

  await host.reload();
  await outOfRoom(host);
  await addressIs(host, '/pixel');
  await selected(host, 'PIXEL');
  expect(await store(host, 'social', (s) => s.notice)).toBe(null);
  await expect(toast(host)).toHaveCount(0);
  expect(await chars(host, 0, 0, 20)).toBe(art);
  expect(joins(room)).toBe(0);
});

test('a duplicated tab takes the room, and the older tab stops', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await tab(host, 'PIXEL').click();
  await addressIs(host, `/pixel?room=${ROOM_ID}`);
  host.on('dialog', (dialog) => dialog.accept());
  const art = await chars(host, 0, 0, 20);
  await fakeServer(context, { me: member(), room });   // for the copy, which is there before a page could be given routes

  // window.open copies sessionStorage, and with it the record of the room.
  const [copy] = await Promise.all([context.waitForEvent('page'), host.evaluate(() => window.open(location.href))]);
  await copy.waitForFunction(() => document.querySelector('#phosphor')?.__vue_app__);
  await live(copy);
  await expect.poll(() => hosts(room)).toBe(2);
  await expect(toast(host)).toBeVisible();   // a toast, and the lobby's notice
  await expect(lobbyNotice(host)).toBeVisible();
  await outOfRoom(host);
  expect(await chars(host, 0, 0, 20)).toBe(art);
  expect(await store(copy, 'room', (r) => r.role)).toBe('host');

  await tab(copy, 'ANSI').click();
  await editAt(copy, 3, 2);
  await copy.keyboard.type('Z');
  const at = await store(copy, 'project', (p) => 2 * p.cols + 3);
  const cells = (page) => store(page, 'room', (r) => r.art?.cells.map((c) => c.char).join('') ?? null);
  await expect.poll(async () => (await cells(watcher))?.[at]).toBe('Z');
});

// The tall art, in a window small enough to scroll, with a watcher; the page-closing prompt is accepted.
async function hostingTallArt(host, context, room) {
  await host.setViewportSize({ width: 900, height: 500 });
  const watcher = await watching(host, context, room, { image: 'images/tall.png' });
  host.on('dialog', (dialog) => dialog.accept());
  return watcher;
}

// The open art tab zoomed by a Ctrl+wheel, and scrolled so `col`, `line` is its top-left cell, on the cell's edge: a
// view part way into a cell comes back at that edge, which can show a column or line more (`into`, of a line
// past the edge, is that view: its first whole line is the next).
async function zoomAndScroll(host, deltaY, col, line, into = 0) {
  const display = host.locator('.display');
  const box = await host.locator('article:has(.display)').last().boundingBox();
  await host.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await host.keyboard.down('Control');
  await host.mouse.wheel(0, deltaY);
  await host.keyboard.up('Control');
  await expect.poll(() => store(host, 'workspace', (w) => w.viewTab === 'output' ? w.ansiViewZoom !== 1 : w.inputView.zoom !== 5)).toBe(true);
  const size = await store(host, 'project', (p) => [p.cols, Math.ceil(p.rows / 2)]);
  await display.evaluate((el, [cols, lines, col, line]) => {
    const article = el.closest('article'), s = el.getBoundingClientRect(), v = article.getBoundingClientRect();
    article.scrollLeft += col * (s.width - 2 * el.clientLeft) / cols - (v.left + article.clientLeft - s.left - el.clientLeft);
    article.scrollTop += line * (s.height - 2 * el.clientTop) / lines - (v.top + article.clientTop - s.top - el.clientTop);
  }, [...size, col, line + into]);
  await expect.poll(() => store(host, 'workspace', (w) => [w.sharedView.col, w.sharedView.row])).toEqual([col, line + Math.ceil(into)]);
}

const shared = (page) => store(page, 'workspace', (w) => w.sharedView);

// What the watcher's host box is from here on, each change of it.
const boxesFrom = (watcher) => store(watcher, 'room', (r) => {
  window.boxes = [];
  r.$subscribe(() => {
    const box = JSON.stringify(r.hostView);
    if (window.boxes.at(-1) !== box) window.boxes.push(box);
  });
});

// Hosting tall art in a small window, with a watcher: each view's step, ANSI, PIXEL, SAUCE, and part way into a cell
// in ANSI and PIXEL. Each starts its tab at its first zoom, as a wheel's zoom adds to the last, and counts the host's
// returns from its own.
test('a host\'s reload comes back to each view as it was, and the watcher\'s host box with it: ANSI, PIXEL, SAUCE, and part way into a cell', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await hostingTallArt(host, context, room);
  // A tab shown at its first zoom, measured there.
  const unzoomed = async (label) => {
    await store(host, 'workspace', (w) => { w.ansiZoom = 1; w.editZoom = 5; });
    await tab(host, label).click();
    await expect.poll(() => store(host, 'workspace', (w) => (w.viewTab === 'output' ? w.ansiViewZoom : w.inputView.zoom))).toBe(label === 'ANSI' ? 1 : 5);
  };
  await test.step('a host scrolled and zoomed in ANSI comes back to the same view, and the watcher\'s host box doesn\'t move', async () => {
    await unzoomed('ANSI');
    await zoomAndScroll(host, 30, 0, 200);
    const before = await shared(host);
    expect(before.row).toBeGreaterThan(0);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    await boxesFrom(watcher);

    const returns = hosts(room);
    await host.reload();
    await live(host);
    await expect.poll(() => hosts(room)).toBe(returns + 1);
    await addressIs(host, `/ansi?room=${ROOM_ID}`);
    await expect.poll(() => shared(host)).toEqual(before);
    await settled(host);
    expect(await shared(host)).toEqual(before);
    expect(await store(host, 'workspace', (w) => w.viewToRestore)).toBe(null);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    expect((await watcher.evaluate(() => window.boxes)).filter((box) => box !== JSON.stringify(before))).toEqual([]);
  });
  await test.step('a host scrolled and zoomed in PIXEL comes back to the same view, and the watcher\'s host box doesn\'t move', async () => {
    await unzoomed('PIXEL');
    await zoomAndScroll(host, -100, 7, 200);
    const before = await shared(host);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    await boxesFrom(watcher);
    const zoom = await store(host, 'workspace', (w) => w.editZoom);

    const returns = hosts(room);
    await host.reload();
    await live(host);
    await expect.poll(() => hosts(room)).toBe(returns + 1);
    await addressIs(host, `/pixel?room=${ROOM_ID}`);
    await selected(host, 'PIXEL');
    await expect.poll(() => shared(host)).toEqual(before);
    await settled(host);
    expect(await shared(host)).toEqual(before);
    expect(await store(host, 'workspace', (w) => [w.editZoom, w.viewToRestore])).toEqual([zoom, null]);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    expect((await watcher.evaluate(() => window.boxes)).filter((box) => box !== JSON.stringify(before))).toEqual([]);
  });
  await test.step('reloaded on SAUCE, watchers keep the view; going to ANSI opens at it', async () => {
    await unzoomed('ANSI');
    await zoomAndScroll(host, 30, 0, 200);
    const before = await shared(host);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    await tab(host, 'SAUCE').click();
    await boxesFrom(watcher);

    const returns = hosts(room);
    await host.reload();
    await live(host);
    await expect.poll(() => hosts(room)).toBe(returns + 1);
    await addressIs(host, `/sauce?room=${ROOM_ID}`);
    await selected(host, 'SAUCE');
    expect(await shared(host)).toEqual(before);
    await expect.poll(() => store(watcher, 'room', (r) => r.hostView)).toEqual(before);
    expect((await watcher.evaluate(() => window.boxes)).filter((box) => box !== JSON.stringify(before))).toEqual([]);

    await tab(host, 'ANSI').click();
    await expect.poll(() => store(host, 'workspace', (w) => w.viewToRestore)).toBe(null);
    await settled(host);
    expect(await shared(host)).toEqual(before);
    expect(await store(watcher, 'room', (r) => r.hostView)).toEqual(before);
  });
  for (const [label, wheel, address] of [['ANSI', 30, 'ansi'], ['PIXEL', 100, 'pixel']]) {
    await test.step(`a view part way into a cell in ${label} comes back with the same first cell and a box at most a cell different`, async () => {
      await unzoomed(label);
      await zoomAndScroll(host, wheel, 0, 200, 0.4);
      const before = await shared(host);

      await host.reload();
      await live(host);
      await addressIs(host, `/${address}?room=${ROOM_ID}`);
      await expect.poll(() => store(host, 'workspace', (w) => w.viewToRestore)).toBe(null);
      await settled(host);
      const after = await shared(host);
      expect([after.col, after.row, after.zoom]).toEqual([before.col, before.row, before.zoom]);
      expect(Math.abs(after.cols - before.cols)).toBeLessThanOrEqual(1);
      expect(Math.abs(after.rows - before.rows)).toBeLessThanOrEqual(1);
    });
  }
});

// A host's reload in a room that draws together, and a host whose room moved on while it was away.
const ARTIST_STROKE_WAIT = { timeout: 20_000, intervals: [100] };
const claimsSub = (pass) => JSON.parse(Buffer.from(pass.split('.')[0], 'base64url')).sub;
const artistPage = async (context, host, room) => {
  const page = await invitedPage(context, host, room);
  await invitation(page).getByRole('button', { name: 'Accept' }).click();
  await mayDrawOf(page).toBe(true);
  await settled(page);
  return page;
};
const typeAt = async (page, col, row, text) => {
  await editAt(page, col, row);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
};
const edits = (page) => store(page, 'project', (p) => JSON.stringify([...p.editCells].sort(([a], [b]) => (a < b ? -1 : 1))));
const keptLedgerN = (page) => page.evaluate((id) => new Promise((resolve, reject) => {
  const open = indexedDB.open('phosphor-room-ledgers', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('rooms', { keyPath: 'id' }).createIndex('at', 'at');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const get = open.result.transaction('rooms').objectStore('rooms').get(id);
    get.onsuccess = () => { open.result.close(); resolve(get.result?.kept.n ?? null); };
  };
}), ROOM_ID);

// One host and an artist; the host's page reloads in each step, the leaving question accepted by the one handler. No
// strokes lost first, while the room waits for the host; then the room's wait cut short, so the role moves.
test('a host\'s reload with an artist drawing: no strokes lost while the artist is ahead of autosave, and back as an artist once the role has moved', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const artist = await artistPage(context, host, room);
  host.on('dialog', (dialog) => dialog.accept());
  await test.step('a host reloading while an artist is ahead of autosave loses no strokes', async () => {
    await tab(host, 'ANSI').click();
    await settled(host);
    await typeAt(host, 1, 1, 'h');
    await expect.poll(() => chars(artist, 1, 1, 1)).toBe('h');
    const n = await store(host, 'project', (p) => p._ledger.n);
    await expect.poll(() => keptLedgerN(host), ARTIST_STROKE_WAIT).toBe(n);   // the ledger has this much

    // The artist's strokes reach the host, and the host goes before anything writes them down.
    await typeAt(artist, 20, 12, 'abc');
    await expect.poll(() => chars(host, 12, 20, 22)).toBe('abc');
    await host.reload();
    await live(host);

    await expect.poll(() => chars(host, 12, 20, 22), ARTIST_STROKE_WAIT).toBe('abc');
    expect(await chars(host, 1, 1, 1)).toBe('h');
    await expect.poll(() => store(host, 'drawing', (d) => d.paused), ARTIST_STROKE_WAIT).toBe(false);
    await expect.poll(() => store(artist, 'drawing', (d) => d.paused), ARTIST_STROKE_WAIT).toBe(false);
    await expect(async () => expect(await edits(artist)).toBe(await edits(host))).toPass({ timeout: 10_000 });

    // The host's undo came through it, and both draw on.
    expect(await store(host, 'project', (p) => p.canUndo)).toBe(true);
    await tab(host, 'ANSI').click();
    await settled(host);
    await host.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => chars(artist, 1, 1, 1), ARTIST_STROKE_WAIT).not.toBe('h');
    await typeAt(artist, 3, 3, 'z');
    await typeAt(host, 4, 4, 'y');
    await expect(async () => expect(await edits(artist)).toBe(await edits(host))).toPass(ARTIST_STROKE_WAIT);
    expect(await store(host, 'drawing', (d) => d.notice)).toBe(null);
  });
  await test.step('a host returning after the role moved comes back as an artist with their stale record gone', async () => {
    room.hostWaitMs = 100;   // the role moves while the host is away
    await typeAt(artist, 1, 1, 'a');
    await expect.poll(() => chars(host, 1, 1, 1)).toBe('a');
    let release = null;
    const held = new Promise((resolve) => { release = resolve; });
    await host.route(/\/api\/me$/, async (route) => {
      await held;
      await route.fallback().catch(() => {});
    });
    await host.reload();
    await expect.poll(() => store(artist, 'room', (r) => r.role), ARTIST_STROKE_WAIT).toBe('host');
    await typeAt(artist, 2, 2, 'b');
    release();
    await expect.poll(() => room.received.some((r) => r.msg.type === 'join' && !r.msg.password && r.from !== null && r.msg.pass && claimsSub(r.msg.pass) === 'u_1'), ARTIST_STROKE_WAIT).toBe(true);
    await expect.poll(() => store(host, 'room', (r) => r.role), ARTIST_STROKE_WAIT).toBe('watch');
    expect(await host.evaluate(() => sessionStorage.getItem('phosphor-hosting'))).toBe(null);
    await mayDrawOf(host).toBe(true);
    await expect(async () => expect(await edits(host)).toBe(await edits(artist))).toPass(ARTIST_STROKE_WAIT);
    await tab(host, 'ANSI').click();
    await settled(host);
    await typeAt(host, 3, 3, 'c');
    await expect.poll(() => chars(artist, 3, 3, 3), ARTIST_STROKE_WAIT).toBe('c');

    // Its next reload comes back into the room too, as an artist.
    await host.reload();
    await mayDrawOf(host).toBe(true);
    await expect.poll(() => chars(host, 2, 2, 2), ARTIST_STROKE_WAIT).toBe('b');
  });
});

test('a former host refused on the way back in keeps its art, and is told so', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const artist = await artistPage(context, host, room);
  await typeAt(artist, 1, 1, 'a');
  await expect.poll(() => chars(host, 1, 1, 1)).toBe('a');
  room.refusing = 'full';
  await store(host, 'drawing', `(d) => d.makeHost('${ARTIST.id}')`);
  await expect.poll(() => store(artist, 'room', (r) => r.role), ARTIST_STROKE_WAIT).toBe('host');
  await expect.poll(() => store(host, 'room', (r) => r.role), ARTIST_STROKE_WAIT).toBe(null);
  expect(await chars(host, 1, 1, 1)).toBe('a');
  await expect(toast(host)).toBeVisible();   // a toast, and the lobby's notice
  await expect(lobbyNotice(host)).toBeVisible();
});
