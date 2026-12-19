// Cell data through the whole page: a plugin installed from its folder keeps marks on cells with the Cell data tool, a
// drag is one undo step, a click opens a record's box (kept inside the view as it grows, closed by Escape with focus
// back on the art), Delete takes a record away, and Save writes the plugin's own chunk into the .pho.
import { readFile } from 'node:fs/promises';
import { test, expect, openApp, openPlugins, saveAs, store, cellPoint, drag, fixture, settled } from './support.js';

const FOLDER = fixture('plugins/cell-marks');
// Every layer's, bottom first, a higher layer's winning a cell, as save's drawing.data has them.
const records = (page) => store(page, 'project', (p) => Object.assign({}, ...p.layers.map(({ id }) => p.cellData?.['test.cell-marks']?.mark?.[id] ?? {})));
const dialog = (page) => page.getByRole('dialog').last();

// The bytes escapeBytes wrote (src/document/phoTerminal.js, which this spec can't import): 0xFE, then the byte xor 0x40.
function unescapeBytes(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i] === 0xfe ? bytes[++i] ^ 0x40 : bytes[i]);
  return Uint8Array.from(out);
}

// The phPg chunks of a .pho, unescaped: the plugin's id, its version and its bytes (docs/pho.md, Plugins' chunks).
function pluginChunks(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.length), out = [];
  for (let at = 8; at + 12 <= file.length; at += 12 + view.getUint32(at)) {
    if (new TextDecoder().decode(file.subarray(at + 4, at + 8)) !== 'phPg') continue;
    const data = unescapeBytes(file.subarray(at + 8, at + 8 + view.getUint32(at)));
    const version = 1 + data[0];
    out.push({
      id: new TextDecoder().decode(data.subarray(1, version)),
      bytes: new TextDecoder().decode(data.subarray(version + 1 + data[version])),
    });
  }
  return out;
}

test('cell data: marks painted by a drag are one undo step, a click opens a box kept in view, Delete takes one away, and Save writes the plugin\'s chunk', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, writable: true, configurable: true }));
  await openApp(page);

  await test.step('the plugin installed from its folder gives the Cell data tool', async () => {
    await openPlugins(page);
    await dialog(page).getByRole('tab', { name: /^Installed/ }).click();
    const chooser = page.waitForEvent('filechooser');
    await dialog(page).getByRole('button', { name: 'Install from a folder…' }).click();
    await (await chooser).setFiles(FOLDER);
    await expect(dialog(page).getByRole('heading', { name: 'Install Cell marks 1.0.0?' })).toBeVisible();
    await dialog(page).getByRole('button', { name: /^Install Adds a script/ }).click();
    await expect(dialog(page).getByRole('switch', { name: 'Cell marks' })).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Cell data' }).click();
    expect(await store(page, 'workspace', (w) => w.activeTool)).toBe('celldata');
  });

  const last = (await store(page, 'project', (p) => Math.ceil(p.rows / 2))) - 1; // the bottom row, to see the box placed near the view's foot
  await test.step('a drag across three cells paints three records, and one undo takes them all', async () => {
    await drag(page, await cellPoint(page, 4, last), await cellPoint(page, 6, last));
    await expect.poll(async () => Object.keys(await records(page)).sort()).toEqual([`4,${last}`, `5,${last}`, `6,${last}`].sort());
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => Object.keys(await records(page))).toEqual([]);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(async () => Object.keys(await records(page)).length).toBe(3);
  });

  const box = dialog(page);
  await test.step('a click opens the record\'s box, which stays in the view as values are added; a note is kept on Enter', async () => {
    const at = await cellPoint(page, 5, last);
    await page.mouse.click(at.x, at.y);
    await expect(box).toBeVisible();
    await expect(box).toHaveAccessibleName('Mark');
    await box.getByLabel('Note').fill('hello');
    await page.keyboard.press('Enter');
    await expect.poll(async () => Object.values(await records(page)).filter((r) => r.note === 'hello').length).toBe(1);

    const view = page.locator('.ansi-editor > article');
    for (const name of ['a', 'b', 'c']) {
      await box.getByLabel('Name').fill(name);
      await box.getByLabel('Value').fill('1');
      await box.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(box.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
      await expect.poll(async () => {
        const [b, v] = [await box.boundingBox(), await view.boundingBox()];
        return b.y >= v.y && b.y + b.height <= v.y + v.height && b.x >= v.x && b.x + b.width <= v.x + v.width;
      }).toBe(true);
    }
    for (const name of ['a', 'b', 'c']) await box.getByRole('button', { name: `Remove ${name}` }).click();
  });

  await test.step('Escape closes the box and focus leaves the box', async () => {
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.ansi-editor') || document.activeElement === document.body)).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.closest('.cell-data-box'))).toBe(null);
  });

  await test.step('Delete in the box takes its record away', async () => {
    const at = await cellPoint(page, 6, last);
    await page.mouse.click(at.x, at.y);
    await expect(box).toBeVisible();
    await box.getByRole('button', { name: 'Delete' }).click();
    await expect(box).toHaveCount(0);
    await expect.poll(async () => Object.keys(await records(page)).length).toBe(2);
  });

  await test.step('Save writes the plugin\'s chunk with the two records left', async () => {
    await settled(page);
    const file = await readFile(await (await saveAs(page, 'Save project (.pho)')).path());
    const [chunk] = pluginChunks(new Uint8Array(file));
    expect(chunk.id).toBe('test.cell-marks');
    const data = JSON.parse(chunk.bytes);
    expect(Object.keys(data.mark).sort()).toEqual([`4,${last}`, `5,${last}`]);
    expect(data.mark[`5,${last}`].note).toBe('hello');
  });
});
