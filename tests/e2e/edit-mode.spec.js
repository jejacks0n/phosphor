import { test, expect } from './support.js';
import { openApp, store, chars, editAt, settled, cellPoint, drag, typingFocused, tool, projectMenu } from './support.js';

test.use({ displayFont: 'jetbrains' }); // the view's scrolling and sizes here were measured in its cells

// Edit Mode chosen before any click comes first, on the view as it opened, scrolled to the bottom; back at the top, the
// typing steps take rows of their own (2 and 3, then 6 and 7) before the one that walks the cursor down to row 39, and the
// zoomed view's clicks last, since they leave it at 200%.
test('Edit Mode\'s typing: where it starts, what it types, a run\'s undo, and the view following the cursor', async ({ page }) => {
  await openApp(page);
  await test.step('Edit Mode chosen before any click types at the top-left of the view, and the view stays where it is, typing too', async () => {
    const scroller = page.locator('.ansi-editor > article');
    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; }); // down at the bottom
    const scrollTop = await scroller.evaluate((el) => el.scrollTop);
    const scrollLeft = await scroller.evaluate((el) => el.scrollLeft);
    await expect.poll(() => store(page, 'workspace', (w) => w.ansiViewOrigin.row + w.ansiViewSize.rows)).toBe(40); // the last line in view
    const { col, row } = await store(page, 'workspace', (w) => w.ansiViewOrigin);
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(await scroller.evaluate((el) => el.scrollTop)).toBe(scrollTop);
    await page.keyboard.type('a');
    expect(await store(page, 'project', (p) => [...p.editCells].find(([, e]) => e.char === 'a')?.[0])).toBe(`${col},${row}`);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(await scroller.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([scrollLeft, scrollTop]);
  });

  await page.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = 0; });
  await test.step('typing, Enter, Backspace, a paste and an input-method composition', async () => {
    await editAt(page, 2, 2);
    await page.keyboard.type('Hix');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter'); // the next row's first column
    await page.keyboard.insertText('漢b'); // what a paste into the text input delivers
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'ね', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: 'ねこ', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '猫' });
    await expect.poll(() => chars(page, 3, 0, 4)).toBe('漢b猫');
    expect(await chars(page, 2, 2, 3)).toBe('Hi');
    expect(await store(page, 'project', (p) => p.editCellAt(4, 2)?.char ?? null)).toBe(' '); // the x, backspaced
  });

  await test.step('moving the cursor ends a run of typing: undo takes back only what was typed after', async () => {
    await editAt(page, 2, 6);
    await page.keyboard.type('ab');
    await page.keyboard.press('ArrowDown'); // to column 4 of the next row
    await page.keyboard.type('cd');
    await expect.poll(() => chars(page, 7, 4, 5)).toBe('cd');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await chars(page, 6, 2, 3)).toBe('ab');
    expect(await store(page, 'project', (p) => p.editCellAt(4, 7) ?? null)).toBe(null);
  });

  await test.step('the view scrolls to keep the cursor in sight', async () => {
    await editAt(page, 2, 2);
    for (let i = 0; i < 37; i++) await page.keyboard.press('Enter');
    expect(await store(page, 'workspace', (w) => w.textCursor.row)).toBe(39);
    const scroller = page.locator('.ansi-editor > article');
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const view = await scroller.boundingBox();
    const cursor = await page.locator('.ansi-editor .text-cursor').boundingBox();
    expect(cursor.y).toBeGreaterThanOrEqual(view.y);
    expect(cursor.y + cursor.height).toBeLessThanOrEqual(view.y + view.height);
  });

  await test.step('a click places the cursor without scrolling, even at the view\'s edge, typing scrolls only toward the edge it moves to, and the arrows follow with room to spare', async () => {
    await store(page, 'workspace', (w) => { w.ansiZoom = 2; }); // a grid wider and taller than the view
    await settled(page);
    const scroller = page.locator('.ansi-editor > article');
    const scrolledTo = await scroller.evaluate((el) => {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
      return el.scrollTop;
    });
    // The whole cells in view are published a frame after a scroll is heard (AnsiEditor's publishOrigin). Zooming scrolled
    // the view too, so its origin was past row 0 already: read as soon as that was so, the cells could still be the zoom's,
    // a row or two short of these, and "the bottom row" then wasn't the bottom one, so the arrow below had no edge to
    // cross. Wait for this scroll to be heard (the view keeps where it's scrolled to), and a frame more.
    await expect.poll(() => store(page, 'workspace', (w) => w.ansiScrollY)).toBe(scrolledTo);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const { col, row } = await store(page, 'workspace', (w) => w.ansiViewOrigin);
    const { cols, rows } = await store(page, 'workspace', (w) => w.ansiViewSize);
    expect(row).toBeGreaterThan(0);
    const scroll = async () => {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      return scroller.evaluate((el) => [el.scrollLeft, el.scrollTop]);
    };
    const before = await scroll();
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    const click = async (c, r) => { const at = await cellPoint(page, c, r); await page.mouse.click(at.x, at.y); };
    await click(col + 2, row); // the top row
    expect(await scroll()).toEqual(before);
    await page.keyboard.type('ab');
    expect(await scroll()).toEqual(before);
    await click(col + cols - 1, row + 2); // the right column
    expect(await scroll()).toEqual(before);
    await click(col, row + rows - 1); // the bottom row's first cell
    expect(await scroll()).toEqual(before);
    await page.keyboard.press('ArrowDown'); // down past the bottom edge: the view follows, a margin ahead
    const [left, top] = await scroll();
    expect(left).toBe(before[0]);
    expect(top).toBeGreaterThan(before[1]);
    const view = await scroller.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top + el.clientTop + el.clientHeight; });
    const cursor = await page.locator('.ansi-editor .text-cursor').boundingBox();
    expect(view - (cursor.y + cursor.height)).toBeGreaterThanOrEqual(39);
  });
});

// Each step types on rows of its own: the selections at rows 3 and 4, then 10 to 13, and the rest from row 16 down, two
// rows apart. The setting step comes last, since it leaves the art in another font.
test('Edit Mode keeps the keyboard: selections hand it back, and so do the color box, the dialogs, Tab and the settings', async ({ page }) => {
  await openApp(page);
  await test.step('Shift and the arrow keys in Edit Mode select from the cursor, the arrows alone then nudge, and T goes back to Edit Mode without typing a T', async () => {
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    const at = await cellPoint(page, 3, 3);
    await page.mouse.click(at.x, at.y); // the cursor
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(`Shift+${k}`);
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('select');
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 3, r0: 3, c1: 5, r1: 4 });
    await page.keyboard.press('ArrowRight');
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 4, r0: 3, c1: 6, r1: 4 });
    await page.keyboard.press('t');
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('text');
    expect(await store(page, 'project', (p) => [...p.editCells.values()].map((e) => e.char).filter(Boolean))).not.toContain('t');
  });

  await test.step('a drag in Edit Mode becomes a Select selection; Escape sets it down and goes back to typing', async () => {
    await page.getByRole('button', { name: 'Edit Mode' }).click();
    await drag(page, await cellPoint(page, 3, 10), await cellPoint(page, 8, 13));
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('select');
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 3, r0: 10, c1: 8, r1: 13 });
    await page.keyboard.press('Escape');
    expect(await store(page, 'workspace', (w) => [w.activeTool, w.selection, w.textCursor])).toEqual(['text', null, { col: 3, row: 10 }]);
    await page.keyboard.type('a');
    expect(await store(page, 'project', (p) => p.editCells.get('3,10')?.char)).toBe('a');
  });

  await test.step('in the color box typing stops and carries on after: once it closes, the text input has focus and Space types a space', async () => {
    await editAt(page, 2, 16); // the pointer stays over the canvas
    await page.keyboard.type('x');
    await page.keyboard.press('Alt+f');
    const box = page.getByRole('dialog', { name: 'Color picker' });
    await expect(box).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await page.keyboard.type('a');
    await page.keyboard.down('Space');
    const toolWhileHeld = await store(page, 'workspace', (w) => w.activeTool);
    await page.keyboard.up('Space');
    await page.keyboard.type('b');
    expect(toolWhileHeld).toBe('text');
    await expect.poll(() => chars(page, 16, 2, 5)).toBe('xa b');
    await expect.poll(() => typingFocused(page)).toBe(true);
  });

  await test.step('after Versions is canceled with Escape, the text input has focus and Space types a space', async () => {
    await editAt(page, 2, 18);
    await page.keyboard.type('a');
    await projectMenu(page, 'All versions…');
    await expect(page.getByRole('dialog', { name: 'Versions' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Versions' })).toBeHidden();
    await expect.poll(() => typingFocused(page)).toBe(true);
    await page.keyboard.type(' b');
    await expect.poll(() => chars(page, 18, 2, 4)).toBe('a b');
  });

  await test.step('Cmd+Z in the save dialog after typing stays in the dialog: its field undoes its own typing and no more, and Escape still closes it: the text input has focus and Space types a space', async () => {
    await editAt(page, 2, 20);
    await page.keyboard.type('a');
    await page.keyboard.press('ControlOrMeta+s');
    const name = page.getByRole('dialog').getByLabel('File name');
    await expect(name).toBeFocused();
    const offered = await name.inputValue();

    await page.keyboard.type('mine');
    await expect(name).toHaveValue('mine');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(name).toHaveValue(offered);
    await page.keyboard.press('ControlOrMeta+z');   // nothing of its own left: the typing on the canvas isn't its to undo
    await expect(name).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.keyboard.type(' b'); // right away
    await expect.poll(() => chars(page, 20, 2, 4)).toBe('a b');
    await expect.poll(() => typingFocused(page)).toBe(true);
  });

  await test.step('after Tab moves focus off the text input, Space still types (pointer over the canvas)', async () => {
    await editAt(page, 2, 22);
    await page.keyboard.press('Tab');
    await page.keyboard.type('a b');
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('text');
    await expect.poll(() => chars(page, 22, 2, 4)).toBe('a b');
  });

  await test.step('in Edit Mode letters type; Escape puts the cursor away and they choose tools again, an undo after it too; a text field keeps its keys: letters, Alt+F, ? and Space', async () => {
    await editAt(page, 2, 24);
    await page.keyboard.type('pb');
    await expect.poll(() => chars(page, 24, 2, 3)).toBe('pb');
    expect(await tool(page)).toBe('text');
    await page.keyboard.press('Escape');
    expect(await store(page, 'workspace', (w) => w.textCursor)).toBe(null);
    await page.keyboard.press('ControlOrMeta+z'); // the typing undone doesn't bring its cursor back (Maya's F14)
    await expect.poll(() => chars(page, 24, 2, 3)).not.toBe('pb');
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

  // The report (bug bash 2): in Edit Mode, changing the font left the keyboard in the Font menu with the cursor still
  // blinking: letters went to the menu (and chose fonts), and only a click on the canvas, which moves the cursor, brought
  // typing back. A setting that doesn't type hands the keyboard back once the pointer has changed it, as a button does;
  // a field that types keeps it until Escape, and so does a slider, whose arrows move it.
  await test.step('a setting changed with the pointer gives the keyboard back to typing, and Escape does from a field typed in or a slider', async () => {
    await editAt(page, 2, 26);
    await page.keyboard.type('a');
    const font = page.locator('#displayFont');
    await font.click();
    await font.selectOption('unscii');
    expect(await store(page, 'workspace', (w) => w.displayFont)).toBe('unscii');
    await expect.poll(() => typingFocused(page)).toBe(true);
    await page.keyboard.type('v'); // would choose IBM VGA in the menu
    await expect.poll(() => chars(page, 26, 2, 3)).toBe('av');
    expect(await store(page, 'workspace', (w) => w.displayFont)).toBe('unscii');

    const size = page.getByRole('spinbutton', { name: 'Font size' });
    await size.click({ position: { x: 6, y: 8 } }); // its left edge: on Linux the middle of this narrow field is its stepper, which a click would press
    await page.keyboard.type('9'); // typed into the field, not the canvas
    expect(await store(page, 'workspace', (w) => w.textCursor)).toEqual({ col: 4, row: 26 }); // nothing typed
    await page.keyboard.press('Escape'); // the size is put back, and typing has the keyboard again, its cursor where it was
    await expect(size).toHaveValue('16');
    await expect.poll(() => typingFocused(page)).toBe(true);
    expect(await store(page, 'workspace', (w) => w.textCursor)).toEqual({ col: 4, row: 26 });
    await page.keyboard.type('b');
    await expect.poll(() => chars(page, 26, 2, 4)).toBe('avb');

    const contrast = page.getByRole('slider', { name: 'Contrast' });
    await contrast.click();
    await expect(contrast).toBeFocused(); // kept: its arrows move it, not the cursor
    const clicked = await contrast.inputValue();
    await page.keyboard.press('ArrowRight');
    await expect(contrast).toHaveValue(String(Number(clicked) + 1));
    expect(await store(page, 'workspace', (w) => w.textCursor)).toEqual({ col: 5, row: 26 });
    await page.keyboard.press('Escape');
    await expect.poll(() => typingFocused(page)).toBe(true);
    await page.keyboard.type('c');
    await expect.poll(() => chars(page, 26, 2, 5)).toBe('avbc');
  });
});
