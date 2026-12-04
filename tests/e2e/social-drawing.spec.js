// Drawing together: a host and an artist, each a real page in one fake Room, joined by real WebRTC. Art never
// passes through the server, so all of this is between the two pages; the room's socket only carries signals.
import { readFile } from 'node:fs/promises';
import { test, expect, tab, store, chars, editAt, cellPoint, settled, saveAs, openApp, imageInput, otherBrowser, pickLayer, autosaved } from './support.js';
import { fakeRoom, member, ROOM_ID, goLive, shown, chat, addressIs, selected, ARTIST, rowOf, invitation, mayDraw, fromMenu, invitedPage, artistPage, watcherPage, joinFromCard, followLink } from './social-support.js';

test.use({ displayFont: 'jetbrains' }); // the view's scrolling and sizes here were measured in its cells

// What the app says for a message key, in the language it's in: a warning that's part of a sentence is found by
// what it is, not by its words.
const said = (page, key) => page.evaluate((key) => document.querySelector('#phosphor').__vue_app__.config.globalProperties.$t(key), key);
const MERGE_WARNING = 'toolbar.mergeDialog.warning', BAKE_WARNING = 'toolbar.bakeDialog.warning';
// The invitation's warning that accepting replaces unsaved art: the line after the invitation's own.
const unsaved = (page) => invitation(page).locator('p + p');
const toast = (page) => page.locator('.app-toast');
const notice = (page) => chat(page).locator('.drawing-notice');   // what the chat says of the drawing: the host changing, back to watching

const edits = (page) => store(page, 'project', (p) => JSON.stringify([...p.editCells].sort(([a], [b]) => (a < b ? -1 : 1))));
const shownCells = (page) => store(page, 'project', (p) => p.cells.map((c) => c.char + c.fg.hex + c.bg.hex).join());
const pauseLayer = (page) => page.locator('.pause-layer');
const undoButton = (page) => page.locator('.history-group button').first();
const redoKey = 'ControlOrMeta+Shift+z', undoKey = 'ControlOrMeta+z';

// Host and artist live on the ANSI tab with gradient (or what's given) open.
async function together(host, context, room, options = {}) {
  const server = await goLive(host, room, options);
  const artist = await artistPage(context, host, room);
  await tab(host, 'ANSI').click();
  await settled(host);
  return { artist, server };
}

// Types at a cell, and the run of typing ends.
async function typeAt(page, col, row, text) {
  await editAt(page, col, row);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
}

// The top of tall art in view.
const toTopOfArt = async (page) => {
  await page.locator('.ansi-editor .display').evaluate((el) => el.scrollIntoView({ block: 'start', inline: 'start' }));
  await settled(page);
};

// How many pixels are painted on a row of cells.
const paintedOnRow = (page, row) => store(page, 'project', `(p) => {
  if (!p.paintLayer) return 0;
  let count = 0; // pixelAt reads grid pixels: the row's two
  for (let y = ${row} * 2; y < (${row} + 1) * 2; y++) for (let x = 0; x < p.cols; x++) if (p.paintLayer.pixelAt(x, y)) count++;
  return count;
}`);

const sameArt = async (a, b) => {
  await expect(async () => expect(await edits(a)).toBe(await edits(b))).toPass({ timeout: 10_000 });
};

// The host's page goes away and comes back, as a reload does; it waits at who-you-are until release(). Its question on
// leaving is for the test to accept, once per page: a second handler would accept it twice, which throws.
async function hostAway(host) {
  let release = null;
  const held = new Promise((resolve) => { release = resolve; });
  await host.route(/\/api\/me$/, async (route) => {
    await held;
    await route.fallback().catch(() => {});
  });
  await host.reload();
  return release;
}

// The host's Host says it's going without the page going, so its ledger stays: the artist's channel closes,
// the room's socket drops the watcher, and they come back in on a new connection.
const hostSaysAway = (host) => store(host, 'room', (r) => r._host.goingAway());

// One host, and tin_owl asked to draw: withdrawn, Not now and leaving first, as none of them lets them in; then back
// in from the lobby's card to be asked again and say yes.
test('an invitation: the host invites and withdraws, Not now, leaving clears it, and accepting opens the room\'s art', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const person = await invitedPage(context, host, room);
  await test.step('the host invites, the row says invited, and withdrawing takes the notice away', async () => {
    await expect(rowOf(host).getByText('invited', { exact: true })).toBeVisible();
    await expect(invitation(person)).toBeVisible();

    await fromMenu(host, 'Withdraw invitation');
    await expect(invitation(person)).toHaveCount(0);
    await expect(rowOf(host).getByText('invited', { exact: true })).toHaveCount(0);
    await rowOf(host).getByRole('button', { name: 'More for tin_owl' }).click();
    await expect(rowOf(host).getByRole('button', { name: 'Make artist' })).toBeVisible();
    await host.keyboard.press('Escape');

    // Not now: only the notice goes, and the host can ask again.
    await fromMenu(host, 'Make artist');
    await invitation(person).getByRole('button', { name: 'Not now' }).click();
    await expect(invitation(person)).toHaveCount(0);
    await expect(rowOf(host).getByText('invited', { exact: true })).toHaveCount(0);
    await fromMenu(host, 'Make artist');
    await expect(invitation(person)).toBeVisible();

    // Leaving clears it.
    await chat(person).getByRole('button', { name: 'Exit' }).click();
    await expect(rowOf(host)).toHaveCount(0);
    await expect.poll(() => store(host, 'drawing', (d) => d.invited)).toEqual([]);
  });
  await test.step('accepting opens the room\'s art, and the row shows the artist tag, not that they\'re tracking the host', async () => {
    await tab(host, 'ANSI').click();
    await typeAt(host, 3, 2, 'Z');
    // Back in from the lobby's card, asked again, and saying yes.
    await joinFromCard(person);
    await fromMenu(host, 'Make artist');
    await invitation(person).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(person).toBe(true);
    await settled(person);
    const artist = person;

    await selected(artist, 'ANSI');   // the watcher's view closes for the editor
    expect(await chars(artist, 2, 3, 3)).toBe('Z');
    await expect(rowOf(host).getByText('artist', { exact: true })).toBeVisible();
    await expect(rowOf(host).getByText('tracking', { exact: true })).toHaveCount(0);
    await expect(invitation(artist)).toHaveCount(0);
    expect(await store(artist, 'room', (r) => r.role)).toBe('watch');

    // In the room on PIXEL and ANSI, at the address, and Back and Forward as for anyone watching.
    await addressIs(artist, `/ansi?room=${ROOM_ID}`);
    await tab(artist, 'PIXEL').click();
    await addressIs(artist, `/pixel?room=${ROOM_ID}`);
    expect(await store(artist, 'room', (r) => r.id)).toBe(ROOM_ID);
    await artist.goBack();
    await selected(artist, 'ANSI');
    await expect.poll(() => store(artist, 'drawing', (d) => d.mayDraw)).toBe(true);
    await artist.goForward();
    await selected(artist, 'PIXEL');
    expect(await store(artist, 'room', (r) => r.status)).toBe('live');
  });
});

// One host, and someone invited over a photo of their own. The warning first, ending in a save with the invitation
// still there; then a last letter typed after that save, and accepting, which replaces it.
test('an invitation over art of your own: it warns while that art is unsaved, and the art it replaces stays in the autosave list', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const person = await invitedPage(context, host, room, { prepare: (page) => openApp(page, 'images/photo.jpg') });
  await test.step('the notice warns when the open art is unsaved, and not otherwise, and doesn\'t block: they save their art, then accept', async () => {
    await expect(invitation(person)).toBeVisible();
    await expect(unsaved(person)).toHaveCount(0);
    await tab(person, 'ANSI').click();
    await typeAt(person, 1, 1, 'mine');
    await expect(unsaved(person)).toBeVisible();

    const download = await saveAs(person, 'Save project (.pho)');
    expect(download.suggestedFilename()).toMatch(/^photo.*\.pho$/);
    await expect(unsaved(person)).toHaveCount(0);
    await expect(invitation(person)).toBeVisible();
  });
  await test.step('replaced art is still in the autosave list', async () => {
    await tab(person, 'ANSI').click();
    await settled(person);
    const own = await store(person, 'project', (p) => p.documentId);
    await editAt(person, 4, 4);
    await person.keyboard.type('L');   // its last moment: no autosave has run for this yet
    await invitation(person).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(person).toBe(true);
    expect(await store(person, 'project', (p) => p.documentId)).not.toBe(own);

    // Out of the room, back to the start screen: it's listed, and it opens with that last letter.
    await chat(person).getByRole('button', { name: 'Exit' }).click();
    person.on('dialog', (dialog) => dialog.accept());
    await tab(person, 'PIXEL').click();
    await person.getByRole('button', { name: 'New project' }).click();
    await person.getByRole('button', { name: 'Resume photo' }).click();
    await settled(person);
    expect(await store(person, 'project', (p) => p.documentId)).toBe(own);
    expect(await chars(person, 4, 4, 4)).toBe('L');
  });
});

// One host and artist on gradient: strokes, then a project saved from them, before the artist's reload, which ends the
// page they were drawn on.
test('drawing together, the art: each sees the other\'s stroke as it goes, an artist\'s saved project has no names, and an artist\'s reload rejoins', async ({ page: host, context, browser }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  await test.step('each sees the other\'s stroke before it ends', async () => {
    for (const [from, to] of [[artist, host], [host, artist]]) {
      await from.keyboard.press('Escape');
      await from.getByRole('button', { name: 'Pencil' }).click();
      const a = await cellPoint(from, 5, from === artist ? 5 : 8), b = await cellPoint(from, 12, from === artist ? 5 : 8);
      await from.mouse.move(a.x, a.y);
      await from.mouse.down();
      await from.mouse.move(b.x, b.y, { steps: 5 });
      await expect.poll(() => paintedOnRow(to, from === artist ? 5 : 8)).toBeGreaterThan(0);
      expect(await store(from, 'workspace', (w) => w.isPainting)).toBe(true);   // the press is still down
      await from.mouse.up();
    }
    await expect(async () => expect(await shownCells(artist)).toBe(await shownCells(host))).toPass({ timeout: 10_000 });
  });
  await test.step('a project saved by an artist opens as an ordinary project, with no names in it', async () => {
    await typeAt(host, 2, 2, 'h');
    await typeAt(artist, 3, 3, 'a');
    await expect.poll(() => chars(artist, 2, 2, 2)).toBe('h');
    const download = await saveAs(artist, 'Save project (.pho)');
    const file = await readFile(await download.path());
    const text = file.toString('latin1');
    for (const name of ['tin_owl', 'ansi-fan', ARTIST.id, member().id]) expect(text).not.toContain(name);

    const fresh = await (await otherBrowser(browser)).newPage();
    await fresh.goto('/');
    await imageInput(fresh).setInputFiles({ name: 'ours.pho', mimeType: 'image/png', buffer: file });
    await settled(fresh);
    expect(await chars(fresh, 2, 2, 2)).toBe('h');
    expect(await chars(fresh, 3, 3, 3)).toBe('a');
    expect(await store(fresh, 'project', (p) => [p._sharing, p.canUndo])).toEqual([null, false]);
    await fresh.context().close();
  });
  await test.step('reload as an artist rejoins, shows everything, and has no undo steps', async () => {
    await typeAt(artist, 4, 4, 'r');
    await expect.poll(() => chars(host, 4, 4, 4)).toBe('r');
    await autosaved(artist);   // autosave has what's open, under this id
    const id = await store(artist, 'project', (p) => p.documentId);
    await typeAt(host, 6, 6, 'w');
    await expect.poll(() => chars(artist, 6, 6, 6)).toBe('w');

    artist.on('dialog', (dialog) => dialog.accept());
    await artist.reload();
    await mayDraw(artist).toBe(true);
    await settled(artist);
    await typeAt(host, 7, 6, 'x');   // said while it was back, as much as before
    await expect.poll(() => chars(artist, 6, 6, 7), { timeout: 10_000 }).toBe('wx');
    expect(await chars(artist, 4, 4, 4)).toBe('r');
    expect(await store(artist, 'project', (p) => p.canUndo)).toBe(false);
    expect(await store(artist, 'project', (p) => p.documentId)).toBe(id);   // the same in the list: no copy to pile up
    await addressIs(artist, `/ansi?room=${ROOM_ID}`);
    await expect(invitation(artist)).toHaveCount(0);

    await typeAt(artist, 8, 4, 'y');
    await expect.poll(() => chars(host, 4, 8, 8), { timeout: 10_000 }).toBe('y');
    expect(await store(host, 'drawing', (d) => d.artists)).toEqual([ARTIST.id]);
    await expect.poll(() => store(host, 'room', (r) => r.watchers.filter((w) => w.connected).length)).toBe(1);
  });
});

// One host and artist on gradient. Reporting first: it changes nothing. Then the artist's controls (their save dialog
// shut after, the host left on SAUCE), then the host's, with Bake cancelled; Merge last, as it takes the host's undo away.
test('drawing together, the controls: reporting works for an artist, the host-only ones are off for them, the host\'s that replace the art are off, and Bake and Merge warn', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  await test.step('reporting a person and a room still works for an artist', async () => {
    const box = chat(host).getByRole('textbox', { name: 'Message' });
    await box.fill('hello from the host');
    await box.press('Enter');
    const message = chat(artist).getByRole('log').locator('.message').filter({ hasText: 'hello from the host' });
    await message.hover();
    await message.getByRole('button', { name: 'Report message from ansi-fan' }).click();
    const asked = artist.getByRole('dialog', { name: 'Report ansi-fan?' });
    await asked.getByRole('radio', { name: 'Spam or flooding' }).check();
    await asked.getByRole('button', { name: 'Report', exact: true }).click();
    await expect.poll(() => room.from('p_1').filter((m) => m.type === 'report').length).toBe(1);

    await expect(asked).toHaveCount(0);
    await chat(artist).getByRole('button', { name: 'Report room' }).click();
    const roomAsked = artist.getByRole('dialog', { name: 'Report this room?' });
    await roomAsked.getByRole('radio', { name: 'Spam or flooding' }).check();
    await roomAsked.getByRole('button', { name: 'Report', exact: true }).click();
    await expect.poll(() => room.from('p_1').filter((m) => m.type === 'report-room').length).toBe(1);
    expect(await store(artist, 'drawing', (d) => d.mayDraw)).toBe(true);
  });
  await test.step('an artist\'s host-only controls are off, Reset all and SAUCE fields too, and the host\'s still work', async () => {
    await typeAt(artist, 1, 1, 'x');

    const panel = artist.locator('aside.control-panel');
    for (const control of ['#cols', '#rows', '#renderStyle', '#quantize', '#seed']) await expect(panel.locator(control)).toBeDisabled();
    await expect(panel.getByRole('slider').first()).toBeDisabled();
    await expect(panel.getByRole('button', { name: 'RESET' }).first()).toBeDisabled();

    const actions = artist.locator('.edit-toolbar .desktop-only button.primary');
    await expect(actions).toHaveCount(4);   // Bake, Flatten, Merge, Clear
    for (const button of await actions.all()) await expect(button).toBeDisabled();
    for (const name of ['New project', 'Versions']) await expect(panel.getByRole('button', { name })).toBeDisabled();

    // The Select tool's Merge down is the host's too.
    await artist.keyboard.press('Escape');
    await artist.getByRole('button', { name: 'Select', exact: true }).click();
    const mergeDown = artist.locator('.edit-toolbar button.text').filter({ hasText: 'Merge down' });
    await expect(mergeDown).toBeDisabled();

    // Reset all is off for the artist, and the host's isn't.
    const reset = artist.getByRole('button', { name: 'RESET ALL' });
    await expect(reset).toBeDisabled();
    await expect(host.getByRole('button', { name: 'RESET ALL' })).toBeEnabled();

    // SAUCE fields are off for the artist; the host's still work.
    await tab(artist, 'SAUCE').click();
    const title = artist.getByLabel('Title');
    await expect(title).toBeDisabled();
    await tab(host, 'SAUCE').click();
    await host.getByLabel('Title').fill('Harbor');
    await expect.poll(() => store(artist, 'project', (p) => p.sauceTitle)).toBe('Harbor');
    await expect(title).toHaveValue('Harbor');
    await tab(artist, 'ANSI').click();

    // Saving stays.
    await expect(artist.locator('.edit-toolbar')).toBeVisible();
    await artist.keyboard.press('ControlOrMeta+s');
    await expect(artist.getByRole('dialog')).toBeVisible();
    await artist.keyboard.press('Escape');
    await expect(artist.getByRole('dialog')).toHaveCount(0);
  });
  await test.step('host: Open, New image, Blank canvas, restore and Clear are off while an artist is connected, and Bake warns', async () => {
    await tab(host, 'ANSI').click();   // from SAUCE
    await settled(host);
    await typeAt(host, 1, 1, 'h');

    const clear = host.locator('.edit-toolbar .desktop-only button.primary').nth(3);
    await expect(clear).toBeDisabled();
    const undone = host.locator('.edit-toolbar .desktop-only button.primary').nth(2);
    await expect(undone).toBeEnabled();   // Merge isn't: it warns instead

    const panel = host.locator('aside.control-panel');
    for (const name of ['New project', 'Versions']) await expect(panel.getByRole('button', { name })).toBeDisabled();

    // Dropping a file opens nothing, and says why.
    const id = await store(host, 'project', (p) => p.documentId);
    const dropped = await host.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['x'], 'other.png', { type: 'image/png' }));
      return data;
    });
    await expect(toast(host)).toHaveCount(0);
    await host.dispatchEvent('.drop-zone', 'drop', { dataTransfer: dropped });
    await expect(toast(host)).toBeVisible();
    expect(await store(host, 'project', (p) => p.documentId)).toBe(id);

    // Bake warns, as Merge does.
    await store(host, 'project', (p) => { p.setSlider('brightness', 120); p.commitSliders('brightness'); });
    await host.locator('.edit-toolbar .desktop-only button.primary').first().click();
    const dialog = host.getByRole('dialog', { name: 'Bake' });
    await expect(dialog.getByText(await said(host, BAKE_WARNING))).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await store(host, 'project', (p) => p.brightness)).toBe(120);
  });
  await test.step('host: Merge warns before the question it asks, and afterward undo can\'t take it back', async () => {
    await typeAt(host, 2, 2, 'M');
    await expect.poll(() => chars(artist, 2, 2, 2)).toBe('M');
    await expect(undoButton(host)).toBeEnabled();

    await host.locator('.edit-toolbar .desktop-only button.primary').nth(2).click();
    const dialog = host.getByRole('dialog', { name: 'Merge down' });
    await expect(dialog.getByText(await said(host, MERGE_WARNING))).toBeVisible();
    await dialog.getByRole('button', { name: /Keep crisp cells/ }).click();
    await expect(undoButton(host)).toBeDisabled();
    await expect.poll(() => store(host, 'project', (p) => p.editCells.size)).toBe(0);
    await expect.poll(() => store(artist, 'project', (p) => p.editCells.size), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => chars(artist, 2, 2, 2)).toBe('M');
  });
});

// One host and artist on gradient, the artist put back to watching twice and asked back after each: first with the
// chat open (said in it), then with it folded (a toast, closed so End room's is its own, and the host's merge undone
// so the artist has a layer to draw on); End room last, as it ends the room.
test('an artist put back and the room ended: back to watching in the open chat, the host alone again with it folded, and End room', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  await test.step('back to watching: said once in the open chat, the art stays open, drawing on it reaches nobody, and asked again the notice goes', async () => {
    await typeAt(artist, 4, 4, 'a');
    await expect.poll(() => chars(host, 4, 4, 4)).toBe('a');
    await expect(rowOf(host).getByText('artist', { exact: true })).toBeVisible();

    await fromMenu(host, 'Back to watching');
    await mayDraw(artist).toBe(false);
    await expect(rowOf(host).getByText('artist', { exact: true })).toHaveCount(0);
    await expect(notice(artist)).toBeVisible();
    await expect(toast(artist)).toHaveCount(0);   // with the chat open, it isn't said twice
    expect(await store(artist, 'project', (p) => [!!p.image, p._sharing, p.canUndo])).toEqual([true, null, false]);
    expect(await chars(artist, 4, 4, 4)).toBe('a');
    await expect(artist.locator('aside.control-panel #cols')).toBeEnabled();

    const hostEdits = await edits(host);
    await typeAt(artist, 9, 9, 'n');
    expect(await chars(artist, 9, 9, 9)).toBe('n');
    await artist.waitForTimeout(300);
    expect(await edits(host)).toBe(hostEdits);
    expect(await store(artist, 'room', (r) => r.role)).toBe('watch');

    // Asked again and accepting, the notice goes.
    await fromMenu(host, 'Make artist');
    await invitation(artist).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(artist).toBe(true);
    await expect(notice(artist)).toHaveCount(0);
  });
  await test.step('host alone again has its normal controls, and with the chat folded the artist hears so as a toast', async () => {
    await typeAt(host, 1, 1, 'h');
    await artist.getByRole('button', { name: 'Collapse panel' }).click();
    await fromMenu(host, 'Back to watching');
    await mayDraw(artist).toBe(false);
    await expect(toast(artist)).toBeVisible();   // what the chat panel would have said
    await toast(artist).click();   // closed, so End room's is its own
    await expect(toast(artist)).toHaveCount(0);

    const clear = host.locator('.edit-toolbar .desktop-only button.primary').nth(3);
    await expect(clear).toBeEnabled();
    await expect(undoButton(host)).toBeEnabled();
    await host.locator('.edit-toolbar .desktop-only button.primary').nth(2).click();
    const dialog = host.getByRole('dialog', { name: 'Merge down' });
    await expect(dialog.getByText(await said(host, MERGE_WARNING))).toHaveCount(0);
    await dialog.getByRole('button', { name: /Keep crisp cells/ }).click();
    await expect(undoButton(host)).toBeEnabled();   // undoable again, as alone
    await expect(host.locator('aside.control-panel').getByRole('button', { name: 'Versions' })).toBeEnabled();
  });
  await test.step('End room asks, ends it for artists too, and the art stays open to save', async () => {
    // The merge undone, so there's a layer for the artist again, and they're asked back, with the chat open again.
    await undoButton(host).click();
    await expect.poll(() => store(host, 'project', (p) => p.hasEditLayer)).toBe(true);
    await artist.getByRole('button', { name: 'Expand panel' }).click();
    await fromMenu(host, 'Make artist');
    await invitation(artist).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(artist).toBe(true);
    await settled(artist);
    await typeAt(artist, 6, 3, 'k');
    await expect.poll(() => chars(host, 3, 6, 6)).toBe('k');

    await chat(host).getByRole('button', { name: 'End room' }).click();
    const asked = host.getByRole('dialog', { name: 'End this room?' });
    await expect(toast(artist)).toHaveCount(0);
    await asked.getByRole('button', { name: 'End room' }).click();

    await expect.poll(() => store(artist, 'room', (r) => r.role)).toBe(null);
    await expect(toast(artist)).toBeVisible();   // said where they are: on ANSI
    await selected(artist, 'ANSI');
    expect(await store(artist, 'project', (p) => [!!p.image, p._sharing, p.canUndo])).toEqual([true, null, false]);
    expect(await chars(artist, 3, 6, 6)).toBe('k');
    await expect(artist.locator('.edit-toolbar .desktop-only button.primary').nth(3)).toBeEnabled();   // an ordinary document
    const download = await saveAs(artist, 'Save project (.pho)');
    expect(download.suggestedFilename()).toMatch(/^neon harbor.*\.pho$/);
  });
});

test('an artist who dropped out holds nothing up: the host\'s controls come back, and opening something empties the list', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  await artist.close();
  await expect.poll(() => store(host, 'drawing', (d) => d.othersHere)).toBe(false);
  expect(await store(host, 'drawing', (d) => d.artists)).toEqual([ARTIST.id]);
  const clear = host.locator('.edit-toolbar .desktop-only button.primary').nth(3);
  await expect(clear).not.toHaveAttribute('data-off-reason');   // off now only because the layer is empty
  host.on('dialog', (dialog) => dialog.accept());
  await host.locator('aside.control-panel').getByRole('button', { name: 'New project' }).click();
  await expect.poll(() => store(host, 'drawing', (d) => d.artists)).toEqual([]);
});

// One host and artist on tall.png at 100%. Keys first, as they move no view; then the chat's Exit; then presses,
// scrolling and zooming, which move it; the held stroke last, on the view put back. The host's page goes away three
// times, its question accepted by the one handler.
test('paused while the host is away: keys change nothing, the chat stays free, presses draw nothing while scrolling and zoom work, and a held stroke waits for the host', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room, { image: 'images/tall.png' });
  await store(artist, 'workspace', (w) => { w.ansiZoom = 1; });
  await toTopOfArt(artist);
  host.on('dialog', (dialog) => dialog.accept());
  await test.step('paused: typing, Delete, paste, undo and redo change nothing', async () => {
    await typeAt(artist, 2, 2, 'abc');
    await expect.poll(() => chars(host, 2, 2, 4)).toBe('abc');
    await artist.getByRole('button', { name: 'Select', exact: true }).click();
    await artist.keyboard.press('ControlOrMeta+a');
    await artist.keyboard.press('ControlOrMeta+c');
    await store(artist, 'project', (p) => p.commitPending());   // the run that's open would end by itself in the middle
    const state = () => store(artist, 'project', (p) => ({
      cells: JSON.stringify([...p.editCells]), version: p.history.version, waiting: p._sharing.pending.size, paint: p.hasPaint,
    }));
    const before = await state();
    const selection = await store(artist, 'workspace', (w) => w.selection);

    const release = await hostAway(host);
    await expect(pauseLayer(artist)).toBeVisible();

    await artist.keyboard.press('Delete');
    await artist.keyboard.press('ControlOrMeta+x');
    await artist.keyboard.press('ControlOrMeta+v');
    await artist.waitForTimeout(100);   // a paste with no paste event goes after 50 ms
    await artist.keyboard.press('ArrowRight');
    await artist.keyboard.press('s');
    await artist.keyboard.press(undoKey);
    await artist.keyboard.press(redoKey);
    expect(await state()).toEqual(before);
    expect(await store(artist, 'workspace', (w) => w.selection)).toEqual(selection);

    await artist.keyboard.press('Escape');   // letting go of a selection is an undo step of its own
    await artist.getByRole('button', { name: 'Edit Mode' }).click();
    await store(artist, 'workspace', (w) => { w.textCursor = { col: 2, row: 2 }; });
    await artist.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    const typing = await state();
    await artist.keyboard.type('zz');
    await artist.keyboard.press('Backspace');
    await artist.keyboard.press('Delete');
    await artist.keyboard.press('Enter');
    expect(await state()).toEqual(typing);
    expect(typing.cells).toBe(before.cells);
    await expect(artist.locator('.waiting')).toHaveCount(0);   // nothing's waiting

    release();
    await expect(pauseLayer(artist)).toHaveCount(0, { timeout: 20_000 });
  });
  await test.step('the pause layer isn\'t over the chat: Exit takes a press', async () => {
    const release = await hostAway(host);
    await expect(pauseLayer(artist)).toBeVisible();

    // Over the chat it isn't: Exit takes a press.
    const exit = chat(artist).getByRole('button', { name: 'Exit', exact: true });
    const at = await exit.boundingBox();
    expect(await artist.evaluate(({ x, y }) => !document.elementFromPoint(x, y).closest('.pause-layer'), { x: at.x + 2, y: at.y + 2 })).toBe(true);
    release();
    await expect(pauseLayer(artist)).toHaveCount(0, { timeout: 20_000 });
  });
  await test.step('paused: the layer shows and takes presses, and scrolling and zoom still work', async () => {
    await store(artist, 'workspace', (w) => { w.ansiZoom = 1; });
    await toTopOfArt(artist);
    await typeAt(artist, 2, 2, 'q');
    await expect.poll(() => chars(host, 2, 2, 2)).toBe('q');
    const before = await edits(artist);

    const release = await hostAway(host);
    await expect(pauseLayer(artist)).toBeVisible();
    const view = artist.locator('.ansi-editor > article');

    // A press lands on the layer and draws nothing, with the tool still lit.
    await artist.getByRole('button', { name: 'Pencil' }).click();
    await expect(artist.getByRole('button', { name: 'Pencil' })).toBeEnabled();
    const at = await cellPoint(artist, 10, 10);
    await artist.mouse.move(at.x, at.y);
    expect(await artist.evaluate(({ x, y }) => !!document.elementFromPoint(x, y).closest('.pause-layer'), at)).toBe(true);
    await artist.mouse.down();
    await artist.mouse.move(at.x + 40, at.y, { steps: 3 });
    await artist.mouse.up();
    expect(await edits(artist)).toBe(before);
    expect(await store(artist, 'project', (p) => p.hasPaint)).toBe(false);

    const scroll = () => view.evaluate((el) => el.scrollTop);
    const top = await scroll();
    await artist.mouse.wheel(0, 300);
    await expect.poll(scroll).toBeGreaterThan(top);
    await artist.keyboard.down('Control');
    await artist.mouse.wheel(0, 200);
    await artist.keyboard.up('Control');
    await expect.poll(() => store(artist, 'workspace', (w) => w.ansiZoom)).toBeLessThan(1);

    release();
    await expect(pauseLayer(artist)).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(() => store(artist, 'drawing', (d) => d.artists)).toEqual([ARTIST.id]);
    await expect.poll(() => store(host, 'drawing', (d) => d.artists)).toEqual([ARTIST.id]);

    // Drawing again reaches the host, after its reload.
    await toTopOfArt(artist);
    await typeAt(artist, 8, 8, 'b');
    await tab(host, 'ANSI').click();
    await expect.poll(() => edits(host), { timeout: 10_000 }).toContain('"char":"b"');
    await sameArt(artist, host);
  });
  await test.step('paused: a stroke held down ends, shows as waiting, and goes out when the host is back', async () => {
    await store(artist, 'workspace', (w) => { w.ansiZoom = 1; });   // the view put back
    await toTopOfArt(artist);
    await typeAt(host, 20, 12, 'u');   // host's own, kept through it
    await expect.poll(() => chars(artist, 12, 20, 20)).toBe('u');

    // The host hears nothing more from them, so what's drawn stays unechoed.
    await store(host, 'room', (r) => { r._host.heardBefore = r._host.heard; r._host.heard = () => {}; });
    await artist.keyboard.press('Escape');
    await artist.getByRole('button', { name: 'Pencil' }).click();
    const a = await cellPoint(artist, 5, 5), b = await cellPoint(artist, 15, 5);
    await artist.mouse.move(a.x, a.y);
    await artist.mouse.down();
    await artist.mouse.move(b.x, b.y, { steps: 6 });
    await expect.poll(() => store(artist, 'project', (p) => p.hasPaint)).toBe(true);
    expect(await store(host, 'project', (p) => p.hasPaint)).toBe(false);

    await hostSaysAway(host);
    await expect(pauseLayer(artist)).toBeVisible();
    await expect.poll(() => store(artist, 'workspace', (w) => w.isPainting)).toBe(false);   // the press has ended
    const waiting = artist.locator('.waiting');
    await expect(waiting).toHaveCount(1);
    await expect(waiting).toBeVisible();
    const c = await cellPoint(artist, 25, 5);
    await artist.mouse.move(c.x, c.y, { steps: 3 });   // moving on draws nothing
    const drawn = await shownCells(artist);
    await artist.mouse.up();
    expect(await shownCells(artist)).toBe(drawn);
    expect(await store(artist, 'project', (p) => p._sharing.pending.size)).toBeGreaterThan(0);

    // Back on a new connection, what never reached the host goes, once.
    await store(host, 'room', (r) => { r._host.heard = r._host.heardBefore; });
    await expect(pauseLayer(artist)).toHaveCount(0, { timeout: 20_000 });
    await expect(artist.locator('.waiting')).toHaveCount(0);
    await expect.poll(() => store(artist, 'project', (p) => p._sharing.pending.size), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => store(host, 'project', (p) => p.hasPaint)).toBe(true);
    await expect(async () => expect(await shownCells(artist)).toBe(await shownCells(host))).toPass({ timeout: 10_000 });

    // And drawing goes on, numbered once.
    await artist.getByRole('button', { name: 'Edit Mode' }).click();
    await typeAt(artist, 30, 12, 'n');
    await expect.poll(() => chars(host, 12, 30, 30), { timeout: 10_000 }).toBe('n');
    expect(await store(host, 'project', (p) => p._ledger.sum === p.editLayerSum())).toBe(true);
  });
});

// One host and artist on tall.png, the artist at 100%. Cursors first; then a mark at the view's edge; then a tag
// pressed, which moves the host's view; following last, as it adds a watcher and ends with the host away. Each step
// puts the views where it needs them.
test('others\' cursors and marks on tall art: cursors with names and their switch, a cell partly out of view, a tag pressed to go there, and following an artist who scrolls', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room, { image: 'images/tall.png' });
  await store(artist, 'workspace', (w) => { w.ansiZoom = 1; });
  await test.step('others\' cursors show with a name, Show others\' cursors turns them off, and going to the ROOM tab takes yours away', async () => {
    const toggle = chat(artist).getByRole('checkbox', { name: 'Show others\' cursors' });
    await expect(toggle).toBeChecked();

    const at = await cellPoint(host, 10, 10);
    await host.mouse.move(at.x, at.y);
    await host.mouse.move(at.x + 8, at.y);
    const theirs = artist.locator('.artist-cursor');
    await expect(theirs).toHaveCount(1);
    await expect(theirs).toContainText('ansi-fan');
    await expect(host.locator('.artist-cursor')).toHaveCount(0);   // never your own

    await toggle.uncheck();
    await expect(theirs).toHaveCount(0);
    await toggle.check();
    await expect(theirs).toHaveCount(1);

    const mine = await cellPoint(artist, 20, 12);
    await artist.mouse.move(mine.x, mine.y);
    await artist.mouse.move(mine.x + 8, mine.y);
    await expect(host.locator('.artist-cursor')).toContainText('tin_owl');

    // Going to the ROOM tab takes their cursor off the others' screens.
    await expect(host.locator('.artist-cursor').filter({ hasText: ARTIST.name })).toHaveCount(1);
    await tab(artist, 'ROOM').focus();
    await artist.keyboard.press('Enter');   // the pointer stays where it was, so it never moves off the art
    await expect.poll(() => store(artist, 'workspace', (w) => w.editorTab)).toBe('room');
    await expect(host.locator('.artist-cursor').filter({ hasText: ARTIST.name })).toHaveCount(0);
  });
  await test.step('someone whose cell is only partly out of view is marked where they are, and no tag lies over the art', async () => {
    await tab(artist, 'ANSI').click();   // from ROOM
    await settled(artist);
    await artist.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = 0; });
    const { height } = await artist.locator('.ansi-editor .display').boundingBox();
    const rowHeight = height / (await store(artist, 'project', (p) => Math.ceil(p.rows / 2)));
    await artist.locator('.ansi-editor > article').evaluate((el, by) => { el.scrollTop = by; }, rowHeight * 1.5);   // half of the second row is out of view
    expect(await artist.locator('.ansi-editor > article').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const at = await cellPoint(host, 1, 1);
    await host.mouse.move(at.x, at.y);
    await host.mouse.move(at.x + 1, at.y);
    await expect(artist.locator('.artist-cursor').or(artist.getByRole('button', { name: /^Go to / }))).toHaveCount(1);
    await expect(artist.getByRole('button', { name: /^Go to / })).toHaveCount(0);
  });
  await test.step('pressing the tag of an artist off screen goes to where they are', async () => {
    await store(host, 'workspace', (w) => { w.ansiZoom = 1; });
    await store(artist, 'workspace', (w) => { w.ansiZoom = 1; });
    const view = (page) => page.locator('.ansi-editor > article');
    await view(artist).evaluate((el) => { el.scrollTop = el.scrollHeight - el.clientHeight; });
    await expect.poll(() => store(artist, 'workspace', (w) => w.ansiViewOrigin.row)).toBeGreaterThan(400);
    await view(host).evaluate((el) => { el.scrollTop = 0; });

    const box = await view(artist).boundingBox();
    await artist.mouse.move(box.x + 200, box.y + 200);
    await artist.mouse.move(box.x + 210, box.y + 200);
    const tag = host.getByRole('button', { name: 'Go to tin_owl' });
    await expect(tag).toBeInViewport();
    const editsBefore = await edits(host);
    await tag.click();
    await expect.poll(() => view(host).evaluate((el) => el.scrollTop)).toBeGreaterThan(1000);
    await expect(host.locator('.artist-cursor').filter({ hasText: 'tin_owl' })).toBeInViewport();
    await expect(tag).toHaveCount(0);
    expect(await edits(host)).toBe(editsBefore);   // the press drew nothing
  });
  await test.step('a followed artist who scrolls with the pointer still is followed there, and one who was away is followed again once drawing resumes, without moving the pointer', async () => {
    await artist.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = 0; });   // from the bottom
    const { view, seen } = await followingOwl(artist, context, room);
    const before = await seen();
    await artist.mouse.wheel(0, 900);   // the pointer doesn't move
    await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBeGreaterThan(400);
    const row = await store(artist, 'workspace', (w) => w.sharedView.row);
    expect(row).toBeGreaterThan(before);
    await expect.poll(seen, { timeout: 10_000 }).toBe(row);

    await expect.poll(() => store(host, 'drawing', `(d) => d.cursors['${ARTIST.id}']?.view ?? null`), { timeout: 10_000 }).not.toBe(null);
    await hostSaysAway(host);
    await expect.poll(() => store(host, 'drawing', `(d) => d.cursors['${ARTIST.id}']?.view ?? null`), { timeout: 20_000 }).toBe(null);   // the host forgot where they were
    await expect.poll(() => store(artist, 'drawing', (d) => d.paused), { timeout: 20_000 }).toBe(false);
    await expect.poll(() => store(host, 'drawing', `(d) => d.cursors['${ARTIST.id}']?.view ?? null`), { timeout: 20_000 }).not.toBe(null);
  });
});

// One host and artist on gradient, the artist reloading three times: first with the host's art held back, then let go;
// then twice with a fresh autosave id, so each is a reload before autosave. The ROOM tab and being put back last, as
// that ends their drawing. The artist's reloads are each accepted by the one dialog handler.
test('an artist\'s reloads and ROOM tab: back with the art still on its way, back before autosave on their tab or another, and their own document on ROOM', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  artist.on('dialog', (dialog) => dialog.accept());
  await test.step('back from a reload with the room\'s art still on its way, the pause shows, and nothing they\'d draw is replaced', async () => {
    await autosaved(artist);   // autosave has what's open, under this id
    await store(host, 'room', (r) => { r._host.sendProjectBefore = r._host.sendProject; r._host.sendProject = async () => {}; });   // it never comes
    await artist.reload();
    await expect(pauseLayer(artist)).toBeVisible({ timeout: 15_000 });
    expect(await store(artist, 'project', (p) => p._paused)).toBe(true);   // and nothing they'd draw is silently replaced
    await store(host, 'room', (r) => { r._host.sendProject = r._host.sendProjectBefore; });   // for the next reload
  });
  await test.step('an artist reloading before autosave has their document comes back on the tab they were on when the art arrives', async () => {
    await selected(artist, 'ANSI');
    await artist.evaluate(() => sessionStorage.setItem('phosphor-autosave-document', crypto.randomUUID()));   // what a slow first write leaves
    await artist.reload();
    await mayDraw(artist).toBe(true);
    await settled(artist);
    await selected(artist, 'ANSI');
    await addressIs(artist, `/ansi?room=${ROOM_ID}`);
    await typeAt(artist, 2, 2, 'b');
    await expect.poll(() => chars(host, 2, 2, 2), { timeout: 10_000 }).toBe('b');
  });
  await test.step('someone who chose another tab while the art was coming stays there', async () => {
    await artist.evaluate(() => sessionStorage.setItem('phosphor-autosave-document', crypto.randomUUID()));
    await artist.reload();
    await tab(artist, 'ROOM').click();
    await mayDraw(artist).toBe(true);
    await settled(artist);
    await selected(artist, 'ROOM');
  });
  await test.step('an artist\'s ROOM tab shows their own document as it changes, and put back to watching they get the host\'s', async () => {
    await tab(artist, 'ANSI').click();   // from ROOM
    await settled(artist);
    await typeAt(host, 1, 1, 'h');
    await typeAt(artist, 2, 2, 'a');
    await agreed(host, artist);
    await tab(artist, 'ROOM').click();
    await expect(artist.getByLabel('The room\'s art')).toBeVisible();
    await expect.poll(() => artRow(artist, 2)).toContain('a');
    await expect.poll(() => artRow(artist, 1)).toContain('h');

    await typeAt(host, 3, 3, 'n');   // what they hear
    await expect.poll(() => artRow(artist, 3)).toContain('n');
    const own = await store(artist, 'project', (p) => p.cells);
    expect(await store(artist, 'room', (r) => r.art.cells.length)).toBe(own.length);

    await fromMenu(host, 'Back to watching');
    await mayDraw(artist).toBe(false);
    await typeAt(host, 4, 4, 'w');   // only the host's art could say this now
    await expect.poll(() => artRow(artist, 4)).toContain('w');
  });
});

// The host invites two, its page goes away and comes back, and both accept: that is the setup of a mark going when one
// of them leaves, which ends it.
test('two invited and the host reloads: both invitations kept and either accepts, and someone gone takes their mark off the other\'s screen', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room);
  const second = member({ id: 'u_3', username: 'grim_reaper', name: 'grim_reaper', email: 'reaper@example.com' });
  const owl = await invitedPage(context, host, room);
  const reaper = await invitedPage(context, host, room, { me: second });

  await test.step('a host back from a reload still has both invitations, and either can accept', async () => {
    host.on('dialog', (dialog) => dialog.accept());
    const release = await hostAway(host);
    release();
    await expect.poll(() => store(host, 'drawing', (d) => [...d.invited].sort()), { timeout: 20_000 }).toEqual([ARTIST.id, second.id].sort());
    await expect(invitation(owl)).toBeVisible({ timeout: 20_000 });
    await expect(invitation(reaper)).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => store(host, 'drawing', (d) => d.connected.length), { timeout: 20_000 }).toBe(2);
    expect((await store(host, 'drawing', (d) => [...d.invited])).length).toBe(2);

    await invitation(reaper).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(reaper).toBe(true);
    await invitation(owl).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(owl).toBe(true);
  });
  await test.step('someone gone takes their mark off every other artist\'s screen, with no pointer moving', async () => {
    const artist = owl;
    await tab(reaper, 'ANSI').click();
    const at = await cellPoint(reaper, 10, 10);
    await reaper.mouse.move(at.x, at.y);
    await reaper.mouse.move(at.x + 20, at.y + 20);
    await tab(artist, 'ANSI').click();
    const mark = artist.locator('.artist-cursor').filter({ hasText: 'grim_reaper' });
    await expect(mark).toBeVisible();
    await reaper.close();
    await expect(mark).toHaveCount(0, { timeout: 10_000 });
  });
});


test('a watcher follows an artist from the people list, sees everyone only by asking, and goes back to the host when they are put back to watching', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);
  const art = shown(watcher, 'watch-room');
  const list = watcher.getByRole('list', { name: 'Who to follow' });
  const choice = (name) => list.getByRole('button', { name: `Follow ${name}` });
  await expect(choice('tin_owl')).toHaveAttribute('aria-pressed', 'false');
  await expect(choice('ansi-fan')).toHaveAttribute('aria-pressed', 'true');   // it starts on the host
  await expect(art.locator('.host-view')).toHaveCount(1);
  await expect(art.getByRole('button', { name: 'Track ansi-fan' })).toBeVisible();
  await expect(art.locator('.other-view')).toHaveCount(0);

  const box = await artist.locator('.ansi-editor > article').boundingBox();
  await artist.mouse.move(box.x + 100, box.y + 100);
  await artist.mouse.move(box.x + 110, box.y + 100);
  await choice('tin_owl').click();
  await expect(choice('tin_owl')).toHaveAttribute('aria-pressed', 'true');
  await expect(choice('ansi-fan')).toHaveAttribute('aria-pressed', 'false');
  await expect(art.getByRole('button', { name: 'Track tin_owl' })).toBeVisible();
  const theirs = async () => { const { col, row, cols, rows } = await store(artist, 'workspace', (w) => w.sharedView); return { col, row, cols, rows }; };
  await expect.poll(async () => { const { col, row, cols, rows } = (await store(watcher, 'room', (r) => r.followedView)) ?? {}; return { col, row, cols, rows }; }, { timeout: 10_000 }).toEqual(await theirs());
  await expect(art.locator('.host-view')).toHaveCount(1);
  await expect(art.locator('.other-view')).toHaveCount(0);   // only the followed one

  const everyone = list.locator('xpath=..').getByRole('checkbox', { name: 'Show everyone' });
  await everyone.check();
  await expect(art.locator('.other-view')).toHaveCount(1);
  await expect(art.locator('.other-view')).toContainText('ansi-fan');
  await everyone.uncheck();
  await expect(art.locator('.other-view')).toHaveCount(0);

  const showBox = list.locator('xpath=..').getByRole('checkbox', { name: 'Show box' });
  await showBox.uncheck();
  await expect(art.locator('.host-view')).toHaveCount(0);
  expect(await store(watcher, 'room', (r) => r.following)).toBe(ARTIST.id);   // still following
  await showBox.check();
  await expect(art.locator('.host-view')).toHaveCount(1);

  await fromMenu(host, 'Back to watching');
  await expect(list).toHaveCount(0);   // no one to choose between: the screen is quiet again
  await expect(art.getByRole('button', { name: 'Track ansi-fan' })).toBeVisible();
  expect(await store(watcher, 'room', (r) => r.following === r.room.hostSub)).toBe(true);
});

// A watcher following tin_owl (the artist, on tall art at 100%), and tin_owl's view as the watcher has it.
async function followingOwl(artist, context, room) {
  const watcher = await watcherPage(context, room);
  await watcher.goto('/');
  await joinFromCard(watcher);
  const view = artist.locator('.ansi-editor > article');
  const box = await view.boundingBox();
  await artist.mouse.move(box.x + 100, box.y + 100);
  await artist.mouse.move(box.x + 110, box.y + 100);
  await watcher.getByRole('list', { name: 'Who to follow' }).getByRole('button', { name: 'Follow tin_owl' }).click();
  const seen = () => store(watcher, 'room', (r) => r.followedView?.row ?? null);
  await expect.poll(seen, { timeout: 10_000 }).not.toBe(null);
  return { watcher, view, box, seen };
}

// Layers together.
// The stack as a page shows it, bottom first, and its cells on every cells layer above the bottom.
const stackOf = (page) => store(page, 'project', (p) => p.layers.map((l) => `${l.id}:${l.name ?? ''}`).join());
const layerCells = (page) => store(page, 'project', (p) => JSON.stringify(p.layers.slice(1).filter((l) => l.kind === 'cells').map((l) => [l.id, [...p.cellsOf(l.id)].map(([key, { char }]) => [key, char]).sort(([a], [b]) => (a < b ? -1 : 1))])));
// The characters on the layer with the name (its default name for one that has none), as 'key=char', in order.
const charsOn = (page, name) => store(page, 'project', `(p) => { const l = p.layers.slice(1).find((each) => (each.name ?? 'Layer ' + each.n) === ${JSON.stringify(name)} && each.kind === 'cells'); return [...p.cellsOf(l.id)].map(([key, { char }]) => key + '=' + char).sort(); }`);
const rowNames = (page) => page.locator('.layers-list li button.pick .name').allTextContents();
const layerMenu = async (page, name, action) => {
  await page.getByRole('button', { name: `${name} options` }).click();
  await page.locator('.layers-list li .menu').filter({ has: page.getByRole('button', { name: `${name} options` }) }).getByRole('button', { name: action, exact: true }).click();
};
const bothSame = (a, b, read) => expect(async () => expect(await read(a)).toEqual(await read(b))).toPass({ timeout: 10_000 });

test('the host and an artist draw on different layers while both add and reorder layers, and the host deletes one after its question', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);

  // The artist adds a layer with the panel's button, renames it, and draws on it; the host draws on the first layer.
  await artist.locator('.side-panel').getByRole('tab', { name: 'Layers' }).click();
  await artist.getByRole('button', { name: 'Add layer', exact: true }).click();
  await expect.poll(() => rowNames(artist)).toHaveLength(3);
  await layerMenu(artist, 'Layer 2', 'Rename');
  await artist.keyboard.type('owl wing');
  await artist.keyboard.press('Enter');
  await typeAt(artist, 2, 2, 'o');

  await pickLayer(host, 'Layer 1');
  await typeAt(host, 6, 4, 'h');

  // Everyone has the layer, its name and the strokes on it, and the host's stroke is on the first layer only.
  await bothSame(host, artist, stackOf);
  await expect.poll(() => rowNames(host)).toContain('owl wing');
  await bothSame(host, artist, layerCells);
  await bothSame(host, artist, shownCells);
  for (const page of [host, artist]) {
    expect(await charsOn(page, 'owl wing')).toEqual(['2,2=o']);
    expect(await charsOn(page, 'Layer 1')).toEqual(['6,4=h']);
  }

  // The host adds a layer of its own and moves the artist's layer down with the menu; the artist keeps drawing on theirs.
  await host.getByRole('button', { name: 'Add layer', exact: true }).click();
  await expect.poll(() => rowNames(host)).toHaveLength(4);
  await layerMenu(host, 'owl wing', 'Move down');
  await typeAt(artist, 3, 2, 'w');
  await bothSame(host, artist, stackOf);
  await bothSame(host, artist, layerCells);
  await bothSame(host, artist, shownCells);
  for (const page of [host, artist]) {
    expect(await charsOn(page, 'owl wing')).toEqual(['2,2=o', '3,2=w']);
    expect(await charsOn(page, 'Layer 1')).toEqual(['6,4=h']);
  }

  // Deleting a layer someone else has picked is refused with a toast, and nothing goes.
  await layerMenu(host, 'owl wing', 'Delete');
  await expect(toast(host)).toHaveCount(0);
  await host.getByRole('dialog', { name: 'Delete owl wing for everyone?' }).getByRole('button', { name: 'Delete layer' }).click();
  await expect(toast(host)).toBeVisible();
  await expect.poll(() => rowNames(artist)).toContain('owl wing');

  // The artist goes to the first layer; now the host's delete asks first, Cancel keeps it, and Delete layer takes it from both.
  await pickLayer(artist, 'Layer 1');
  await expect.poll(() => store(host, 'project', (p) => Object.values(p._picks).map((k) => k.layer).join())).not.toContain(await store(host, 'project', (p) => p.layers.find((l) => l.name === 'owl wing').id));
  await layerMenu(host, 'owl wing', 'Delete');
  const ask = host.getByRole('dialog', { name: 'Delete owl wing for everyone?' });
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => rowNames(host)).toContain('owl wing');
  await layerMenu(host, 'owl wing', 'Delete');
  await host.getByRole('dialog', { name: 'Delete owl wing for everyone?' }).getByRole('button', { name: 'Delete layer' }).click();

  await expect.poll(() => rowNames(artist)).not.toContain('owl wing');
  await expect.poll(() => rowNames(host)).not.toContain('owl wing');
  await bothSame(host, artist, stackOf);
  await bothSame(host, artist, layerCells);
  await bothSame(host, artist, shownCells);
  expect((await rowNames(artist)).length).toBe(3);
});

// Handing over.

const REAPER = member({ id: 'u_3', username: 'grim_reaper', name: 'grim_reaper', email: 'reaper@example.com' });
const agreed = (a, b) => expect.poll(async () => (await edits(a)) === (await edits(b)), { timeout: 15_000, intervals: [100] }).toBe(true);
const roleOf = (page) => store(page, 'room', (r) => r.role);
const isHost = (page) => expect.poll(() => roleOf(page), { timeout: 20_000, intervals: [100] });
const notDrawing = (page) => expect.poll(() => store(page, 'drawing', (d) => d.paused), { timeout: 20_000, intervals: [100] }).toBe(false);
const hereOn = (host, count) => expect.poll(() => store(host, 'drawing', (d) => d.connected.length), { timeout: 20_000, intervals: [100] }).toBe(count);
const makeHost = async (host, name = ARTIST.name) => {
  await fromMenu(host, 'Make host', name);
  await host.getByRole('dialog', { name: `Make ${name} the host?` }).getByRole('button', { name: 'Make host' }).click();
};

// One host and artist on gradient, and grim_reaper watching. What the new host's step reads is said and muted before
// the change; then Make host and what follows it, then the new host's chat, name, welcome and mutes.
test('Make host and the new host: asked first, the old host draws on as an artist, the new host can invite, and the chat, name and welcome carry over with fresh mutes', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room, { welcome: 'hello all' });
  const person = await watcherPage(context, room, { me: REAPER });
  await person.goto('/');
  await joinFromCard(person);
  const say = async (page, text) => {
    const box = chat(page).getByRole('textbox', { name: 'Message' });
    await box.fill(text);
    await box.press('Enter');
  };
  // Said and muted before the change, for the new host's step.
  await say(host, 'before the change');
  await expect(chat(artist).getByRole('log')).toContainText('before the change');
  await store(host, 'room', `(r) => r.mute('${REAPER.id}', true)`);

  await test.step('Make host asks, the host stays an artist whose ROOM tab shows its own document, the new host has no art left over, and can invite', async () => {
    await typeAt(host, 1, 1, 'h');
    await typeAt(artist, 2, 2, 'a');
    await agreed(host, artist);
    await tab(artist, 'ROOM').click();
    await expect.poll(() => artRow(artist, 2)).toContain('a');

    await fromMenu(host, 'Make host');
    await host.getByRole('dialog', { name: 'Make tin_owl the host?' }).getByRole('button', { name: 'Cancel' }).click();
    expect(await roleOf(host)).toBe('host');
    await host.keyboard.press('Escape');

    await makeHost(host);
    await isHost(artist).toBe('host');
    await isHost(host).toBe('watch');
    await mayDraw(host).toBe(true);
    await notDrawing(host);
    await notDrawing(artist);
    await expect(notice(person)).toBeVisible();
    await expect(chat(person).locator('p.host')).toContainText('tin_owl');
    await addressIs(host, `/ansi?room=${ROOM_ID}`);
    expect(await store(host, 'project', (p) => p.canUndo)).toBe(true);

    // The former host's ROOM tab shows the document it carries on with, and the new host has no art left over
    // (nor a ROOM tab: it was on ROOM, and is back on ANSI).
    expect(await store(artist, 'room', (r) => r.art)).toBe(null);
    await selected(artist, 'ANSI');
    await expect(tab(artist, 'ROOM')).toHaveCount(0);
    await tab(host, 'ROOM').click();
    await expect.poll(() => artRow(host, 2)).toContain('a');
    await tab(artist, 'ANSI').click();
    await typeAt(artist, 5, 3, 'z');   // the new host's stroke, on the old host's own document
    await expect.poll(() => artRow(host, 3)).toContain('z');
    await tab(host, 'ANSI').click();
    await settled(host);

    // Everyone draws on, and undo goes by who drew it.
    await typeAt(host, 3, 3, 'o');
    await typeAt(artist, 4, 4, 'n');
    await agreed(host, artist);
    await host.keyboard.press(undoKey);
    await expect.poll(() => chars(artist, 3, 3, 3)).not.toBe('o');
    await agreed(host, artist);

    // The new host hosts: the old one is listed as an artist, and someone else can be asked.
    await chat(artist).getByRole('button', { name: /^\d+ here$/ }).click();
    await expect(rowOf(artist, 'ansi-fan').getByText('artist', { exact: true })).toBeVisible({ timeout: 10_000 });
    await fromMenu(artist, 'Make artist', REAPER.name);
    await expect(invitation(person)).toBeVisible({ timeout: 10_000 });
    await invitation(person).getByRole('button', { name: 'Accept' }).click();
    await mayDraw(person).toBe(true);
    await settled(person);
    await agreed(person, artist);
  });
  await test.step('new host: chat continues, mutes are fresh, name and welcome carry over', async () => {
    await hereOn(artist, 2);
    expect(await store(artist, 'room', (r) => r.muted)).toEqual([]);
    expect(await store(artist, 'room', (r) => r.room.name)).toBe('neon harbor');
    expect(await store(artist, 'room', (r) => r.room.welcome)).toBe('hello all');
    await expect(chat(artist).getByRole('log')).toContainText('before the change');
    await expect(chat(person).getByRole('log')).toContainText('before the change');
    await expect(chat(person).getByRole('log').locator('.presence').filter({ hasText: 'tin_owl' }).filter({ hasText: 'joined' })).toHaveCount(1);   // only when they came

    await expect.poll(() => store(person, 'room', (r) => r.status), { timeout: 20_000 }).toBe('live');
    await say(person, 'said to the new host');
    await expect(chat(artist).getByRole('log')).toContainText('said to the new host');
    await expect(chat(host).getByRole('log')).toContainText('said to the new host', { timeout: 15_000 });
    expect((await store(artist, 'room', (r) => r.session.messages))).toBe(1);
  });
});

// One host, two artists and a watcher; the host's page closes in the first step, past the room's wait. The artists'
// step finds who the room named; the watcher's checks it follows them.
test('the host gone past the wait: the room names a new host, says so, and drawing resumes, and a watcher keeps watching', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 500 });
  const { artist } = await together(host, context, room);
  const second = await artistPage(context, host, room, { me: REAPER });
  const person = await watcherPage(context, room, { me: member({ id: 'u_4', username: 'late_comer', name: 'late_comer' }) });
  await person.goto('/');
  await joinFromCard(person);
  await expect.poll(() => store(person, 'room', (r) => r.following)).toBe('u_1');   // the old host, until the role moves (the watcher's step)
  await typeAt(host, 1, 1, 'h');
  await agreed(host, artist);
  host.on('dialog', (dialog) => dialog.accept());
  let next, other;   // the new host, and the artist who isn't

  await test.step('the host going past the wait: the room names a new host, says so, and drawing resumes', async () => {
    await typeAt(artist, 20, 12, 'a');
    await typeAt(second, 30, 12, 'b');
    await agreed(artist, second);

    await host.close({ runBeforeUnload: false });
    await expect.poll(() => [...room.received.filter((r) => r.msg.type === 'last-change').map((r) => r.msg.n)].length, { timeout: 20_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await roleOf(artist)) === 'host' || (await roleOf(second)) === 'host', { timeout: 20_000 }).toBe(true);
    [next, other] = await roleOf(artist) === 'host' ? [artist, second] : [second, artist];
    await expect(notice(other)).toBeVisible({ timeout: 10_000 });
    await expect(notice(next)).toBeVisible();
    await notDrawing(other);
    await expect(pauseLayer(other)).toHaveCount(0);
    expect(await store(other, 'project', (p) => p.canUndo)).toBe(false);
    expect(await chars(other, 12, 20, 20)).toBe('a');
    expect(await chars(next, 12, 30, 30)).toBe('b');

    await typeAt(other, 5, 5, 'x');
    await typeAt(next, 6, 6, 'y');
    await agreed(next, other);
    await other.keyboard.press(undoKey);
    await expect.poll(() => chars(next, 5, 5, 5), { timeout: 10_000 }).not.toBe('x');
    await agreed(next, other);
  });
  await test.step('a watcher never becomes host, and keeps watching through a handover', async () => {
    const nextId = next === artist ? ARTIST.id : REAPER.id;
    await isHost(next).toBe('host');
    expect(await roleOf(person)).toBe('watch');
    await expect.poll(() => store(person, 'room', (r) => r.following)).toBe(nextId);
    await expect.poll(() => store(person, 'room', (r) => r.status), { timeout: 20_000 }).toBe('live');
    await expect.poll(() => store(person, 'room', (r) => r.room.hostSub)).toBe(nextId);
    await typeAt(next, 3, 3, 'z');
    await expect.poll(() => store(person, 'room', (r) => r.art?.cells.some((c) => c.char === 'z')), { timeout: 10_000 }).toBe(true);
    await expect(person.getByLabel('The room\'s art')).toBeVisible();
  });
});

// A room that names someone with no art: the host says they're on the list, and hands it to them.
const namedWithoutArt = async (host, room, subs, to) => {
  await store(host, 'room', `(r) => { r._connection.send({ type: 'artists', subs: ${JSON.stringify(subs)} }); r._connection.send({ type: 'hand-over', to: ${JSON.stringify(to)} }); }`);
};
const handedOverTo = (room, sub) => room.received.some((r) => r.msg.type === 'hand-over' && r.msg.to === sub);

test('someone named with no art passes the role to an artist who\'s here, and the room goes on', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  const person = await watcherPage(context, room, { me: REAPER });
  const errors = [];
  person.on('pageerror', (error) => errors.push(error.message));
  await person.goto('/');
  await joinFromCard(person);
  await expect.poll(() => store(person, 'room', (r) => r.status), { timeout: 20_000 }).toBe('live');
  await typeAt(host, 1, 1, 'h');
  await agreed(host, artist);

  await namedWithoutArt(host, room, [ARTIST.id, REAPER.id], REAPER.id);
  await isHost(artist).toBe('host');
  expect(handedOverTo(room, ARTIST.id)).toBe(true);
  await expect.poll(() => store(person, 'room', (r) => r.room?.hostSub), { timeout: 20_000 }).toBe(ARTIST.id);   // none between sockets
  expect(await roleOf(person)).toBe('watch');
  expect(room.received.some((r) => r.msg.type === 'end')).toBe(false);
  await expect.poll(() => store(person, 'room', (r) => r.status), { timeout: 20_000 }).toBe('live');
  await typeAt(artist, 20, 12, 'z');
  await expect.poll(() => chars(host, 12, 20, 20), { timeout: 20_000 }).toBe('z');
  expect(errors).toEqual([]);
});

test('a host cut off who comes back as an artist is told who hosts now, with the chat folded, keeps what it had as its own document, finds it in a new tab, and joins with the room\'s', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 100 });
  const { artist } = await together(host, context, room);
  await typeAt(host, 20, 12, 'm');
  await typeAt(artist, 30, 12, 'a');
  await agreed(host, artist);
  await host.getByRole('button', { name: 'Collapse panel' }).click();
  const before = await store(host, 'project', (p) => p.documentId);
  room.dropHost();
  await store(host, 'project', (p) => { p.typeAt(25, 12, 'o', { fg: '#ffffff', bg: '#000000' }); p.commitEdit(); });   // the page lives, and goes on drawing
  await isHost(artist).toBe('host');
  await isHost(host).toBe('watch');
  await mayDraw(host).toBe(true);
  await expect(toast(host)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => store(host, 'project', (p) => p.documentId), { timeout: 20_000 }).not.toBe(before);
  const kept = await host.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open('phosphor-autosave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const get = open.result.transaction('documents').objectStore('documents').get(id);
      get.onsuccess = () => { open.result.close(); resolve(!!get.result); };
    };
  }), before);
  expect(kept).toBe(true);
  await agreed(host, artist);

  const other = await context.newPage();
  await other.goto('/');
  const row = other.getByRole('list', { name: 'Pick up where you left off' }).getByRole('listitem').filter({ hasText: 'gradient' });
  await row.getByRole('button', { name: /^Resume/ }).click();
  await settled(other);
  await expect.poll(() => chars(other, 12, 25, 25)).toBe('o');
  await other.close();
});

test('signing out as host passes the role, and End room doesn\'t', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 200 });
  const { artist } = await together(host, context, room);
  await store(host, 'social', '(s) => { s.signOut(); }');
  await isHost(artist).toBe('host');
  expect(room.from('host').some((m) => m.type === 'end')).toBe(false);
  await expect(notice(artist)).toBeVisible();

  // The new host's End room is what ends it.
  await store(artist, 'room', '(r) => { r.endRoom(); }');
  await expect.poll(() => room.from('host').some((m) => m.type === 'end')).toBe(true);
  await expect.poll(() => roleOf(artist)).toBe(null);
});

test('a chosen artist whose socket drops comes back to the room as its host', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 200 });
  const { artist } = await together(host, context, room);
  await typeAt(artist, 1, 1, 'a');
  await agreed(host, artist);
  await store(artist, 'room', (r) => { r._connection.socket.onmessage = null; });   // it hears nothing more on this one
  host.on('dialog', (dialog) => dialog.accept());
  await host.close({ runBeforeUnload: false });
  await expect.poll(() => room.info().hostSub, { timeout: 20_000 }).toBe(ARTIST.id);
  room.hostWaitMs = 60_000;
  await store(artist, 'room', (r) => r._connection.socket.close());
  await isHost(artist).toBe('host');
  await expect.poll(() => room.from('host').filter((m) => m.type === 'host').length, { timeout: 20_000 }).toBe(2);
  await expect.poll(() => store(artist, 'room', (r) => r.status), { timeout: 20_000 }).toBe('live');
  expect(await chars(artist, 1, 1, 1)).toBe('a');
});

test('an artist who reloads and is named through joined gathers first: it takes the room\'s numbers from whoever has them', async ({ page: host, context }) => {
  const room = fakeRoom({ hostWaitMs: 200 });
  const { artist } = await together(host, context, room);
  const second = await artistPage(context, host, room, { me: REAPER });
  await typeAt(second, 20, 12, 'b');
  await agreed(artist, second);
  const n = await store(artist, 'project', (p) => { p.flushHeard(); return p._sharing.pending.n; });
  await expect.poll(() => store(second, 'project', (p) => p._sharing.pending.n)).toBe(n);   // its own stroke's echo
  room.picking = ARTIST.id;
  await store(artist, 'room', (r) => { r._connection.socket.onmessage = null; });   // it hears nothing more on this one
  host.on('dialog', (dialog) => dialog.accept());
  await host.close({ runBeforeUnload: false });
  await expect.poll(() => room.info().hostSub, { timeout: 20_000 }).toBe(ARTIST.id);
  room.hostWaitMs = 60_000;

  artist.on('dialog', (dialog) => dialog.accept());
  await artist.reload();
  await isHost(artist).toBe('host');
  await expect.poll(() => store(artist, 'project', (p) => p._ledger.n), { timeout: 20_000 }).toBe(n);
  await expect.poll(() => store(artist, 'drawing', (d) => d.paused), { timeout: 20_000 }).toBe(false);
  await agreed(artist, second);
  expect(await chars(artist, 12, 20, 20)).toBe('b');
  await expect(notice(artist)).toBeVisible();
});

// What the ROOM tab shows of the room, as text, for a row of cells.
const artRow = (page, row, length = 8) => store(page, 'room', `(r) => r.art?.cells.slice(${row} * r.art.cols, ${row} * r.art.cols + ${length}).map((c) => c.char).join('') ?? null`);

test('an artist back from a reload in a password room is still an artist, with no new invitation', async ({ page: host, context }) => {
  const room = fakeRoom();
  await goLive(host, room, { password: 'hunter22' });
  const person = await watcherPage(context, room, { me: ARTIST });
  await followLink(person);
  const enter = async () => {
    await person.getByLabel('Password').fill('hunter22');
    await person.getByRole('button', { name: 'Join', exact: true }).click();
  };
  await enter();
  await fromMenu(host, 'Make artist');
  await invitation(person).getByRole('button', { name: 'Accept' }).click();
  await mayDraw(person).toBe(true);

  person.on('dialog', (dialog) => dialog.accept());
  await person.reload();
  await enter();
  await mayDraw(person).toBe(true);
  await expect(invitation(person)).toHaveCount(0);
});

test('someone asked back after leaving isn\'t offered themselves to follow', async ({ page: host, context }) => {
  const room = fakeRoom();
  const { artist } = await together(host, context, room);
  await artist.close({ runBeforeUnload: false });
  const person = await watcherPage(context, room, { me: ARTIST });
  await person.goto('/');
  await joinFromCard(person);
  await expect(invitation(person)).toBeVisible();
  const list = chat(person).getByRole('list', { name: 'Who to follow' });
  await expect(person.getByRole('button', { name: `Follow ${ARTIST.name}` })).toHaveCount(0);
  await expect(list).toHaveCount(0);   // only the host left to follow
});

test('an artist draws in the host\'s font and size, follows a change, and has their own back on leaving', async ({ page: host, browser }) => {
  // Browsers of their own: in one, a font chosen in either tab is chosen in both, which would hide this.
  const context = await otherBrowser(browser);
  const room = fakeRoom();
  await goLive(host, room);
  const font = (page) => page.getByLabel('Font', { exact: true }), size = (page) => page.getByLabel('Font size');
  const fontNow = (page) => store(page, 'workspace', (w) => `${w.displayFontLoaded?.id} ${w.displayFontLoaded?.size}`);
  await tab(host, 'ANSI').click();
  await font(host).selectOption({ label: 'IBM VGA' });

  const artist = await artistPage(context, host, room, { prepare: (page) => store(page, 'workspace', (w) => { w.displayFont = 'unscii'; }) });
  await tab(artist, 'ANSI').click();
  await expect.poll(() => fontNow(artist)).toBe('vga 16');
  await expect(font(artist)).toHaveValue('vga');
  await expect(font(artist)).toBeDisabled();
  await expect(size(artist)).toBeDisabled();
  await expect(artist.getByRole('button', { name: 'Manage fonts' })).toBeDisabled(); // the drawing's settings are the host's
  expect(await store(artist, 'project', (p) => p.cols * 8 + 4)).toBeCloseTo(await artist.locator('.ansi-editor div.display').evaluate((c) => c.getBoundingClientRect().width), 0);

  await size(host).fill('32');
  await size(host).press('Enter');
  await expect.poll(() => fontNow(artist)).toBe('vga 32');
  await expect(size(artist)).toHaveValue('32');

  // Back from a reload it's the host's still, and their own never changed in this browser.
  artist.on('dialog', (dialog) => dialog.accept());
  await artist.reload();
  await mayDraw(artist).toBe(true);
  await expect.poll(() => fontNow(artist), { timeout: 20_000 }).toBe('vga 32');
  expect(await artist.evaluate(() => localStorage.getItem('phosphor.displayFont'))).toBe('unscii');

  await fromMenu(host, 'Back to watching');
  await mayDraw(artist).toBe(false);
  await expect.poll(() => fontNow(artist)).toBe('unscii 16');
  await expect(font(artist)).toBeEnabled();
});
