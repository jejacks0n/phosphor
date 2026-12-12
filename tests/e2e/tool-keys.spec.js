// Tool keys: a letter chooses a tool (Photoshop's letters, Moebius's where it has the same tool). Each tool's button
// shows its key. Letters while typing: edit-mode.spec.js; Moebius's block keys on a selection: selection-tools.spec.js.
import { test, expect } from './support.js';
import { openApp, tab, settled, tool } from './support.js';

async function go(page, name) {
  await tab(page, name).click();
  await settled(page);
}

// The letters first; then Escape puts away the cursor the K left, and a tool chosen is the one ANSI shows again after SAUCE.
test('choosing tools: the letters, and the tool the art tab keeps', async ({ page }) => {
  await openApp(page);
  await test.step('letters choose the tools the view offers', async () => {
    for (const [key, id] of [['p', 'pencil'], ['b', 'brush'], ['e', 'eraser'], ['g', 'bucket'], ['Shift+G', 'gradient'], ['r', 'blur'], ['o', 'dodge'], ['Shift+O', 'burn'], ['u', 'shapes'], ['i', 'picker'], ['h', 'hand'], ['f', 'flip'], ['m', 'select'], ['t', 'text'], ['Escape', 'text'], ['h', 'hand'], ['k', 'text']]) {
      await page.keyboard.press(key); // Edit Mode comes with its cursor, so letters type there until Escape puts it away
      expect(await tool(page), key).toBe(id);
    }
  });

  await page.keyboard.press('Escape');
  await page.keyboard.press('z');
  expect(await tool(page)).toBe('zoom');
  await test.step('by way of SAUCE: the tool you left is the one you come back to', async () => {
    await page.keyboard.press('m');
    await go(page, 'SAUCE');
    await go(page, 'ANSI');
    expect(await tool(page)).toBe('select');

    await page.keyboard.press('b');
    await go(page, 'SAUCE');
    await go(page, 'ANSI');
    expect(await tool(page)).toBe('brush');
  });
});
