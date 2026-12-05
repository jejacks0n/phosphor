// The drawing's codes as state (store/project/codes.js): which kinds are on, its kept records as undo steps, the typed
// ones counted, and the kinds, the kept list and the color list in a project file. A code typed is asked of the official
// Synchronet plugin's format.
import { test, expect, afterEach, vi } from 'vitest';
import { createApp, h } from 'vue';
import AnsiEditor from '@/components/AnsiEditor.vue';
import { PATIENT, createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { MOST_CODES_JSON, hiddenCells } from '@/lib/codes.js';
import { caughtUp } from '@/lib/colorCodes.js';
import { commandById, commandContext, runCommand } from '@/lib/commands';
import { readProject, writeProject } from '@/document/projectIO.js';
import { findCodeOffer } from '@/plugins/offer';
import { serveMarket } from '../support/servedMarket.js';
import { SKIPPED } from '@/dev/skipped.js';
import { closeToast, toastMessage } from '@/composables/useToast';
import { i18n, t } from '@/i18n';

let pinia = null; // the test's, with Synchronet on: dropped after it, as the registry outlives a Pinia
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  pinia = null;
  vi.restoreAllMocks();
});

async function drawing({ synchronet = true, cols = 12, rows = 6 } = {}) {
  await ownDatabase('phosphor-plugins', 'codes')(); // before any store is made
  ownHangMark('codes');
  const made = await createTestApp();
  if (synchronet) {
    ({ pinia } = made);
    await onSynchronet({ pinia });
  }
  const { project, workspace } = made;
  await project.setBlankCanvas({ withLayer: true, cols, rows }); // 6 grid rows are 3 lines
  return { project, workspace };
}
const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

test('a kind on is one undo step, cleaned, and the next drawing has none', async () => {
  const { project } = await drawing();
  expect([project.codeKinds, project.colorCodes, project.codes, project.kinds, project.hasCodes]).toEqual(['', '', {}, [], false]);
  project.setCodeKinds('at bogus ctrlA');
  expect([project.codeKinds, project.kinds, project.textKinds, project.hasCodes]).toEqual(['ctrlA at', ['ctrlA', 'at'], [], true]);
  project.setCodeKinds('at ctrlA'); // the same kinds: no step
  project.undo();
  expect([project.codeKinds, project.hasCodes]).toEqual(['', false]);
  project.redo();
  expect(project.codeKinds).toBe('ctrlA at');
  project.setCode(2, 0, '^A,');
  project.colorCodes = '0,0|07';
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  expect([project.codeKinds, project.colorCodes, project.codes]).toEqual(['', '', {}]);
});

test('a kept code set on a drawing with no kinds turns ctrlA on, and one undo takes both back', async () => {
  const { project } = await drawing();
  expect(project.setCode(2, 0, '^A,')).toBe(true);
  expect([project.codeKinds, project.codes]).toEqual(['ctrlA', { '2,0': { text: '^A,' } }]);
  project.undo();
  expect([project.codeKinds, project.codes]).toEqual(['', {}]);
  project.redo();
  expect([project.codeKinds, project.codes]).toEqual(['ctrlA', { '2,0': { text: '^A,' } }]);
  project.setCodeKinds('at');
  project.setCode(5, 1, '^AP');
  expect(project.codeKinds).toBe('ctrlA at');
  project.undo();
  expect([project.codeKinds, project.codes]).toEqual(['at', { '2,0': { text: '^A,' } }]);
});

test('a code is set, changed, moved and removed, one undo step each; a bad text or place is refused', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  expect([project.setCode(2, 0, '^AR'), project.setCode(2, 0, 'hi'), project.setCode(12, 0, '^A,'), project.setCode(0, 3, '^A,'), project.setCode(-1, 0, '^A,')]).toEqual(['refused', 'refused', 'place', 'place', 'place']);
  expect(project.codes).toEqual({});
  expect(project.setCode(2, 0, '^A,')).toBe(true);
  project.setCode(5, 1, '^AP');
  project.setCode(2, 0, '^A,^A,');
  expect(project.codes).toEqual({ '2,0': { text: '^A,^A,' }, '5,1': { text: '^AP' } });
  expect(project.moveCode({ col: 2, row: 0 }, { col: 5, row: 1 })).toBe(true);
  expect(project.codes).toEqual({ '5,1': { text: '^AP^A,^A,' } });
  project.undo();
  expect(project.codes).toEqual({ '2,0': { text: '^A,^A,' }, '5,1': { text: '^AP' } });
  project.undo();
  expect(project.codes['2,0']).toEqual({ text: '^A,' });
  project.redo();
  project.setCode(5, 1, '');
  expect(project.codes).toEqual({ '2,0': { text: '^A,^A,' } });
  project.undo(); // a removal undone and redone
  expect(project.codes).toEqual({ '2,0': { text: '^A,^A,' }, '5,1': { text: '^AP' } });
  project.redo();
  expect(project.codes).toEqual({ '2,0': { text: '^A,^A,' } });
  expect(project.moveCode({ col: 9, row: 9 }, { col: 0, row: 0 })).toBe(false);
});

test('the codes fill up at exactly the limit, as their JSON counts it', async () => {
  const { project, pinia } = await drawing({ cols: 80, rows: 24 });
  project.setCodeKinds('ctrlA at');
  const codes = {};
  let i = 0;
  while (JSON.stringify(codes).length < MOST_CODES_JSON - 60) codes[`${i % 80},${Math.floor(i++ / 80)}`] = Object.freeze({ text: '^A,' });
  project.codes = codes;
  const [col, row] = [i % 80, Math.floor(i / 80)];
  const name = 'n'.repeat(MOST_CODES_JSON - JSON.stringify({ ...codes, [`${col},${row}`]: { text: '^A"' } }).length);
  expect(project.setCode(col, row, `^A"${name}x`)).toBe('full'); // a character over
  expect(project.setCode(col, row, `^A"${name}`)).toBe(true);
  expect(JSON.stringify(project.codes).length).toBe(MOST_CODES_JSON);
  // with no format on to keep it, a code that wouldn't fit is full first: no plugin is offered for it
  await usePluginStore(pinia).setEnabled(SYNCHRONET, false);
  expect(project.setCode(79, 11, '^AP')).toBe('full');
});

test('with no format on to keep it, a typed code is refused; a record set to its own text again, or removed, is taken', async () => {
  const { project } = await drawing({ synchronet: false });
  project.setCodeKinds('ctrlA at');
  expect(project.setCode(2, 0, '^A,')).toBe('noFormat');
  expect(project.codes).toEqual({});
  project.codes = { '2,0': Object.freeze({ text: '^A,' }) }; // as a project file opened with Synchronet off holds it
  expect([project.setCode(2, 0, '^A,'), project.setCode(2, 0, '^AP'), project.setCode(2, 0, '')]).toEqual([true, 'noFormat', true]);
  expect(project.codes).toEqual({});
});

test('two chips join only when the joined text is still a good one', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  project.setCode(1, 2, '^A`');
  project.setCode(3, 2, '^A,');
  expect(project.moveCode({ col: 3, row: 2 }, { col: 1, row: 2 })).toBe(false); // ^A`^A, reads as home, not as these two
  const long = '^A,'.repeat(66); // 198 characters
  project.setCode(5, 2, long);
  project.setCode(7, 2, long);
  expect(project.moveCode({ col: 5, row: 2 }, { col: 7, row: 2 })).toBe(false); // 396 is over the limit
  expect(Object.keys(project.codes).sort()).toEqual(['1,2', '3,2', '5,2', '7,2']);
  expect(project.moveCode({ col: 1, row: 2 }, { col: 3, row: 2 })).toBe(true); // the back-quote last is fine
  expect(project.codes['3,2']).toEqual({ text: '^A,^A`' });
});

test('a typed code counts only once the drawing has codes', async () => {
  const { project } = await drawing();
  type(project, 1, 0, '%UN');
  await settle(project);
  expect([project.typedCodeList, project.codeCount]).toEqual([[], 0]);
  project.setCodeKinds('ctrlA percent');
  project.setCode(0, 1, '^A,^A,');
  expect([project.typedCodeList, project.codeCount]).toEqual([[{ col: 1, row: 0, length: 3, text: '%UN', kind: 'percent' }], 3]);
});

test('the count leaves kept codes out while ctrlA is off', async () => {
  const { project } = await drawing();
  type(project, 1, 0, '%UN');
  await settle(project);
  project.setCodeKinds('percent');
  project.codes = { '5,1': Object.freeze({ text: '^AP' }) };
  expect(project.codeCount).toBe(1);
  project.setCodeKinds('ctrlA percent');
  expect(project.codeCount).toBe(2);
});

test('only the text kinds that are on are chips', async () => {
  const { project } = await drawing();
  type(project, 1, 0, '%UN');
  await settle(project);
  project.setCodeKinds('mystic');
  expect(project.typedCodeList).toEqual([]);
  project.setCodeKinds('percent mystic');
  expect([project.textKinds, project.typedCodeList]).toEqual([['percent', 'mystic'], [{ col: 1, row: 0, length: 3, text: '%UN', kind: 'percent' }]]);
});

test('pipe colors are on only in a drawing of the 16 colors', async () => {
  const { project } = await drawing();
  project.quantize = 'cga';
  expect(project.pipeColorsOn).toBe(false);
  project.setCodeKinds('pipeColors');
  expect(project.pipeColorsOn).toBe(true);
  project.quantize = 'none';
  expect(project.pipeColorsOn).toBe(false);
});

test('a project file\'s codes and placeholders are cleaned as it is read, and an older file without them leaves a drawing with none', async () => {
  const { project } = await drawing();
  const parts = await project.projectParts();
  const file = async (settings) => new File([await writeProject({ imageBuffer: project.imageBuffer, ...parts, settings })], 'a.pho');
  const values = { FileNoun: 'Disk', Quit: 'Bye', At: 'a@b', Ctrl: 'a\x01b', Long: 'x'.repeat(81), Number: 7 };
  const read = await readProject(await file({ ...parts.settings, codeKinds: 'pipe', colorCodes: '0,0|07 x|1', codes: { '1,0': { text: '^A,' }, bad: { text: '^AR' } }, codeValues: values }));
  expect([read.settings.codeKinds, read.settings.colorCodes, read.settings.codes, read.settings.codeValues]).toEqual(['', '0,0|07', { '1,0': { text: '^A,' } }, { FileNoun: 'Disk', Quit: 'Bye' }]);
  await project.loadProject(await file({ ...parts.settings, codeValues: values }));
  await settle(project);
  expect(project.codeValues).toEqual({ FileNoun: 'Disk', Quit: 'Bye' });
  project.setCodeKinds('ctrlA at');
  project.setCode(1, 0, '^A,');
  project.colorCodes = '0,0|07';
  const older = { ...parts.settings };
  delete older.codeKinds;
  delete older.colorCodes;
  delete older.codes;
  delete older.codeValues;
  await project.loadProject(await file(older));
  await settle(project);
  expect([project.codeKinds, project.colorCodes, project.codes, project.codeValues]).toEqual(['', '', {}, {}]);
});

test('a drawing saved with the one Synchronet kind reads with ctrlA and at on', async () => {
  const { project } = await drawing();
  const parts = await project.projectParts();
  const file = async (settings) => new File([await writeProject({ imageBuffer: project.imageBuffer, ...parts, settings })], 'a.pho');
  const older = { ...parts.settings, codeKind: 'synchronet' };
  delete older.codeKinds;
  const read = await readProject(await file(older));
  expect([read.settings.codeKinds, 'codeKind' in read.settings]).toEqual(['ctrlA at', false]);
  const both = await readProject(await file({ ...parts.settings, codeKind: 'synchronet', codeKinds: 'at' })); // its own kinds win
  expect([both.settings.codeKinds, 'codeKind' in both.settings]).toEqual(['at', false]);
  await project.loadProject(await file(older));
  await settle(project);
  expect([project.codeKinds, 'codeKind' in project]).toEqual(['ctrlA at', false]);
});

test('a project keeps the kinds and the color list', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA pipeColors');
  project.colorCodes = '0,0|07 5,1|16|15';
  const parts = await project.projectParts();
  const file = new File([await writeProject({ imageBuffer: project.imageBuffer, ...parts })], 'a.pho');
  await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
  await project.loadProject(file);
  await settle(project);
  expect([project.codeKinds, project.colorCodes]).toEqual(['ctrlA pipeColors', '0,0|07 5,1|16|15']);
});

// Saved from a menu.msg opened before the codes' formats came to plugins (|04Red @FileNoun@ ^A, Bold %UN|07 end), its
// FileNoun placeholder Disk.
test('a drawing saved before the codes came to plugins opens as it was saved, with Synchronet on, off or not installed, when a Ctrl-A code typed is refused with the plugin offered', async () => {
  const { project } = await drawing();
  const bytes = await (await fetch('/tests/fixtures/codes/saved-before-landing.pho')).arrayBuffer();
  const saved = () => new File([bytes], 'saved-before-landing.pho');
  const asSaved = () => {
    const row = Array.from({ length: project.cols }, (_, col) => project.cells[col]?.char ?? ' ').join('').trimEnd();
    return [project.codes, project.codeKinds, project.colorCodes, project.codeValues, row, project.typedCodeList.map(({ text }) => text)];
  };
  const SAVED = [{ '4,0': { text: '@FileNoun@' }, '9,0': { text: '^A,' } }, 'ctrlA pipeColors at percent', '0,0|04 18,0|07', { FileNoun: 'Disk' }, 'Red       Bold %UN end', ['%UN']];
  await project.loadProject(saved());
  await settle(project);
  expect(asSaved()).toEqual(SAVED);

  const plugins = usePluginStore(pinia);
  const reopened = async () => {
    await project.setBlankCanvas({ withLayer: true, cols: 4, rows: 4 });
    await project.loadProject(saved());
    await settle(project);
    expect(asSaved()).toEqual(SAVED);
    expect(project.setCode(2, 0, '^AP')).toBe('noFormat');
    expect(project.codes).toEqual(SAVED[0]);
    return findCodeOffer(plugins);
  };
  await plugins.setEnabled(SYNCHRONET, false);
  const off = await reopened(); // installed and off: turned on
  expect([off.kind, off.record?.id]).toEqual(['enable', SYNCHRONET]);
  await plugins.uninstall(SYNCHRONET);
  serveMarket();
  const missing = await reopened(); // not installed: installed from the Marketplace
  expect([missing.kind, missing.entries?.map(({ manifest }) => manifest.id)]).toEqual(['install', [SYNCHRONET]]);
});

test('a record off the grid is kept and counts for nothing', async () => {
  const { project } = await drawing(); // 12 by 3 lines
  project.colorCodes = '99,99|04';
  expect(project.colorCodeMap).toEqual({ '99,99': { text: '|04' } });
  expect(caughtUp(project.colorCodeMap, project.cells, 12, 3)).toEqual([]);
});

test('a drawing whose codes were never turned on shows %word as the text it is, hidden or not', async () => {
  const { project, workspace } = await drawing();
  type(project, 1, 0, '%UN');
  await settle(project);
  workspace.codesShown = false;
  expect(hiddenCells(project.cells, project.typedCodeList, project.cols)).toBe(project.cells);
  project.setCodeKinds('ctrlA percent');
  expect(hiddenCells(project.cells, project.typedCodeList, project.cols).slice(1, 4).map((c) => c.char).join('')).toBe('   ');
  expect(project.cells.slice(1, 4).map((c) => c.char).join('')).toBe('%UN');
});

test('the keyless commands: codes.toggle opens Codes in on a drawing with none, then shows and hides; codes.off is one undo step', async () => {
  const { project, workspace } = await drawing();
  const ctx = () => commandContext(project, workspace);
  expect(commandById('codes.off').available(ctx())).toBe('shortcuts.reasons.noCodes');
  runCommand('codes.toggle', ctx());
  expect([workspace.codesDialog, project.codeKinds, workspace.codesShown]).toEqual([true, '', false]);
  workspace.codesDialog = false;
  project.setCodeKinds('ctrlA at'); // as the dialog's Read does
  workspace.codesShown = project.hasCodes;
  runCommand('codes.toggle', ctx());
  expect([project.codeKinds, workspace.codesShown]).toEqual(['ctrlA at', false]);
  runCommand('codes.toggle', ctx());
  expect([project.codeKinds, workspace.codesShown]).toEqual(['ctrlA at', true]);
  runCommand('codes.toggle', ctx());
  expect([project.codeKinds, workspace.codesShown]).toEqual(['ctrlA at', false]);
  project.setCode(2, 0, '^A,');
  expect(commandById('codes.off').available(ctx())).toBe(true);
  runCommand('codes.off', ctx());
  expect([project.codeKinds, Object.keys(project.codes)]).toEqual(['', ['2,0']]);
  project.undo();
  expect(project.codeKinds).toBe('ctrlA at');
});

// @-codes laid out stay on while a code holds one: off, a Ctrl-A export would write their records and their blanks too.
test('codes.off leaves @-codes on while a code holds one, file held or not, and says so', async () => {
  const { project, workspace } = await drawing();
  const ctx = () => commandContext(project, workspace);
  project.setCode(1, 0, '@FileNoun@');
  project.setCodeKinds('ctrlA at');
  closeToast();
  runCommand('codes.off', ctx());
  expect([project.codeKinds, toastMessage.value]).toEqual(['at', t('codes.atStays')]);
  project.setCode(1, 0, '');
  runCommand('codes.off', ctx());
  expect(project.codeKinds).toBe('');

  // a file held: the same (Codes in reads it again to bring the text back)
  await project.openArtFile(new File(['A @FileNoun@'], 'menu.msg'), { layer: 'edit' });
  closeToast();
  runCommand('codes.off', ctx());
  expect([project.codeKinds, Object.keys(project.codes), toastMessage.value]).toEqual(['at', ['2,0'], t('codes.atStays')]);
});

test('a host\'s update of the same drawing leaves an artist\'s codes shown, and another drawing starts them hidden', async () => {
  const { project, workspace } = await drawing();
  project.setCodeKinds('ctrlA at');
  workspace.codesShown = true;
  const parts = await readProject(new File([await writeProject({ imageBuffer: project.imageBuffer, ...await project.projectParts() })], 'a.pho'));
  await project.openFromHost(parts, { filename: 'room', sameDocument: true }); // a merge, bake, crop or resize shared whole
  expect(workspace.codesShown).toBe(true);
  await project.openFromHost(parts, { filename: 'room' });
  expect(workspace.codesShown).toBe(false);
});

test('a chip\'s edit is one step of the session\'s log, with no helper of its own, and the Export dialog\'s count isn\'t one', async () => {
  const { project } = await drawing();
  expect(Object.keys(project).filter((key) => key.startsWith('_') && /code/i.test(key))).toEqual([]);
  expect(SKIPPED.has('codesLeftOut')).toBe(true);
});

test('laidCodes covers the cells of an @-code record while at is on, and codeCount counts it', async () => {
  const { project } = await drawing();
  project.codes = { '2,0': { text: '@FileNoun@' } };
  project.codeKinds = 'ctrlA at';
  expect([[...project.laidCodes.covered], project.codeCount]).toEqual([[2, 3, 4, 5], 1]);
  project.codeKinds = 'ctrlA';
  expect(project.laidCodes.covered.size).toBe(0);
});

test('the caller\'s view shows placeholders', async () => {
  const { project, workspace } = await drawing();
  workspace.ansiRenderer = 'dom';
  await project.openArtFile(new File(['A @FileNoun@ menu'], 'menu.msg'), { layer: 'edit' });
  workspace.editorTab = 'output';
  workspace.codesShown = false;
  const host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 600px; height: 300px; display: flex' });
  document.body.append(host);
  const app = createApp({ render: () => h(AnsiEditor, { view: 'output' }) }).use(pinia).use(i18n);
  app.mount(host);
  try {
    const row0 = () => host.querySelector('pre')?.textContent.split('\n')[0].slice(0, 13);
    await expect.poll(row0, PATIENT).toBe('A File menu  ');
    project.$patch({ codeValues: { FileNoun: 'Disk' } });
    await expect.poll(row0, PATIENT).toBe('A Disk menu  ');
    workspace.codesShown = true;
    await expect.poll(row0, PATIENT).toBe('A      menu  ');
  } finally {
    app.unmount();
    host.remove();
  }
});
