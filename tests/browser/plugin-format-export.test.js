// Exporting through a plugin's format (plugins/formats.js): its row in the Export dialog after Phosphor's own still
// formats, with the PLUGIN chip, its extensions, SAUCE, replacements, palette refusal, notes and options; exportFile
// writing through its hooks under the hang mark, a failure said in the dialog and kept on its plugin's row; and its row
// in the command list. A format that writes the whole file (write.file, level 6) is handed the drawing's cells and its
// plugin's records, and one with no extensions is exportFile's alone (the render service's). Real IndexedDB, a database of this file's own; the registry outlives a Pinia, so each test drops
// what it registered.
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { i18n, locale, t } from '@/i18n';
import ExportModal from '@/components/ExportModal.vue';
import { createTestApp, settle } from '../support/app.js';
import { onPlugin } from '../support/pluginSolvers.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { HANG_KEY } from '@/plugins/hangMark';
import { readScript } from '@/plugins/script';
import { usePluginStore } from '@/store/PluginStore';
import { commandContext, listedCommands, runCommand } from '@/lib/commands';
import { closeToast } from '@/composables/useToast';
import cellMarks from '../fixtures/plugins/cell-marks/cell-marks.js';
import cellMarksManifest from '../fixtures/plugins/cell-marks/phosphor-plugin.json';

const ID = 'jane.pipes', REF = `plugin:${ID}/pipe`;
const marked = () => JSON.parse(localStorage.getItem(HANG_KEY))?.pluginId ?? null;
// A pipe-code format that writes: [ first, | and the codes between colors, CR LF between rows and ] last.
const pipe = ({ write = {}, ...over } = {}) => ({
  id: 'pipe', name: 'Pipes', extensions: ['pip'],
  write: {
    colors: 'cga', text: 'cp437',
    start: (out) => out.text('['),
    color: (out, codes) => out.text(`|${codes.join(';')}`),
    lineEnd: (out) => out.bytes(13, 10),
    end: (out) => out.text(']'),
    ...write,
  },
  ...over,
});

// A format that writes the whole file: file answers its bytes.
const whole = (file, { colors = 'any', ...over } = {}) => ({ id: 'page', name: 'Pages', extensions: ['pag'], write: { colors, file }, ...over });
const PAGE = `plugin:${ID}/page`;
const MARKS = cellMarksManifest.id, JSON_REF = `plugin:${MARKS}/json`;

let pinia = null, app = null;
// A CGA drawing of one character row, A and B in red on black, with the format on (manifest: fields over the plugin's).
async function drawing(over, manifest) {
  const made = await createTestApp();
  ({ pinia } = made);
  await onPlugin(readScript({ default: { formats: [pipe(over)] } }, 3), { pluginId: ID, pinia, manifest });
  await made.project.setBlankCanvas({ withLayer: true, cols: 2, rows: 2 });
  made.project.quantize = 'cga';
  made.project.typeAt(0, 0, 'A', { fg: '#aa0000', bg: '#000000' });
  made.project.typeAt(1, 0, 'B', { fg: '#aa0000', bg: '#000000' });
  made.project.commitEdit();
  await settle(made.project);
  return made;
}
const mountModal = () => {
  app = createApp(ExportModal, { onClose: () => {} }).use(i18n).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
  return document.querySelector('.modal-dialog');
};
const rowOf = (modal, name) => [...modal.querySelectorAll('.format-btn')].find((b) => b.querySelector('.format-name').textContent.trim() === name);
const pick = async (modal, name) => {
  rowOf(modal, name).click();
  await nextTick();
};
// exportFile as the dialog calls it, with what it delivers kept in place of a download.
const delivering = (project) => {
  const sent = [], real = project.exportFile;
  vi.spyOn(project, 'exportFile').mockImplementation((id, opts) => real(id, { ...opts, deliver: (blob, name) => sent.push([blob, name]) }));
  return sent;
};
const text = async (blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());
// Export clicked, and its exportFile (delivering's spy) done.
const submit = async (modal, project) => {
  const { calls, results } = project.exportFile.mock, before = calls.length;
  modal.querySelector('button[type=submit]').click();
  await vi.waitFor(() => expect(calls.length).toBe(before + 1));
  await results.at(-1).value.catch(() => {});
  await nextTick();
};

beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'plugin-format-export')();
  ownHangMark('plugin-format-export');
});
afterEach(() => {
  app?.unmount();
  app = null;
  document.body.replaceChildren();
  if (pinia) [ID, MARKS].forEach((id) => usePluginStore(pinia).dropScript(id));
  closeToast();
  localStorage.removeItem(HANG_KEY);
  vi.restoreAllMocks();
});

test("the dialog lists the format after Phosphor's own still formats, with the PLUGIN chip and the plugin's name", async () => {
  await drawing();
  const modal = mountModal();
  const still = [...modal.querySelectorAll('.format-btn')].slice(0, 7);
  expect(still.map((b) => b.querySelector('.format-name').textContent.trim())).toEqual(['ANS', 'UTF-8 ANS', 'ASCII', 'XBin', 'BinaryText', 'PNG', 'Pipes']);
  expect(still.map((b) => !!b.querySelector('.chip'))).toEqual([false, false, false, false, false, false, true]);
  expect(still[6].querySelector('.chip').textContent).toBe(t('panel.pluginChip'));
  expect(still[6].querySelector('.format-ext').textContent).toBe('.pip');
  await pick(modal, 'Pipes');
  expect(modal.querySelector('.detail-desc').textContent).toBe(t('export.modal.pluginFormat', { plugin: 'Midnight' }));
  expect(modal.querySelector('.filename-row .dropdown-trigger')).toBeNull(); // one extension: a plain label
  expect(modal.querySelector('.filename-ext').textContent).toBe('.pip');
  expect(modal.querySelector('button[type=submit]').textContent.trim()).toBe(t('export.modal.exportBtn', { name: 'Pipes' }));
});

test('a format with two extensions shows the select, and exports with the one picked', async () => {
  const { project } = await drawing({ extensions: ['pip', 'pipe'] });
  const sent = delivering(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  modal.querySelector('.filename-row .dropdown-trigger').click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  [...modal.querySelectorAll('.filename-row .dropdown-content button')].find((b) => b.textContent.trim() === '.pipe').click();
  await nextTick();
  modal.querySelector('.filename-input').value = 'boat';
  modal.querySelector('.filename-input').dispatchEvent(new Event('input'));
  await submit(modal, project);
  expect(sent.map(([, name]) => name)).toEqual(['boat.pipe']);
});

test("sauce: 'ascii' offers Include SAUCE; unchecked, the file has no record", async () => {
  const { project } = await drawing({ write: { sauce: 'ascii' } });
  const sent = delivering(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const box = modal.querySelector('label.sauce-choice input');
  expect([box.checked, box.disabled]).toEqual([true, false]);
  await submit(modal, project);
  box.click();
  await nextTick();
  await submit(modal, project);
  const [withRecord, without] = await Promise.all(sent.map(([blob]) => text(blob)));
  expect(withRecord).toContain('SAUCE00');
  expect(without).toBe('[|31;40AB]');
});

test('a format without sauce has no Include SAUCE, and writes no record', async () => {
  const { project } = await drawing();
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(modal.querySelector('label.sauce-choice')).toBeNull();
  const sent = [];
  await project.exportFile(REF, { filename: 'boat', deliver: (blob, name) => sent.push([blob, name]) });
  expect(await text(sent[0][0])).toBe('[|31;40AB]');
});

test("the replacement list honors the format's cannot", async () => {
  const { project } = await drawing({ write: { cannot: '½' } });
  project.typeAt(0, 0, '½', { fg: '#aa0000', bg: '#000000' });
  project.commitEdit();
  await settle(project);
  const modal = mountModal();
  expect(modal.querySelector('ul.replacements')).toBeNull(); // .ans keeps ½
  await pick(modal, 'Pipes');
  expect([...modal.querySelectorAll('ul.replacements li .char')].map((c) => c.textContent)[0]).toBe('½');
});

test.each([
  ['cga', 'vga', 'formatPalette'],
  ['vga', 'none', 'formatPaletteVga'],
])("colors: '%s' refuses a drawing on %s, in the dialog and in exportFile", async (colors, quantize, key) => {
  const { project } = await drawing({ write: { colors } });
  project.quantize = quantize;
  await settle(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const words = t(`export.errors.${key}`, { name: 'Pipes' });
  expect(modal.querySelector('.note.warn').textContent).toBe(words);
  expect(modal.querySelector('button[type=submit]').disabled).toBe(true);
  await expect(project.exportFile(REF, { filename: 'boat', deliver: () => {} })).rejects.toMatchObject({ userMessage: words });
});

test("'vga' takes a CGA drawing, and 'any' takes any palette", async () => {
  const { project } = await drawing({ write: { colors: 'vga' } });
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(modal.querySelector('.note.warn')).toBeNull();
  usePluginStore(pinia).dropScript(ID);
  await onPlugin(readScript({ default: { formats: [pipe({ write: { colors: 'any' } })] } }, 3), { pluginId: ID, pinia });
  project.quantize = 'none';
  await settle(project);
  const sent = [];
  await project.exportFile(REF, { filename: 'boat', deliver: (blob, name) => sent.push([blob, name]) });
  expect(await text(sent[0][0])).toBe('[|38;2;170;0;0|48;2;0;0;0AB]');
});

test.each([
  [false, true],
  [true, false],
])('with iCE colors off, blink: %s says blinking cells come out steady: %s', async (blink, steady) => {
  const { project } = await drawing({ write: { blink } });
  project.typeAt(0, 0, 'A', { fg: '#aa0000', bg: '#ff5555' }); // a bright background
  project.commitEdit();
  project.sauceIceColors = false;
  await settle(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(!!modal.querySelector('.note.steady')).toBe(steady);
});

test('a Monochrome ASCII drawing says plain text holds all of it, as under an ANSI format', async () => {
  const { project } = await drawing();
  project.renderStyle = 'ascii';
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(modal.querySelector('.note.style-fit').textContent).toBe(t('export.modal.textHoldsAll'));
});

test("its plugin's script dropped while it's picked leaves ANS picked", async () => {
  await drawing();
  const modal = mountModal();
  await pick(modal, 'Pipes');
  usePluginStore(pinia).dropScript(ID);
  await nextTick();
  expect(modal.querySelector('.format-btn.selected .format-name').textContent.trim()).toBe('ANS');
  expect(rowOf(modal, 'Pipes')).toBeUndefined();
});

test('notes get the drawing, under the hang mark, and their words show', async () => {
  const seen = [];
  await drawing({ write: { notes: (drawing) => {
    seen.push([marked(), Object.isFrozen(drawing), drawing]);
    return [`${drawing.cols} by ${drawing.rows}`, 'Second note.'];
  } } });
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect([...modal.querySelectorAll('.note.format-note')].map((n) => n.textContent)).toEqual(['2 by 1', 'Second note.']);
  const [[mark, frozen, { cells, iceColors, language }]] = seen;
  expect([mark, frozen, iceColors, language]).toEqual([ID, true, true, 'en']);
  expect(cells).toEqual([[{ char: 'A', fg: 1, bg: 0 }, { char: 'B', fg: 1, bg: 0 }]]);
  expect(localStorage.getItem(HANG_KEY)).toBe(null);
});

test("a change of language with the format picked shows its name, its plugin's and its notes in the new one", async () => {
  onTestFinished(() => { locale.value = 'en'; });
  await drawing(
    { name: { en: 'Pipes', fr: 'Tuyaux' }, write: { notes: ({ language }) => [language === 'fr' ? 'Une note.' : 'A note.'] } },
    { phosphor: 3, name: { en: 'Pipe Works', fr: 'Tuyauterie' } },
  );
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const shown = () => [
    modal.querySelector('.format-btn.selected .format-name').textContent.trim(), modal.querySelector('.detail-desc').textContent,
    [...modal.querySelectorAll('.note.format-note')].map((n) => n.textContent),
  ];
  expect(shown()).toEqual(['Pipes', t('export.modal.pluginFormat', { plugin: 'Pipe Works' }), ['A note.']]);
  locale.value = 'fr';
  await nextTick();
  expect(shown()).toEqual(['Tuyaux', t('export.modal.pluginFormat', { plugin: 'Tuyauterie' }), ['Une note.']]);
});

test('notes are asked again when iCE colors or the palette change with the dialog open, and come back once it takes the palette', async () => {
  const { project } = await drawing({ write: { notes: ({ iceColors }) => [`iCE colors ${iceColors ? 'on' : 'off'}.`] } });
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const notes = () => [...modal.querySelectorAll('.note.format-note')].map((n) => n.textContent);
  expect(notes()).toEqual(['iCE colors on.']);
  project.sauceIceColors = false;
  await nextTick();
  expect(notes()).toEqual(['iCE colors off.']);
  project.quantize = 'vga';
  await nextTick();
  expect(notes()).toEqual([]); // the palette refused: no notes
  project.quantize = 'cga';
  await nextTick();
  expect(notes()).toEqual(['iCE colors off.']);
  await settle(project);
});

test('notes asked again as a refused palette lifts get the cells in the palette taken, not the one before', async () => {
  const { project } = await drawing({ write: { notes: ({ cells }) => [`Highest ${Math.max(...cells.flat().flatMap(({ fg, bg }) => [fg, bg]))}.`] } });
  project.quantize = 'vga';
  project.typeAt(0, 0, 'A', { fg: '#ff8700', bg: '#000000' }); // VGA's 208
  project.commitEdit();
  await settle(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const notes = () => [...modal.querySelectorAll('.note.format-note')].map((n) => n.textContent);
  expect(notes()).toEqual([]);
  project.quantize = 'cga';
  await settle(project);
  await nextTick();
  expect(notes()).toHaveLength(1);
  expect(Number(/\d+/.exec(notes()[0])[0])).toBeLessThanOrEqual(15);
});

test("'any' notes get colors as r, g and b", async () => {
  let cells = null;
  await drawing({ write: { colors: 'any', notes: (drawing) => { ({ cells } = drawing); return []; } } });
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(cells[0][0]).toEqual({ char: 'A', fg: { r: 170, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } });
});

test.each([
  ['answers words, not a list', () => 'A note.', t('plugins.errors.scriptShape', { field: 'notes' })],
  ['answers five notes', () => ['a', 'b', 'c', 'd', 'e'], t('plugins.errors.scriptShape', { field: 'notes' })],
  ['answers a note too long', () => ['x'.repeat(301)], t('plugins.errors.scriptShape', { field: 'notes' })],
  ['throws', () => { throw new Error('no ink'); }, 'no ink'],
])("notes that %s show no note and are kept on the plugin's row", async (_, notes, message) => {
  await drawing({ write: { notes } });
  const modal = mountModal();
  await pick(modal, 'Pipes');
  expect(modal.querySelector('.note.format-note')).toBeNull();
  expect(usePluginStore(pinia).problems[ID]).toBe(t('plugins.errors.formatNotes', { name: 'Pipes', message }));
});

test("its options show under its notes, start at their defaults each time it's picked, and reach info.options", async () => {
  const seen = [];
  const { project } = await drawing({ write: {
    notes: () => ['A note.'],
    options: [
      { id: 'tight', kind: 'checkbox', name: 'Tight', default: false },
      { id: 'mode', kind: 'choice', name: 'Mode', choices: ['One', 'Two'], default: 0 },
    ],
    start: (out, info) => { seen.push(info.options); out.text('['); },
  } });
  delivering(project);
  const modal = mountModal();
  await pick(modal, 'Pipes');
  const box = () => modal.querySelector('.format-options input[type=checkbox]'), modes = () => [...modal.querySelectorAll('.format-options [aria-label=Mode] button')];
  expect(modal.querySelector('.note.format-note').compareDocumentPosition(box()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  box().click();
  await nextTick();
  modes()[1].click();
  await nextTick();
  await submit(modal, project);
  expect(seen).toEqual([{ tight: true, mode: 1 }]);
  await pick(modal, 'ANS');
  await pick(modal, 'Pipes');
  expect([box().checked, modes().map((b) => b.getAttribute('aria-pressed'))]).toEqual([false, ['true', 'false']]);
});

test('exportFile(ref) delivers name.pip with the bytes the hooks wrote, under the hang mark', async () => {
  const marks = [];
  const { project } = await drawing({ write: { start: (out) => { marks.push(marked()); out.text('['); } } });
  const sent = [];
  await project.exportFile(REF, { filename: 'boat', deliver: (blob, name) => sent.push([blob, name]) });
  expect(sent[0][1]).toBe('boat.pip');
  expect(await text(sent[0][0])).toBe('[|31;40AB]');
  expect(marks).toEqual([ID]);
  expect(localStorage.getItem(HANG_KEY)).toBe(null);
});

test("a writer that writes 300 as a byte fails: said in the dialog, nothing delivered, and kept on its plugin's row", async () => {
  const { project } = await drawing({ write: { start: (out) => out.bytes(300) } });
  const sent = delivering(project);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const modal = mountModal();
  await pick(modal, 'Pipes');
  await submit(modal, project);
  const words = t('plugins.errors.formatWrite', { name: 'Pipes', message: t('plugins.errors.scriptShape', { field: 'out' }) });
  expect(warn).toHaveBeenCalledWith('Could not export', expect.objectContaining({ userMessage: words }));
  expect(modal.querySelector('.note.problem').textContent).toBe(words);
  expect(sent).toEqual([]);
  expect(usePluginStore(pinia).problems[ID]).toBe(words);
  expect(localStorage.getItem(HANG_KEY)).toBe(null);
});

test('the command list has a row that opens the dialog on the format; a format without a write has none', async () => {
  const { project, workspace } = await drawing();
  const ctx = commandContext(project, workspace, usePluginStore(pinia));
  const row = listedCommands(ctx).find((c) => c.id === `file.export.${REF}`);
  expect(row.label()).toBe(t('export.commandPlugin', { name: 'Pipes' }));
  runCommand(row.id, ctx);
  expect(workspace.exportModal).toBe(REF);
  const modal = mountModal();
  expect(modal.querySelector('.format-btn.selected .format-name').textContent.trim()).toBe('Pipes');

  usePluginStore(pinia).dropScript(ID);
  await onPlugin(readScript({ default: { formats: [{ id: 'pipe', name: 'Pipes', extensions: ['pip'], read: { text: 'cp437', width: 0, starts: [0x7c], code: (file, at) => at + 1 } }] } }, 3), { pluginId: ID, pinia });
  expect(listedCommands(ctx).some((c) => c.id === `file.export.${REF}`)).toBe(false);
});

// A drawing of 4 columns and 2 lines, an A in red on black at its first cell, with the formats on at level 6 (7 for a layout): the
// cell-marks plugin as its folder has it (a mark at 1,0, and its json format), and those given as jane.pipes'.
async function filing(...formats) {
  const made = await createTestApp();
  ({ pinia } = made);
  await onPlugin(readScript({ default: cellMarks }, cellMarksManifest.phosphor), { pluginId: MARKS, pinia, manifest: { phosphor: cellMarksManifest.phosphor } });
  const level = formats.some(({ write }) => write?.layout) ? 7 : 6;
  if (formats.length) await onPlugin(readScript({ default: { formats } }, level), { pluginId: ID, pinia, manifest: { phosphor: level } });
  await made.project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  made.project.typeAt(0, 0, 'A', { fg: '#aa0000', bg: '#000000' });
  made.project.commitEdit();
  made.project.putCellData(`plugin:${MARKS}/mark`, 'edit', { '1,0': { weight: 3, note: 'hi' } });
  await settle(made.project);
  return made;
}
const exporting = async (project, ref, opts = {}) => {
  const sent = [];
  await project.exportFile(ref, { filename: 'boat', ...opts, deliver: (blob, name) => sent.push([blob, name]) });
  return sent;
};
const json = async (blob) => JSON.parse(await blob.text());

test('a whole-file format writes what file answers', async () => {
  const { project } = await filing();
  project.putLayerSetting(`plugin:${MARKS}/side`, 'base', { side: 1 }); // each layer's settings as accepts has them: the edit layer's its defaults
  const [[blob, name]] = await exporting(project, JSON_REF, { size: { cols: 10, rows: 5 } });
  expect(name).toBe('boat.json');
  expect(await json(blob)).toEqual({
    size: { cols: 10, rows: 5 }, cols: 4, rows: 2,
    data: { mark: { '1,0': { weight: 3, note: 'hi' } } },
    layers: [
      { id: 'base', kind: 'base', name: t('layers.base'), settings: { side: { side: 1 }, scale: { scale: 0, gap: 0, spot: '50% 50%' } }, area: { col: 0, row: 0, cols: 4, rows: 2 }, box: { col: 0, row: 0, cols: 4, rows: 2 }, data: {} },
      { id: 'edit', kind: 'cells', name: t('layers.editDefault', { n: 1 }), settings: { side: { side: 0 }, scale: { scale: 0, gap: 0, spot: '50% 50%' } }, area: { col: 0, row: 0, cols: 1, rows: 1 }, box: null, data: { mark: { '1,0': { weight: 3, note: 'hi' } } } },
    ],
    first: { char: 'A', fg: { r: 170, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } },
    text: expect.any(Array), // each line's characters: the blank base's are whatever its black cells convert to
  });
});

test("without a size, file gets the drawing's own", async () => {
  const { project } = await filing();
  const [[blob]] = await exporting(project, JSON_REF);
  expect((await json(blob)).size).toEqual({ cols: 4, rows: 2 });
});

test("file is handed frozen parts under the hang mark, and a wide character's second column has '' for its character", async () => {
  const seen = [];
  const { project } = await filing(whole((drawing, info) => {
    seen.push([marked(), Object.isFrozen(drawing), Object.isFrozen(drawing.cells[0][1]), Object.isFrozen(info.size), drawing, info]);
    return new ArrayBuffer(2);
  }, { colors: 'cga' }));
  project.quantize = 'cga';
  project.typeAt(1, 0, '中', { fg: '#aa0000', bg: '#000000' });
  project.commitEdit();
  await settle(project);
  const [[, name]] = await exporting(project, PAGE);
  expect(name).toBe('boat.pag');
  const [[mark, frozen, cellFrozen, sizeFrozen, drawing, info]] = seen;
  expect([mark, frozen, cellFrozen, sizeFrozen]).toEqual([ID, true, true, true]);
  expect(drawing.cells[0].slice(0, 3).map(({ char }) => char)).toEqual(['A', '中', '']);
  expect(drawing.cells[0][0]).toEqual({ char: 'A', fg: 1, bg: 0 }); // 'cga': palette indexes, as notes get them
  expect([drawing.data, drawing.iceColors, drawing.language, info.options, info.language]).toEqual([{}, true, 'en', {}, 'en']);
  expect(drawing.layers.map(({ id, data }) => [id, data])).toEqual([['base', {}], ['edit', {}]]); // jane.pipes keeps no records
  expect(localStorage.getItem(HANG_KEY)).toBe(null);
});

test.each([
  ['is a promise', async () => new Uint8Array(1)],
  ['is text', () => 'text'],
  ['is over 16 MB', () => new Uint8Array(16 * 2 ** 20 + 1)],
])("a file answer that %s fails at file: nothing is delivered, and it's kept on its plugin's row", async (_, file) => {
  const { project } = await filing(whole(file));
  const words = t('plugins.errors.formatWrite', { name: 'Pages', message: t('plugins.errors.scriptShape', { field: 'file' }) });
  const sent = [];
  await expect(project.exportFile(PAGE, { filename: 'boat', deliver: (blob) => sent.push(blob) })).rejects.toMatchObject({ userMessage: words });
  expect(sent).toEqual([]);
  expect(usePluginStore(pinia).problems[ID]).toBe(words);
});

// A whole-file format with a layout, counting its calls: what it answers (the edit layer laid out on 6 x 3, each cell
// copying the drawn first cell, the A) or does, and what it's handed.
const laying = (answer = () => ({ cols: 6, rows: 3, layers: { edit: new Array(18).fill(0) } })) => {
  const asked = [], filed = [];
  const format = whole((drawing, info) => { filed.push(info); return new Uint8Array(1); });
  format.write.layout = (...given) => { asked.push(given); return answer(); };
  return { format, asked, filed };
};

test("the app's Export never asks layout, with a size or without, and file gets no info.layout", async () => {
  const { format, asked, filed } = laying();
  const { project } = await filing(format);
  await exporting(project, PAGE);
  await exporting(project, PAGE, { size: { cols: 10, rows: 5 } });
  expect(asked).toEqual([]);
  expect(filed.map(Object.keys)).toEqual([['size', 'options', 'language'], ['size', 'options', 'language']]);
  expect([project.cols, project.rows]).toEqual([4, 4]);
});

test('layOut hands layout what file would get, moves the layers it maps, and answers the drawn size with the maps', async () => {
  const { format, asked } = laying();
  const { project } = await filing(format);
  const laid = project.layOut(PAGE, { cols: 6, rows: 3 });
  const [[drawing, info]] = asked;
  expect([drawing.cols, drawing.rows, drawing.cells[0][0].char, drawing.layers.map(({ id }) => id)]).toEqual([4, 2, 'A', ['base', 'edit']]);
  expect(info).toEqual({ size: { cols: 6, rows: 3 }, options: {}, language: 'en' });
  expect(laid).toEqual({ cols: 4, rows: 2, layers: { edit: new Int32Array(18) } });
  expect([project.cols, project.rows, project.cellsOf('edit').size, project.cellsOf('edit').get('5,2')?.char]).toEqual([6, 6, 18, 'A']);
});

test('layOut asks nothing of a format that refuses the palette, as exportFile refuses it', async () => {
  const { format, asked } = laying();
  format.write.colors = 'cga';
  const { project } = await filing(format);
  expect(project.layOut(PAGE, { cols: 6, rows: 3 })).toBe(null);
  expect(asked).toEqual([]);
  expect([project.cols, project.rows]).toEqual([4, 4]);
});

test('layOut answers null, moving nothing, for a format without layout, a null answer and a drawing with frames (layout not asked)', async () => {
  const nothing = laying(() => null);
  const { project } = await filing(nothing.format);
  expect(project.layOut(PAGE, { cols: 6, rows: 3 })).toBe(null);
  expect(project.layOut(JSON_REF, { cols: 6, rows: 3 })).toBe(null); // cell-marks' layout, with no mark noted grow
  expect(nothing.asked).toHaveLength(1);
  project.addFrame('duplicate');
  expect(project.layOut(PAGE, { cols: 6, rows: 3 })).toBe(null);
  expect(nothing.asked).toHaveLength(1);
  usePluginStore(pinia).useScript(ID, 'h2', readScript({ default: { formats: [whole(() => new Uint8Array(1))] } }, 7)); // no layout
  expect(project.layOut(PAGE, { cols: 6, rows: 3 })).toBe(null);
  expect([project.cols, project.rows]).toEqual([4, 4]);
});

test.each([
  ['answers badly', () => 'x', t('plugins.errors.formatWrite', { name: 'Pages', message: t('plugins.errors.scriptShape', { field: 'layout' }) })],
  ['throws', () => { throw new Error('no ink'); }, t('plugins.errors.formatWrite', { name: 'Pages', message: 'no ink' })],
])("a layout that %s fails with the plugin's words, kept on its row, and nothing moves", async (_, answer, words) => {
  const { project } = await filing(laying(answer).format);
  expect(() => project.layOut(PAGE, { cols: 6, rows: 3 })).toThrow(expect.objectContaining({ userMessage: words }));
  expect(usePluginStore(pinia).problems[ID]).toBe(words);
  expect([project.cols, project.rows]).toEqual([4, 4]);
});

test('a file answer of 16 MB is written', async () => {
  const { project } = await filing(whole(() => new Uint8Array(16 * 2 ** 20)));
  const [[blob]] = await exporting(project, PAGE);
  expect(blob.size).toBe(16 * 2 ** 20);
});

test('a whole-file format in the dialog says nothing of steady cells, and has no Include SAUCE', async () => {
  const { project } = await filing(pipe());
  project.quantize = 'cga';
  project.typeAt(0, 0, 'A', { fg: '#aa0000', bg: '#ff5555' }); // a bright background
  project.commitEdit();
  project.sauceIceColors = false;
  await settle(project);
  const modal = mountModal();
  await pick(modal, 'Pipes'); // a cell format with no blink: the same drawing's note
  expect(modal.querySelector('.note.steady')).not.toBeNull();
  await pick(modal, 'JSON');
  expect(modal.querySelector('.note.steady')).toBeNull();
  expect(modal.querySelector('label.sauce-choice')).toBeNull();
});

test("a format with no extensions isn't in the Export dialog or the command list, and exportFile writes through it by ref", async () => {
  const { project, workspace } = await filing(whole(() => new Uint8Array([104, 105]), { extensions: undefined }));
  const modal = mountModal();
  expect(rowOf(modal, 'Pages')).toBeUndefined();
  expect(rowOf(modal, 'JSON')).toBeDefined();
  expect(listedCommands(commandContext(project, workspace, usePluginStore(pinia))).some((c) => c.id === `file.export.${PAGE}`)).toBe(false);
  const [[blob, name]] = await exporting(project, PAGE);
  expect(name).toBe('boat'); // no extension to name
  expect(await blob.text()).toBe('hi');
});
