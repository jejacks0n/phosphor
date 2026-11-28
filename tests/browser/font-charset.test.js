// A drawing in a Latin-1 font (#204: the Amiga's Topaz, MicroKnight, P0T-NOoDLE, mOsOul): cells hold bytes, so an Amiga
// file opens, shows and saves byte for byte, and text going in (typed, pasted, a UTF-8 file) and out (UTF-8, plain text,
// a copy) is Latin-1's: é at E9 and ß at DF, where CP437 has Θ and ▀.
import { test, expect, vi, afterEach } from 'vitest';
import { createApp } from 'vue';
import { i18n } from '@/i18n';
import { createTestApp, settle } from '../support/app.js';
import ExportModal from '@/components/ExportModal.vue';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts.js';
import { parseRawFont, slotOf, charsetOf } from '@/lib/BitmapFont.js';
import { typeText } from '@/composables/useTextTool.js';
import { copySelection } from '@/composables/clipboard.js';
import { charRowsOf } from '@/lib/Cells.js';

let app = null;
afterEach(() => { vi.restoreAllMocks(); app?.unmount(); app = null; });

const amiga = async (file, name) => parseRawFont(new Uint8Array(await (await fetch(`/fonts/library/moebius/amiga/${file}`)).arrayBuffer()), name);
const topaz = () => amiga('Topaz_a500.F16', 'Topaz a500');
// "café Größe" in Latin-1's bytes, as an Amiga .ans holds it
const AMIGA = Uint8Array.from([0x63, 0x61, 0x66, 0xE9, 0x20, 0x47, 0x72, 0xF6, 0xDF, 0x65]);

async function drawing(font_ = null) {
  const { project, workspace, pinia } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 10, rows: 2 });
  const font = font_ ?? await topaz();
  await project.setDrawingFont(font);
  await settle(project);
  return { project, workspace, font, pinia };
}
const slots = (project) => project.cells.slice(0, AMIGA.length).map((cell) => slotOf(cell.char, project.drawingFont)); // the first row's
async function exported(project, ext) {
  let blob = null;
  await project.exportFile(ext, { deliver: (b) => { blob = b; }, sauce: false });
  return new Uint8Array(await blob.arrayBuffer());
}
const text = async (project, ext) => new TextDecoder('utf-8', { fatal: true }).decode(await exported(project, ext));
const first = (s) => s.split('\n')[0];

test('an Amiga font is Latin-1, and typed or pasted text goes in at Latin-1\'s bytes', async () => {
  const { project, workspace, font } = await drawing();
  expect(charsetOf(project.drawingFont)).toBe('latin1');
  workspace.textCursor = { col: 0, row: 0 };
  typeText(project, workspace, 'café Größe');
  await settle(project);
  expect(slots(project)).toEqual([...AMIGA]);
  expect(font.name).toBe('Topaz a500');
});

test('the text exports and a copy say é and ß; .ans and .bin hold the bytes', async () => {
  const { project, workspace } = await drawing();
  workspace.textCursor = { col: 0, row: 0 };
  typeText(project, workspace, 'café Größe');
  await settle(project);
  expect(first(await text(project, 'txt'))).toBe('café Größe');
  expect((await text(project, 'utf8ans')).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '')).toContain('café Größe'); // eslint-disable-line no-control-regex -- its colors' codes taken out
  const ans = await exported(project, 'ans');
  expect([...AMIGA].every((byte) => ans.includes(byte))).toBe(true);
  expect(ans.includes(0x82)).toBe(false); // CP437's é is no byte of it
  project.quantize = 'cga';
  const bin = await exported(project, 'bin');
  expect([...bin.slice(0, 2 * AMIGA.length)].filter((_, i) => i % 2 === 0)).toEqual([...AMIGA]); // .bin: character, color, character...

  const written = [];
  vi.spyOn(document, 'execCommand').mockImplementation(() => {
    const clipboardData = new DataTransfer();
    document.dispatchEvent(new ClipboardEvent('copy', { clipboardData, cancelable: true }));
    written.push(clipboardData.getData('text/plain'));
    return true;
  });
  copySelection(project, workspace, { c0: 0, r0: 0, c1: 9, r1: 0 }, ['base', 'edit']);
  await vi.waitFor(() => expect(written).toEqual(['café Größe']));
});

test('an Amiga .ans opens as its bytes and a .utf8ans as its text, the same cells either way', async () => {
  const { project } = await drawing();
  await project.openArtFile(new File([AMIGA], 'amiga.ans'), { layer: 'edit' });
  await settle(project);
  expect(project.drawingFont?.name).toBe('Topaz a500'); // the font in use stays
  expect(slots(project)).toEqual([...AMIGA]); // ß, which CP437 reads as ▀, still at DF
  expect(first(await text(project, 'txt')).trimEnd()).toBe('café Größe'); // 80 wide, as an .ans opens

  await project.openArtFile(new File(['café Größe'], 'amiga.utf8ans'), { layer: 'edit' });
  await settle(project);
  expect(slots(project)).toEqual([...AMIGA]);
});

test('switching the character set is one undo step that changes no cell, only what its text says', async () => {
  const { project, workspace } = await drawing();
  workspace.textCursor = { col: 0, row: 0 };
  typeText(project, workspace, 'café');
  await settle(project);
  const before = project.cells.map((cell) => cell.char).join('');
  project.setDrawingFontCharset('cp437');
  await settle(project);
  expect(project.fontCharset).toBe('cp437');
  expect(project.cells.map((cell) => cell.char).join('')).toBe(before); // the bytes stay
  expect(first(await text(project, 'txt')).slice(0, 4)).toBe('cafΘ'); // E9 read as CP437
  const version = project.history.version;
  project.setDrawingFontCharset('cp437'); // the set it's in: no step
  expect(project.history.version).toBe(version);
  project.undo();
  await settle(project);
  expect(charsetOf(project.drawingFont)).toBe('latin1');
  expect(first(await text(project, 'txt')).slice(0, 4)).toBe('café');
  expect(charRowsOf(project.rows)).toBe(1);
});

// Topaz a1200 draws a solid at A0 (its non-breaking space looks it), so █ paints from there; a file's A0 and DB (Û) are
// still each their own byte.
const OWN = Uint8Array.from([0xA0, 0xDB, 0xDC, 0xB0, 0xB1, 0xB2, 0xDF, 0x41, 0x42, 0x43]);
test('a file in a Latin-1 font that draws a block elsewhere opens and saves byte for byte', async () => {
  const { project } = await drawing(await amiga('Topaz_a1200.F16', 'Topaz a1200'));
  await project.openArtFile(new File([OWN], 'own.ans'), { layer: 'edit' });
  await settle(project);
  expect(slots(project)).toEqual([...OWN]);
  const ans = await exported(project, 'ans');
  const at = ans.indexOf(0x41);
  expect([...ans.slice(0, at + 3)].filter((b) => OWN.includes(b))).toEqual([...OWN]); // its bytes, in order, between the color codes
});

test('a Moebius block pastes its bytes into a Latin-1 font as they are', async () => {
  const { project, workspace } = await drawing(await amiga('Topaz_a1200.F16', 'Topaz a1200'));
  app = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  app.mount(document.createElement('div'));
  workspace.selection = { c0: 0, r0: 0, c1: 0, r1: 0 };
  const data = [...OWN].map((code) => ({ code, fg: 7, bg: 0 }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, cancelable: true }));
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', 'x');
  clipboardData.setData('text/html', `<meta charset='utf-8'>${JSON.stringify({ columns: OWN.length, rows: 1, data })}`);
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true }));
  await settle(project);
  expect(slots(project)).toEqual([...OWN]);
});

test('the Export dialog lists no stand-ins for a Latin-1 font\'s letters, which an .ans holds as they are', async () => {
  const { project, workspace, pinia } = await drawing();
  workspace.textCursor = { col: 0, row: 0 };
  typeText(project, workspace, 'Größe Ü');
  await settle(project);
  app = createApp(ExportModal, { onClose: () => {} }).use(i18n).use(pinia);
  app.mount(document.createElement('div'));
  await settle(project);
  const modal = document.querySelector('.modal-dialog');
  expect(modal.querySelector('.format-btn.selected').textContent).toContain('ANS');
  expect(modal.querySelector('ul[aria-label="Replacements"]')).toBeNull();
});

