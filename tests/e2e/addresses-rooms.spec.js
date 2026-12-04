// The room you're watching in the address: Back, Forward and reload, with a real history (its entries'
// marks are what tell your own room from a link).
import { test, expect, tab, store, startScreen } from './support.js';
import { fakeRoom, ROOM_ID, shown, goLive, watcherPage, followLink, joinFromCard, selected, addressIs, asked, chat, outOfRoom, live, joins } from './social-support.js';

const status = (page) => store(page, 'room', (r) => r.status);

// A host live in `room`, and a watcher on it from the lobby's card, with nothing of its own open: on the ROOM tab,
// at /room?room=.
async function watching(host, context, room) {
  await goLive(host, room);
  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);
  await addressIs(watcher, `/room?room=${ROOM_ID}`);
  return watcher;
}

test('a watcher reloading on the start screen is back in the room, unasked, still there', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await tab(watcher, 'PIXEL').click();   // nothing of the watcher's own open: the start screen
  await addressIs(watcher, `/?room=${ROOM_ID}`);

  await watcher.reload();
  await live(watcher);
  await expect(asked(watcher)).toHaveCount(0);
  await startScreen(watcher);
  await addressIs(watcher, `/?room=${ROOM_ID}`);
  expect(joins(room)).toBe(2);
});

test('a pasted /pixel?room=<id> asks first, with the lobby open; Not now leaves no ?room= and no socket', async ({ context }) => {
  const room = fakeRoom();
  const watcher = await watcherPage(context, room);
  await watcher.goto(`/pixel?room=${ROOM_ID}`);
  await expect(asked(watcher)).toBeVisible();
  await expect(shown(watcher, 'lobby')).toBeVisible();
  expect(room.received).toEqual([]);

  await asked(watcher).getByRole('button', { name: 'Not now' }).click();
  await expect(asked(watcher)).toHaveCount(0);
  await addressIs(watcher, '/');   // nothing open: the start screen
  await outOfRoom(watcher);
  expect(room.received).toEqual([]);
});

test('a followed link: Join, then Back leaves the room and lands on the start screen with the lobby, in Phosphor; Forward joins again, unasked', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room);
  await followLink(watcher);
  await live(watcher);
  await selected(watcher, 'ROOM');
  await addressIs(watcher, `/room?room=${ROOM_ID}`);

  await watcher.goBack();
  await addressIs(watcher, '/');
  await outOfRoom(watcher);
  await expect(tab(watcher, 'ROOM')).toHaveCount(0);
  await expect(shown(watcher, 'lobby')).toBeVisible();

  await watcher.goForward();
  await live(watcher);
  await expect(asked(watcher)).toHaveCount(0);
  await selected(watcher, 'ROOM');
  await addressIs(watcher, `/room?room=${ROOM_ID}`);
  expect(joins(room)).toBe(2);
});

test('exit, reload, Back onto the room\'s entry: not rejoined, ?room= gone', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await tab(watcher, 'PIXEL').click();
  await addressIs(watcher, `/?room=${ROOM_ID}`);
  await chat(watcher).getByRole('button', { name: 'Exit' }).click();
  await addressIs(watcher, '/');

  await watcher.reload();
  await addressIs(watcher, '/');
  await watcher.goBack();   // onto the join's entry, on ROOM: no room, so the start screen
  await addressIs(watcher, '/');
  await expect(tab(watcher, 'ROOM')).toHaveCount(0);
  await startScreen(watcher);
  await expect(asked(watcher)).toHaveCount(0);
  await outOfRoom(watcher);
  expect(joins(room)).toBe(1);
});

test('Forward onto a room that ended shows a notice in the lobby, and the entry loses ?room=', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await tab(watcher, 'PIXEL').click();
  await addressIs(watcher, `/?room=${ROOM_ID}`);
  await watcher.goBack();
  await watcher.goBack();
  await addressIs(watcher, '/');
  await outOfRoom(watcher);

  await store(host, 'room', (r) => r.endRoom());
  await expect.poll(() => store(host, 'room', (r) => r.role)).toBe(null);
  await watcher.evaluate(() => history.go(2));   // right onto the start screen's entry: the words aren't there
  await expect(shown(watcher, 'lobby').locator('p.notice')).toBeVisible();
  await addressIs(watcher, '/');
  await outOfRoom(watcher);
});

test('with no record, a host\'s reload lands where it was without ?room= and never joins', async ({ page: host }) => {
  const room = fakeRoom();
  await goLive(host, room);
  await addressIs(host, `/ansi?room=${ROOM_ID}`);
  await tab(host, 'PIXEL').click();
  await addressIs(host, `/pixel?room=${ROOM_ID}`);
  host.on('dialog', (dialog) => dialog.accept());   // the page-closing prompt
  await host.addInitScript(() => sessionStorage.removeItem('phosphor-hosting'));   // nothing kept to come back to

  await host.reload();
  await addressIs(host, '/pixel');
  await selected(host, 'PIXEL');
  await expect(asked(host)).toHaveCount(0);
  await outOfRoom(host);
  expect(room.received.filter((r) => r.msg.type === 'join')).toEqual([]);
});

for (const typed of ['garbage', 'a&room=b']) {
  test(`a typed ?room=${typed}: no socket, a notice, a clean address`, async ({ context }) => {
    const room = fakeRoom();
    const watcher = await watcherPage(context, room);
    await watcher.goto(`/pixel?room=${typed}`);
    await expect(shown(watcher, 'lobby').locator('p.notice')).toBeVisible();
    await expect(asked(watcher)).toHaveCount(0);
    await addressIs(watcher, '/');
    expect(room.received).toEqual([]);
  });
}

test('a link to a room you already left asks, by its address or an old #/ one', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await chat(watcher).getByRole('button', { name: 'Exit' }).click();
  await addressIs(watcher, '/');

  await watcher.goto(`/pixel?room=${ROOM_ID}`);
  await expect(asked(watcher)).toBeVisible();
  await asked(watcher).getByRole('button', { name: 'Not now' }).click();

  await watcher.goto('about:blank');
  await watcher.goto(`/#/ansi?room=${ROOM_ID}`);
  await expect(asked(watcher)).toBeVisible();
  expect(joins(room)).toBe(1);
});

test('with storage that can\'t be read, reloading on an entry of yours doesn\'t join', async ({ page: host, context }) => {
  const room = fakeRoom();
  const watcher = await watching(host, context, room);
  await watcher.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function getItem(key) {
      if (key === 'phosphor-left-rooms') throw new Error('no storage');
      return read.call(this, key);
    };
  });

  await watcher.reload();
  await addressIs(watcher, '/');
  await expect(asked(watcher)).toHaveCount(0);
  await outOfRoom(watcher);
  expect(joins(room)).toBe(1);
});

// Hosting: going live is a step (Set up your room's dialog closes onto the art tab, ANSI here), and Back past it asks. The browser has moved already by then, so while
// it asks the address is where Back was going; a refusal puts it back with no navigation of its own.
const endRoom = (page) => page.getByRole('dialog', { name: 'End this room?' });
const entry = (page) => page.evaluate(() => [history.state.position, history.length]);
const LIVE = `/ansi?room=${ROOM_ID}`;
// What the router does from here on: each navigation's address and how it failed (4 is refused by a guard).
const noteNavigations = (page) => page.evaluate(() => {
  window.navigated = [];
  document.querySelector('#phosphor').__vue_app__.config.globalProperties.$router.afterEach((to, from, failure) => window.navigated.push([to.fullPath, failure?.type ?? null]));
});
const navigated = (page) => page.evaluate(() => window.navigated);

// One room live, the host on PIXEL: Back past going live asks over PIXEL, then Back past several entries at once,
// whose End room comes last, as it ends the room (the step before's question answered Cancel first).
test('Back past going live from PIXEL: asked over PIXEL, and past several entries at once', async ({ page: host }) => {
  await goLive(host, fakeRoom());
  await addressIs(host, LIVE);
  await tab(host, 'PIXEL').click();
  await addressIs(host, `/pixel?room=${ROOM_ID}`);
  await test.step('going live is a step; Back past it from PIXEL asks over PIXEL', async () => {
    await host.goBack();   // from PIXEL to ANSI, still in the room: past nothing
    await addressIs(host, LIVE);
    await expect(endRoom(host)).toHaveCount(0);
    await host.goForward();
    await addressIs(host, `/pixel?room=${ROOM_ID}`);

    await host.evaluate(() => history.go(-2));
    await expect(endRoom(host)).toBeVisible();
    await selected(host, 'PIXEL');
  });
  await test.step('Back past several entries at once asks once: Cancel puts them all back, End lands where it was going', async () => {
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();   // the step before left it asking
    await addressIs(host, `/pixel?room=${ROOM_ID}`);
    const before = await entry(host);

    await host.evaluate(() => history.go(-3));   // PIXEL, ANSI live, Set up your room: the drawing before
    await expect(endRoom(host)).toBeVisible();
    await addressIs(host, '/ansi');
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();
    await addressIs(host, `/pixel?room=${ROOM_ID}`);
    await expect.poll(() => entry(host)).toEqual(before);
    await selected(host, 'PIXEL');
    expect(await status(host)).toBe('live');

    await host.evaluate(() => history.go(-3));
    await expect(endRoom(host)).toBeVisible();
    await endRoom(host).getByRole('button', { name: 'End room' }).click();
    await outOfRoom(host);
    await addressIs(host, '/ansi');
    await selected(host, 'ANSI');
    await expect(shown(host, 'lobby')).toBeVisible();   // in the side panel, where the chat was
  });
});

// One room live on ANSI, its End room asked again and again: End room's question opened first, then Forward while
// Back asks, each answered Cancel, which keeps the room and puts the address back; Cancel and then End room last, as
// it ends the room.
test('Back past going live on ANSI: the question already open, Forward while it asks, Cancel and then End room', async ({ page: host }) => {
  const room = fakeRoom();
  await goLive(host, room);
  await addressIs(host, LIVE);
  await test.step('Back with End room\'s question already open is one question, and one Cancel answers it', async () => {
    await chat(host).getByRole('button', { name: 'End room' }).click();
    await expect(endRoom(host)).toHaveCount(1);

    await host.goBack();
    await addressIs(host, '/social/start');   // it's asking for Back now
    await expect(endRoom(host)).toHaveCount(1);
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();
    await expect(endRoom(host)).toHaveCount(0);
    await addressIs(host, LIVE);
    expect(await status(host)).toBe('live');
  });
  await test.step('Forward pressed while it asks changes nothing: Cancel is still the way back', async () => {
    await host.goBack();
    await expect(endRoom(host)).toBeVisible();

    await host.evaluate(() => history.forward());
    await addressIs(host, '/social/start');
    await expect(endRoom(host)).toBeVisible();
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();
    await addressIs(host, LIVE);
    expect(await status(host)).toBe('live');
  });
  await test.step('Cancel: still live, URL unchanged, Back asks again', async () => {
    const before = await entry(host);
    await noteNavigations(host);

    await host.goBack();
    await expect(endRoom(host)).toBeVisible();
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();
    await expect(endRoom(host)).toHaveCount(0);
    await addressIs(host, LIVE);
    await expect.poll(() => entry(host)).toEqual(before);
    expect(await navigated(host)).toEqual([['/social/start', 4]]);   // refused, and putting it back is no navigation
    expect(await status(host)).toBe('live');
    await selected(host, 'ANSI');
    await expect(chat(host)).toBeVisible();
    expect(room.received.filter((r) => r.msg.type === 'end')).toEqual([]);

    await host.goBack();
    await expect(endRoom(host)).toBeVisible();
    await endRoom(host).getByRole('button', { name: 'End room' }).click();
    await addressIs(host, '/social/start');
    await outOfRoom(host);
    await expect(shown(host, 'start-room')).toBeVisible();
    await expect.poll(() => room.received.filter((r) => r.msg.type === 'end').length).toBe(1);
  });
});

for (const presses of [1, 3]) {
  test(`${presses} more Back pressed while it asks: one question, and its answer stands`, async ({ page: host }) => {
    await goLive(host, fakeRoom());
    await addressIs(host, LIVE);
    const before = await entry(host);
    const pressed = async () => {
      await host.goBack();
      await expect(endRoom(host)).toBeVisible();
      for (let i = 0; i < presses; i++) await host.evaluate(() => history.back());
      await addressIs(host, '/social/start');   // those steps are undone
      await expect(endRoom(host)).toHaveCount(1);
    };

    await pressed();
    await endRoom(host).getByRole('button', { name: 'Cancel' }).click();
    await addressIs(host, LIVE);
    await expect.poll(() => entry(host)).toEqual(before);
    await expect(endRoom(host)).toHaveCount(0);
    expect(await status(host)).toBe('live');

    await pressed();
    await endRoom(host).getByRole('button', { name: 'End room' }).click();
    await outOfRoom(host);
    await addressIs(host, '/social/start');
    await expect(shown(host, 'start-room')).toBeVisible();
    await expect(endRoom(host)).toHaveCount(0);
  });
}

test('after End, Forward and Back on the room\'s entries don\'t rejoin', async ({ page: host }) => {
  const room = fakeRoom();
  await goLive(host, room);
  await tab(host, 'PIXEL').click();
  await addressIs(host, `/pixel?room=${ROOM_ID}`);
  await host.evaluate(() => history.go(-2));
  await endRoom(host).getByRole('button', { name: 'End room' }).click();
  await addressIs(host, '/social/start');
  await outOfRoom(host);

  await host.goForward();
  await addressIs(host, '/ansi');
  await selected(host, 'ANSI');
  await host.goForward();
  await addressIs(host, '/pixel');
  await selected(host, 'PIXEL');
  await host.goBack();
  await addressIs(host, '/ansi');
  await selected(host, 'ANSI');
  await expect(endRoom(host)).toHaveCount(0);
  await expect(asked(host)).toHaveCount(0);
  await outOfRoom(host);
  expect(joins(room)).toBe(0);
});
