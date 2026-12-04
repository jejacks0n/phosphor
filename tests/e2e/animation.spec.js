import { test, expect, openApp, store, tab, chars, cellPoint, settled } from './support.js';
import { openLobby } from './social-support.js';

const animateSwitch = (page) => page.getByRole('switch', { name: 'Animate' });
const bar = (page) => page.getByRole('toolbar', { name: 'Animation' });
const addFrame = async (page, kind) => {
  await bar(page).getByRole('button', { name: 'Add frame' }).click();
  await page.getByRole('button', { name: new RegExp(`^${kind}`) }).click();
};
const scrubTo = (page, i) => bar(page).getByRole('slider', { name: 'Frame' }).fill(String(i));
const shown = (page) => bar(page).getByTestId('frame-indicator');

// Edit Mode, typing one character at a cell; the tool stays up for the next.
async function type(page, col, row, char) {
  if (await store(page, 'workspace', (w) => w.activeTool !== 'text')) await page.getByRole('button', { name: 'Edit Mode' }).click();
  const at = await cellPoint(page, col, row);
  await page.mouse.click(at.x, at.y);
  await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
  await page.keyboard.press(char);
  await page.keyboard.press('Escape');
  await expect.poll(() => chars(page, row, col, col)).toBe(char);
}

// The switch and the frame menu. Animate starts off, and the first step leaves it off with two frames; the tabs step
// turns it on from SAUCE. Delete frame takes the two frames down to one and finds itself off there; Move adds a Wipe
// and moves it. Growing the canvas past the limit turns Animate off for good, so it's last.
test('the Animate switch on any tab, and the frame menu, until the canvas grows past the limit', async ({ page }) => {
  await openApp(page);
  await test.step('turning Animate on shows the bar under the canvas; off hides it and keeps the frames', async () => {
    await expect(bar(page)).toBeHidden();
    await animateSwitch(page).check();
    await expect(bar(page)).toBeVisible();
    await addFrame(page, 'Blank');
    await expect(shown(page)).toHaveText('2 / 2');
    await animateSwitch(page).uncheck();
    await expect(bar(page)).toBeHidden();
    expect(await store(page, 'project', (p) => [p.frames.length, p.frame])).toEqual([2, 1]);
  });
  await test.step('Animate works from any tab, and the bar is hidden on SAUCE, not beside the lobby', async () => {
    await tab(page, 'SAUCE').click();
    await animateSwitch(page).check();
    await expect(bar(page)).toBeHidden();
    await tab(page, 'PIXEL').click();
    await expect(bar(page)).toBeVisible();
    await openLobby(page);   // the lobby opens beside the art, which stays as it was
    await expect(bar(page)).toBeVisible();
    await tab(page, 'ANSI').click();
    await expect(bar(page)).toBeVisible();
  });
  await test.step('Delete frame is off with one frame', async () => {
    await expect(shown(page)).toHaveText('2 / 2');
    await bar(page).getByRole('button', { name: 'Frame actions' }).click();
    await page.getByRole('button', { name: 'Delete frame' }).click();
    await expect(shown(page)).toHaveText('1 / 1');
    await bar(page).getByRole('button', { name: 'Frame actions' }).click();
    await expect(page.getByRole('button', { name: 'Delete frame' })).toBeDisabled();
    await page.keyboard.press('Escape');
  });
  await test.step('Move earlier and later reorder the frames', async () => {
    await addFrame(page, 'Wipe');
    await expect(shown(page)).toHaveText('2 / 2');
    await bar(page).getByRole('button', { name: 'Frame actions' }).click();
    await expect(page.getByRole('button', { name: 'Move later' })).toBeDisabled();
    await page.getByRole('button', { name: 'Move earlier' }).click();
    await expect(shown(page)).toHaveText('1 / 2');
  });
  await test.step('a canvas grown past the limit offers no Add frame, and Animate can still be turned off, then is off with a reason', async () => {
    await expect(bar(page).getByRole('button', { name: 'Add frame' })).toBeEnabled();
    await page.evaluate(() => {
      const p = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('project');
      p.cols = 300;
      p.rows = 400;
    });
    await expect(bar(page).getByRole('button', { name: 'Add frame' })).toBeDisabled();
    await animateSwitch(page).uncheck();
    await expect(bar(page)).toBeHidden();
    await expect(animateSwitch(page)).toHaveAttribute('aria-disabled', 'true'); // off, and saying why when tried
    // A tap says why, as a phone has no hover for the title. (A click where it is: Playwright won't click what's
    // marked disabled, which is what the switch says it is.)
    const box = await page.locator('label.animate').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.app-toast')).toContainText('60,000'); // the canvas's own count of cells
    await page.locator('.app-toast').click(); // a click closes it
    await expect(page.locator('.app-toast')).toBeHidden();
    await expect(animateSwitch(page)).not.toBeChecked();
    expect(await store(page, 'project', (p) => p.animate)).toBe(false);
  });
});

// Playing. The first step adds the two Blank frames every step plays (three frames, the keys' "/ 3") and ends paused;
// Enter on the focused buttons ends paused too, and the keys end stopped by Escape. A stroke while playing needs nothing
// drawn before it, and pauses. Typing FPS and Hold ends with the movie playing, so it's last.
test('playing and pausing: the buttons, Enter, the keys, a stroke, and FPS and Hold typed while it plays', async ({ page }) => {
  await openApp(page);
  await animateSwitch(page).check();
  await test.step('Play runs and Pause stops, and the indicator moves', async () => {
    await addFrame(page, 'Blank');
    await addFrame(page, 'Blank');
    const seen = new Set();
    await bar(page).getByRole('button', { name: 'Play' }).click();
    await expect.poll(async () => { seen.add(await shown(page).textContent()); return seen.size; }).toBe(3);
    await bar(page).getByRole('button', { name: 'Pause' }).click();
    await expect(bar(page).getByRole('button', { name: 'Play' })).toBeVisible();
    const at = await shown(page).textContent();
    expect(await store(page, 'project', (p) => `${p.frame + 1} / ${p.frames.length}`)).toBe(at);
  });
  await test.step('Enter on the focused Play button plays rather than pausing and playing', async () => {
    await bar(page).getByRole('button', { name: 'Play' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(true);
    await bar(page).getByRole('button', { name: 'Pause' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    expect(await store(page, 'workspace', (w) => w.playing)).toBe(false);
  });
  await test.step('a key while playing pauses; the keys play, pause and step', async () => {
    await page.locator('.edit-viewport').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('l');
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(true);
    await page.keyboard.press('l');
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(false);
    await scrubTo(page, 0);
    await page.locator('.edit-viewport').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('.');
    await expect(shown(page)).toHaveText('2 / 3');
    await page.keyboard.press(',');
    await expect(shown(page)).toHaveText('1 / 3');
    await page.keyboard.press(',');
    await expect(shown(page)).toHaveText('3 / 3');
    await page.keyboard.press('l');
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(false);
  });
  await test.step('drawing while playing pauses, on the frame showing, and keeps the edit', async () => {
    await page.getByRole('button', { name: 'Pencil' }).click();
    await bar(page).getByRole('button', { name: 'Play' }).click();
    await expect(bar(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    const before = await store(page, 'project', (p) => p.frames.map((f) => f.changes.size));
    expect(before).toEqual([0, 0, 0]);
    const at = await cellPoint(page, 3, 3);
    await page.mouse.click(at.x, at.y);
    await expect(bar(page).getByRole('button', { name: 'Play' })).toBeVisible();
    await expect.poll(() => store(page, 'project', (p) => p.hasEdits)).toBe(true);
    expect(await store(page, 'workspace', (w) => w.playing)).toBe(false);
  });
  await test.step('FPS and Hold can be typed in while the movie plays', async () => {
    await bar(page).getByRole('button', { name: 'Play' }).click();
    await expect.poll(() => store(page, 'workspace', (w) => w.playing)).toBe(true);
    const fps = bar(page).getByRole('spinbutton', { name: 'Frames per second' });
    await fps.selectText();
    await fps.pressSequentially('24', { delay: 150 }); // frames go by between the keys
    await expect(fps).toHaveValue('24');
    await fps.press('Enter');
    expect(await store(page, 'project', (p) => p.fps)).toBe(24);
    expect(await store(page, 'workspace', (w) => w.playing)).toBe(true);
    const hold = bar(page).getByRole('spinbutton', { name: 'Hold' });
    await hold.selectText();
    await hold.pressSequentially('0.5', { delay: 150 });
    await expect(hold).toHaveValue('0.5');
    await hold.press('Enter');
    expect(await store(page, 'project', (p) => p.frames[p.frame].hold)).toBe(0.5);
  });
});

// The frame keys. N needs one frame at the start and leaves five, showing the last; Edit Mode's cursor is placed on it
// and types a comma. Alt+. puts that cursor away with Escape first, so it comes after, on the first frame.
test('the frame keys: N adds frames, and in Edit Mode the keys type until Escape puts the cursor away', async ({ page }) => {
  await openApp(page);
  await animateSwitch(page).check();
  await test.step('N adds a frame after the one showing, of its kind', async () => {
    await page.locator('.edit-viewport').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('n');
    await expect(shown(page)).toHaveText('2 / 2');
    await addFrame(page, 'Duplicate');
    await page.locator('.edit-viewport').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('n');
    await page.keyboard.press('n');
    await expect(shown(page)).toHaveText('5 / 5');
    expect(await store(page, 'project', (p) => p.frames.map((f) => f.kind))).toEqual(['blank', 'blank', 'duplicate', 'duplicate', 'duplicate']);
  });
  await test.step('the keys type in Edit Mode rather than stepping', async () => {
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    const at = await cellPoint(page, 1, 1);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    await page.keyboard.press(',');
    await expect.poll(() => chars(page, 1, 1, 1)).toBe(',');
    await expect(shown(page)).toHaveText('5 / 5');
  });
  // Edit Mode keeps its keys: Alt+. and Alt+, type while typing (≥ and ≤ on a Mac), and step once Escape has put the
  // cursor away; T brings it back where it was.
  await test.step('Alt+. types while typing and steps the frame once Escape has put the cursor away', async () => {
    await page.keyboard.press('Escape'); // the comma's cursor away; Edit Mode stays the tool
    await scrubTo(page, 0);
    await expect(shown(page)).toHaveText('1 / 5');
    const at = await cellPoint(page, 2, 2);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    await page.keyboard.press('A');
    await page.keyboard.press('Alt+Period'); // it types what the keyboard makes of it (Playwright's Alt makes nothing)
    await page.keyboard.press('B');
    await expect.poll(() => chars(page, 2, 2, 2)).toBe('A');
    await expect(shown(page)).toHaveText('1 / 5');
    await expect.poll(() => chars(page, 2, 3, 4)).toMatch(/B/); // the cursor still up, on this frame
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+Period');
    await expect(shown(page)).toHaveText('2 / 5');
    await page.keyboard.press('Alt+Comma');
    await expect(shown(page)).toHaveText('1 / 5');
  });
});

// The scrubber's marks and New cells. The drawn mark needs a frame with nothing drawn on it, so it's first; Duplicate
// and Wipe add their frames after it, and New cells draws on the Wipe frame, which starts clean.
test("the scrubber's marks, and the frame menu's New cells", async ({ page }) => {
  await openApp(page);
  await animateSwitch(page).check();
  await test.step('a frame drawn on gets a tall mark at once', async () => {
    await addFrame(page, 'Blank');
    await expect(page.locator('.scrubber-marks .drawn')).toHaveCount(0);
    await page.getByRole('button', { name: 'Pencil' }).click();
    const at = await cellPoint(page, 3, 3);
    await page.mouse.click(at.x, at.y);
    await expect(page.locator('.scrubber-marks .drawn')).toHaveCount(1);
  });
  await test.step('Add frame Duplicate and Wipe each leave their mark on the scrubber', async () => {
    await addFrame(page, 'Duplicate');
    await expect(page.locator('.scrubber-marks .duplicate')).toHaveCount(1);
    await addFrame(page, 'Wipe');
    await expect(page.locator('.scrubber-marks .wipe')).toHaveCount(1);
  });
  await test.step('New cells in the frame menu sets whether what is drawn next carries on or stays, and changes nothing drawn', async () => {
    await type(page, 2, 2, 'A');
    await addFrame(page, 'Blank');
    await expect.poll(() => chars(page, 2, 2, 2)).toBe('A'); // carried on to the next frame
    const menu = bar(page).getByRole('button', { name: 'Frame actions' });
    await menu.click();
    await expect(page.getByRole('button', { name: 'Carry forward to later frames' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Keep on this frame only' }).click();
    await expect.poll(() => chars(page, 2, 2, 2)).toBe('A'); // still: it was drawn to carry
    await type(page, 4, 2, 'B'); // drawn to stay
    await addFrame(page, 'Blank');
    await expect.poll(() => chars(page, 2, 2, 2)).toBe('A');
    expect(await chars(page, 2, 4, 4)).not.toBe('B');
    await menu.click();
    await expect(page.getByRole('button', { name: 'Keep on this frame only' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Carry forward to later frames' }).click();
    await bar(page).getByRole('button', { name: 'Previous frame' }).click();
    await expect.poll(() => chars(page, 2, 2, 4)).toMatch(/^A.B$/); // and nothing drawn changed
  });
});

// Two frames: what a resize or a scroll sends goes out before a frame's callbacks.
const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

// The bar on screen. The menus open above it at the default size first, then the bar wraps at 600 wide, then the
// phone sizes open both menus. The walk of every size folds the side panel, which the others need open, so it's last.
test('the bar and its menus stay on screen at every size', async ({ page }) => {
  await openApp(page);
  await animateSwitch(page).check();
  await test.step('the menus open above the bar, on screen', async () => {
    await bar(page).getByRole('button', { name: 'Add frame' }).click();
    const box = await page.getByRole('button', { name: /^Wipe/ }).boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
    await page.keyboard.press('Escape');
  });
  await test.step('on a narrow screen the bar wraps and stays on screen', async () => {
    await page.setViewportSize({ width: 600, height: 800 });
    await page.waitForFunction(() => innerWidth === 600);
    await frames(page);
    const box = await bar(page).boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(600);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
    const add = await bar(page).getByRole('button', { name: 'Add frame' }).boundingBox();
    expect(add.x + add.width).toBeLessThanOrEqual(600);
  });
  await test.step('on a phone the menus stay on screen side to side too', async () => {
    for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
      await page.setViewportSize({ width, height });
      // A menu closes on resize, so the resize has to have landed before one opens: the width, then the frame after
      // (resize events go out before a frame's callbacks).
      await page.waitForFunction((w) => innerWidth === w, width);
      await frames(page);
      for (const [name, item] of [['Add frame', /^Duplicate/], ['Frame actions', 'Move earlier']]) {
        await expect.poll(async () => (await bar(page).getByRole('button', { name }).boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
        // A scroll of what holds a menu closes it too, and the click's own scroll into view is heard a frame later: on
        // a slow machine after the click, so the menu opened and closed. It's scrolled to and heard first.
        await bar(page).getByRole('button', { name }).scrollIntoViewIfNeeded();
        await frames(page);
        await bar(page).getByRole('button', { name }).click();
        const menu = await page.locator('.dropdown-content').boundingBox();
        expect(menu.x, `${name} at ${width}`).toBeGreaterThanOrEqual(0);
        expect(menu.x + menu.width, `${name} at ${width}`).toBeLessThanOrEqual(width);
        await expect(page.getByRole('button', { name: item })).toBeVisible();
        await page.keyboard.press('Escape');
      }
    }
  });
  await test.step('at every screen size every control of the bar, and the Animate switch, stays on screen', async () => {
    await store(page, 'workspace', (w) => { w.sidePanelFolded = true; });   // the bar's own width is what's measured, not the panel's
    const inside = async () => bar(page).evaluate((el) => [...el.querySelectorAll('button, input, output')]
      .map((c) => c.getBoundingClientRect()).filter((b) => b.width).every(({ left, right }) => left >= 0 && right <= innerWidth));
    const switchInside = async () => {
      const box = await page.locator('label.animate').boundingBox();
      return box.x >= 0 && box.x + box.width <= page.viewportSize().width;
    };
    for (const [width, height] of [[390, 844], [375, 667], [360, 640], [932, 430], [844, 390], [750, 340], [667, 375], [568, 320], [1400, 900]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(inside, { message: `${width} wide` }).toBe(true);
      await expect.poll(switchInside, { message: `the switch at ${width}` }).toBe(true); // the layout may still be sliding
    }
    await page.setViewportSize({ width: 320, height: 568 }); // the narrowest phone: more lines, but nothing lost
    await expect.poll(inside).toBe(true);
    await expect.poll(switchInside).toBe(true);
  });
});

// The open document's record: when it was last edited, and the frame it's on.
const written = (page) => page.evaluate(async () => {
  const pinia = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia;
  const id = pinia._s.get('project').documentId;
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('phosphor-autosave', 1);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const record = await new Promise((resolve) => { db.transaction('documents').objectStore('documents').get(id).onsuccess = (e) => resolve(e.target.result); });
  db.close();
  if (!record) return null;
  const rest = await new Blob([record.rest]).arrayBuffer(), length = new DataView(rest).getUint32(8, true);
  const json = JSON.parse(new TextDecoder().decode(rest.slice(20, 20 + length)));
  return { editedAt: record.editedAt, frame: json.frame, cells: json.frames?.[json.frame]?.changes.map(([key]) => key) };
});

const GHOST = "the strength set in Ghost's box is remembered across a reload";

// One reload for both. Ghost's strength is set first, then the frames are drawn and typed on and the page reloaded;
// after it, the frame and cells are checked, then Ghost's box is opened again, so the ghost's claim is in two steps
// around the reload's.
test('a reload brings back the animation, its frame and Ghost\'s strength', async ({ page }) => {
  await openApp(page);
  await animateSwitch(page).check();
  await test.step(GHOST, async () => {
    const slider = bar(page).getByRole('slider', { name: 'Ghost opacity' });
    await bar(page).getByRole('button', { name: 'Ghost', exact: true }).click();
    await slider.fill('70');
    expect(await store(page, 'workspace', (w) => w.ghostStrength)).toBe(70);
    await page.keyboard.press('Escape');
    await expect(slider).toHaveCount(0);
  });
  await test.step('a reload brings the animation back on the same frame, including text typed a moment ago', async () => {
    await type(page, 2, 2, 'A');
    await addFrame(page, 'Blank');
    await type(page, 4, 2, 'B');
    await addFrame(page, 'Blank');
    await scrubTo(page, 1);
    await expect(shown(page)).toHaveText('2 / 3');
    const at = await cellPoint(page, 6, 2);
    await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => document.activeElement?.dataset?.textInput !== undefined);
    await page.keyboard.press('C');
    await expect.poll(async () => (await written(page))?.cells).toContain('6,2'); // a write, whether or not the run has ended
    await page.reload();
    await expect(page.locator('.ansi-editor .display')).toBeVisible();
    await settled(page);
    await expect(shown(page)).toHaveText('2 / 3');
    await expect(animateSwitch(page)).toBeChecked();
    await expect.poll(() => chars(page, 2, 2, 2)).toBe('A');
    expect(await chars(page, 2, 4, 4)).toBe('B');
    expect(await chars(page, 2, 6, 6)).toBe('C');
    await scrubTo(page, 0);
    await expect.poll(() => chars(page, 2, 4, 4)).not.toBe('B');
  });
  await test.step(`${GHOST} (after the reload)`, async () => {
    await bar(page).getByRole('button', { name: 'Ghost', exact: true }).click();
    await expect(bar(page).getByRole('slider', { name: 'Ghost opacity' })).toHaveValue('70');
  });
});
