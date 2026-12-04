import { test, expect } from './support.js';
import { openApp, store, editAt, tab } from './support.js';
import { openLobby } from './social-support.js';

// The typing first, on rows of its own (row 1, then rows 2 and 3), in the canvas view and then the DOM view, which the
// second step leaves showing; Escape ends the typing before the Pencil's click, at the far right of row 3.
test('the DOM view: its text is the cells\' characters, each in its column, and a Pencil click paints the cell under it', async ({ page }) => {
  await openApp(page);
  await test.step('Canvas and DOM views: the DOM view\'s text is the cells\' characters', async () => {
    await editAt(page, 1, 1);
    await page.keyboard.insertText('漢字 ok');
    await page.getByRole('button', { name: 'DOM', exact: true }).click();
    await expect(page.locator('.ansi-editor pre.display')).toBeVisible();
    await expect(page.locator('.ansi-editor .display canvas')).toHaveCount(0);

    const expected = await store(page, 'project', (p) => Array.from({ length: Math.ceil(p.rows / 2) }, (_, r) => p.cells.slice(r * p.cols, (r + 1) * p.cols).filter((c) => c.wide !== 'trail').map((c) => c.char).join('')));
    await expect.poll(() => page.locator('.ansi-editor pre.display > span').allTextContents()).toEqual(expected);
    expect(expected[1].slice(1, 6)).toBe('漢字 ok'); // col 0 is the picture's

    await page.getByRole('button', { name: 'Canvas', exact: true }).click();
    await expect(page.locator('.ansi-editor .display canvas')).toBeVisible();
  });

  await test.step('the DOM view keeps every character in its column, as a terminal does, even ones drawing wider', async () => {
    await editAt(page, 2, 2);
    await page.keyboard.insertText('a﷽bcdef漢g');   // ﷽ gets one column and draws about eleven; 漢 two
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('  a.bcdef..g'); // the same columns, plain
    await page.getByRole('button', { name: 'DOM', exact: true }).click();
    await expect(page.locator('.ansi-editor pre.display')).toBeVisible();
    // The view's rows are drawn a moment after it shows: the two typed rows are there before they're measured.
    await expect(page.locator('.ansi-editor pre.display > span').nth(2)).toContainText('bcdef');
    await expect(page.locator('.ansi-editor pre.display > span').nth(3)).toContainText('a.bcdef..g');
    // Each letter's left edge, row by row: the same column, the same place.
    const xs = await page.evaluate(() => {
      const rows = document.querySelectorAll('.ansi-editor pre.display > span');
      const leftOf = (row, letter) => {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = node.data.indexOf(letter);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          return range.getBoundingClientRect().left;
        }
        return null;
      };
      return ['b', 'f', 'g'].map((letter) => [leftOf(rows[2], letter), leftOf(rows[3], letter)]);
    });
    for (const [withWide, plain] of xs) expect(Math.abs(withWide - plain)).toBeLessThan(0.5);
  });

  await page.keyboard.press('Escape');
  await test.step('DOM view: a Pencil click paints the cell under the pointer, at the far right too', async () => {
    await expect(page.locator('.ansi-editor pre.display')).toBeVisible(); // the DOM view, from the step before
    await page.getByRole('button', { name: 'Pencil' }).click();
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.floor(p.rows / 2) }));
    const display = page.locator('.ansi-editor .display');
    const box = await display.boundingBox();
    const inner = await display.evaluate((el) => ({ l: el.clientLeft, t: el.clientTop, w: el.clientWidth, h: el.clientHeight }));
    const col = cols - 2, row = 3;
    await page.mouse.click(box.x + inner.l + (col + 0.5) * inner.w / cols, box.y + inner.t + (row + 0.75) * inner.h / rows);
    const painted = await store(page, 'project', `(p) => [${col - 1}, ${col}, ${col + 1}].map((c) => p.cellHasPaint(c, ${row}))`);
    expect(painted).toEqual([false, true, false]);
  });
});

// The tab first, at the starting size, ending on ANSI. Then each view at a size its art runs past both ways: the ANSI
// view at 1000 x 600, then the PIXEL view at 800 x 500 and 16x, which the last step redraws without moving.
test('the view a room is sent: the art tab last shown, and the whole cells each view has on screen', async ({ page }) => {
  await openApp(page);
  await test.step('the art tab last shown is the view a room is sent: SAUCE and the lobby keep it', async () => {
    const viewTab = () => store(page, 'workspace', (w) => w.viewTab);
    expect(await viewTab()).toBe('output');
    await tab(page, 'PIXEL').click();
    await expect.poll(viewTab).toBe('input');
    await tab(page, 'SAUCE').click();
    expect(await viewTab()).toBe('input');
    await openLobby(page);
    expect(await viewTab()).toBe('input');
    await tab(page, 'ANSI').click();
    await expect.poll(viewTab).toBe('output');
  });

  await test.step('the ANSI view publishes the whole cells on screen: the first, and how many across and down', async () => {
    await page.setViewportSize({ width: 1000, height: 600 });   // the art runs past the view both ways
    await page.evaluate(() => document.querySelector('.ansi-editor .display').closest('article').scrollTo(37, 53));
    // Counted cell by cell: a cell is on screen when no more than a pixel of it is hidden.
    const onScreen = await page.evaluate(([cols, lines]) => {
      const display = document.querySelector('.ansi-editor .display');
      const view = display.closest('article');
      const d = display.getBoundingClientRect(), v = view.getBoundingClientRect();
      const left = d.left + display.clientLeft, top = d.top + display.clientTop;   // inside the display's border
      const w = display.clientWidth / cols, h = display.clientHeight / lines;
      const whole = (count, size, start, from, to) => Array.from({ length: count }, (_, i) => i)
        .filter((i) => start + i * size >= from - 1 && start + (i + 1) * size <= to + 1);
      const across = whole(cols, w, left, v.left, v.left + view.clientWidth);
      const down = whole(lines, h, top, v.top, v.top + view.clientHeight);
      return { origin: { col: across[0], row: down[0] }, size: { cols: across.length, rows: down.length } };
    }, await store(page, 'project', (p) => [p.cols, Math.floor(p.rows / 2)]));
    expect(onScreen.origin.col).toBeGreaterThan(0);
    expect(onScreen.size.cols).toBeLessThan(await store(page, 'project', (p) => p.cols));
    await expect.poll(() => store(page, 'workspace', (w) => ({ origin: w.ansiViewOrigin, size: w.ansiViewSize }))).toEqual(onScreen);
  });

  await test.step('the PIXEL view publishes the whole cells on screen: a grid pixel is a column wide and half a line tall', async () => {
    await page.setViewportSize({ width: 800, height: 500 });
    await tab(page, 'PIXEL').click();
    await store(page, 'workspace', (w) => { w.setEditZoom(16); });
    await expect.poll(() => page.evaluate(() => {
      const display = document.querySelector('.display');
      return display.clientWidth - display.closest('article').clientWidth;   // the art runs past the view both ways
    })).toBeGreaterThan(150);
    await page.evaluate(() => document.querySelector('.display').closest('article').scrollTo(1e4, 1e4));
    const onScreen = await page.evaluate(([cols, lines, zoom]) => {
      const display = document.querySelector('.display');
      const view = display.closest('article');
      const d = display.getBoundingClientRect(), v = view.getBoundingClientRect();
      const left = d.left + display.clientLeft, top = d.top + display.clientTop;
      const whole = (count, size, start, from, to) => Array.from({ length: count }, (_, i) => i)
        .filter((i) => start + i * size >= from - 1 && start + (i + 1) * size <= to + 1);
      const across = whole(cols, zoom, left, v.left, v.left + view.clientWidth);
      const down = whole(lines, 2 * zoom, top, v.top, v.top + view.clientHeight);
      return { col: across[0], row: down[0], cols: across.length, rows: down.length };
    }, await store(page, 'project', (p) => [p.cols, Math.floor(p.rows / 2), 16]));
    expect(onScreen.col).toBeGreaterThan(0);
    expect(onScreen.row).toBeGreaterThan(0);
    await expect.poll(() => store(page, 'workspace', (w) => w.inputView)).toEqual({ ...onScreen, zoom: 16 });   // and the zoom they're at
  });

  await test.step('a redraw with the same cells in view keeps inputView as it was (a room\'s view isn\'t worked out again)', async () => {
    await expect.poll(() => store(page, 'workspace', (w) => w.inputView.cols)).toBeGreaterThan(0);
    const same = await page.evaluate(async () => {
      const workspace = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('workspace');
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const view = workspace.inputView;
      workspace.ansiOverlay = 50;   // redraws, nothing moved
      await frame();
      await frame();
      return workspace.inputView === view;
    });
    expect(same).toBe(true);
  });
});
