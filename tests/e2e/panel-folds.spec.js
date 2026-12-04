import { test, expect, openApp, store } from './support.js';

const group = (page, name) => page.getByRole('group', { name: new RegExp(name) });
const fold = (page, name) => group(page, name).getByRole('button', { name: new RegExp(`^${name}`) });

// The slider groups fold on their titles, say how many sliders are on while folded, reset folded, and stay as they
// were left after a reload; while a slider in one is held, nothing else answers the pointer.
// The fold's step goes first, since it counts the sliders it turns on and ends with Adjustments reset and open again,
// where the held slider's step drags Brightness.
test('the settings panel\'s slider groups: folded and counted, kept over a reload, reset, and a held slider the only thing the pointer reaches', async ({ page }) => {
  await openApp(page);

  await test.step('a slider group folds on its title, counts what\'s on, resets folded, and stays folded after a reload', async () => {
    const adjustments = () => group(page, 'Adjustments');
    await expect(fold(page, 'Adjustments')).toHaveAttribute('aria-expanded', 'true');
    await adjustments().getByRole('slider', { name: 'Threshold', exact: true }).fill('128');
    await adjustments().getByRole('slider', { name: 'Contrast' }).fill('150');

    await fold(page, 'Adjustments').click();
    await expect(fold(page, 'Adjustments')).toHaveAttribute('aria-expanded', 'false');
    await expect(adjustments().getByRole('slider', { name: 'Contrast' })).toBeHidden();
    await expect(fold(page, 'Adjustments')).toHaveText(/Adjustments\s*2 on/);
    await expect(group(page, 'Transforms').getByRole('slider', { name: 'Hue shift' })).toBeVisible(); // the others stay open

    // Reset before the reload, which doesn't bring the sliders back, so a reset after it would have nothing to undo.
    await adjustments().getByRole('button', { name: 'Reset' }).click();
    await expect.poll(() => store(page, 'project', (p) => [p.contrast, p.threshold])).toEqual([100, 0]);
    await expect(fold(page, 'Adjustments')).toHaveText(/^\s*Adjustments\s*$/); // nothing on, nothing said

    await page.reload();
    await expect(fold(page, 'Adjustments')).toHaveAttribute('aria-expanded', 'false');
    await expect(adjustments().getByRole('slider', { name: 'Contrast' })).toBeHidden();

    await fold(page, 'Adjustments').click();
    await expect(adjustments().getByRole('slider', { name: 'Contrast' })).toBeVisible();
  });

  // Safari hovers what a slider's drag crosses (an (i), another thumb, Colorize's color box) and never lets go of it,
  // so while a slider is held nothing else answers the pointer; the held slider still drags, and all is back on release.
  await test.step('while a slider is held, nothing else on the page answers the pointer, until it\'s let go', async () => {
    const adjustments = page.getByRole('group', { name: /Adjustments/ });
    const slider = adjustments.getByRole('slider', { name: 'Brightness' });
    const others = [adjustments.locator('button.help-icon').first(), adjustments.getByRole('slider', { name: 'Contrast' }), adjustments.locator('input[type=color]').first()];
    const answers = (el) => el.evaluate((e) => getComputedStyle(e).pointerEvents !== 'none');
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const before = await slider.inputValue();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 5 });
    for (const el of others) expect(await answers(el)).toBe(false);
    expect(await answers(slider)).toBe(true);
    await page.mouse.up();
    expect(await slider.inputValue()).not.toBe(before);
    for (const el of others) expect(await answers(el)).toBe(true);
  });
});
