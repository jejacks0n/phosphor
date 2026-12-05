// On a phone the settings drawer and the side panel (LAYERS, SOCIAL) open over the art, with a strip of it showing. A
// touch on that strip only shuts the drawer, or pushes it back under the finger: no tool sees it, so nothing is painted
// (issue #277). Each comes in under a finger swiped in from the art's edge, and goes back from beside it or its edge.
import { test, expect, openApp, store, cellPoint, drag, fingers } from './support.js';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

// Real touch events, from the browser's input pipeline: a finger down at `from`, dragged to `to` in steps, and up.
async function swipe(page, from, to = from) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= (to === from ? 0 : 8); i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// A finger held down at `from`, moved (in steps, `every` ms apart), held still and lifted when asked: for a pull that
// stops and goes back. Its touches carry the times of a clock of its own, so the speed a drawer reads from them as it
// lifts is the same however busy the machine is: a hold moves that clock on and waits for nothing.
async function finger(page, from) {
  const cdp = await page.context().newCDPSession(page);
  let at = from, time = Date.now() / 1000;
  const send = (type, touchPoints, ms = 16) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: (time += ms / 1000) });
  await send('touchStart', [from]);
  return {
    async to(x, steps = 8, every = 16) {
      for (let i = 1; i <= steps; i++) await send('touchMove', [{ x: at.x + ((x - at.x) * i) / steps, y: at.y }], every);
      at = { x, y: at.y };
    },
    hold: (ms) => { time += ms / 1000; },
    up: () => send('touchEnd', []),
  };
}

const untouched = (page) => store(page, 'project', (p) => [p.hasEdits, p.canUndo]);

async function pencilOnArt(page) {
  await openApp(page);
  await store(page, 'workspace', (w) => { w.outputActiveTool = 'pencil'; });
  expect(await untouched(page)).toEqual([false, false]);
}

// A drag (or a tap) on the art at screen x, along a row of it; it starts on the art, not on a drawer.
async function dragAt(page, x, { tap = false } = {}) {
  const { y } = await cellPoint(page, 0, 4);
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.edit-viewport'), [x, y])).toBe(true);
  await swipe(page, { x, y }, tap ? undefined : { x: x + 30, y: y + 20 });
}

// The Characters field and its ▾ of ready-made sets, in the drawer.
const field = (page) => page.getByRole('textbox', { name: 'Characters' });
const sets = (page) => page.getByRole('combobox', { name: 'Character presets' });
// Where the finger covers the label row, a slider's value shows in a tooltip while it's dragged.
const adjustments = (page) => page.getByRole('group', { name: /Adjustments/ });
const tooltip = (page, name) => adjustments(page).locator('.field').filter({ has: page.getByRole('slider', { name, exact: true }) }).locator('.value-tooltip');

async function openSettings(page) {
  await page.getByTitle('Toggle settings').click();
  await expect(page.locator('section.edit-workspace')).toHaveClass(/settings-open/);
  await page.waitForTimeout(300); // the art slides aside
}

// The drawers follow a finger: in from the art's edges, and back from the strip beside them or their inner edge. None of
// it paints.
test('on a phone a finger pulls the drawers in from the art\'s edges and pushes them back, painting nothing', async ({ page }) => {
  await pencilOnArt(page);

  // The side panel is 280 px wide here: a pull lifted still past 140 px of it opens it, short of that shuts it, unless
  // the finger was still going.
  await test.step('a finger down the art\'s right edge paints nothing and opens nothing; one swiped in from it pulls the side panel out under it, open or back as it lifts', async () => {
    const { y } = await cellPoint(page, 0, 4);
    const right = await page.locator('.edit-viewport').evaluate((el) => el.getBoundingClientRect().right);
    expect(right).toBe(390); // the art reaches the screen's edge
    const panel = page.locator('.side-panel.overlay');
    const open = () => store(page, 'workspace', (w) => w.sidePanelOpen);
    const shut = async () => {
      await page.getByRole('button', { name: 'Collapse panel' }).click();
      await expect(panel).toBeHidden();
    };
    await swipe(page, { x: right - 4, y }, { x: right - 4, y: y + 60 });
    await page.waitForTimeout(300);
    expect(await untouched(page)).toEqual([false, false]);
    expect(await open()).toBe(false);
    await expect(panel).toBeHidden();

    // A second finger makes it a pinch: the art's, which zooms, opening nothing.
    const zoom = await store(page, 'workspace', (w) => w.ansiZoom);
    const touch = await fingers(page);
    const a = { x: right - 4, y }, b = { x: 200, y: y + 100 };
    await touch('touchStart', a);
    await touch('touchStart', a, b);
    await touch('touchMove', a, { x: 120, y: y + 250 });
    await touch('touchEnd');
    await expect.poll(() => store(page, 'workspace', (w) => w.ansiZoom)).toBeGreaterThan(zoom);
    expect(await open()).toBe(false);
    expect(await untouched(page)).toEqual([false, false]);
    await store(page, 'workspace', `(w) => w.setAnsiZoom(${zoom})`);

    // Pulled 100 px, it follows; back to 20 and held, lifted, it goes back.
    let f = await finger(page, { x: right - 4, y });
    await f.to(right - 104);
    expect((await panel.boundingBox()).x).toBeCloseTo(right - 100, 0);
    await f.to(right - 24);
    expect((await panel.boundingBox()).x).toBeCloseTo(right - 20, 0);
    f.hold(200);
    await f.up();
    await expect(panel).toBeHidden();
    expect(await open()).toBe(false);

    // Pulled past half and held, lifted, it opens.
    f = await finger(page, { x: right - 4, y });
    await f.to(right - 204);
    f.hold(200);
    await f.up();
    await expect.poll(open).toBe(true);
    expect((await panel.boundingBox()).x).toBe(right - 280);
    await shut();

    // A flick of 60 px (two moves 16 ms apart: about 1900 px a second) carries it open; a slow drag of 60 px (eight
    // moves 40 ms apart: about 190) goes back; past half, going back as it lifts, it goes back.
    f = await finger(page, { x: right - 4, y });
    await f.to(right - 64, 8, 40);
    await f.up();
    await expect(panel).toBeHidden();
    f = await finger(page, { x: right - 4, y });
    await f.to(right - 64, 2);
    await f.up();
    await expect.poll(open).toBe(true);
    await shut();
    f = await finger(page, { x: right - 4, y });
    await f.to(right - 224);
    await f.to(right - 174, 4);
    await f.up();
    await expect(panel).toBeHidden();
    expect(await open()).toBe(false);
    expect(await untouched(page)).toEqual([false, false]);
  });

  // The settings open 260 px of the screen, the art going that far aside (shrinking and tilting on its left edge, which
  // stays where it's put): a swipe in from the left pulls it there under the finger, as the side panel's does.
  await test.step('a finger swiped in from the art\'s left edge pulls the settings out under it, open or back as it lifts, painting nothing', async () => {
    const { y } = await cellPoint(page, 0, 4);
    const art = page.locator('section.edit-workspace');
    const left = await page.locator('.edit-viewport').evaluate((el) => el.getBoundingClientRect().left);
    expect(left).toBe(0); // the art reaches the screen's edge
    const open = () => store(page, 'workspace', (w) => w.settingsOpen);
    const artAt = async () => (await art.boundingBox()).x;

    let f = await finger(page, { x: left + 4, y });
    await f.to(left + 104);
    expect(Math.abs(await artAt() - 100)).toBeLessThan(1);
    await f.to(left + 24);
    expect(Math.abs(await artAt() - 20)).toBeLessThan(1);
    f.hold(200);
    await f.up();
    await expect.poll(artAt).toBe(0);
    expect(await open()).toBe(false);

    f = await finger(page, { x: left + 4, y });
    await f.to(left + 164);
    f.hold(200);
    await f.up();
    await expect.poll(open).toBe(true);
    expect(Math.abs(await artAt() - 260)).toBeLessThan(1);
    await store(page, 'workspace', (w) => w.toggleSettings());
    await expect.poll(artAt).toBe(0);

    f = await finger(page, { x: left + 4, y });
    await f.to(left + 64, 2);
    await f.up();
    await expect.poll(open).toBe(true);
    await store(page, 'workspace', (w) => w.toggleSettings());
    await expect.poll(artAt).toBe(0);
    expect(await untouched(page)).toEqual([false, false]);
  });

  // Open, a drawer goes back with a finger on the strip of art beside it, or one within 24 px of its inner edge; one
  // further in is the drawer's own (a scroll, a text selection) and moves nothing.
  await test.step('a finger on the strip beside an open drawer, or by its inner edge, pushes it back, and one further in doesn\'t', async () => {
    const { y } = await cellPoint(page, 0, 4);
    const panel = page.locator('.side-panel.overlay');
    const art = page.locator('section.edit-workspace');
    const ws = (key) => store(page, 'workspace', `(w) => w.${key}`);
    const held = async (from, to) => {
      const f = await finger(page, { x: from, y });
      await f.to(to);
      f.hold(200);
      await f.up();
    };

    await page.getByRole('button', { name: 'Expand panel' }).click();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110); // 280 px of the 390
    let f = await finger(page, { x: 50, y });
    await f.to(150);
    expect(Math.abs((await panel.boundingBox()).x - 210)).toBeLessThan(1);
    f.hold(200);
    await f.up();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110); // 180 of 280 still out: it opens again
    expect(await ws('sidePanelOpen')).toBe(true);
    await held(210, 360); // further in
    expect((await panel.boundingBox()).x).toBe(110);
    await held(50, 250);
    await expect(panel).toBeHidden();
    expect(await ws('sidePanelOpen')).toBe(false);
    await page.getByRole('button', { name: 'Expand panel' }).click();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110);
    await held(120, 320); // by its edge
    await expect(panel).toBeHidden();
    // A 60 px flick toward the edge carries it shut; pulled most of the way shut and stopped, a flick back carries it open.
    await page.getByRole('button', { name: 'Expand panel' }).click();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110);
    f = await finger(page, { x: 50, y });
    await f.to(110, 2);
    await f.up();
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Expand panel' }).click();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110);
    f = await finger(page, { x: 50, y });
    await f.to(250);
    f.hold(100); // a turn: the speed is the last 100 ms of moves
    await f.to(190, 2);
    await f.up();
    await expect.poll(async () => (await panel.boundingBox())?.x).toBe(110);
    expect(await ws('sidePanelOpen')).toBe(true);
    await page.getByRole('button', { name: 'Collapse panel' }).click();
    await expect(panel).toBeHidden();

    await store(page, 'workspace', (w) => w.toggleSettings());
    await expect.poll(async () => Math.round((await art.boundingBox()).x)).toBe(260);
    f = await finger(page, { x: 320, y });
    await f.to(120);
    expect(Math.abs((await art.boundingBox()).x - 60)).toBeLessThan(1);
    f.hold(200);
    await f.up();
    await expect.poll(async () => (await art.boundingBox()).x).toBe(0);
    expect(await ws('settingsOpen')).toBe(false);
    await store(page, 'workspace', (w) => w.toggleSettings());
    await expect.poll(async () => Math.round((await art.boundingBox()).x)).toBe(260);
    await held(120, 20); // further in
    expect(await ws('settingsOpen')).toBe(true);
    await held(250, 50); // by its edge
    await expect.poll(async () => (await art.boundingBox()).x).toBe(0);
    expect(await ws('settingsOpen')).toBe(false);
    expect(await untouched(page)).toEqual([false, false]);
  });
});

// The touches that must paint nothing go first, while the art is untouched: the swipe and the tap beside the side panel,
// then the tap with the settings drawer open, each shutting what it touched beside. The settings drawer's touch then
// paints once it's shut, and the drawer opens again for the two controls inside it, the Characters ▾ and a held
// slider, which leave it open.
test('the drawers on a phone: a touch on the art beside the side panel or the settings shuts it, each painting nothing, and the ▾ and a held slider inside the settings work', async ({ page }) => {
  await pencilOnArt(page);

  for (const tap of [false, true]) {
    await test.step(`a ${tap ? 'tap' : 'swipe'} on the art beside the side panel shuts it and paints nothing`, async () => {
      await page.getByRole('button', { name: 'Expand panel' }).click();
      await expect(page.locator('.side-panel.overlay')).toBeVisible();
      const panel = await page.locator('.side-panel.overlay').boundingBox();
      expect(panel.x).toBeGreaterThan(20); // a strip of the art shows at the left
      const { y } = await cellPoint(page, 0, 4);
      await swipe(page, { x: 10, y }, tap ? undefined : { x: 10, y: y + 30 });
      await page.waitForTimeout(300);
      expect(await untouched(page)).toEqual([false, false]);
      expect(await store(page, 'workspace', (w) => w.sidePanelOpen)).toBe(false);
    });
  }

  await test.step('a tap on the art with the settings drawer open shuts it and paints nothing', async () => {
    await openSettings(page);
    await dragAt(page, 320, { tap: true });
    await page.waitForTimeout(300);
    expect(await untouched(page)).toEqual([false, false]);
    expect(await store(page, 'workspace', (w) => w.settingsOpen)).toBe(false);
  });

  await test.step('a touch on the art with the settings drawer open shuts it and paints nothing; the next one paints', async () => {
    await openSettings(page);
    await dragAt(page, 320);
    await page.waitForTimeout(300); // as long as a held touch waits to start a stroke
    expect(await untouched(page)).toEqual([false, false]);
    expect(await store(page, 'workspace', (w) => w.settingsOpen)).toBe(false);

    await dragAt(page, 120); // the drawer shut, the same touch draws
    await expect.poll(() => untouched(page)).toEqual([true, true]);
  });

  await openSettings(page);
  await test.step('a tap on the ▾ lands on the select', async () => {
    await expect(sets(page)).toBeVisible();
    await page.locator('.charset-field').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { // the settings drawer has finished sliding in
      const b = document.querySelector('.charset-field svg.chevron').getBoundingClientRect();
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.tagName === 'SELECT';
    });
    await sets(page).selectOption({ label: 'Pixel · ▄' });
    await expect(field(page)).toHaveValue('▄');
  });

  await test.step('a slider\'s tooltip shows while it\'s held, and hides after', async () => {
    const slider = adjustments(page).getByRole('slider', { name: 'White point' });
    await slider.scrollIntoViewIfNeeded();
    await expect(slider).toBeInViewport();
    await expect(tooltip(page, 'White point')).toBeHidden();
    const box = await slider.boundingBox();
    await page.waitForFunction(({ x, y }) => document.elementFromPoint(x, y)?.matches('input[type=range]'), // the drawer has finished sliding in
      { x: box.x + box.width - 4, y: box.y + box.height / 2 });
    await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2);
    await page.mouse.down();
    await expect(tooltip(page, 'White point')).toBeVisible();
    await page.mouse.up();
    await expect(tooltip(page, 'White point')).toBeHidden();
  });
});

// The start screen, with no art yet, has the edges too: from the left the settings, from the right the side panel.
test('on the start screen a swipe in from the left edge opens the settings, and one from the right the side panel', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  const { y, width } = await page.locator('.drop-zone').first().evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { y: box.top + box.height / 2, width: box.right };
  });
  let f = await finger(page, { x: 4, y });
  await f.to(204);
  await f.up();
  await expect.poll(() => store(page, 'workspace', (w) => w.settingsOpen)).toBe(true);
  await store(page, 'workspace', (w) => w.toggleSettings());
  await page.waitForTimeout(300); // the start screen slides back
  f = await finger(page, { x: width - 4, y });
  await f.to(width - 204);
  await f.up();
  await expect.poll(() => store(page, 'workspace', (w) => w.sidePanelOpen)).toBe(true);
});

test.describe('on a wide screen', () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1400, height: 900 } });

  test('the settings sit beside the art, and a stroke with them open paints', async ({ page }) => {
    await pencilOnArt(page);
    await store(page, 'workspace', (w) => { w.settingsOpen = true; });
    await drag(page, await cellPoint(page, 2, 4), await cellPoint(page, 10, 4));
    expect(await untouched(page)).toEqual([true, true]);
  });
});
