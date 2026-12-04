import { readFile } from 'node:fs/promises';
import { test, expect, openApp, store, settled, editAt } from './support.js';
import { AnsiFile } from '../../src/lib/AnsiFile.js';
import { readSauce } from '../support/sauce.js';
import { replay, terminalGrid } from '../support/terminal.js';

// The Marketplace as the page sees it: the fixture list at /plugins.json and the official Synchronet plugin's files from
// raw GitHub, both answered here.
const LIST = JSON.parse(await readFile(new URL('../fixtures/plugin-list.json', import.meta.url), 'utf8'));
const RAW = 'https://raw.githubusercontent.com/';
const SYNCHRONET = Object.fromEntries(await Promise.all(['phosphor-plugin.json', 'synchronet.js'].map(async (file) => [
  `jejacks0n/phosphor/${LIST.plugins[0].commit}/plugins/synchronet/${file}`, await readFile(new URL(`../../plugins/synchronet/${file}`, import.meta.url), 'utf8'),
])));
async function installSynchronet(page) {
  await page.route('**/plugins.json', (route) => route.fulfill({ json: LIST }));
  await page.route(`${RAW}**`, (route) => {
    const body = SYNCHRONET[route.request().url().slice(RAW.length)];
    return body === undefined ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ body, contentType: 'text/plain' });
  });
  await page.getByRole('button', { name: 'Plugins', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Search plugins').fill('synchronet');
  await dialog.getByRole('button', { name: 'Install', exact: true }).click();
  await dialog.getByRole('button', { name: /^Install Adds a script/ }).click();
  await expect(dialog.getByRole('button', { name: 'Installed', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
}

// The art before SAUCE's end-of-file marker.
const art = (bytes) => bytes.subarray(0, bytes.indexOf(0x1a));

// Open the Export modal and select a format by its display name in the left list.
async function openExportModal(page, formatName) {
  await page.getByRole('button', { name: 'Export…' }).click();
  const modal = page.getByRole('dialog');
  if (formatName) await modal.getByRole('button', { name: new RegExp(`^${formatName}`) }).click();
  return modal;
}

// A PNG's width, height and color type, from its IHDR.
const pngHeader = (bytes) => ({ signature: [...bytes.subarray(0, 8)], width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] });
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// The still formats on one drawing: the typed text the .ans steps leave is in the .png and the .bin too. The short
// window's step expects the dialog to open on ANS, as it does for a still in color, so it comes before the Monochrome
// ASCII step, which makes it open on ASCII; that style stays, so it's last.
test('the Export dialog downloads a still as each format, and in a short window its list scrolls by itself', async ({ page }) => {
  await openApp(page);

  await test.step('export .ans, then .utf8ans: each download is the store\'s cells, byte for byte', async () => {
    for (const ext of ['ans', 'utf8ans']) {
      await editAt(page, 2, 2);
      await page.keyboard.insertText(ext === 'ans' ? 'Hé ░▒▓' : 'Hé 漢字 👍🏽');
      await page.keyboard.press('Escape');
      await settled(page);
      const { cols, rows, cells, quantize } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2), cells: p.cells, quantize: p.quantize }));

      // The default characters and the typed ones are all CP437: nothing to replace.
      const formatName = ext === 'utf8ans' ? 'UTF-8 ANS' : 'ANS';
      const modal = await openExportModal(page, ext === 'utf8ans' ? 'UTF-8 ANS' : null);
      await expect(modal.getByRole('list', { name: 'Replacements' })).toHaveCount(0);
      const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: new RegExp(`^Export ${formatName}`) }).click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`^gradient-\\d{8}-\\d{6}\\.${ext}$`));
      const bytes = new Uint8Array(await readFile(await download.path()));
      const expected = new Uint8Array(await new AnsiFile(cols, rows, cells).toBlob({ utf8: ext === 'utf8ans', colorMode: quantize }).arrayBuffer());
      expect(Buffer.from(art(bytes)).equals(Buffer.from(art(expected)))).toBe(true);
      const sauce = readSauce(bytes);
      expect([sauce.width, sauce.height]).toEqual([cols, rows]);
      if (ext === 'utf8ans') expect(terminalGrid(bytes, cols)[2].slice(2, 10)).toEqual(['H', 'é', ' ', '漢', '', '字', '', ' ']);
    }
  });

  await test.step('Export .png with Smooth picked: the download is a PNG of the grid', async () => {
    const modal = await openExportModal(page, 'PNG');
    await modal.getByRole('button', { name: /^Smooth/ }).click();
    const [smooth] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export PNG/ }).click()]);
    expect(smooth.suggestedFilename()).toMatch(/^gradient-\d{8}-\d{6}\.png$/);
    const header = pngHeader(await readFile(await smooth.path()));
    expect(header.signature).toEqual(PNG_SIGNATURE);
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    expect(header.width % cols).toBe(0); // a whole number of font pixels a cell
    expect(header.height % rows).toBe(0);
  });

  await test.step('on CGA, a BinaryText download is a .bin with its width in its record', async () => {
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    await settled(page);
    const modal = await openExportModal(page, 'BinaryText');
    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export BinaryText/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/^gradient-\d{8}-\d{6}\.bin$/);
    const bytes = new Uint8Array(await readFile(await download.path()));
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    const sauce = readSauce(bytes), width = cols + (cols % 2);
    expect([sauce.dataType, sauce.fileType, sauce.fileSize]).toEqual([5, width / 2, width * rows * 2]); // a cell is two bytes
  });

  // The dialog's list and the format beside it scroll each on their own, so a window shorter than the list (or a list
  // grown longer) doesn't scroll the dialog: its title, the file's name and its buttons stay where they are.
  await test.step('in a short window the list of formats scrolls by itself; the title, the file name and Export stay put', async () => {
    const window = page.viewportSize();
    await page.setViewportSize({ width: 1200, height: 420 });
    const box = page.locator('dialog.modal-dialog');
    const sizes = () => box.evaluate((d) => {
      const of = (el) => ({ scroll: el.scrollHeight, client: el.clientHeight, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom });
      return { body: of(d.querySelector(':scope > .body')), list: of(d.querySelector('nav.format-list')), foot: of(d.querySelector('form.foot')), title: of(d.querySelector('h2')), height: innerHeight };
    });
    let modal = await openExportModal(page);
    const before = await sizes();
    expect(before.body.scroll).toBe(before.body.client);             // the dialog's own body has nothing to scroll
    expect(before.list.scroll).toBeGreaterThan(before.list.client);  // the list has
    expect(before.foot.bottom).toBeLessThanOrEqual(before.height);
    await modal.getByRole('button', { name: /^Cast/ }).scrollIntoViewIfNeeded(); // the last format, reached in the list alone
    const after = await sizes();
    expect(after.title.top).toBe(before.title.top);
    expect(after.foot.top).toBe(before.foot.top);
    await expect(modal.getByRole('heading', { name: 'Export' })).toBeInViewport();
    await expect(modal.getByRole('button', { name: /^Export ANS$/ })).toBeInViewport();
    await modal.getByRole('button', { name: 'Cancel' }).click();

    // Opened on a format far down the list (the command list's Export .png): it's in view in the list.
    await store(page, 'workspace', (w) => { w.exportModal = 'png'; });
    modal = page.getByRole('dialog');
    await expect(modal.locator('.format-btn.selected')).toContainText('PNG');
    await expect(modal.locator('.format-btn.selected')).toBeInViewport({ ratio: 1 });
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await page.setViewportSize(window);
  });

  await test.step('a Monochrome ASCII drawing\'s Export opens on ASCII, and the .txt download is its characters, a line per row', async () => {
    await page.getByRole('combobox', { name: 'Art style' }).selectOption({ label: 'Monochrome ASCII' });
    await settled(page);
    const modal = await openExportModal(page);
    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export ASCII/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/^gradient-\d{8}-\d{6}\.txt$/);
    const text = (await readFile(await download.path())).toString('utf8');
    // Each row's characters, a cell whose colors match shown as a space; a wide character (the .ans step typed some) is
    // one character over two cells.
    const shown = await store(page, 'project', (p) => Array.from({ length: Math.ceil(p.rows / 2) }, (_, row) => p.cells.slice(row * p.cols, (row + 1) * p.cols)
      .filter((c) => c.wide !== 'trail').map((c) => (c.fg.hex === c.bg.hex ? ' ' : c.char)).join('')));
    const lines = text.split('\n');
    expect(lines.pop()).toBe(''); // it ends with a line break
    expect(lines).toEqual(shown);
    expect(shown.join('').trim().length).toBeGreaterThan(0); // the photo, as characters
    expect(text.includes('\x1b')).toBe(false); // no color codes
  });
});

// An animation of two frames, the second a Wipe: the .ans step's download replays its one clear, and the next step's
// Hold on that second frame times the .cast's last event.
test('the Export dialog downloads an animation as an .ans, a .cast, a .gif and an .mp4', async ({ page }) => {
  await openApp(page);
  await page.getByRole('switch', { name: 'Animate' }).check();
  const bar = page.getByRole('toolbar', { name: 'Animation' });
  await bar.getByRole('button', { name: 'Add frame' }).click();
  await page.getByRole('button', { name: /^Wipe/ }).click();

  await test.step('the animated export warns above 80x25 and downloads an .ans', async () => {
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    const modal = await openExportModal(page, 'Animated ANS');
    await expect(modal.locator('p.note.warn', { hasText: `${cols}×${rows}` })).toBeVisible();

    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export Animated ANS/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.ans$/);
    const bytes = new Uint8Array(await readFile(await download.path()));
    const sauce = readSauce(bytes);
    expect(sauce.fileType).toBe(2);
    expect([sauce.width, sauce.height]).toEqual([cols, rows]);
    expect(replay(bytes, cols, rows, { utf8: false }).clears).toBe(1);
  });

  await test.step('a .cast download holds a frame per event at its time, a .gif download is a GIF and an .mp4 a video', async () => {
    await bar.getByRole('spinbutton', { name: 'Hold' }).fill('2');
    await bar.getByRole('spinbutton', { name: 'Hold' }).blur();

    const modal = await openExportModal(page, 'Cast');
    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export Cast/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.cast$/);
    const lines = (await readFile(await download.path(), 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    expect(lines[0]).toMatchObject({ version: 2, width: cols, height: rows });
    expect(lines.slice(1).map(([t]) => t)).toEqual([0, 0.125, 2.125]);

    const modal2 = await openExportModal(page, 'GIF');
    const [gif] = await Promise.all([page.waitForEvent('download'), modal2.getByRole('button', { name: /^Export GIF/ }).click()]);
    expect(gif.suggestedFilename()).toMatch(/\.gif$/);
    const bytes = await readFile(await gif.path());
    expect(bytes.subarray(0, 6).toString()).toBe('GIF89a');
    expect(bytes.at(-1)).toBe(0x3b);

    const modal3 = await openExportModal(page, 'Video');
    const [video] = await Promise.all([page.waitForEvent('download'), modal3.getByRole('button', { name: /^Export Video/ }).click()]);
    expect(video.suggestedFilename()).toMatch(/\.mp4$/);
    expect((await readFile(await video.path())).subarray(4, 8).toString()).toBe('ftyp');
  });
});

// An animation of two frames, the second Blank with 漢 typed on it. The 80x25 step shrinks the drawing, so it's last;
// its first act shuts the dialog the step before it leaves open.
test('the Export dialog\'s animated ANSI formats: every character kept or listed, and the 80x25 warning only past it', async ({ page }) => {
  await openApp(page);
  await page.getByRole('switch', { name: 'Animate' }).check();
  await page.getByRole('toolbar', { name: 'Animation' }).getByRole('button', { name: 'Add frame' }).click();
  await page.getByRole('button', { name: /^Blank/ }).click();

  await test.step('an animated .utf8ans keeps every character, warns above 80x25, and lists nothing to replace; an animated .ans lists a character on a frame not showing', async () => {
    await editAt(page, 2, 2);
    await page.keyboard.insertText('漢');
    await settled(page);

    const { cols, rows } = await store(page, 'project', (p) => ({ cols: p.cols, rows: Math.ceil(p.rows / 2) }));
    const modal = await openExportModal(page, 'Animated UTF-8 ANS');
    await expect(modal.locator('p.note.warn', { hasText: `${cols}×${rows}` })).toBeVisible();
    await expect(modal.getByRole('list', { name: 'Replacements' })).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /^Export Animated UTF-8 ANS/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.utf8ans$/);
    const bytes = new Uint8Array(await readFile(await download.path()));
    expect(readSauce(bytes).fileType).toBe(2);
    const played = replay(bytes, cols, rows, { utf8: true });
    expect(played.clears).toBe(1);
    expect(played.grid[2 * cols + 2].char).toBe('漢');

    await page.getByRole('slider', { name: 'Frame' }).fill('0');
    const modal2 = await openExportModal(page, 'Animated ANS');
    await expect(modal2.getByRole('list', { name: 'Replacements' })).toContainText('漢');
  });

  await test.step('at 80x25 or smaller the export says nothing about rows past the terminal', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const p = document.querySelector('#phosphor').__vue_app__.config.globalProperties.$pinia._s.get('project');
      p.cols = 80;
      p.rows = 50;
    });
    const modal = await openExportModal(page, 'Animated ANS');
    await expect(modal.locator('p.note.warn')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('the Export dialog stacks its list over the format, so the description, the whole name and Export fit, down to 320 wide', async ({ page }) => {
    await openApp(page);
    await page.getByRole('switch', { name: 'Animate' }).check();
    await page.getByRole('toolbar', { name: 'Animation' }).getByRole('button', { name: 'Add frame' }).click();
    await page.getByRole('button', { name: /^Blank/ }).click();
    await page.getByRole('button', { name: 'Toggle settings' }).click();
    // The Synchronet plugin, from the Marketplace, on CGA, so Synchronet Ctrl-A can be exported: a plugin's row, with
    // its PLUGIN chip, and its extension a menu in the label's place.
    await installSynchronet(page);
    await page.getByRole('combobox', { name: 'Color palette' }).selectOption('cga');
    await settled(page);
    // SAUCE with characters CP437 lacks and comments past 255 lines: the ANSI formats' SAUCE notes and list fit too.
    await store(page, 'project', `(p) => { Object.assign(p, { sauceAuthor: 'Wélt Kowałski €96 re', sauceGroup: 'Ïmpure Łodz Crew €XY', sauceUserComments: ${JSON.stringify('x '.repeat(40))}.repeat(300) }); }`);
    const modal = await openExportModal(page);
    const box = page.locator('dialog.modal-dialog');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 700 });
      for (const format of ['ANS', 'UTF-8 ANS', 'PNG', 'Synchronet Ctrl-A', 'GIF', 'Animated ANS', 'Animated UTF-8 ANS', 'Cast']) {
        await modal.getByRole('button', { name: new RegExp(`^${format} (Plugin )?\\.`) }).click();
        const where = `${format}, ${width} wide`;
        expect(await box.evaluate((d) => d.scrollWidth - d.clientWidth), where).toBeLessThanOrEqual(0); // nothing runs off to the side
        // Stacked, the list and the format's notes scroll in their own room: the dialog's body doesn't, and Export stays in view.
        expect(await box.evaluate((d) => { const body = d.querySelector(':scope > .body'); return body.scrollHeight - body.clientHeight; }), where).toBeLessThanOrEqual(0);
        await expect(modal.getByRole('button', { name: new RegExp(`^Export ${format}$`) }), where).toBeInViewport({ ratio: 1 });
        for (const part of [modal.locator(format === 'Synchronet Ctrl-A' ? '.filename-row .dropdown-trigger' : 'span.filename-ext'), modal.getByRole('button', { name: new RegExp(`^Export ${format}$`) })]) {
          const { x, width: w } = await part.boundingBox();
          expect(x + w, where).toBeLessThanOrEqual(width);
        }
      }
    }
  });
});
