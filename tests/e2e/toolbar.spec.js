// The toolbar's slots: drawing, selecting, moving around, then the cell tools (ANSI view only). A slot is a tool or a
// group of them (tools/groups.js).
import { test, expect, openApp, store, tab, settled } from './support.js';
import { fakeRoom, goLive } from './social-support.js';

const row = (page) => page.locator('.tool-group > *').evaluateAll((els) => els.map((el) => el.dataset.slot ?? '|'));
const tool = (page) => store(page, 'workspace', (w) => w.activeTool);

// The slots are opened on ANSI, where the app opens, before PIXEL's row is read: the slots' step ends with a tool
// chosen and nothing open, so the tab's switch is all that's left to do.
test('the toolbar\'s slots: opened by a long press or a right-click, a tool chosen by a click, and PIXEL\'s without the cell tools', async ({ page }) => {
  await openApp(page);

  // A toolbar slot of several tools, with real pointer events: a long press opens it without choosing the tool shown,
  // a right-click opens it without the browser's menu, and a plain click chooses the tool shown.
  await test.step('a long press or a right-click opens a slot; a click chooses its tool', async () => {
    await page.keyboard.press('p');
    const bucket = page.getByRole('button', { name: 'Paint Bucket', exact: true });
    const box = await bucket.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.getByRole('button', { name: /^Gradient/ })).toBeVisible();
    await page.mouse.up();
    expect(await tool(page)).toBe('pencil'); // the long press only opened it
    await page.getByRole('button', { name: /^Gradient/ }).click();
    expect(await tool(page)).toBe('gradient');

    await page.getByRole('button', { name: 'Select', exact: true }).click({ button: 'right' });
    await expect(page.getByRole('button', { name: /^Magic Wand/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    expect(await tool(page)).toBe('select');
  });

  await test.step('the cell tools, Text and Flip, aren\'t in PIXEL\'s toolbar', async () => {
    await tab(page, 'PIXEL').click();
    await settled(page);
    expect(await row(page)).not.toContain('text');
    expect(await row(page)).not.toContain('flip');
  });
});

// The overlay controls fold into their dropdown, and the Actions into theirs, when the toolbar is narrow,
// whatever narrows it: a narrow window, or the side panel open beside the editor.
test('the toolbar folds by its own width, so the side panel open folds it sooner', async ({ page }) => {
  const overlay = () => page.getByRole('slider', { name: 'ANSI Overlay' });
  const folded = () => page.locator('.overlay-menu');
  const actions = () => page.locator('.edit-toolbar').getByTitle('Actions');
  await page.setViewportSize({ width: 1358, height: 900 });
  await openApp(page);
  await store(page, 'workspace', (w) => { w.sidePanelFolded = true; });
  await tab(page, 'PIXEL').click();
  await expect(page.locator('.side-panel')).toBeHidden();   // folded away entirely
  await expect(overlay()).toBeVisible();   // the toolbar is wide: everything's out
  await expect(folded()).toHaveCount(0);
  await expect(actions()).toBeHidden();
  await page.setViewportSize({ width: 1290, height: 900 });   // a toolbar of about 1000px: the overlay folds
  await expect(folded()).toBeVisible();
  await page.setViewportSize({ width: 1358, height: 900 });
  await expect(overlay()).toBeVisible();

  await goLive(page, fakeRoom());   // hosting: the side panel opens on the chat, 280px from the editor
  await expect(page.locator('aside.chat')).toBeVisible();
  await tab(page, 'PIXEL').click();
  await expect(folded()).toBeVisible();
  await expect(overlay()).toHaveCount(0);
  await expect(actions()).toBeHidden();   // still room for these

  await page.setViewportSize({ width: 1180, height: 900 });
  await expect(actions()).toBeVisible();
});
