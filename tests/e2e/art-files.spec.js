// Dropping an art file or a picture on an open drawing: adding it there, or opening it instead. (Opening one from the
// start screen is in opening.spec.js.)
import { test, expect } from './support.js';
import { chars, store, tab, settled, openApp, cellPoint, fixture } from './support.js';
import { Sauce } from '../../src/lib/Sauce.js';
import { readFile } from 'node:fs/promises';

const question = (page) => page.getByRole('dialog');

// A 3 x 2 .ans: ABC over DEF, 3 wide by its SAUCE, titled Tiny.
const tiny = [...new Sauce({ cols: 3, rows: 2 }, { title: 'Tiny' }).appendTo(Buffer.from('ABCDEF', 'latin1'))];

// Drop a file on the element at a selector, at a page point (or its middle), as dragging one from the desktop does.
async function dropOn(page, selector, bytes, name, at = null, type = '') {
  await page.evaluate(([selector, bytes, name, at, type]) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type }));
    const target = document.querySelector(selector), box = target.getBoundingClientRect();
    const point = at ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true, clientX: point.x, clientY: point.y }));
    }
  }, [selector, bytes, name, at, type]);
}

const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

// Files dropped on one drawing. The .ans added where it's dropped is undone, so the next drop's cells start clean; the
// one added on the SAUCE tab stays, leaving unsaved work for the picture's Open as new project to warn of; others
// drawing come last, as they take the opening away.
test('a file dropped on an open drawing: added where it lands, from the SAUCE tab, as a picture\'s paint, or opened, and only added with others drawing', async ({ page }) => {
  await openApp(page);

  await test.step('a .ans dropped on the drawing can be added where it lands, as one undo step', async () => {
    const before = await store(page, 'project', (p) => ({ cells: p.cells.map((c) => c.char), title: p.sauceTitle, quantize: p.quantize, filename: p.filename }));
    await dropOn(page, '.ansi-editor .display', tiny, 'tiny.ans', await cellPoint(page, 10, 4));
    await expect(question(page)).toContainText('tiny.ans');
    await expect(question(page)).toContainText('Layer 1');
    await expect(page.locator('article.drop-zone')).not.toHaveClass(/dragging/); // the drop ended its highlight
    await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
    await expect(question(page)).toBeHidden();
    await expect.poll(() => chars(page, 4, 10, 12)).toBe('ABC'); // once the file is read
    await settled(page);
    expect(await chars(page, 5, 10, 12)).toBe('DEF');
    expect(await store(page, 'workspace', (w) => ({ tool: w.activeTool, selection: w.selection }))).toEqual({ tool: 'select', selection: { c0: 10, r0: 4, c1: 12, r1: 5 } });
    expect(await store(page, 'project', (p) => ({ title: p.sauceTitle, quantize: p.quantize, filename: p.filename }))).toEqual({ title: before.title, quantize: before.quantize, filename: before.filename });

    await page.keyboard.press('ControlOrMeta+z');
    await settled(page);
    expect(await store(page, 'project', (p) => p.cells.map((c) => c.char))).toEqual(before.cells);
  });

  await test.step('dropped on the SAUCE tab, an added file lands in the art view last shown, and that view comes back', async () => {
    const { col, row } = await store(page, 'workspace', (w) => w.ansiViewOrigin);
    await tab(page, 'SAUCE').click();
    await dropOn(page, 'article.drop-zone', tiny, 'tiny.ans');
    await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => chars(page, row, col, col + 2)).toBe('ABC');
    expect(await store(page, 'workspace', (w) => ({ tool: w.activeTool, selection: w.selection }))).toEqual({ tool: 'select', selection: { c0: col, r0: row, c1: col + 2, r1: row + 1 } });
  });

  await test.step('a picture dropped on a drawing asks: Add puts it on the layer picked as paint, one undo step; Open as new project opens it', async () => {
    const filename = await store(page, 'project', (p) => p.filename);
    const photo = [...await readFile(fixture('images/photo.jpg'))];
    await dropOn(page, 'article.drop-zone', photo, 'photo.jpg', null, 'image/jpeg');
    await expect(question(page)).toContainText('photo.jpg');
    await expect(question(page)).toContainText('Layer 1');
    await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
    await expect(question(page)).toBeHidden();
    await expect.poll(() => store(page, 'project', (p) => p.paintOf('edit')?.hasPaint ?? false)).toBe(true);
    expect(await store(page, 'project', (p) => p.filename)).toBe(filename);
    await page.keyboard.press('ControlOrMeta+z');
    await settled(page);
    expect(await store(page, 'project', (p) => p.paintOf('edit')?.hasPaint ?? false)).toBe(false);

    await dropOn(page, 'article.drop-zone', photo, 'photo.jpg', null, 'image/jpeg');
    await expect(question(page).getByRole('button', { name: /Open as new project/ }).locator('span.warn')).toBeVisible(); // unsaved work
    await question(page).getByRole('button', { name: /Open as new project/ }).click();
    await expect.poll(() => store(page, 'project', (p) => p.filename)).toBe('photo');
  });

  await test.step('with others drawing, the question offers no opening; Cancel leaves the drawing as it was', async () => {
    await store(page, 'drawing', (d) => d.$patch({ artists: ['someone'], connected: ['someone'] }));
    expect(await store(page, 'drawing', (d) => d.offWithOthers)).toBeTruthy();
    const before = await store(page, 'project', (p) => ({ cells: p.cells.map((c) => c.char), filename: p.filename, version: p.history.version }));
    await dropOn(page, '.ansi-editor .display', tiny, 'tiny.ans', await cellPoint(page, 10, 4));
    await expect(question(page).getByRole('button', { name: /Add to this drawing/ })).toBeVisible();
    await expect(question(page).getByRole('button', { name: /^Open/ })).toHaveCount(0);
    await question(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(question(page)).toBeHidden();
    expect(await store(page, 'project', (p) => ({ cells: p.cells.map((c) => c.char), filename: p.filename, version: p.history.version }))).toEqual(before);
    expect(await store(page, 'workspace', (w) => w.artDrop)).toBe(null);
  });
});

test('dropped beside the drawing, an added file lands at the top-left of the view', async ({ page }) => {
  await openApp(page, 'images/tall.png');
  await frames(page); // the view has its place
  await page.locator('.ansi-editor > article').evaluate((el) => { el.scrollTop = 3000; });
  await frames(page);
  const { col, row } = await store(page, 'workspace', (w) => w.ansiViewOrigin);
  expect(row).toBeGreaterThan(0);
  await dropOn(page, 'article.drop-zone', tiny, 'tiny.ans', { x: 1, y: 1 });
  await expect(question(page)).toContainText('Layer 1');
  await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
  await expect.poll(() => chars(page, row, col, col + 2)).toBe('ABC'); // once the file is read
  expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: col, r0: row, c1: col + 2, r1: row + 1 });
});

test('added while an animation plays, the file lands on the frame showing, paused there', async ({ page }) => {
  await openApp(page);
  await page.getByRole('switch', { name: 'Animate' }).check();
  const bar = page.getByRole('toolbar', { name: 'Animation' });
  await bar.getByRole('button', { name: 'Add frame' }).click();
  await page.getByRole('button', { name: /^Blank/ }).click();
  // Start on frame 0, which holds briefly, then sit on frame 1 for a minute: playback has moved off the frame being edited.
  await store(page, 'project', (p) => { p.setHold(0, 0.2); p.setHold(1, 60); p.showFrame(0); });
  await bar.getByRole('button', { name: 'Play' }).click();
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => store(page, 'workspace', (w) => w.playFrame)).toBe(1);
  expect(await store(page, 'project', (p) => p.frame)).toBe(0);
  await dropOn(page, '.ansi-editor .display', tiny, 'tiny.ans', await cellPoint(page, 10, 4));
  await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
  await expect(bar.getByRole('button', { name: 'Play' })).toBeVisible(); // paused
  await expect.poll(() => chars(page, 4, 10, 12)).toBe('ABC');
  expect(await store(page, 'project', (p) => p.frame)).toBe(1); // the frame that was showing took it
  await expect(bar.getByTestId('frame-indicator')).toHaveText('2 / 2');
  expect(await store(page, 'workspace', (w) => w.playing)).toBe(false);
});
