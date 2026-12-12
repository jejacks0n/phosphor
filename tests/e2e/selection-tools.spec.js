// The Select tool's block: moved, stamped, erased and set down with Moebius's keys, flipped and rotated; a drag inside a
// kept selection in Edit Mode. Flip and flop turn a block's characters with it; Rotate turns pixels, so it's off while
// the selection has characters.
import { test, expect, openApp, store, cellPoint, drag, editAt, chars, tool } from './support.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const selection = (page) => store(page, 'workspace', (w) => w.selection);

// Each step works on rows of its own (4 to 7, 5 and 6, 10, 12, 14 to 16), and Escape or Enter sets down what a step
// leaves selected before the next. A move floats until it's deselected: two drags in a row, and a pasted block's undo
// and redo, are tests/browser/nudge.test.js's and selection-undo.test.js's.
test('the Select tool\'s block: moved, stamped, erased, turned, and a drag in Edit Mode', async ({ page }) => {
  await openApp(page);
  await test.step('the block follows the pointer while it is dragged, and the drag is one undo step', async () => {
    await editAt(page, 4, 4);
    await page.keyboard.type('AB');
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await drag(page, await cellPoint(page, 4, 4), await cellPoint(page, 5, 4));
    const from = await cellPoint(page, 4, 4), mid = await cellPoint(page, 4, 7), to = await cellPoint(page, 9, 7);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(mid.x, mid.y, { steps: 4 });
    await expect.poll(() => chars(page, 7, 4, 5)).toBe('AB'); // still dragging
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await expect.poll(() => chars(page, 7, 9, 10)).toBe('AB');
    expect(await chars(page, 7, 4, 5)).not.toBe('AB');
    await page.mouse.up();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => chars(page, 4, 4, 5)).toBe('AB');
  });

  await page.keyboard.press('Escape');
  await test.step('with a selection: S stamps and the block moves on, E erases, Enter sets it down; C stamps too, as in Moebius: the copy stays and the block floats on', async () => {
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

  await page.keyboard.press('Enter');
  await test.step('the flip buttons turn the selection and its characters; Rotate waits for a selection without them', async () => {
    await editAt(page, 5, 10);
    await page.keyboard.type('┌▀→');
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await drag(page, await cellPoint(page, 5, 10), await cellPoint(page, 7, 10));
    await page.getByRole('button', { name: 'Flip horizontally' }).click();
    await expect.poll(() => chars(page, 10, 5, 7)).toBe('←▀┐');
    await page.getByRole('button', { name: 'Flip vertically' }).click();
    await expect.poll(() => chars(page, 10, 5, 7)).toBe('←▄┘');
    await expect(page.getByRole('button', { name: 'Rotate 90° clockwise' })).toBeDisabled();
  });

  await page.keyboard.press('Escape');
  await test.step('Rotate turns a painted 2 x 1-cell square and it stays 2 x 1', async () => {
    await store(page, 'project', (p) => {
      p.paintStroke([{ x: 10, y: 24, alpha: 1 }], '#ff0000');
      p.commitEdit();
    });
    await page.keyboard.press('m');
    await drag(page, await cellPoint(page, 10, 12), await cellPoint(page, 11, 12));
    await page.getByRole('button', { name: 'Rotate 90° clockwise' }).click();
    expect(await store(page, 'workspace', (w) => w.selection)).toEqual({ c0: 10, r0: 12, c1: 11, r1: 12 });
    expect(await store(page, 'project', (p) => [p.rawColorAt(11, 24), p.rawColorAt(10, 24) === '#ff0000'])).toEqual(['#ff0000', false]);
  });

  await page.keyboard.press('Escape');
  await test.step('in Edit Mode, a drag that starts inside a kept selection selects, rather than moving it', async () => {
    await page.keyboard.press('m');
    await drag(page, await cellPoint(page, 5, 14), await cellPoint(page, 9, 16));
    await page.keyboard.press('t');
    await drag(page, await cellPoint(page, 6, 15), await cellPoint(page, 12, 15));
    expect(await selection(page)).toEqual({ c0: 6, r0: 15, c1: 12, r1: 15 });
  });
});

// In Edit Mode, a pasted block lands at the cursor, not at a kept selection: clipboard.spec.js.
