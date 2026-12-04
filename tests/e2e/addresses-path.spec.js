// Path addresses, the web build's: the room in the address is in the same query a link from outside and a return
// from the server use, and an old #/ address is the path address it means.
import { test, expect, store, startScreen, openApp, autosaved } from './support.js';
import { fakeRoom, fakeServer, ROOM_ID, goLive, watcherPage, followLink, openLobby, shown, selected, asked, live, member, addressIs as at } from './social-support.js';

// Steps that move the address with nothing open (the art tabs are off then): Sign in opening, and Escape closing it.
async function stepAway(page) {
  await shown(page, 'lobby').getByRole('button', { name: 'Sign in' }).click();
  await at(page, '/social/sign-in');
  await page.keyboard.press('Escape');
  await at(page, '/');
}
const joins = (room) => room.received.filter((r) => r.msg.type === 'join').length;

// history.length as each page load found it, to compare with what it is now.
const noteHistoryAtLoad = (page) => page.addInitScript(() => { window.historyAtLoad = history.length; });
const stepsSinceLoad = (page) => page.evaluate(() => history.length - window.historyAtLoad);

// A SOCIAL page's address, on its own: Account, which a guest can't be on, lands on Sign in; Escape closes that to the
// start screen and Back opens it again; and a reload there keeps it.
test('a SOCIAL page\'s address: the nearest page you can be on, Escape and Back as paths, and a reload', async ({ page }) => {
  await fakeServer(page);
  await noteHistoryAtLoad(page);

  await test.step('an address for a SOCIAL page you can\'t be on lands on the nearest one, with no extra step', async () => {
    await page.goto('/social/account');
    await expect(page.getByRole('dialog', { name: 'Sign in' })).toBeVisible();
    await expect(shown(page, 'sign-in')).toBeVisible();
    await at(page, '/social/sign-in');
    expect(await stepsSinceLoad(page)).toBe(0);
  });

  await test.step('an address deep in the app loads on its own, and closing its page and Back are paths', async () => {
    await expect(shown(page, 'sign-in').getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');   // nothing open under it: the start screen
    await expect(shown(page, 'sign-in')).toHaveCount(0);
    await at(page, '/');
    await page.goBack();
    await at(page, '/social/sign-in');
    await expect(shown(page, 'sign-in')).toBeVisible();
  });

  await test.step('reloading on a SOCIAL page stays on it', async () => {
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Sign in' })).toBeVisible();
    await expect(shown(page, 'sign-in')).toBeVisible();
    await at(page, '/social/sign-in');
  });
});

test('a link followed joins, on the room\'s own address; a watcher\'s reload is back in the room, unasked, with the room still in the address', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room);
  await followLink(watcher);
  await live(watcher);
  await selected(watcher, 'ROOM');
  await at(watcher, `/room?room=${ROOM_ID}`);

  await watcher.reload();
  await live(watcher);
  await expect(asked(watcher)).toHaveCount(0);
  await selected(watcher, 'ROOM');
  await at(watcher, `/room?room=${ROOM_ID}`);
  expect(joins(room)).toBe(2);
});

// A room link from outside, as a watcher with nothing open: Not now leaves it unjoined; then the old /social and #/
// forms of the link ask as the path address does, and Back never lands on a #/ address.
test('a room link from outside: Not now leaves a clean address, and an old #/ link asks as its path does', async ({ context }) => {
  const room = fakeRoom();
  const watcher = await watcherPage(context, room);

  await test.step('a link from outside asks, and Not now leaves a clean address', async () => {
    await watcher.goto(`/?room=${ROOM_ID}`);
    await asked(watcher).getByRole('button', { name: 'Not now' }).click();
    await expect(asked(watcher)).toHaveCount(0);
    await expect(shown(watcher, 'lobby')).toBeVisible();
    await startScreen(watcher);
    await at(watcher, '/');
    expect(joins(room)).toBe(0);
  });

  // Links from before path addresses: each loads as the path address it means, in place of it (no step of its own).
  await test.step('an old #/ room link asks, as its path address does, and Back never lands on a #/ address', async () => {
    await watcher.goto(`/social?room=${ROOM_ID}`);
    await expect(asked(watcher)).toBeVisible();
    await at(watcher, '/');   // the room read, and the lobby's address giving way: nothing open, the start screen

    await watcher.goto('/social/sign-in');   // a page load before it, for Back (from / it would be the same page)
    await at(watcher, '/social/sign-in');
    await watcher.goto(`/#/social?room=${ROOM_ID}`);
    await expect(asked(watcher)).toBeVisible();
    await at(watcher, '/');
    await watcher.goBack();
    await at(watcher, '/social/sign-in');
    expect(joins(room)).toBe(0);
  });
});

// Fresh loads of the autosaved drawing, each from about:blank: an old ?plugins=off#/ansi link (plugins off only for
// that visit), then /social and then /, each on ANSI with no step of its own.
test('the autosaved drawing loaded at an old #/ address, at /social and at /: each on ANSI, with no extra step', async ({ page }) => {
  await fakeServer(page);
  await noteHistoryAtLoad(page);
  await openApp(page);
  await autosaved(page);

  await test.step('an old ?plugins=off#/ansi link is /ansi?plugins=off, on ANSI with plugins off', async () => {
    await page.goto('about:blank');
    await page.goto('/?plugins=off#/ansi');
    await selected(page, 'ANSI');
    await at(page, '/ansi?plugins=off');
    expect(await store(page, 'plugins', (p) => p.off)).toBe(true);
  });

  // /social is no place of its own any more: an old link or bookmark to it opens the lobby in the side panel.
  await test.step('a load at /social opens the lobby over the autosaved document, at its tab\'s address, with no extra step', async () => {
    await page.goto('about:blank');
    await page.goto('/social');
    await expect.poll(() => store(page, 'project', (p) => !!p.image)).toBe(true);
    await expect(shown(page, 'lobby')).toBeVisible();
    await selected(page, 'ANSI');
    await at(page, '/ansi');
    expect(await stepsSinceLoad(page)).toBe(0);
  });

  // A full load at /, keeping the tab's document: what a reload would be without an address.
  await test.step('a load at / with an autosaved document still opens on ANSI, with no extra step', async () => {
    await page.goto('/');
    await expect.poll(() => store(page, 'project', (p) => !!p.image)).toBe(true);
    await selected(page, 'ANSI');
    await at(page, '/ansi');
    expect(await stepsSinceLoad(page)).toBe(0);
  });
});

// The returns from the server's links, each on a fresh load: the lobby, or the page they open over the start screen,
// and an address with none of them. The lobby's notice is dismissed on the first; the old #/ form's load is the one
// then read once. The returns with nobody signed in come before the member is; Back from connecting a provider, Account
// opens while you're still loading, without a crash.
test('a return from the server\'s links, each on a fresh load: where it lands, its notice dismissed and read once, and no error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const server = await fakeServer(page);
  await noteHistoryAtLoad(page);
  const freshLoad = async (query, name, path) => {
    await page.goto(`/?${query}`);
    await expect(shown(page, name)).toBeVisible();
    await at(page, path);
    expect(new URL(page.url()).search).toBe('');
    expect(await stepsSinceLoad(page)).toBe(0);
    expect(errors).toEqual([]);
  };
  const notice = shown(page, 'lobby').locator('p.notice');

  await test.step('a fresh load at ?verified=1 is on /, with no extra step and no error', async () => {
    await freshLoad('verified=1', 'lobby', '/');
  });

  await test.step('the lobby\'s notice can be dismissed', async () => {
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toHaveCount(0);
    expect(await store(page, 'social', (s) => s.notice)).toBe(null);
  });

  await test.step('a return from the server in an old #/ link\'s query is read as one in the address is', async () => {
    await page.goto('about:blank');   // else only the hash changes, and nothing loads
    await page.goto('/#/?verified=1');
    await expect(notice).toBeVisible();
    await at(page, '/');
  });

  await test.step('a return from the server is read once: it leaves the address, and no later step brings it back', async () => {
    await stepAway(page);
    await page.reload();
    await openLobby(page);
    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(notice).toHaveCount(0);
  });

  await test.step('a fresh load at ?social=error is on /, with no extra step and no error', async () => {
    await freshLoad('social=error', 'lobby', '/');
  });

  await test.step('Account is not shown when nobody is signed in: the lobby is', async () => {
    await page.goto('/?social=linked');
    await expect(shown(page, 'lobby')).toBeVisible();
    await expect(shown(page, 'account')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  await test.step('a fresh load at ?social=signed-in is on /, with no extra step and no error', async () => {
    server.me = member();
    await freshLoad('social=signed-in', 'lobby', '/');
  });

  await test.step('a fresh load at ?social=linked is on /social/account, its ways to sign in there, with no extra step and no error', async () => {
    server.me = member({ providers: ['credential', 'discord'] });
    await freshLoad('social=linked', 'account', '/social/account');
    await expect(shown(page, 'account').getByRole('button', { name: 'Disconnect Discord' })).toBeVisible();
  });
});

test('a narrow window reads a return as a wide one does: once, and it doesn\'t come back', async ({ page }) => {
  await fakeServer(page);
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto('/?verified=1');
  await openLobby(page);
  await expect(page.getByText('Your email is confirmed')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('');
  await stepAway(page);
  await page.reload();
  await openLobby(page);
  await expect(page.getByText('Your email is confirmed')).toHaveCount(0);
});
