// Opening files over open work, what the file picker offers, and two tabs open at once.
import { test, expect } from './support.js';
import { openApp, store, fixture, imageInput } from './support.js';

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

// .msg is the official Synchronet plugin's (its manifest's opens), offered so a fresh Phosphor can pick one and offer the
// plugin.
test('on a computer the file picker offers images, SVG files, .pho and .phosphor files, art files and what official plugins open', async ({ page }) => {
  await page.goto('/');
  await expect(imageInput(page)).toHaveAttribute('accept', 'image/*,.svg,.pho,.phosphor,.ans,.utf8ans,.asc,.txt,.nfo,.diz,.xb,.bin,.msg');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  // A phone's picker greys out what it can't name from the accept list, and it can't name .phosphor.
  test('the file picker lets a .phosphor file be picked, and it opens', async ({ page }) => {
    await page.goto('/');
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await expect(imageInput(page)).not.toHaveAttribute('accept');
    await imageInput(page).setInputFiles(fixture('projects/animated.phosphor'));
    await expect.poll(() => store(page, 'project', (p) => p.frames.length)).toBeGreaterThan(1);
  });
});
