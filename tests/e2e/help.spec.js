// What's this? (useWhatsThis.js) with real pointers: a control picked opens its article in HELP and never works itself,
// on a phone with a finger (the settings drawer reached through its ☰, which works as usual meanwhile) and on a desktop
// with F1 and the mouse.
import { test, expect, openApp, store, ws, tool, cellPoint } from './support.js';

const bar = (page) => page.locator('.whats-this-bar');

// A finger dragged from one point to another, as the browser's touch input sends it.
async function swipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// The settings drawer scrolled by a finger until the control is on the screen, its fling done: the control's box.
async function reach(page, control) {
  for (let i = 0; i < 8; i++) {
    const { y } = await control.boundingBox();
    if (y > 100 && y < 700) break;
    await swipe(page, { x: 250, y: 400 }, { x: 250, y: y < 100 ? 700 : 100 });
  }
  let box = null;
  await expect.poll(async () => { const was = box; box = await control.boundingBox(); return was?.y === box.y; }).toBe(true);
  return box;
}

test.describe('phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('What\'s this reaches a slider inside the settings drawer', async ({ page }) => {
    await openApp(page);
    const contrast = page.getByRole('group', { name: /Adjustments/ }).getByRole('slider', { name: 'Contrast', exact: true });
    const artStyle = page.getByRole('combobox', { name: 'Art style' });
    const whatsThis = async () => {
      await page.getByRole('tab', { name: 'Help', exact: true }).tap();
      await page.getByRole('button', { name: 'What\'s this?' }).tap();
      await expect(bar(page)).toBeVisible();
      expect(await ws(page, (w) => w.sidePanelOpen)).toBe(false);   // the drawer shut, so the app shows
      await page.getByTitle('Toggle settings').tap();
      await expect(page.locator('section.edit-workspace')).toHaveClass(/settings-open/);
      await page.waitForTimeout(300);   // the art slides aside
      await expect(bar(page)).toBeVisible();
    };

    await page.getByRole('button', { name: 'Expand panel' }).tap();
    await whatsThis();

    // A finger scrolls the drawer to the slider (off a field, a finger still scrolls) and taps its track far from the
    // thumb (Contrast is at 100 of 0–500, a fifth of the way along).
    let box = await reach(page, contrast);
    await page.touchscreen.tap(box.x + box.width * 0.85, box.y + box.height / 2);
    await expect.poll(() => ws(page, (w) => [w.sidePanelOpen, w.sidePanelTab, w.helpArticle, w.whatsThis])).toEqual([true, 'help', 'contrast', false]);
    await expect(page.locator('aside.help h2')).toContainText('Contrast');
    expect(await store(page, 'project', (p) => p.contrast)).toBe(100);
    await expect(contrast).toHaveValue('100');

    // The Art style menu opens its article, and neither opens (it never takes focus: its popup isn't in the page to see)
    // nor changes.
    await whatsThis();
    const style = await artStyle.inputValue();
    box = await reach(page, artStyle);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => ws(page, (w) => [w.sidePanelOpen, w.helpArticle, w.whatsThis])).toEqual([true, 'renderStyle', false]);
    await expect(artStyle).not.toBeFocused();
    await expect(artStyle).toHaveValue(style);
    expect(await store(page, 'project', (p) => [p.hasEdits, p.canUndo])).toEqual([false, false]);
  });
});

test('desktop: F1 then a tool opens its article and keeps the tool', async ({ page }) => {
  await openApp(page);
  await store(page, 'workspace', (w) => { w.outputActiveTool = 'pencil'; });
  await page.keyboard.press('F1');
  await expect(bar(page)).toBeVisible();

  // The art does nothing: no article, nothing drawn.
  const { x, y } = await cellPoint(page, 4, 4);
  await page.mouse.click(x, y);
  await expect(bar(page)).toContainText('No article for this yet');
  expect(await store(page, 'project', (p) => [p.hasEdits, p.canUndo])).toEqual([false, false]);

  await page.locator('[data-help="eraser"]').first().click();
  await expect.poll(() => ws(page, (w) => [w.sidePanelTab, w.helpArticle, w.whatsThis])).toEqual(['help', 'eraser', false]);
  await expect(bar(page)).toBeHidden();
  expect(await tool(page)).toBe('pencil');

  // F1 again ends it, as Escape does.
  await page.keyboard.press('F1');
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('F1');
  await expect(bar(page)).toBeHidden();
});
