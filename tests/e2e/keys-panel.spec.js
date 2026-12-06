import { test, expect, openApp, store, pickLayer, autosaved, fingers, ctrlWheel } from './support.js';

const animateSwitch = (page) => page.getByRole('switch', { name: 'Animate' });
const bar = (page) => page.getByRole('toolbar', { name: 'Animation' });
const addFrame = async (page, kind) => {
  await bar(page).getByRole('button', { name: 'Add frame' }).click();
  await page.getByRole('button', { name: new RegExp(`^${kind}`) }).click();
};
const scrubTo = (page, i) => bar(page).getByRole('slider', { name: 'Frame' }).fill(String(i));
const shown = (page) => bar(page).getByTestId('frame-indicator');
const panel = (page) => page.getByRole('region', { name: 'Keys' });
const keysButton = (page) => bar(page).getByRole('button', { name: 'Keys', exact: true });
const row = (page, part) => panel(page).locator(`[data-part="${part}"]`);
const diamond = (page, part, at) => row(page, part).locator(`button.key[data-at="${at}"]`);
const keyFrames = (page, part) => row(page, part).locator('button.key').evaluateAll((keys) => keys.map((k) => Number(k.dataset.at)));
const selected = (page) => panel(page).locator('button.key[aria-pressed="true"]');
const menuItem = (page, name) => page.locator('.dropdown-content').getByRole('button', { name, exact: true });
const y = (page, key, at) => store(page, 'project', `(p) => p.resolvedOf(${at}).get('${key}').cell.m[5]`);

// A ball on frame 1 of 7 Blank frames, moved down 24 on frame 7 and selected; more (frame to y) moves it on other
// frames too. Frame 4 shows.
async function ball(page, more = {}) {
  await openApp(page);
  await pickLayer(page);
  await animateSwitch(page).check();
  const key = await store(page, 'project', (p) => p.addShape({ z: 0, closed: true, fill: '#ff0000', stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0],
    points: [[2, 2, 0, 0, 0, 0, 0], [6, 2, 0, 0, 0, 0, 0], [6, 6, 0, 0, 0, 0, 0], [2, 6, 0, 0, 0, 0, 0]] }));
  for (let i = 0; i < 6; i++) await addFrame(page, 'Blank');
  for (const [at, to] of Object.entries({ 6: 24, ...more })) {
    await store(page, 'project', `(p) => { p.showFrame(${at}); p.updateShapes([['${key}', { ...p.shapes.get('${key}'), m: [1, 0, 0, 1, 0, ${to}] }]]); p.noteFrame(); }`);
  }
  await scrubTo(page, 3);
  await store(page, 'workspace', `(w) => { w.vectorSelected = ['${key}']; }`);
  return key;
}

test('Delete, with focus in the panel, deletes the selected keys; the first key stays', async ({ page }) => {
  const key = await ball(page, { 3: 6 });
  expect(await keyFrames(page, 'transform')).toEqual([0, 3, 6]);
  await diamond(page, 'transform', 3).click();
  await page.keyboard.press('Delete');
  await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
  await diamond(page, 'transform', 0).click();
  const version = await store(page, 'project', (p) => p.history.version);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  expect(await store(page, 'project', (p) => p.history.version)).toBe(version); // nothing deleted: no undo step
  expect(await keyFrames(page, 'transform')).toEqual([0, 6]);
  expect(await store(page, 'project', `(p) => p.shapes.has('${key}')`)).toBe(true); // the shape's still there
  await diamond(page, 'transform', 6).click();
  await panel(page).getByRole('button', { name: 'Delete keys' }).click();
  await expect(panel(page).locator('[data-part]')).toHaveCount(0); // it holds still now: no part changes
});

// One ball, then what changes nothing and what the panel's controls do. Each step leaves the frame, the keys and the
// selection as the next one expects, so the order matters: the Fill key goes on frame 4 (a key on frame 1 alone changes
// nothing, so it has no row) before ◀ goes to frame 1.
test('on one ball: a retyped value keys nothing, a Fill chip opens the color box, and ◀ and ▶ step between keys', async ({ page }) => {
  const key = await ball(page);

  await test.step('retyping the value shown keys nothing and is no undo step', async () => {
    const before = await store(page, 'project', (p) => p.historyVersion);
    const field = row(page, 'transform').getByLabel(/^X:/);
    await expect(field).toHaveValue('4');
    await field.fill('4');
    await field.press('Enter');
    expect(await keyFrames(page, 'transform')).toEqual([0, 6]);
    expect(await store(page, 'project', (p) => p.historyVersion)).toBe(before);
  });

  await test.step('a Fill chip opens the color box', async () => {
    await store(page, 'project', `(p) => p.addKey('${key}', 'fill')`);
    await row(page, 'fill').getByRole('button', { name: /^Fill color/ }).click();
    expect(await store(page, 'workspace', (w) => w.colorBox)).toBe('fg');
  });

  await test.step("◀ and ▶ step to the part's previous and next key", async () => {
    const transform = row(page, 'transform');
    await transform.getByRole('button', { name: 'Transform: next key' }).click();
    await expect(shown(page)).toHaveText('7 / 7');
    await expect(transform.getByRole('button', { name: 'Transform: next key' })).toBeDisabled();
    await transform.getByRole('button', { name: 'Transform: previous key' }).click();
    await expect(shown(page)).toHaveText('1 / 7');
    await expect(transform.getByRole('button', { name: 'Transform: previous key' })).toBeDisabled();
  });
});

test('a frame added, deleted or moved leaves no key selected, so Delete takes none the selection slid onto', async ({ page }) => {
  await ball(page, { 3: 6, 4: 12 });
  expect(await keyFrames(page, 'transform')).toEqual([0, 3, 4, 6]);
  await diamond(page, 'transform', 3).click();
  await scrubTo(page, 1);
  await bar(page).getByRole('button', { name: 'Frame actions' }).click();
  await page.getByRole('button', { name: 'Delete frame' }).click();
  await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 2, 3, 5]);
  await expect(selected(page)).toHaveCount(0); // not frame 4's key, now on the index frame 4 had
  await panel(page).focus();
  await page.keyboard.press('Delete');
  expect(await keyFrames(page, 'transform')).toEqual([0, 2, 3, 5]);
});

// Drags what's at locator along the lanes by frames (the mouse); with escape, Escape is pressed before letting go.
// during runs while the pointer's still down.
async function dragBy(page, locator, frames, { escape = false, during } = {}) {
  const [a, b] = await Promise.all([0, 1].map((n) => panel(page).locator('button.frame').nth(n).boundingBox())); // two frames side by side
  const box = await locator.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + frames * (b.x - a.x), y, { steps: 6 });
  await during?.();
  if (escape) await page.keyboard.press('Escape');
  await page.mouse.up();
}
const version = (page) => store(page, 'project', (p) => p.historyVersion);

test('dragging several selected keys keeps their spacing', async ({ page }) => {
  await ball(page, { 2: 6, 3: 12 });
  await diamond(page, 'transform', 2).click();
  await diamond(page, 'transform', 3).click({ modifiers: ['Shift'] });
  await dragBy(page, diamond(page, 'transform', 3), 2);
  await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 5, 6]);
  await expect(selected(page)).toHaveCount(2);
  await expect(diamond(page, 'transform', 4)).toHaveAttribute('aria-pressed', 'true');
});

// One ball through selecting keys, easing them and playing. Each step leaves what the next expects: + Add key's menu
// is read while Transform is the only row; the diamond clicks end with nothing selected, as easing starts off; both
// easing steps undo their easing, and motion's leaves frame 1's tween eased by whole cells, with a Fill key on frame 4;
// the frame number's steps key Transform there too, select both and drag them to frame 5. The art layer goes on frame 1
// of the frames there are, then a Wipe after frame 7 makes the dimmed frame and the frame without the ball that the
// playing steps need, last because they leave it playing.
test('on one ball, the panel selects keys, eases the tween leaving them and follows playback', async ({ page }) => {
  const key = await ball(page);

  await test.step('only the parts that change are rows; + Add key offers the others', async () => {
    await expect(panel(page).locator('[data-part]')).toHaveCount(1);
    expect(await keyFrames(page, 'transform')).toEqual([0, 6]);
    await panel(page).locator('.add-key .dropdown-trigger').click();
    await expect(page.locator('.dropdown-content button')).toHaveText(['Outline', 'Fill', 'Stroke', 'Width', 'Style', 'Start', 'End', 'Stack', 'Follow a path…']);
    await panel(page).locator('.add-key .dropdown-trigger').click();
  });

  await test.step('clicking a diamond selects it and shows its frame; Shift-click adds one; empty lane deselects', async () => {
    await diamond(page, 'transform', 6).click();
    await expect(diamond(page, 'transform', 6)).toHaveAttribute('aria-pressed', 'true');
    await expect(shown(page)).toHaveText('7 / 7');
    await diamond(page, 'transform', 0).click({ modifiers: ['Shift'] });
    await expect(selected(page)).toHaveCount(2);
    await diamond(page, 'transform', 0).click({ modifiers: ['Shift'] });
    await expect(selected(page)).toHaveCount(1);
    await diamond(page, 'transform', 0).click();
    await expect(selected(page)).toHaveCount(1);
    await expect(diamond(page, 'transform', 0)).toHaveAttribute('aria-pressed', 'true');
    await expect(shown(page)).toHaveText('1 / 7');
    const lane = row(page, 'transform').locator('.lane'), box = await lane.boundingBox();
    await lane.click({ position: { x: box.width / 2, y: 2 } });
    await expect(selected(page)).toHaveCount(0);
  });

  await test.step('easing from the top line eases the tween leaving the selected key; undo undoes it', async () => {
    const easing = panel(page).locator('.easing .dropdown-trigger');
    await expect(easing).toBeDisabled(); // nothing selected
    await diamond(page, 'transform', 6).click();
    await expect(easing).toBeDisabled(); // a last key: no tween leaves it
    await diamond(page, 'transform', 0).click();
    await expect(easing).toBeEnabled();
    await expect(easing).toHaveText('No tween');
    await easing.click();
    await menuItem(page, 'Ease in').click();
    await expect.poll(() => y(page, key, 3)).toBe(3);
    await expect(easing).toHaveText('Ease in');
    await expect(row(page, 'transform').locator('.tween')).toHaveCount(1);
    await expect(bar(page).locator('.scrubber-marks .tween')).toHaveCount(5);
    await expect(bar(page).locator('.scrubber-marks .band')).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(bar(page).locator('.scrubber-marks .band')).toHaveCount(0);
    await expect.poll(() => y(page, key, 3)).toBe(0);
  });

  await test.step('Escape closes the easing menu and nothing else: the shape stays selected, and undo undoes the easing', async () => {
    await diamond(page, 'transform', 0).click();
    const easing = panel(page).locator('.easing .dropdown-trigger');
    await easing.click();
    await expect(page.locator('.dropdown-content')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dropdown-content')).toHaveCount(0);
    expect(await store(page, 'workspace', (w) => w.vectorSelected)).toEqual([key]);
    await expect(panel(page).locator('[data-part]')).toHaveCount(1);
    await expect(diamond(page, 'transform', 0)).toHaveAttribute('aria-pressed', 'true');
    await easing.click();
    await menuItem(page, 'Ease in').click();
    await expect.poll(() => y(page, key, 3)).toBe(3);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => y(page, key, 3)).toBe(0);
    await expect(easing).toHaveText('No tween');
  });

  await test.step('motion is off unless a Transform key is selected; By whole cells snaps the move, one undo step', async () => {
    await scrubTo(page, 3);
    await store(page, 'project', `(p) => p.addKey('${key}', 'fill')`); // on frame 4: a key on frame 1 alone changes nothing
    const motion = panel(page).locator('.motion .dropdown-trigger');
    await diamond(page, 'fill', 0).click();
    await expect(motion).toBeDisabled();
    await diamond(page, 'transform', 0).click();
    await expect(motion).toBeDisabled(); // no tween yet to move
    await panel(page).locator('.easing .dropdown-trigger').click();
    await menuItem(page, 'Ease in').click();
    await expect.poll(() => y(page, key, 3)).toBe(3); // half a cell down
    await expect(motion).toBeEnabled();
    await expect(motion).toHaveText('Smoothly');
    await motion.click();
    await menuItem(page, 'By whole cells').click();
    await expect.poll(() => y(page, key, 3)).toBe(4); // a whole cell
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => y(page, key, 3)).toBe(3);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(() => y(page, key, 3)).toBe(4);
    await expect(motion).toHaveText('By whole cells');
  });

  await test.step('clicking a frame number selects every key on that frame', async () => {
    await scrubTo(page, 3);
    await store(page, 'project', `(p) => { p.addKey('${key}', 'transform'); p.addKey('${key}', 'fill'); }`);
    await panel(page).locator('button.frame[data-at="3"]').click();
    await expect(selected(page)).toHaveCount(2);
    await expect(diamond(page, 'transform', 3)).toHaveAttribute('aria-pressed', 'true');
    await expect(diamond(page, 'fill', 3)).toHaveAttribute('aria-pressed', 'true');
    await expect(diamond(page, 'transform', 0)).toHaveAttribute('aria-pressed', 'false');
  });

  await test.step('dragging a frame number drags every key on that frame', async () => {
    await dragBy(page, panel(page).locator('button.frame[data-at="3"]'), 1);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
    expect(await keyFrames(page, 'fill')).toEqual([0, 4]);
    await expect(selected(page)).toHaveCount(2);
  });

  await test.step("an art layer's eased Transform key has its motion off", async () => {
    const art = await store(page, 'project', (p) => {
      p.showFrame(0); // where the shape begins
      return p.addShape({ z: 0, m: [1, 0, 0, 1, 0, 0], art: { cols: 3, rows: 1, cells: [[0, 'A', '#ff0000', null]] } });
    });
    await store(page, 'project', `(p) => { p.showFrame(6); p.updateShapes([['${art}', { ...p.shapes.get('${art}'), m: [1, 0, 0, 1, 8, 16] }]]); p.noteFrame(); }`);
    await scrubTo(page, 3);
    await store(page, 'workspace', `(w) => { w.vectorSelected = ['${art}']; }`);
    await diamond(page, 'transform', 0).click();
    await panel(page).locator('.easing .dropdown-trigger').click();
    await menuItem(page, 'Linear').click();
    await expect(panel(page).locator('.motion .dropdown-trigger')).toBeDisabled(); // an art layer always moves by whole cells
  });

  await test.step("frames outside the shape's life are dimmed", async () => {
    await scrubTo(page, 6);
    await addFrame(page, 'Wipe'); // frame 8, without the ball
    await scrubTo(page, 3);
    await store(page, 'workspace', `(w) => { w.vectorSelected = ['${key}']; }`);
    await expect(panel(page).locator('button.frame[data-at="7"]')).toHaveClass(/out/);
    await expect(panel(page).locator('button.frame[data-at="6"]')).not.toHaveClass(/out/);
    const dim = row(page, 'transform').locator('.lane span.out');
    await expect(dim).toHaveCount(1);
  });

  await test.step('playing past a Wipe keeps the selected keys selected', async () => {
    await diamond(page, 'transform', 6).click();
    await store(page, 'workspace', (w) => { w.playFrame = 7; w.playing = true; });
    await expect(panel(page).locator('[data-part]')).toHaveCount(0);
    await store(page, 'workspace', (w) => { w.playFrame = 2; }); // looped round
    await expect(diamond(page, 'transform', 6)).toHaveAttribute('aria-pressed', 'true');
    await store(page, 'workspace', (w) => { w.playing = false; });
    await expect(diamond(page, 'transform', 6)).toHaveAttribute('aria-pressed', 'true');
    expect(await store(page, 'workspace', (w) => w.selectedKeys)).toEqual([{ part: 'transform', at: 6 }]);
  });

  await test.step('while playing, the rows are those of the frame the playhead shows', async () => {
    await expect(panel(page).locator('[data-part]')).toHaveCount(2); // Transform and Fill
    await store(page, 'workspace', (w) => { w.playFrame = 7; w.playing = true; });
    await expect(panel(page).locator('button.frame.now')).toHaveAttribute('data-at', '7');
    await expect(panel(page).locator('[data-part]')).toHaveCount(0);
    await store(page, 'workspace', (w) => { w.playFrame = 2; });
    await expect(panel(page).locator('[data-part]')).toHaveCount(2);
  });
});

// One ball through typing, the key toggle, deleting and dragging keys, each step going back to keys on frames 1 and 7,
// until Width and W key frame 4 and the Duplicate goes after it: the Duplicate's two steps only read the keys they
// start with, and share its one fixed key. The reload is last.
test("on one ball, typing and the key toggle key the frame showing, undo takes keys back, and a Duplicate's key is fixed", async ({ page }) => {
  const key = await ball(page);

  await test.step('typing X keys Transform on the frame showing; undo takes it back', async () => {
    expect(await keyFrames(page, 'transform')).toEqual([0, 6]);
    const field = row(page, 'transform').getByLabel(/^X:/);
    await field.fill('10');
    await field.press('Enter');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    expect(await store(page, 'project', `(p) => p.shapes.get('${key}').m[4]`)).toBe(6); // the middle was 4
    await expect(field).toHaveValue('10');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
    await expect(field).toHaveValue('4');
  });

  await test.step("a row's key toggle keys the part on the frame showing; lit, it deletes it", async () => {
    const here = row(page, 'transform').getByRole('button', { name: 'Transform: key on this frame' });
    await expect(here).toHaveAttribute('aria-pressed', 'false');
    await here.click();
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    await expect(here).toHaveAttribute('aria-pressed', 'true');
    await here.click();
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
    await scrubTo(page, 0);
    await expect(here).toBeDisabled(); // the first key stays
  });

  await test.step('undo after a delete leaves no stale key selected', async () => {
    await scrubTo(page, 3);
    await row(page, 'transform').getByRole('button', { name: 'Transform: key on this frame' }).click(); // a key on frame 4
    await diamond(page, 'transform', 3).click();
    await page.keyboard.press('Delete');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    await diamond(page, 'transform', 3).click();
    await expect(selected(page)).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z'); // the key's add undone: it's gone, and so is its selection
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
    expect(await store(page, 'workspace', (w) => w.selectedKeys)).toEqual([]);
    await expect(panel(page).getByRole('button', { name: 'Delete keys' })).toBeDisabled();
  });

  await test.step('dragging the first diamond moves when the shape appears, and the shape stays selected', async () => {
    await diamond(page, 'transform', 0).click(); // frame 1 shows, which the shape is about to leave
    await dragBy(page, diamond(page, 'transform', 0), 2);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([2, 6]);
    expect(await store(page, 'workspace', (w) => w.vectorSelected)).toEqual([key]); // still selected, on the frame it begins
    await expect(shown(page)).toHaveText('3 / 7');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 6]);
  });

  await test.step('typing Width or W on an in-between frame keys only that part there', async () => {
    await store(page, 'project', `(p) => { p.showFrame(6); p.updateShapes([['${key}', { ...p.shapes.get('${key}'), width: 3 }]]); p.noteFrame(); p.showFrame(3); }`);
    const parts = () => store(page, 'project', `(p) => [...p.frames[3].parts?.get('${key}') ?? []]`);
    expect(await parts()).toEqual([]);
    const width = row(page, 'width').getByLabel(/^Stroke width/);
    await width.fill('5');
    await width.press('Enter');
    await expect.poll(parts).toEqual(['width']);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(parts).toEqual([]);
    const wide = row(page, 'transform').getByLabel(/^Width percentage/);
    await wide.fill('150');
    await wide.press('Enter');
    await expect.poll(parts).toEqual(['transform']);
  });

  await test.step("a Duplicate's diamond is fixed, and Delete in the panel leaves it", async () => {
    await addFrame(page, 'Duplicate');
    const fixed = row(page, 'transform').locator('button.key.fixed');
    await expect(fixed).toHaveCount(1);
    const frames = await keyFrames(page, 'transform');
    await fixed.click();
    await expect(fixed).toHaveAttribute('aria-pressed', 'true');
    await expect(panel(page).getByRole('button', { name: 'Delete keys' })).toBeDisabled();
    await page.keyboard.press('Delete');
    expect(await keyFrames(page, 'transform')).toEqual(frames);
    await expect(fixed).toHaveCount(1);
  });

  await test.step("a Duplicate's diamonds don't drag", async () => {
    const fixed = row(page, 'transform').locator('button.key.fixed');
    await expect(fixed).toHaveCount(1);
    const at = Number(await fixed.getAttribute('data-at')), frames = await keyFrames(page, 'transform'), before = await version(page);
    await dragBy(page, fixed, 1);
    await dragBy(page, row(page, 'transform').locator('button.key.fixed'), -1);
    expect(await keyFrames(page, 'transform')).toEqual(frames);
    await expect(row(page, 'transform').locator('button.key.fixed')).toHaveAttribute('data-at', String(at));
    expect(await version(page)).toBe(before);
  });

  await test.step('the Keys button opens and folds the panel, and it stays as left across a reload', async () => {
    await expect(panel(page)).toBeVisible();
    await expect(keysButton(page)).toHaveAttribute('aria-pressed', 'true');
    await keysButton(page).click();
    await expect(panel(page)).toBeHidden();
    await expect(keysButton(page)).toHaveAttribute('aria-pressed', 'false');
    await keysButton(page).click();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Hide keyframes panel' }).click();
    await expect(panel(page)).toBeHidden();
    await autosaved(page);
    await page.reload();
    await expect(page.locator('.ansi-editor .display')).toBeVisible();
    await animateSwitch(page).check();
    await expect(keysButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(panel(page)).toBeHidden();
  });
});

// One ball keyed on frames 1, 4 and 7, dragged. Mixed sets the easings it reads and closes its menu; each drag after
// it ends with the keys where they began, except the lost pointerup's, which leaves the key moved, so it's last.
test('on one ball keyed three times, dragging a diamond moves its key, and a drag let go of any way leaves the panel as it should', async ({ page }) => {
  const key = await ball(page, { 3: 12 });

  await test.step('keys with different easings selected show Mixed, with nothing checked in the menu', async () => {
    await store(page, 'project', `(p) => { p.setKeyEasing('${key}', [{ part: 'transform', at: 0 }], 'linear'); p.setKeyEasing('${key}', [{ part: 'transform', at: 3 }], 'easeIn'); }`);
    const easing = panel(page).locator('.easing .dropdown-trigger');
    await diamond(page, 'transform', 0).click();
    await expect(easing).toHaveText('Linear');
    await diamond(page, 'transform', 3).click({ modifiers: ['Shift'] });
    await expect(easing).toHaveText('Mixed');
    await easing.click();
    await expect(page.locator('.dropdown-content button[aria-pressed="true"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  await test.step('dragging a diamond moves the key; the tween stretches; one undo puts it back', async () => {
    await store(page, 'project', `(p) => p.setKeyEasing('${key}', [{ part: 'transform', at: 0 }], 'linear')`);
    expect(await y(page, key, 2)).toBe(8);
    await diamond(page, 'transform', 3).click(); // that key alone selected, as a drag selects it
    const before = await version(page);
    await dragBy(page, diamond(page, 'transform', 3), 1, { during: () => expect.poll(() => y(page, key, 4)).toBe(12) }); // the canvas follows
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
    await expect(diamond(page, 'transform', 4)).toHaveAttribute('aria-pressed', 'true');
    expect(await y(page, key, 2)).toBe(6); // 0 to 12 over four frames now
    expect(await version(page)).toBe(before + 1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    expect(await y(page, key, 2)).toBe(8);
  });

  await test.step('Escape during a drag puts the keys back and leaves no undo step', async () => {
    const before = await version(page);
    await dragBy(page, diamond(page, 'transform', 3), 2, { escape: true });
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    expect(await version(page)).toBe(before);
    expect(await y(page, key, 3)).toBe(12);
    expect(await store(page, 'workspace', (w) => w.vectorSelected)).toEqual([key]); // the Escape was the drag's
    await expect(diamond(page, 'transform', 3)).toHaveAttribute('aria-pressed', 'true');
  });

  await test.step('keys pressed during a drag do nothing; after the drop one undo goes back to before it', async () => {
    const before = await version(page);
    await dragBy(page, diamond(page, 'transform', 3), 1, { during: async () => {
      await page.keyboard.press('ControlOrMeta+z');
      await page.keyboard.press('Delete');
      await page.keyboard.press('Backspace');
    } });
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
    expect(await store(page, 'workspace', (w) => w.vectorSelected)).toEqual([key]);
    expect(await version(page)).toBe(before + 1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    expect(await y(page, key, 3)).toBe(12);
  });

  await test.step('a press whose pointerup never comes leaves the panel usable', async () => {
    const before = await version(page);
    // The pointerup lost (a Ctrl-click's menu, a window switch) on the way to the panel.
    const lose = () => page.evaluate(() => window.addEventListener('pointerup', (event) => event.stopImmediatePropagation(), { capture: true, once: true }));
    await lose(); // during a drag: the browser taking the pointer back puts the keys back
    await dragBy(page, diamond(page, 'transform', 3), 1);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
    await lose(); // before a drag: the next move, with no button down, lets go
    const box = await diamond(page, 'transform', 3).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(x + 30, y);
    expect(await version(page)).toBe(before);
    await dragBy(page, diamond(page, 'transform', 3), 2);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 5, 6]);
    // The window losing focus during a drag puts the keys back.
    await dragBy(page, diamond(page, 'transform', 5), -1, { during: () => page.evaluate(() => window.dispatchEvent(new Event('blur'))) });
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 5, 6]);
    expect(await version(page)).toBe(before + 1);
    await dragBy(page, diamond(page, 'transform', 5), -1);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
  });
});

// The ball, on 200 frames; frame 1 shows.
async function long(page) {
  const key = await ball(page);
  await store(page, 'project', (p) => { p.showFrame(6); while (p.frames.length < 200) p.addFrame('blank'); });
  await scrubTo(page, 0);
  return key;
}
const band = (page) => bar(page).locator('.scrubber-marks .view');
const framesInView = (page) => panel(page).locator('.ruler button.frame').evaluateAll((frames) => frames.map((f) => Number(f.dataset.at)));
const spacing = async (page) => {
  const [a, b] = await Promise.all([0, 1].map((n) => panel(page).locator('.ruler button.frame').nth(n).boundingBox()));
  return b.x - a.x;
};
async function playheadInView(page) {
  const head = await panel(page).locator('.playhead').boundingBox(), lane = await row(page, 'transform').locator('.lane').boundingBox();
  expect(head.x).toBeGreaterThanOrEqual(lane.x);
  expect(head.x + head.width).toBeLessThanOrEqual(lane.x + lane.width);
}

// The ball on 200 frames. The scrolling steps scrub back to frame 1 first, so the lanes and the band start where the
// first step found them; the zoom steps go last, since the zoom is kept and its own step opens the app again.
test('with 200 frames, the lanes scroll, follow the playhead, take a key dragged past their end, and zoom', async ({ page }) => {
  const key = await long(page);

  await test.step('with 200 frames the lanes scroll and the scrubber shows the band; stepping keeps the playhead in view', async () => {
    await expect(band(page)).toBeVisible();
    const frames = await framesInView(page);
    expect(frames[0]).toBe(0);
    expect(frames.length).toBeLessThan(100);
    const range = await bar(page).getByRole('slider', { name: 'Frame' }).boundingBox(), start = await band(page).boundingBox();
    expect(start.x).toBeLessThan(range.x + 10);
    expect(start.width).toBeLessThan(range.width / 2);
    await playheadInView(page);
    // Wheel scrolls.
    const lane = await row(page, 'transform').locator('.lane').boundingBox();
    await page.mouse.move(lane.x + 50, lane.y + 5);
    await page.mouse.wheel(0, 140);
    await expect.poll(async () => (await framesInView(page))[0]).toBeGreaterThan(5);
    // Stepping past the last frame in view brings it into view.
    const last = (await framesInView(page)).at(-1);
    await scrubTo(page, last);
    await bar(page).getByRole('button', { name: 'Next frame' }).click();
    await expect(shown(page)).toHaveText(`${last + 2} / 200`);
    await expect(panel(page).locator('button.frame.now')).toHaveAttribute('data-at', String(last + 1));
    await playheadInView(page);
    await scrubTo(page, 150);
    await expect(panel(page).locator('button.frame.now')).toHaveAttribute('data-at', '150');
    await playheadInView(page);
    expect((await band(page).boundingBox()).x).toBeGreaterThan(range.x + range.width / 2);
  });

  await test.step('a key dragged to the end of a scrolled window scrolls it, and drops past what was in view; one undo puts it back', async () => {
    await scrubTo(page, 0); // the lanes back at the start
    const before = await framesInView(page), at = before[10], last = before.at(-1); // clear of the key at 6
    await store(page, 'project', `(p) => { p.showFrame(${at}); p.addKey('${key}', 'transform'); }`);
    const keyedAt = (i) => store(page, 'project', `(p) => !!p.frames[${i}].parts?.get('${key}')?.has('transform')`);
    const box = await diamond(page, 'transform', at).boundingBox(), lane = await row(page, 'transform').locator('.lane').boundingBox();
    const y = box.y + box.height / 2, was = await version(page);
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(lane.x + lane.width - 12, y, { steps: 6 }); // near the right end, and held there
    await expect.poll(async () => (await framesInView(page))[0], { timeout: 5000 }).toBeGreaterThan(before[0] + 10);
    await page.mouse.up();
    const dropped = Math.max(...await keyFrames(page, 'transform')); // the key went with the window
    expect(dropped).toBeGreaterThan(last);
    expect(await keyedAt(dropped)).toBe(true);
    expect(await keyedAt(at)).toBe(false);
    expect(await version(page)).toBe(was + 1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyedAt(at)).toBe(true);
    expect(await keyedAt(dropped)).toBe(false);
  });

  await test.step('dragging the band scrolls the lanes; keys there drag a frame at a time', async () => {
    await scrubTo(page, 0); // the band back at the start
    const range = await bar(page).getByRole('slider', { name: 'Frame' }).boundingBox(), start = await band(page).boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2 + range.width / 2, start.y + start.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Math.abs(((await band(page).boundingBox())?.x ?? NaN) - (start.x + range.width / 2))).toBeLessThan(8);
    const frames = await framesInView(page), at = frames[5];
    expect(at).toBeGreaterThan(90);
    await store(page, 'project', `(p) => { p.showFrame(${at}); p.addKey('${key}', 'transform'); }`);
    await dragBy(page, diamond(page, 'transform', at), 2);
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([at + 2]); // the diamonds in view
  });

  await test.step('Ctrl-wheel zooms; the zoom stays across a reload', async () => {
    const lane = await row(page, 'transform').locator('.lane').boundingBox();
    await page.mouse.move(lane.x + 100, lane.y + 5);
    await ctrlWheel(page, -100);
    await expect.poll(() => store(page, 'workspace', (w) => w.keysZoom)).toBeCloseTo(17.5);
    await expect.poll(() => spacing(page)).toBeCloseTo(17.5, 0);
    await panel(page).getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(() => spacing(page)).toBeCloseTo(21.9, 0);
    await panel(page).getByRole('button', { name: 'Zoom out' }).click();
    await long(page); // the app opened again
    await expect.poll(() => spacing(page)).toBeCloseTo(17.5, 0);
  });

  await test.step('+ is off at the closest zoom', async () => {
    const zoomIn = panel(page).getByRole('button', { name: 'Zoom in' });
    await expect(zoomIn).toBeEnabled();
    for (let i = 0; i < 8 && await zoomIn.isEnabled(); i++) await zoomIn.click();
    await expect(zoomIn).toBeDisabled();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  // One ball at phone size. The head and the Keys button are read before anything changes, and the window goes back to
  // 390 wide after the narrower sizes. The finger drag keys frame 4 and moves that key to frame 3, before the key
  // toggle's taps, so its first tap isn't read with theirs as a double one; the toggle's steps then key and unkey frame 4.
  // The dozen frames come after the steps that count 7, and French at 360 wide is last.
  test('at phone size, the panel stays in view, its values open in a box, and taps and a finger set keys', async ({ page }) => {
    const key = await ball(page);

    await test.step('the fold, + Add key, easing, motion and Delete are inside the screen', async () => {
      const boxes = await Promise.all(['.fold', '.add-key', '.easing', '.motion', '.delete'].map((c) => panel(page).locator(c).boundingBox()));
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(390);
      }
    });

    await test.step('Keys is inside the window down to 360 wide', async () => {
      for (const width of [390, 375, 360]) {
        await page.setViewportSize({ width, height: 700 });
        await expect.poll(async () => { const box = await keysButton(page).boundingBox(); return box ? box.x + box.width : NaN; }, { message: `${width} wide` }).toBeLessThanOrEqual(width);
      }
      await page.setViewportSize({ width: 390, height: 844 });
    });

    await test.step('a tap selects a diamond; a finger drags it', async () => {
      await store(page, 'project', `(p) => { p.showFrame(3); p.updateShapes([['${key}', { ...p.shapes.get('${key}'), m: [1, 0, 0, 1, 0, 12] }]]); p.noteFrame(); }`); // a key on frame 4
      await diamond(page, 'transform', 6).tap();
      await expect(diamond(page, 'transform', 6)).toHaveAttribute('aria-pressed', 'true');
      await expect(shown(page)).toHaveText('7 / 7');
      const touch = await fingers(page);
      const [a, b] = await Promise.all([0, 1].map((at) => panel(page).locator(`button.frame[data-at="${at}"]`).boundingBox()));
      const box = await diamond(page, 'transform', 3).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      await touch('touchStart', { x, y });
      for (let i = 1; i <= 6; i++) await touch('touchMove', { x: x - (i / 6) * (b.x - a.x), y });
      await touch('touchEnd');
      await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 2, 6]);
    });

    await test.step('the rows have a key toggle, and their values in a box from the button beside it', async () => {
      await scrubTo(page, 3);
      await row(page, 'transform').getByRole('button', { name: 'Transform values' }).tap();
      await expect(page.locator('.dropdown-content').getByRole('spinbutton', { name: /^X/ })).toBeVisible();
      await page.keyboard.press('Escape'); // closes it
      await expect(page.locator('.dropdown-content')).toHaveCount(0);
      const box = await panel(page).boundingBox();
      const here = row(page, 'transform').locator('button.here'), at = await here.boundingBox();
      expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width);
      await here.tap(); // frame 4 is no key
      await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 2, 3, 6]);
      await page.waitForTimeout(500); // Chromium's touch emulation drops the click of a second tap under about 400ms, on any button
      await here.tap(); // lit: deletes it
      await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 2, 6]);
    });

    await test.step('a dozen frames fit, with no band', async () => {
      await store(page, 'project', (p) => { while (p.frames.length < 12) p.addFrame('blank'); });
      await scrubTo(page, 3);
      await expect(panel(page).locator('.ruler button.frame')).toHaveCount(12);
      await expect(band(page)).toHaveCount(0);
      const name = row(page, 'transform').locator('.name');
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // "Transform" isn't cut
    });

    await test.step("on a narrower phone, and in French, Delete stays in view and the rows' names are whole", async () => {
      await store(page, 'project', `(p) => { for (const part of ['outline', 'fill', 'stroke', 'width', 'style', 'z']) p.addKey('${key}', part); }`);
      await expect(panel(page).locator('[data-part]')).toHaveCount(7);
      await store(page, 'project', (p) => { while (p.frames.length < 12) p.addFrame('blank'); });
      await diamond(page, 'transform', 0).tap();
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        for (const language of ['en', 'fr']) {
          await page.getByRole('button', { name: /^(Toggle settings|Afficher\/masquer les paramètres)$/ }).tap();
          await page.getByRole('button', { name: /^(Settings|Réglages)…$/ }).tap(); // Settings > General's language
          await page.locator('#settings-language').selectOption(language);
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await expect(page.locator('html')).toHaveAttribute('lang', language);
          await page.getByRole('button', { name: /^(Toggle settings|Afficher\/masquer les paramètres)$/ }).tap(); // the drawer Settings opened over
          const keys = page.locator('section.keys-panel');
          const right = async () => { const box = await keys.locator('button.delete').boundingBox(); return box ? box.x + box.width : NaN; };
          await expect.poll(right, { message: `${width} ${language}` }).toBeLessThanOrEqual(width); // once the drawer has slid shut
          for (const name of await keys.locator('.row .name').all()) expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), `${width} ${language}`).toBe(true);
        }
      }
    });
  });
});

test.describe('on a tablet, with the side panel open', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  // One ball on a tablet: the head is read before the Fill key adds a row.
  test("the head is whole inside the panel, and Transform's values open in a box that keys the part", async ({ page }) => {
    const key = await ball(page);

    await test.step('the head has every button whole inside the panel, and zoom', async () => {
      const box = await panel(page).boundingBox();
      const head = await Promise.all(['.fold', '.add-key', '.ruler', '.zoom', '.easing', '.motion', '.delete'].map((c) => panel(page).locator(c).boundingBox()));
      for (const b of head) {
        expect(b.x).toBeGreaterThanOrEqual(box.x);
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      }
      for (const cut of [panel(page).locator('.add-key .dropdown-trigger'), row(page, 'transform').locator('.name')]) {
        expect(await cut.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // "+ Add key" and "Transform" whole
      }
      const numbers = await panel(page).locator('.ruler button.frame').count();
      await panel(page).getByRole('button', { name: 'Zoom in' }).click();
      await expect.poll(() => panel(page).locator('.ruler button.frame').count()).toBeLessThan(numbers);
    });

    await test.step("Transform's values, too wide for the row, open in a box from a button there; a value typed in it keys the part", async () => {
      await store(page, 'project', `(p) => p.addKey('${key}', 'fill')`);
      await expect(row(page, 'fill').locator('> .values button.chip')).toBeVisible(); // small enough to stay in its row
      await row(page, 'transform').getByRole('button', { name: 'Transform values' }).click();
      const x = page.locator('.dropdown-content').getByRole('spinbutton', { name: /^X/ });
      await expect(x).toBeVisible();
      await x.fill('5');
      await x.press('Enter');
      await expect(diamond(page, 'transform', 3)).toHaveCount(1); // keyed on frame 4, the one showing
      expect(await store(page, 'project', `(p) => p.shapes.get('${key}').m[4]`)).toBe(1); // the middle was 4
      await expect(x).toBeVisible(); // the box stays open for the next value
    });
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('a second finger pressed during a drag is ignored; one undo puts the keys back', async ({ page }) => {
    await ball(page, { 3: 12 });
    const touch = await fingers(page);
    const [a, b] = await Promise.all([0, 1].map((at) => panel(page).locator(`button.frame[data-at="${at}"]`).boundingBox()));
    const step = b.x - a.x, center = async (locator) => {
      const box = await locator.boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const one = await center(diamond(page, 'transform', 3)), two = await center(panel(page).locator('button.frame[data-at="0"]'));
    await touch('touchStart', one);
    for (let i = 1; i <= 3; i++) await touch('touchMove', { x: one.x + (i / 3) * step, y: one.y });
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
    const moved = { x: one.x + step, y: one.y };
    await touch('touchStart', moved, two);
    for (let i = 1; i <= 3; i++) await touch('touchMove', moved, { x: two.x + (i / 3) * step, y: two.y });
    await touch('touchEnd');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 4, 6]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => keyFrames(page, 'transform')).toEqual([0, 3, 6]);
  });
});
