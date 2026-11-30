// SVG files: from the start screen they open on VECTOR as shapes; dropped over a drawing they're added there,
// or opened in its place. A broken file says so and changes nothing. (What an SVG leaves out is said in
// tests/browser/svg-import.test.js.)
import { readFileSync } from 'node:fs';
import { test, expect, imageInput, zeroState, store, tab, settled, openApp, fixture } from './support.js';

const rose = readFileSync(fixture('svg/rose-mark.svg'));
const shapeCount = (page) => store(page, 'project', (p) => p.shapes.size);
const toast = (page) => page.locator('.app-toast');
const question = (page) => page.getByRole('dialog');

async function dropOn(page, selector, bytes, name) {
  await page.evaluate(([selector, bytes, name]) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/svg+xml' }));
    const target = document.querySelector(selector), box = target.getBoundingClientRect();
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }));
    }
  }, [selector, [...bytes], name]);
}

test('an SVG from the start screen opens on VECTOR as shapes', async ({ page }) => {
  await page.goto('/');
  await imageInput(page).setInputFiles(fixture('svg/rose-mark.svg'));
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  await settled(page);
  expect(await shapeCount(page)).toBe(7); // its six shapes and the file's group
  expect(await store(page, 'workspace', (w) => w.vectorSelected.length)).toBe(1); // the file's group
  expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('vselect');
  expect(await store(page, 'project', (p) => p.filename)).toBe('rose-mark');
});

test('an SVG dropped on the start screen opens it too', async ({ page }) => {
  await page.goto('/');
  await dropOn(page, 'article.drop-zone', rose, 'rose.svg');
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  expect(await shapeCount(page)).toBe(7); // its six shapes and the file's group
});

test('an SVG dropped over a drawing asks Add or Open, and Add puts its shapes in', async ({ page }) => {
  await openApp(page);
  const cols = await store(page, 'project', (p) => p.cols);
  await dropOn(page, '.ansi-editor .display', rose, 'rose.svg');
  await expect(question(page)).toContainText('Add rose.svg?');
  await expect(question(page)).toContainText('Adds shapes to VECTOR');
  await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
  await expect(question(page)).toBeHidden();
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  expect(await shapeCount(page)).toBe(7); // its six shapes and the file's group
  expect(await store(page, 'project', (p) => p.cols)).toBe(cols); // the drawing stays
  await page.keyboard.press('ControlOrMeta+z');
  expect(await shapeCount(page)).toBe(0); // one step

  // Open as new project: in place of this drawing.
  await dropOn(page, '.ansi-editor .display', rose, 'rose.svg');
  await expect(question(page).getByRole('button', { name: /Open as new project/ })).toContainText("Replaces this drawing's unsaved changes"); // the drawing has changes
  await question(page).getByRole('button', { name: /Open as new project/ }).click();
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => store(page, 'project', (p) => p.filename)).toBe('rose');
  expect(await shapeCount(page)).toBe(7); // its six shapes and the file's group
  expect(await store(page, 'project', (p) => p.canUndo)).toBe(true); // the shapes, one step on the new canvas
});

test('a broken SVG says so and changes nothing', async ({ page }) => {
  await page.goto('/');
  await imageInput(page).setInputFiles({ name: 'broken.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect') });
  await expect(toast(page)).toHaveText(/Could not read this file as an SVG/);
  await expect(zeroState(page)).toBeAttached(); // still the start screen
  expect(await store(page, 'project', (p) => !!p.image)).toBe(false);

  await openApp(page);
  await settled(page);
  const before = await store(page, 'project', (p) => p.cells.map((c) => c.char).join(''));
  await dropOn(page, '.ansi-editor .display', Buffer.from('not svg at all'), 'broken.svg');
  await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
  await expect(toast(page)).toHaveText(/Could not read this file as an SVG/);
  expect(await shapeCount(page)).toBe(0);
  expect(await store(page, 'project', (p) => p.cells.map((c) => c.char).join(''))).toBe(before);
  await expect(tab(page, 'ANSI')).toHaveAttribute('aria-selected', 'true');
});

// What the fixture comes in as: a clipped group each for Figma's frame, its alpha mask, Illustrator's use, the box's
// units and the luminance mask's region, in the file's group.
async function clipsAndMasks(page) {
  await expect(tab(page, 'VECTOR')).toHaveAttribute('aria-selected', 'true');
  await settled(page);
  await expect(toast(page)).toHaveCount(0); // nothing left out: the region clips needed paper.js loaded first
  const state = await store(page, 'project', (p) => ({
    clips: [...p.shapes.values()].filter((s) => s.clip).length,
    groups: [...p.shapes.values()].filter((s) => s.group).length,
    file: [...p.shapes.entries()].filter(([, s]) => s.group && !s.in).map(([key, s]) => [key, s.name]),
  }));
  expect(state.clips).toBe(5);
  expect(state.groups).toBe(6);
  expect(state.file).toHaveLength(1);
  expect(state.file[0][1]).toBe('clips-and-masks');
  expect(await store(page, 'workspace', (w) => [...w.vectorSelected])).toEqual([state.file[0][0]]);
}

test('an SVG of clips and masks opens as one group with its clips, nothing left out, and a double-click steps in', async ({ page }) => {
  await page.goto('/');
  await imageInput(page).setInputFiles(fixture('svg/clips-and-masks.svg'));
  await clipsAndMasks(page);

  // A double-click on the picture steps into the file's group, and again into a clipped one, where its clip is dotted.
  const box = await page.locator('.vector-overlay').boundingBox();
  await page.waitForTimeout(600); // apart from the open's clicks, so the double is a double of its own
  await page.mouse.dblclick(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await expect(page.locator('.group-tag')).toBeVisible();
  expect(await store(page, 'workspace', (w) => w.groupPath.length)).toBe(1);
  await page.waitForTimeout(600); // not a third and fourth click of the first double
  await page.mouse.dblclick(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await expect.poll(() => store(page, 'workspace', (w) => w.groupPath.length)).toBe(2);
  await expect(page.locator('.vector-overlay path.clipping').first()).toBeVisible();
});

test('an SVG of clips and masks dropped over a drawing adds the same, its region clips worked out', async ({ page }) => {
  await openApp(page);
  await dropOn(page, '.ansi-editor .display', readFileSync(fixture('svg/clips-and-masks.svg')), 'clips-and-masks.svg');
  await question(page).getByRole('button', { name: /Add to this drawing/ }).click();
  await clipsAndMasks(page);
});
