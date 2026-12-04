// Tool keys: a letter chooses a tool (Photoshop's letters, Moebius's where it has the same tool), not
// while typing; with a selection, Moebius's block keys act on it: E erases, S or C stamps, Enter
// sets it down. Each tool's button shows its key.
import { test, expect } from './support.js';
import { openApp, store, cellPoint, drag, editAt, chars, tab, settled } from './support.js';

const tool = (page) => store(page, 'workspace', (w) => w.activeTool);

async function go(page, name) {
  await tab(page, name).click();
  await settled(page);
}

// The letters first, ending on the PIXEL tab; back on ANSI, Escape puts away the cursor the K left, and the tabs' steps
// choose each tool they check. Select and the Magic Wand go with you between the PIXEL and ANSI tabs: leave one with
// either in hand and the other tab takes it. Every other tool stays with its own tab.
test('choosing tools: the letters, and the tool each art tab keeps', async ({ page }) => {
  await openApp(page);
  await test.step('letters choose the tools the view offers', async () => {
    for (const [key, id] of [['p', 'pencil'], ['b', 'brush'], ['e', 'eraser'], ['g', 'bucket'], ['Shift+G', 'gradient'], ['r', 'blur'], ['o', 'dodge'], ['Shift+O', 'burn'], ['u', 'shapes'], ['i', 'picker'], ['h', 'hand'], ['f', 'flip'], ['m', 'select'], ['t', 'text'], ['Escape', 'text'], ['h', 'hand'], ['k', 'text']]) {
      await page.keyboard.press(key); // Edit Mode comes with its cursor, so letters type there until Escape puts it away
      expect(await tool(page), key).toBe(id);
    }

    await tab(page, 'PIXEL').click();
    await settled(page);
    await page.keyboard.press('z');
    expect(await tool(page)).toBe('zoom'); // on PIXEL as on ANSI
    await page.keyboard.press('p');
    expect(await tool(page)).toBe('pencil');
    await page.keyboard.press('t'); // Edit Mode is the ANSI view's
    expect(await tool(page)).toBe('pencil');
  });

  await go(page, 'ANSI');
  await page.keyboard.press('Escape');
  await test.step('leaving a tab with Select or the Magic Wand brings it to the other tab; other tools stay put', async () => {
    await page.keyboard.press('b'); // ANSI: the Brush
    await go(page, 'PIXEL');
    await page.keyboard.press('e'); // PIXEL: the Eraser
    await go(page, 'ANSI');
    expect(await tool(page)).toBe('brush');

    await page.keyboard.press('m');
    await go(page, 'PIXEL');
    expect(await tool(page)).toBe('select');
    await page.keyboard.press('w');
    await go(page, 'ANSI');
    expect(await tool(page)).toBe('wand');

    await page.keyboard.press('b'); // choosing another tool here doesn't touch the PIXEL tab's
    await go(page, 'PIXEL');
    expect(await tool(page)).toBe('wand');
  });

  await test.step('by way of SAUCE: the tab you last edited in is the one you left', async () => {
    await go(page, 'PIXEL');
    await page.keyboard.press('m');
    await go(page, 'SAUCE');
    await go(page, 'ANSI');
    expect(await tool(page)).toBe('select');

    await page.keyboard.press('b');
    await go(page, 'SAUCE');
    await go(page, 'ANSI'); // back where you were: PIXEL's Select stays there
    expect(await tool(page)).toBe('brush');
  });
});

test('in Edit Mode letters type; Escape puts the cursor away and they choose tools again; a text field keeps its keys: letters, Alt+F, ? and Space', async ({ page }) => {
  await openApp(page);
  await editAt(page, 2, 2);
  await page.keyboard.type('pb');
  await expect.poll(() => chars(page, 2, 2, 3)).toBe('pb');
  expect(await tool(page)).toBe('text');
  await page.keyboard.press('Escape');
  expect(await store(page, 'workspace', (w) => w.textCursor)).toBe(null);
  await page.keyboard.press('p');
  expect(await tool(page)).toBe('pencil');

  const seed = page.getByRole('textbox', { name: 'Character Seed' });
  await seed.fill('');
  await seed.press('b');
  await expect(seed).toHaveValue('b');
  expect(await tool(page)).toBe('pencil');
  await seed.press('Alt+f');
  await expect(page.getByRole('dialog', { name: 'Color picker' })).toBeHidden();
  await seed.press('?');
  await expect(seed).toHaveValue(/^b.*\?$/);
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeHidden();
  await seed.fill('');
  await seed.type('two words'); // the pointer still over the canvas
  await expect(seed).toHaveValue('two words');
});

test('with a selection: S stamps and the block moves on, E erases, Enter sets it down; C stamps too, as in Moebius: the copy stays and the block floats on', async ({ page }) => {
  await openApp(page);
  await editAt(page, 5, 5);
  await page.keyboard.type('A');
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await drag(page, await cellPoint(page, 5, 5), await cellPoint(page, 6, 5));
  expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 5, r0: 5, c1: 6, r1: 5 });
  await page.keyboard.press('s');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => chars(page, 5, 5, 8)).toMatch(/^A..A$/);
  expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 8, r0: 5, c1: 9, r1: 5 });

  await page.keyboard.press('e');
  await expect.poll(() => chars(page, 5, 8, 8)).not.toBe('A');
  expect(await chars(page, 5, 5, 5)).toBe('A');
  expect(await tool(page)).toBe('select'); // E acted on the selection, not the Eraser

  await page.keyboard.press('Enter');
  expect(await store(page, 'workspace', (w) => w.selection)).toBe(null);

  await drag(page, await cellPoint(page, 5, 5), await cellPoint(page, 6, 5));
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => chars(page, 6, 5, 5)).toBe('A');
  expect(await chars(page, 5, 5, 5)).toBe('A');
});
