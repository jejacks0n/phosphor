// The toolbar's slots: drawing, selecting, moving around, then the cell tools. A slot is a tool or a
// group of them (tools/groups.js).
import { test, expect, openApp, store, tool } from './support.js';

test('the toolbar\'s slots: opened by a long press or a right-click, a tool chosen by a click', async ({ page }) => {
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

});

// The Actions fold into their dropdown when the toolbar is narrow, whatever narrows it: a narrow window, or the side
// panel open beside the editor.
test('the toolbar folds by its own width, so the side panel open folds it sooner', async ({ page }) => {
  const actions = () => page.locator('.edit-toolbar').getByTitle('Actions');
  await page.setViewportSize({ width: 1358, height: 900 });
  await openApp(page);
  await store(page, 'workspace', (w) => { w.sidePanelFolded = true; });
  await expect(page.locator('.side-panel')).toBeHidden();   // folded away entirely
  await expect(actions()).toBeHidden();   // the toolbar is wide: everything's out

  await page.getByRole('button', { name: 'Expand panel' }).click();   // the side panel, 280px beside the editor
  await expect(page.locator('.side-panel')).toBeVisible();
  await expect(actions()).toBeHidden();   // still room for these

  await page.setViewportSize({ width: 1180, height: 900 });
  await expect(actions()).toBeVisible();
});
