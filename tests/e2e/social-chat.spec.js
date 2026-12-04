// The chat panel at the right of the whole app while you're in a room: the host's page and members' pages
// in one fake Room, talking through the real peers. The welcome pinned, sending (Enter, Shift+Enter, 300
// characters, one a second), who can send, folding to the rail, earlier messages on scrolling up, and the
// host's Delete and room gear, and who is here with Remove and Block.
import { test, expect, tab, store } from './support.js';
import { fakeRoom, goLive, watcherPage, joinFromCard, member, shown, addressIs, live, joins, ROOM_ID } from './social-support.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const wren = member({ id: 'u_2', username: 'pixel_wren', name: 'pixel_wren' });

const panel = (page) => page.getByRole('complementary', { name: 'Chat' });
const log = (page) => panel(page).getByRole('log');
const messages = (page) => log(page).locator('.message');
const box = (page) => panel(page).getByRole('textbox', { name: 'Message' });

// Says `text` the way a person does: into the box, then Enter.
async function say(page, text) {
  await box(page).fill(text);
  await box(page).press('Enter');
}

// Who is here, in the host's panel: the "N here" button opens the list (it stays as it was while the room lasts).
const here = (host) => panel(host).getByRole('button', { name: /^\d+ here$/ });
const watching = (host) => panel(host).getByRole('list', { name: 'Who is here' }).getByRole('listitem');
const nameOn = (message) => message.locator('.name');   // the sender's name, and "(you)" after it on their own
const hostTag = (message) => message.locator('span.tag');
const joinedLine = (page) => log(page).locator('p.joined');   // "You joined"
const earlier = (page) => log(page).locator('p.more');   // that there are earlier messages to scroll up for
const more = (host, name = 'pixel_wren') => watching(host).getByRole('button', { name: `More for ${name}` });
const blockDialog = (host) => host.getByRole('dialog', { name: 'Block pixel_wren?' });
async function openPeople(host) {
  if (await here(host).getAttribute('aria-expanded') === 'false') await here(host).click();
}

// The host live (welcome pinned), and a watcher who has joined as `me` (a guest if none).
async function inRoom(host, context, { welcome = '', me = null, blocked = [] } = {}) {
  const room = fakeRoom();
  const server = await goLive(host, room, { welcome });
  const watcher = await watcherPage(context, room, { me, blocked });
  await watcher.goto('/');
  await joinFromCard(watcher);
  return { room, watcher, server };
}

// One room, the host and a watcher: the panel first, messages before Delete (which takes one), the welcome changed
// once it has been seen pinned, who is here with Remove from room, then the box's limits with the watcher back in
// (a new allowance: the messages before spent some), and Block last, as it takes them out for good.
test('the chat panel for the host and a watcher: messages, Delete, the room\'s gear, who is here, the box and Block', async ({ page: host, context }) => {
  const { room, watcher, server } = await inRoom(host, context, { welcome: 'be kind, draw big', me: wren });
  await test.step('the panel is beside every tab for the host and the watcher, with the welcome pinned, and its box says who you are, each person their own', async () => {
    // (the watcher has no art of its own: from ROOM, PIXEL is the start screen)
    for (const [page, tabs] of [[host, ['ANSI', 'PIXEL']], [watcher, ['ROOM', 'PIXEL']]]) {
      for (const name of tabs) {
        await tab(page, name).click();
        await expect(panel(page).getByRole('heading', { name: 'neon harbor', level: 2 })).toBeVisible();
        await expect(panel(page).getByText('be kind, draw big')).toBeVisible();
      }
    }
    // Who hosts it, Track and Exit are the watcher's; the host has their own page.
    await expect(panel(watcher).locator('p.host')).toContainText('ansi-fan');
    await expect(panel(watcher).getByRole('button', { name: 'Exit' })).toBeVisible();
    await expect(panel(host).locator('p.host')).toHaveCount(0);
    await expect(panel(host).getByRole('button', { name: 'Exit' })).toHaveCount(0);
    // The box says who you are, each person their own.
    for (const [page, name, other] of [[watcher, 'pixel_wren', 'ansi-fan'], [host, 'ansi-fan', 'pixel_wren']]) {
      const foot = panel(page).locator('footer');
      const tag = foot.locator('.who-am-i'); // the name, and the … that opens the account's actions
      await expect(tag).toContainText(name);
      await expect(tag).not.toContainText(other);
      // The … opens the account's actions: Edit account opens the Account page over the room, and closing it leaves the room as it was.
      await tag.getByRole('button', { name: 'Actions' }).click();
      await page.getByRole('button', { name: 'Edit account' }).click();
      await expect(shown(page, 'account')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(shown(page, 'account')).toHaveCount(0);
      await expect(panel(page).getByRole('heading', { name: 'neon harbor', level: 2 })).toBeVisible();
      expect(await store(page, 'room', (r) => r.role)).toBe(page === host ? 'host' : 'watch');
    }
  });
  await test.step('a watcher\'s message reaches both with their name, a time and "(you)" only for the sender; the host\'s carries the host tag; » in the panel\'s tabs folds the panel away and counts what came since, « opens it again', async () => {
    // No messages yet: "You joined" is there once live, with nothing above it.
    expect(await store(watcher, 'room', (r) => r.status)).toBe('live');
    await expect(joinedLine(watcher)).toBeVisible();
    await expect(messages(watcher)).toHaveCount(0);
    await expect(earlier(watcher)).toHaveCount(0);

    await say(watcher, 'hello');
    await expect(box(watcher)).toHaveValue('');
    for (const page of [host, watcher]) {
      await expect(messages(page)).toHaveCount(1);
      await expect(messages(page).first()).toContainText('hello');
      await expect(messages(page).first()).toContainText('pixel_wren');
      await expect(messages(page).first()).toContainText(/\d{1,2}:\d{2}/);
    }
    await expect(nameOn(messages(host).first())).toHaveText('pixel_wren');
    await expect(nameOn(messages(watcher).first())).not.toHaveText('pixel_wren');   // "(you)" after it
    await expect(hostTag(messages(watcher).first())).toHaveCount(0);

    await say(host, 'welcome');
    await expect(messages(watcher)).toHaveCount(2);
    await expect(nameOn(messages(watcher).nth(1))).toHaveText('ansi-fan');
    await expect(hostTag(messages(watcher).nth(1))).toBeVisible();
    await expect(nameOn(messages(host).nth(1))).toContainText('ansi-fan');
    await expect(nameOn(messages(host).nth(1))).not.toHaveText('ansi-fan');   // "(you)" after it

    // The side panel folds away on the » in its tabs, whose « in the nav counts what's said meanwhile.
    const side = watcher.locator('.side-panel'), rail = watcher.locator('nav.workspace-tabs span.unread');
    await watcher.getByRole('button', { name: 'Collapse panel' }).click();
    await expect(watcher.getByRole('button', { name: 'Expand panel' })).toBeFocused();
    await expect(panel(watcher).getByRole('heading', { name: 'neon harbor' })).toBeHidden();
    await expect(side).toBeHidden();
    await expect(rail).toHaveCount(0);

    await say(host, 'psst');
    await expect(rail).toHaveText('1');
    await watcher.getByRole('button', { name: 'Expand panel' }).click();
    await expect(watcher.getByRole('button', { name: 'Collapse panel' })).toBeFocused();
    await expect(panel(watcher)).toBeVisible();
    await expect(messages(watcher)).toHaveCount(3);
    await expect(messages(watcher).nth(2)).toContainText('psst');
    await watcher.getByRole('button', { name: 'Collapse panel' }).click();
    await expect(rail).toHaveCount(0);   // counted from this fold
    await watcher.getByRole('button', { name: 'Expand panel' }).click();   // open again for what follows
  });
  await test.step('Delete, on a message\'s hover, leaves a note in its place for everyone; watchers have none', async () => {
    await say(watcher, 'oops');
    await expect(messages(host).last()).toContainText('oops');
    await expect(messages(watcher).last().getByRole('button', { name: 'Delete' })).toHaveCount(0);

    const message = messages(host).last();
    await message.hover();
    await message.getByRole('button', { name: 'Delete' }).click();
    for (const page of [host, watcher]) {
      await expect(messages(page).last()).toHaveClass(/\bnote\b/);
      await expect(messages(page).last()).not.toContainText('oops');
    }
  });
  await test.step('the room\'s gear: Settings and stats opens in a dialog, where the link is copied and the welcome is pinned for everyone', async () => {
    const gear = panel(host).getByRole('button', { name: 'Settings and stats' });
    await tab(host, 'ANSI').click();

    // Settings and stats is a dialog over the tab you're on, where the link is copied and the welcome is changed; closing
    // it puts focus back on the gear.
    await gear.click();
    const stats = host.getByRole('dialog', { name: 'Settings and stats' });
    await expect(stats.locator('div.host-room')).toBeVisible();
    await stats.getByRole('button', { name: 'Copy link' }).click();
    await expect.poll(() => host.evaluate(() => navigator.clipboard.readText())).toContain(`?room=${ROOM_ID}`);
    expect(await store(host, 'workspace', (w) => w.editorTab)).toBe('output');
    await stats.getByLabel('Welcome message').fill('draw something loud');
    await stats.getByRole('button', { name: 'Save' }).click();
    await expect(panel(host).getByText('draw something loud')).toBeVisible();
    await expect(panel(watcher).getByText('draw something loud')).toBeVisible();
    await host.keyboard.press('Escape');
    await expect(stats).toHaveCount(0);
    await expect(gear).toBeFocused();
  });
  await test.step('the host\'s panel says who is here, folded; opened it lists each with guest, tracking or looking around, and a member\'s ⋯, whose Remove from room puts them in the lobby with a notice and leaves the host\'s list without them', async () => {
    await expect(here(host)).toHaveText('1 here');
    await expect(here(host)).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(host).getByRole('list', { name: 'Who is here' })).toHaveCount(0);

    const guest = await watcherPage(context, room);
    await guest.goto('/');
    await joinFromCard(guest);
    await expect(here(host)).toHaveText('2 here');
    await here(host).click();
    await expect(here(host)).toHaveAttribute('aria-expanded', 'true');
    await expect(watching(host)).toHaveText([/pixel_wren\s*tracking/, /quiet-amber-fox\s*guest\s*tracking/]);
    await expect(more(host)).toHaveCount(1);

    // Folded or open is kept as it was while the room lasts, across tabs.
    await tab(host, 'ANSI').click();
    await expect(here(host)).toHaveAttribute('aria-expanded', 'true');
    await here(host).click();
    await expect(here(host)).toHaveAttribute('aria-expanded', 'false');
    await expect(watching(host)).toHaveCount(0);
    await guest.getByRole('button', { name: 'Exit' }).click();
    await expect(here(host)).toHaveText('1 here');

    // Remove from room, from the member's ⋯.
    await openPeople(host);
    await expect(watching(host)).toHaveCount(1);
    await more(host).click();
    await host.getByRole('button', { name: 'Remove from room' }).click();
    await expect(watching(host)).toHaveCount(0);
    await expect(shown(watcher, 'lobby')).toBeVisible();
    await expect(shown(watcher, 'lobby').locator('p.notice')).toBeVisible();
    expect(await store(watcher, 'room', (r) => r.role)).toBe(null);
    expect(server.sent('POST', '/api/blocks')).toHaveLength(0);   // removing is not blocking
  });
  await test.step('the box: Shift+Enter makes a new line and sends nothing; 301 characters can\'t be typed; four Enters within a second', async () => {
    await joinFromCard(watcher);   // back in after being removed: a new allowance on both sides
    await expect(messages(watcher)).not.toHaveCount(0);   // the kept messages, which come as one page
    const before = await messages(watcher).count(), heard = await messages(host).count();
    await box(watcher).click();
    await watcher.keyboard.type('a');
    await watcher.keyboard.press('Shift+Enter');
    await watcher.keyboard.type('b');
    await expect(box(watcher)).toHaveValue('a\nb');
    expect(await messages(watcher).count()).toBe(before);   // Shift+Enter sends nothing

    await box(watcher).fill('');
    await watcher.keyboard.insertText('y'.repeat(301));
    expect((await box(watcher).inputValue()).length).toBe(300);

    // Four Enters within a second: the fourth is refused, said under the box, and three messages arrive.
    await watcher.clock.setFixedTime(Date.now());   // no second passes between them
    for (const word of ['one', 'two', 'three']) {
      await say(watcher, word);
      await expect(box(watcher)).toHaveValue('');   // taken, before the next
    }
    await expect(messages(watcher)).toHaveCount(before + 3);
    const refused = panel(watcher).locator('p.refused');
    await expect(refused).toBeEmpty();
    await say(watcher, 'four');
    await expect(refused).not.toBeEmpty();
    await expect(box(watcher)).toHaveValue('four');   // kept, to send again
    await expect(messages(host)).toHaveCount(heard + 3);
    await expect(messages(host)).not.toContainText(['four']);
    await watcher.clock.setSystemTime(Date.now());   // time runs again, for the host too: the clock is the context's
  });
  await test.step('Block from your rooms asks first: Cancel and Escape leave everything as it was, with focus back on the \u22ef button; a failed block leaves the watcher in the list and shows a notice; Block blocks and removes', async () => {
    await openPeople(host);
    for (const dismiss of [
      () => blockDialog(host).getByRole('button', { name: 'Cancel' }).click(),
      () => host.keyboard.press('Escape'),
    ]) {
      await more(host).click();
      await expect(host.getByRole('button', { name: 'Block from your rooms' })).toBeVisible();
      await host.getByRole('button', { name: 'Block from your rooms' }).click();
      const dialog = blockDialog(host);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await dismiss();
      await expect(blockDialog(host)).toHaveCount(0);
      await expect(more(host)).toBeFocused();
      await expect(watching(host)).toHaveCount(1);
      await expect(shown(watcher, 'watch-room')).toBeVisible();
    }
    expect(server.sent('POST', '/api/blocks')).toHaveLength(0);   // nothing yet

    let failing = true;   // the first block fails, the next goes
    server.route('POST /api/blocks', () => (failing ? [500, { code: 'SERVER_ERROR' }] : [200, {}]));
    await more(host).click();
    await host.getByRole('button', { name: 'Block from your rooms' }).click();
    await expect(host.locator('.app-toast')).toHaveCount(0);
    await blockDialog(host).getByRole('button', { name: 'Block', exact: true }).click();
    await expect.poll(() => server.sent('POST', '/api/blocks')).toHaveLength(1);
    await expect(host.locator('.app-toast')).toBeVisible();   // in a room, SOCIAL's notice is a toast
    await expect(watching(host)).toHaveCount(1);
    await expect(shown(watcher, 'watch-room')).toBeVisible();

    failing = false;
    await more(host).click();
    await host.getByRole('button', { name: 'Block from your rooms' }).click();
    await blockDialog(host).getByRole('button', { name: 'Block', exact: true }).click();
    await expect(blockDialog(host)).toHaveCount(0);
    await expect.poll(() => server.sent('POST', '/api/blocks')).toHaveLength(2);
    expect(server.sent('POST', '/api/blocks')[1].body).toEqual({ username: 'pixel_wren' });
    await expect(watching(host)).toHaveCount(0);
    await expect(shown(watcher, 'lobby').locator('p.notice')).toBeVisible();
  });
});

// A guest in the room who chose "Sign in to chat"; signing in makes them `wren`.
async function guestToSignIn(host, context, serverOptions = {}) {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room, { signsInAs: wren, ...serverOptions });
  await watcher.goto('/');
  await joinFromCard(watcher);
  await expect(box(watcher)).toHaveCount(0);
  await panel(watcher).getByRole('button', { name: 'Sign in to chat' }).click();
  await expect(shown(watcher, 'sign-in')).toBeVisible();
  return { room, watcher };
}

async function signInWithPassword(watcher) {
  const form = shown(watcher, 'sign-in');
  await form.getByLabel('Email or username').fill('pixel_wren');
  await form.getByLabel('Password').fill('correct horse battery');
  await form.getByRole('button', { name: 'Sign in', exact: true }).click();
}

// Back in the room as wren: its page, the host's list with the name and no guest tag, the composer.
async function backAsWren(host, watcher) {
  await expect(shown(watcher, 'watch-room')).toBeVisible();
  await expect(box(watcher)).toBeVisible();
  await openPeople(host);
  const row = watching(host);
  await expect(row).toHaveText([/pixel_wren\s*tracking/]);
  await expect(row.getByText('guest')).toHaveCount(0);
  await say(watcher, 'it is me');
  await expect(messages(host).first()).toContainText('pixel_wren');
}

test('a guest is asked to sign in over the room: closing it returns to the room, and signing in with a password is back in it as themselves; Back from the room they come back to stays in it', async ({ page: host, context }) => {
  const { room, watcher } = await guestToSignIn(host, context);
  expect(await store(watcher, 'workspace', (w) => w.editorTab)).toBe('room');
  await watcher.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(shown(watcher, 'watch-room')).toBeVisible();
  expect(await store(watcher, 'room', (r) => r.role)).toBe('watch');

  await panel(watcher).getByRole('button', { name: 'Sign in to chat' }).click();
  await addressIs(watcher, `/social/sign-in?room=${ROOM_ID}`);
  await signInWithPassword(watcher);
  await expect.poll(() => joins(room)).toBe(2);
  await live(watcher);
  await addressIs(watcher, `/room?room=${ROOM_ID}`);
  await backAsWren(host, watcher);

  await watcher.goBack();
  await addressIs(watcher, `/room?room=${ROOM_ID}`);
  expect(await store(watcher, 'room', (r) => r.status)).toBe('live');
  await expect(shown(watcher, 'watch-room')).toBeVisible();
  expect(joins(room)).toBe(2);
});

test('coming back from Discord (?social=signed-in) with the room kept, a guest-turned-member is in the room as themselves', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const watcher = await watcherPage(context, room, { me: wren });
  await watcher.addInitScript((id) => sessionStorage.setItem('phosphor-rejoin', id), ROOM_ID);
  await watcher.goto('/?social=signed-in');
  await backAsWren(host, watcher);
  expect(await watcher.evaluate(() => sessionStorage.getItem('phosphor-rejoin'))).toBe(null);
});

test('60 messages before a second watcher joins: the last 50, where you joined, and the other 10 on scrolling to the top; a new message keeps the place when scrolled up, and follows at the bottom', async ({ page: host, context }) => {
  const { room, watcher } = await inRoom(host, context, { me: wren });
  const start = Date.now();
  for (let i = 1; i <= 60; i++) {
    await host.clock.setFixedTime(start + i * 1000);   // one a second, in no time
    await say(host, `m${i}`);
    await expect(box(host)).toHaveValue('');
  }
  expect(room.from('p_1').filter((m) => m.type === 'join')).toHaveLength(1);

  const late = await watcherPage(context, room, { me: member({ id: 'u_4', username: 'late_comer', name: 'late_comer' }) });
  await late.goto('/');
  await joinFromCard(late);
  await expect(messages(late)).toHaveCount(50);
  await expect(messages(late).first()).toContainText('m11');
  await expect(messages(late).last()).toContainText('m60');
  await expect(earlier(late)).toBeVisible();
  await expect(joinedLine(late)).toBeVisible();
  await expect.poll(() => log(late).evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(8);   // at the bottom

  await log(late).evaluate((el) => { el.scrollTop = 0; });
  await expect(messages(late)).toHaveCount(60);
  await expect(messages(late).first()).toContainText('m1');
  await expect(earlier(late)).toHaveCount(0);
  // the place held: m11, which was at the top, is still where the eye was
  const fromTop = async () => ((await messages(late).nth(10).boundingBox())?.y ?? NaN) - ((await log(late).boundingBox())?.y ?? NaN);
  await expect.poll(async () => Math.abs(await fromTop())).toBeLessThan(60);
  await expect(messages(late).nth(10)).toContainText('m11');

  // The first watcher followed all the way; scrolled up, the next message doesn't drag them down.
  await expect(messages(watcher)).toHaveCount(60);
  await expect.poll(() => log(watcher).evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(8);
  await log(watcher).evaluate((el) => { el.scrollTop = 0; });
  await host.clock.setFixedTime(start + 70_000);
  await say(host, 'm61');
  await expect(messages(watcher)).toHaveCount(61);
  expect(await log(watcher).evaluate((el) => el.scrollTop)).toBe(0);
});

// The watcher is in the room and the host's Block box is open on them; then they leave.
async function leaveWhileAsked(host, watcher) {
  await openPeople(host);
  await more(host).click();
  await host.getByRole('button', { name: 'Block from your rooms' }).click();
  await expect(blockDialog(host)).toBeVisible();
  await watcher.getByRole('button', { name: 'Exit' }).click();
  await expect(watching(host)).toHaveCount(0);
  await expect(blockDialog(host)).toBeVisible();   // still asking
}

test('the watcher leaves while the Block box is open: Cancel puts focus on the "N here" button, and Block still blocks the account', async ({ page: host, context }) => {
  const { watcher, server } = await inRoom(host, context, { me: wren });
  await leaveWhileAsked(host, watcher);
  await blockDialog(host).getByRole('button', { name: 'Cancel' }).click();
  await expect(blockDialog(host)).toHaveCount(0);
  await expect(here(host)).toBeFocused();
  expect(server.sent('POST', '/api/blocks')).toHaveLength(0);

  await joinFromCard(watcher);
  await leaveWhileAsked(host, watcher);
  await blockDialog(host).getByRole('button', { name: 'Block', exact: true }).click();
  await expect.poll(() => server.sent('POST', '/api/blocks')).toHaveLength(1);
  expect(server.sent('POST', '/api/blocks')[0].body).toEqual({ username: 'pixel_wren' });
  await expect(blockDialog(host)).toHaveCount(0);
});

