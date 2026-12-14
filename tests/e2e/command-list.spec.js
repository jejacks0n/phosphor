import { test, expect } from './support.js';
import { openApp, store, ws, editAt, chars, cellPoint, typingFocused } from './support.js';

// The command list's key on the runner: Cmd+K on a Mac, Ctrl+K on Windows and Linux (Chrome's and Firefox's search box
// there), taken from the browser.
const MOD_K = process.platform === 'darwin' ? 'Meta+K' : 'Control+K';
const list = (page) => page.getByRole('dialog', { name: 'Commands' });
const helpShown = (page) => ws(page, (w) => w.sidePanelTab === 'help');
const showLayers = (page) => ws(page, (w) => w.showLayers());

// The keyboard's two ways in, the command list and Help. The dialogs' steps go first, before Edit Mode: the Export the
// first one opens is shut with Escape, and so is the one the third opens. The Edit Mode steps share one cursor: Help's
// typing on row 2, then a click to row 4 for the command list's. Rename and Dimensions go last, since they take focus out
// of the art.
test('the command list and Help: opened by their keys, over the browser\'s own and over typing, closed, and focus handed back or on', async ({ page }) => {
  await openApp(page);
  const exporting = page.getByRole('dialog', { name: 'Export' });

  await test.step('Cmd+K (Ctrl+K) opens the list over the browser\'s own; exp ans and Enter opens Export on .ans, exp png on .png', async () => {
    // The page's own listener, after the app's, in place before the key is pressed: left to run beside the press, it
    // could be added after the key had gone by and never hear it.
    await page.evaluate(() => {
      window.pressedK = new Promise((resolve) => {
        addEventListener('keydown', (e) => { if (e.code === 'KeyK') resolve(e.defaultPrevented); });
      });
    });
    await page.keyboard.press(MOD_K);
    expect(await page.evaluate(() => window.pressedK)).toBe(true);
    await expect(list(page)).toBeVisible();
    await expect(list(page).getByRole('combobox')).toBeFocused();
    await page.keyboard.type('exp ans');
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    await expect(exporting.locator('.format-btn.selected .format-ext')).toHaveText('.ans');
    await page.keyboard.press('Escape');
    await expect(exporting).toBeHidden();

    await page.keyboard.press(MOD_K);
    await page.keyboard.type('exp png');
    await page.keyboard.press('Enter');
    await expect(exporting.locator('.format-btn.selected .format-ext')).toHaveText('.png');
  });
  await page.keyboard.press('Escape');
  await expect(exporting).toBeHidden();

  await test.step('? opens Help on its contents', async () => {
    await page.keyboard.press('?');
    await expect.poll(() => helpShown(page)).toBe(true);
    await expect(page.locator('aside.help section.group').first()).toBeVisible();
    await showLayers(page);
  });

  await test.step('with a dialog open, Cmd+K (Ctrl+K) and ? open nothing', async () => {
    await page.keyboard.press(MOD_K);
    await page.keyboard.type('exp png');
    await page.keyboard.press('Enter');
    await expect(exporting).toBeVisible();
    await page.keyboard.press(MOD_K);
    await page.keyboard.press('?');
    await expect(list(page)).toBeHidden();
    await expect(exporting).toBeVisible();
    expect(await helpShown(page)).toBe(false);
  });
  await page.keyboard.press('Escape');
  await expect(exporting).toBeHidden();

  await test.step('a click on a row\'s key, or Cmd+Enter (Ctrl+Enter) on the picked row, listens for its key, which runs nothing; a key Save has asks, and Swap keeps focus in the field', async () => {
    const MOD_ENTER = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter';
    const MOD_S = process.platform === 'darwin' ? 'Meta+S' : 'Control+S';
    await page.keyboard.press(MOD_K);
    await page.keyboard.type('export');
    const row = list(page).getByRole('option', { name: 'Export…' });
    const chip = row.locator('button.chip');
    const was = await chip.textContent();
    await chip.click();
    await page.keyboard.press('Escape'); // stops listening, and the list stays
    await expect(list(page).locator('.chip.listening')).toHaveCount(0);
    await expect(list(page).getByRole('combobox')).toBeFocused();
    await chip.click();
    await page.keyboard.press('Alt+Shift+J');
    await expect(chip).not.toHaveText(was);
    await expect(exporting).toBeHidden();
    await expect(list(page).getByRole('combobox')).toBeFocused();
    while (await row.getAttribute('aria-selected') !== 'true') await page.keyboard.press('ArrowDown');
    await page.keyboard.press(MOD_ENTER);
    await page.keyboard.press(MOD_S);
    await page.keyboard.press('Escape'); // cancels the note, and the list stays
    await expect(list(page).locator('.key-note')).toHaveCount(0);
    await expect(list(page).getByRole('combobox')).toBeFocused();
    await page.keyboard.press(MOD_ENTER);
    await page.keyboard.press(MOD_S);
    await list(page).getByRole('button', { name: 'Swap' }).click();
    await expect(list(page).getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await page.keyboard.press(MOD_S); // Export's now
    await expect(exporting).toBeVisible();
  });
  await page.keyboard.press('Escape');
  await expect(exporting).toBeHidden();

  await editAt(page, 2, 2);
  await test.step('in Edit Mode ? types, and Alt+? opens Help without typing; the text input keeps focus and Space types a space', async () => {
    await page.keyboard.type('a?');
    expect(await helpShown(page)).toBe(false);
    await page.keyboard.press('Alt+Shift+Slash');
    await expect.poll(() => helpShown(page)).toBe(true);
    await page.keyboard.type(' b'); // right away
    await expect.poll(() => chars(page, 2, 2, 5)).toBe('a? b');
    await expect.poll(() => typingFocused(page)).toBe(true);
  });

  await test.step('in Edit Mode, Escape closes the list and hands focus back to the art, where typing goes on', async () => {
    const at = await cellPoint(page, 2, 4); // a row of its own
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => typingFocused(page)).toBe(true);
    await page.keyboard.type('a');
    await page.keyboard.press(MOD_K);
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await expect.poll(() => typingFocused(page)).toBe(true);
    await page.keyboard.type('b');
    await expect.poll(() => chars(page, 4, 2, 3)).toBe('ab');
  });

  // Rename and Dimensions hand focus on: the list gives it back to the art as it goes, and the row's box or the field
  // must still have it after, taking what's typed.
  await test.step('from Edit Mode, Layer: Rename puts the picked row\'s name box in focus, and Dimensions the size field', async () => {
    await page.keyboard.press(MOD_K);
    await page.keyboard.type('layer rename');
    await page.keyboard.press('Enter');
    await expect(list(page)).toBeHidden();
    const box = page.getByRole('textbox', { name: /^Rename / });
    await expect(box).toBeFocused();
    await page.keyboard.type('Ink');
    await page.keyboard.press('Enter');
    await expect(page.locator('.layers-list li.picked .name')).toHaveText('Ink');

    await page.keyboard.press(MOD_K);
    await page.keyboard.type('dimensions');
    await page.keyboard.press('Enter');
    await expect(page.locator('#cols')).toBeFocused();
  });
});

test.describe('New from clipboard', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('a copied selection becomes a new drawing its size, from the command list, with the real clipboard read, once unsaved work is answered for', async ({ page }) => {
    await openApp(page);
    await editAt(page, 1, 1);
    await page.keyboard.insertText('Hi');
    await page.keyboard.press('Escape');
    await store(page, 'workspace', (w) => w.selectAll({ c0: 0, r0: 0, c1: 9, r1: 4 })); // 10 × 5 cells, with the Select tool
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press(MOD_K);
    await page.keyboard.type('new from clip');
    await expect(list(page).getByRole('option').first()).toContainText('New from clipboard');
    await page.keyboard.press('Enter');
    // The drawing has the typing unsaved: asked first, as Close project asks, and nothing opens until the answer.
    const asked = page.getByRole('dialog', { name: 'Close this project?' });
    await expect(asked).toBeVisible();
    expect(await store(page, 'project', (p) => [p.cols, p.rows])).toEqual([80, 80]);
    await asked.getByRole('button', { name: /^Close without saving/ }).click();
    await expect.poll(() => store(page, 'project', (p) => [p.cols, p.rows])).toEqual([10, 10]);
    await expect.poll(() => chars(page, 1, 1, 2)).toBe('Hi');
    expect(await store(page, 'project', (p) => p.layers.map((layer) => layer.id))).toEqual(['base', 'edit']);
  });

  test('from the start screen, another tab\'s copy opens: a selection on ANSI at its size, shapes on VECTOR at their bounds', async ({ page }) => {
    const fromStart = async () => {
      const other = await page.context().newPage();
      await other.goto('/');
      await expect(other.getByRole('button', { name: 'Start with a blank canvas' })).toBeVisible(); // nothing open
      await other.bringToFront();
      await other.keyboard.press(MOD_K);
      await other.keyboard.type('new from clip');
      await other.keyboard.press('Enter');
      return other;
    };
    await openApp(page);
    await store(page, 'workspace', (w) => w.selectAll({ c0: 0, r0: 0, c1: 11, r1: 3 })); // 12 × 4 cells
    await page.keyboard.press('ControlOrMeta+c');
    const block = await fromStart();
    await expect.poll(() => store(block, 'project', (p) => p.image && [p.cols, p.rows])).toEqual([12, 8]);
    await expect(block.getByRole('tab', { name: 'ANSI', exact: true })).toHaveAttribute('aria-selected', 'true');

    await page.bringToFront();
    await store(page, 'workspace', (w) => { w.editorTab = 'vector'; });
    await store(page, 'project', (p) => p.addShape({ z: 0, closed: true, fill: '#ff0000', stroke: null, width: 1, m: [1, 0, 0, 1, 0, 0], points: [[10, 10, 0, 0, 0, 0, 0], [30, 10, 0, 0, 0, 0, 0], [30, 24, 0, 0, 0, 0, 0], [10, 24, 0, 0, 0, 0, 0]] }));
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+c');
    const shapes = await fromStart();
    await expect.poll(() => store(shapes, 'project', (p) => p.image && [p.cols, p.rows, p.shapes.size])).toEqual([20, 14, 1]);
    await expect(shapes.getByRole('tab', { name: 'VECTOR', exact: true })).toHaveAttribute('aria-selected', 'true');
  });
});

// A phone has no Cmd+K: the round button over the art is Commands, and in Edit Mode the typing pad, with Commands among
// its keys. Taps on it take no focus, so the keyboard stays up until Commands gives it to the list's filter; the list
// closed hands it back to typing, the keyboard with it.
test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('the button over the art opens the command list; in Edit Mode the pad\'s Commands does, and the list closed gives typing back its keyboard', async ({ page }) => {
    await openApp(page);
    const pad = (id) => page.locator(`[data-pad="${id}"]`);
    const keyboardUp = () => store(page, 'workspace', (w) => w.softKeyboard);
    const inputMode = () => page.locator('[data-text-input]').getAttribute('inputmode');

    await test.step('outside Edit Mode a tap on Commands opens the list, its filter ready', async () => {
      await pad('commands').tap();
      await expect(list(page)).toBeVisible();
      await expect(list(page).getByRole('combobox')).toBeFocused();
      await list(page).getByRole('button', { name: 'Close' }).tap();
      await expect(list(page)).toBeHidden();
    });

    await test.step('in Edit Mode the pad\'s keys take no focus, and its Commands opens the list', async () => {
      await store(page, 'workspace', (w) => { w.setActiveTool('text'); w.typingPadOpen = true; });
      await page.touchscreen.tap(...Object.values(await cellPoint(page, 4, 4)));
      await expect.poll(keyboardUp).toBe(true);
      await expect.poll(() => typingFocused(page)).toBe(true);
      await pad('right').tap();
      expect(await typingFocused(page)).toBe(true);
      await pad('commands').tap();
      await expect(list(page).getByRole('combobox')).toBeFocused();
    });

    await test.step('the list closed, typing has the focus and the keyboard again', async () => {
      await list(page).getByRole('button', { name: 'Close' }).tap();
      await expect(list(page)).toBeHidden();
      await expect.poll(() => typingFocused(page)).toBe(true);
      expect(await keyboardUp()).toBe(true);
      expect(await inputMode()).toBe('text');
    });
  });
});
