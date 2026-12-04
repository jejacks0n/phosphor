// Opening files: the start screen's ways in (the file picker's offer, Tab and Enter, a drop, the picker), Cmd/Ctrl+O
// in the editor, a phone's picker, and two tabs open at once.
import { test, expect } from './support.js';
import { openApp, store, fixture, imageInput, zeroState, tab, settled, chars } from './support.js';

// Two rows: "Hi" in red, then "there".
const boat = Buffer.from('\x1b[31mHi\x1b[0m\r\nthere', 'latin1');

const question = (page) => page.getByRole('dialog');
const editCount = (page) => store(page, 'project', (p) => p.editCells.size);

// The steps that leave the start screen as it was come first: the picker's offer, Tab and Enter (whose chooser is left
// unanswered) and a drop cancelled; the picker's file, which opens a drawing, comes last.
// .msg is the official Synchronet plugin's (its manifest's opens), offered so a fresh Phosphor can pick one and offer the
// plugin.
test('the start screen opens a file: the picker\'s offer, Tab and Enter to it, a drop cancelled, and a .ans drawn on top', async ({ page }) => {
  await page.goto('/');

  await test.step('on a computer the file picker offers images, SVG files, .pho and .phosphor files, art files and what official plugins open', async () => {
    await expect(imageInput(page)).toHaveAttribute('accept', 'image/*,.svg,.pho,.phosphor,.ans,.utf8ans,.asc,.txt,.nfo,.diz,.xb,.bin,.msg');
  });

  await test.step('Tab reaches Choose a file on the start screen, and Enter opens the chooser', async () => {
    const choose = page.locator('button.browse');
    await expect(choose).toBeVisible();
    for (let i = 0; i < 80 && !(await choose.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(choose).toBeFocused();
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await chooser;
  });

  await test.step('a .ans dropped on the start screen asks; Cancel leaves the start screen', async () => {
    const shown = await store(page, 'workspace', (w) => w.editorTab);
    await page.evaluate((bytes) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], 'dropped.ans'));
      document.querySelector('article.drop-zone').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, [...boat]);
    await question(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(question(page)).toBeHidden();
    await expect(zeroState(page)).toBeVisible();
    expect(await store(page, 'workspace', (w) => w.editorTab)).toBe(shown); // a choice made moves it to the art at once
    expect(await store(page, 'project', (p) => !!p.image)).toBe(false);
  });

  await test.step('the file picker asks, then Draw on top opens a .ans on the ANSI tab as the base layer, named for the file', async () => {
    await imageInput(page).setInputFiles({ name: 'boat.ans', mimeType: 'application/octet-stream', buffer: boat });
    await expect(question(page)).toContainText('boat.ans');
    await question(page).getByRole('button', { name: /Draw on top/ }).click();
    await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
    await settled(page);
    expect(await chars(page, 0, 0, 1)).toBe('Hi');
    expect(await chars(page, 1, 0, 4)).toBe('there');
    expect(await store(page, 'project', (p) => p.filename)).toBe('boat');
    expect(await editCount(page)).toBe(0);
  });
});

// The image opens first; Cmd/Ctrl+O is then pressed over it.
test('an image opened through the file input shows as cells in the ANSI tab, and Cmd/Ctrl+O opens the chooser over it', async ({ page }) => {
  await test.step('an image loaded with the file input shows as cells in the ANSI tab', async () => {
    await openApp(page);
    const { cols, count, filename } = await store(page, 'project', (p) => ({ cols: p.cols, count: p.cells.length, filename: p.filename }));
    expect(cols).toBe(80);
    expect(count).toBe(80 * 40);
    expect(filename).toBe('gradient');
    await expect(page.locator('.ansi-editor .display canvas')).toBeVisible();
  });

  await test.step('Cmd/Ctrl+O opens the file chooser from the editor', async () => {
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('ControlOrMeta+o');
    await chooser;
  });
});

test('two tabs: changing a setting in one leaves the other tab\'s document alone', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await openApp(a);
  await openApp(b, 'images/gradient.png');
  const before = await store(b, 'project', (p) => ({ cols: p.cols, brightness: p.brightness, title: p.sauceTitle }));
  await store(a, 'project', (p) => { p.brightness = 250; p.cols = 30; p.sauceTitle = 'tab A'; });
  await a.waitForTimeout(500);
  expect(await store(b, 'project', (p) => ({ cols: p.cols, brightness: p.brightness, title: p.sauceTitle }))).toEqual(before);
});

// A project named ART.PHOSPHOR (upper-case extension) opens: isProjectFile, in tests/unit/project-io.test.js.

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  // Tabbing to Choose a file leaves the start screen as it was, so the picked file opens after it.
  test('the start screen on a phone: Choose a file a few Tab presses away, and a .phosphor file picked opens', async ({ page }) => {
    await page.goto('/');

    await test.step('on a phone the settings drawer is out of the Tab order while closed: Choose a file is a few presses away', async () => {
      const choose = page.locator('button.browse'), panel = page.locator('aside.control-panel');
      await expect(choose).toBeVisible();
      const inPanel = () => panel.evaluate((el) => el.contains(document.activeElement));
      let presses = 0;
      while (presses < 80 && !(await choose.evaluate((el) => el === document.activeElement))) {
        await page.keyboard.press('Tab');
        presses++;
        expect(await inPanel()).toBe(false);
      }
      await expect(choose).toBeFocused();
      expect(presses).toBeLessThanOrEqual(6);
    });

    // A phone's picker greys out what it can't name from the accept list, and it can't name .phosphor.
    await test.step('the file picker lets a .phosphor file be picked, and it opens', async () => {
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      await expect(imageInput(page)).not.toHaveAttribute('accept');
      await imageInput(page).setInputFiles(fixture('projects/animated.phosphor'));
      await expect.poll(() => store(page, 'project', (p) => p.frames.length)).toBeGreaterThan(1);
    });
  });
});
