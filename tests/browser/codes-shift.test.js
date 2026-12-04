// A drawing's kept codes and its color list follow the cells they come before when an edit shifts them (src/lib/codes.js:
// rowShifted, linesMoved, cropped), inside that edit's undo step: Insert typing, Backspace, lines inserted and deleted,
// Crop. A kind turned on inside an edit (keepKindOn) is in its step too. On a row laid out (@-codes on), a shift stops at
// the next @POS:@ with room, typing re-centers a centered row, and a code's cells take colors, not characters (R19). The
// official Synchronet plugin is on, as a code set is asked of it and a .msg opened through it.
import { describe, test, expect, afterEach, vi } from 'vitest';
import { createApp } from 'vue';
import { createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { solverRef } from '@/plugins/solvers';
import { readArtFile } from '@/lib/ArtFile';
import { callerCells } from '@/lib/codeLayout';
import { isPaintBlock } from '@/document/editCells.js';
import { toastMessage } from '@/composables/useToast';
import { useTextTool } from '@/composables/useTextTool';
import { i18n, t } from '@/i18n';

let pinia = null, app = null;
afterEach(() => {
  app?.unmount();
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the registry outlives a Pinia
  pinia = app = null;
  vi.restoreAllMocks(); // ownHangMark's
});

// An app with Synchronet on. A test's second one drops the first's script and keeps its database and hang mark.
async function synchronetApp() {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  else {
    await ownDatabase('phosphor-plugins', 'codes-shift')(); // before any store is made
    ownHangMark('codes-shift');
  }
  const made = await createTestApp();
  ({ pinia } = made);
  await onSynchronet({ pinia });
  return made;
}

async function drawing() {
  const { project, workspace } = await synchronetApp();
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 }); // 6 grid rows are 3 lines
  return { project, workspace };
}
const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

test('typing in Insert mode carries a chip with its cell, and undo and redo put it back each time', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abcdef');
  project.setCode(3, 0, '^A,');
  project.typeAt(1, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project.undo();
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
  project.redo();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project.backspaceAt(2, 0, { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
});

test('a kept Ctrl-A code no layer holds is the layer in use\'s: Insert typing before it carries it', async () => {
  const { project } = await drawing();
  type(project, 0, 0, 'AB');
  expect(project.setCode(4, 0, '^A,')).toBe(true);
  expect([project.editCellAt(4, 0), project.baseRecords.pins.size]).toEqual([undefined, 0]); // none holds its cell
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '5,0': { text: '^A,' } });
  project.undo();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project.redo();
  expect(project.codes).toEqual({ '5,0': { text: '^A,' } });
});

test('a chip whose cell is on another layer stays when the layer above is typed on', async () => {
  // Open to draw on top: the art is the base's pins, the layer in use is empty.
  const { project } = await drawing();
  await project.openArtFile(new File([Uint8Array.from('abc\x01,def', (c) => c.charCodeAt(0))], 'a.msg'), { layer: 'base' });
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.typeAt(1, 0, 'y', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
  // The base holds it: typing there and a column put in there carry it.
  project.useLayer('base');
  project.typeAt(0, 0, 'z', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  expect(project.insertColumn(0)).toBe(true);
  expect(project.codes).toEqual({ '5,0': { text: '^A,' } });
  project.undo();
  project.undo();
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
});

test('a line inserted and deleted, and a crop, move the chips inside the edit\'s undo step, and redo moves them again', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abcdef');
  type(project, 0, 1, 'ghijkl');
  project.setCode(2, 0, '^A,');
  project.setCode(2, 1, '^AP');
  const both = { '2,0': { text: '^A,' }, '2,1': { text: '^AP' } };

  // Each undone, then redone, then undone again.
  const steps = [
    [() => project.insertLine(1), { '2,0': { text: '^A,' }, '2,2': { text: '^AP' } }],
    [() => project.deleteLine(0), { '2,0': { text: '^AP' } }],
    [() => project.cropTo({ c0: 1, r0: 0, c1: 11, r1: 2 }) ?? true, { '1,0': { text: '^A,' }, '1,1': { text: '^AP' } }, 11],
  ];
  for (const [edit, after, cols = 12] of steps) {
    expect(edit()).toBe(true);
    expect([project.codes, project.cols]).toEqual([after, cols]);
    project.undo();
    expect(project.codes).toEqual(both);
    project.redo();
    expect([project.codes, project.cols]).toEqual([after, cols]);
    project.undo();
    expect(project.codes).toEqual(both);
  }
});

test('a crop keeps the end of the screen\'s code at the end', async () => {
  const { project } = await drawing();
  await project.openArtFile(new File([Uint8Array.from('abc\r\ndef\r\nghi\r\n\x01,', (c) => c.charCodeAt(0))], 'a.msg'), { layer: 'base' });
  const lines = project.rows / 2;
  expect(project.codes).toEqual({ [`0,${lines}`]: { text: '^A,' } });
  project.cropTo({ c0: 0, r0: 1, c1: project.cols - 1, r1: lines - 1 });
  expect(project.codes).toEqual({ [`0,${lines - 1}`]: { text: '^A,' } });
  project.undo();
  expect(project.codes).toEqual({ [`0,${lines}`]: { text: '^A,' } });
});

test('an artist\'s own shift leaves the list alone', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abcdef');
  project.setCode(3, 0, '^A,');
  project._sharing = { role: 'artist' };
  project.typeAt(1, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
  project._sharing = null;
  project.commitEdit();
});

test('the host\'s list heard while an artist\'s stroke is open stays when the stroke is called off', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  project.setCode(3, 0, '^A,');
  project._sharing = { role: 'artist' };
  project.ensureLayer();
  project.beginEdit();
  expect(project._stroke).toBeTruthy();
  project.codes = { '5,0': { text: '^AP' } }; // as a settings message from the host sets it
  project.cancelEdit();
  expect(project.codes).toEqual({ '5,0': { text: '^AP' } });
  project._sharing = null;
});

test('a stroke that\'s called off puts the list back', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abcdef');
  project.setCode(3, 0, '^A,');
  project.beginEdit(); // not a typing run, which a pinch doesn't call off
  project.shiftCells(0, 1, 1, { paint: true });
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project.cancelEdit();
  expect(project.codes).toEqual({ '3,0': { text: '^A,' } });
  expect(project.editCells.get('3,0').char).toBe('d');
});

test('a code on a cell a shift leaves in place stays with it: Delete in Overwrite past a frozen cell', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abc');
  // Merge down's frozen cell: paint to a shift without paint, so it stays where it is (shiftCells).
  project.setEditCells(new Map([...project.editCells, ['4,0', Object.freeze({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true })]]), ['4,0']);
  project.setCode(2, 0, '^AP');
  project.setCode(4, 0, '^A,');
  project.deleteAt(1, 0);
  project.commitEdit();
  expect(project.editCellAt(4, 0)).toEqual({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true });
  expect(project.codes).toEqual({ '1,0': { text: '^AP' }, '4,0': { text: '^A,' } });
  // With only the frozen cell after the cursor, no code moves, and the step carries no list.
  project.deleteAt(3, 0);
  expect(project._stroke.codes).toBeUndefined();
  project.commitEdit();
  expect(project.codes).toEqual({ '1,0': { text: '^AP' }, '4,0': { text: '^A,' } });
});

// The color list (src/lib/colorCodes.js) follows the same shifts, in the same undo step. A hand-written screen read
// for its pipe colors and opened with Edit artwork, so every cell of its grid, blanks too, is the layer's.
async function piped(text, { layer = 'edit', name = 'screen.asc' } = {}) {
  const { project, workspace } = await synchronetApp();
  const file = new File([Uint8Array.from(text, (c) => c.charCodeAt(0))], name);
  const art = readArtFile(new Uint8Array(await file.arrayBuffer()), name, undefined, null, { pipeColors: true });
  await project.openArtFile(file, { layer, art, kinds: 'pipeColors' });
  return { project, workspace };
}
const row = (project, at) => Array.from({ length: project.cols }, (_, col) => project.editCellAt(col, at)?.char ?? ' ').join('');

test('typing in Insert mode moves the color chips after the cursor, and undo and redo put them back each time', async () => {
  const { project } = await piped('ab|04cdefgh|02ij  \nklm|01n');
  expect([project.colorCodes, project.cols, project.codes]).toEqual(['2,0|04 8,0|02 3,1|01', 12, {}]);
  project.typeAt(5, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(row(project, 0)).toBe('abcdexfghij ');
  expect(project.colorCodes).toBe('2,0|04 9,0|02 3,1|01');
  project.undo();
  expect(project.colorCodes).toBe('2,0|04 8,0|02 3,1|01');
  project.redo();
  expect(project.colorCodes).toBe('2,0|04 9,0|02 3,1|01');
  project.undo();
  expect(project.colorCodes).toBe('2,0|04 8,0|02 3,1|01');
});

test('a chip after a row\'s text goes with the text', async () => {
  const { project } = await piped('AB|07    \nCDEFGH');
  expect([project.colorCodes, project.cols]).toEqual(['2,0|07', 6]);
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.colorCodes).toBe('3,0|07');
});

test('a color pushed past the last column goes to the next row\'s start, ahead of what\'s there', async () => {
  const { project } = await piped('abcde|04f\n|02ghijkl');
  expect([project.colorCodes, project.cols]).toEqual(['5,0|04 0,1|02', 6]);
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.colorCodes).toBe('0,1|04|02');
  project.undo();
  expect(project.colorCodes).toBe('5,0|04 0,1|02');
});

test('a line put in above moves both lists down, and taking it out brings them back', async () => {
  const { project } = await piped('ab|04cd\nef|02gh\nij\nkl');
  expect(project.colorCodes).toBe('2,0|04 2,1|02');
  project.setCode(3, 0, '^A,');
  expect(project.insertLine(0)).toBe(true);
  expect([project.colorCodes, project.codes]).toEqual(['2,1|04 2,2|02', { '3,1': { text: '^A,' } }]);
  expect(project.deleteLine(0)).toBe(true);
  expect([project.colorCodes, project.codes]).toEqual(['2,0|04 2,1|02', { '3,0': { text: '^A,' } }]);
  project.undo();
  expect([project.colorCodes, project.codes]).toEqual(['2,1|04 2,2|02', { '3,1': { text: '^A,' } }]);
  project.undo();
  expect([project.colorCodes, project.codes]).toEqual(['2,0|04 2,1|02', { '3,0': { text: '^A,' } }]);
  project.redo();
  expect([project.colorCodes, project.codes]).toEqual(['2,1|04 2,2|02', { '3,1': { text: '^A,' } }]);
});

test('a crop moves both lists and drops what\'s outside', async () => {
  const { project } = await piped('ab|04cd\nef|02gh');
  project.setCode(1, 0, '^A,');
  project.setCode(3, 1, '^AP');
  const both = ['2,0|04 2,1|02', { '1,0': { text: '^A,' }, '3,1': { text: '^AP' } }];
  expect([project.colorCodes, project.codes]).toEqual(both);
  project.cropTo({ c0: 2, r0: 1, c1: 3, r1: 1 });
  const after = ['0,0|02', { '1,0': { text: '^AP' } }];
  expect([project.colorCodes, project.codes, project.cols]).toEqual([...after, 2]);
  project.undo();
  expect([project.colorCodes, project.codes]).toEqual(both);
  project.redo();
  expect([project.colorCodes, project.codes]).toEqual(after);
});

test('typed on a layer that doesn\'t hold the cell, neither list moves', async () => {
  // Open to draw on top: the art is the base's pins, the layer in use is empty.
  const { project } = await piped('ab|04cd', { layer: 'base' });
  project.setCode(3, 0, '^A,');
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect([project.colorCodes, project.codes]).toEqual(['2,0|04', { '3,0': { text: '^A,' } }]);
});

test('a shift with no kept codes at all still moves the colors', async () => {
  const { project } = await piped('ab|04cd');
  expect(project.codes).toEqual({});
  expect(project.insertColumn(0)).toBe(true);
  expect(project.colorCodes).toBe('3,0|04');
  project.undo();
  expect(project.colorCodes).toBe('2,0|04');
});

test('a stroke that\'s called off puts the color list back', async () => {
  const { project } = await piped('ab|04cd');
  project.beginEdit(); // not a typing run, which a pinch doesn't call off
  project.shiftCells(0, 1, 1, { paint: true });
  expect(project.colorCodes).toBe('3,0|04');
  project.cancelEdit();
  expect(project.colorCodes).toBe('2,0|04');
});

test('keepKindOn inside an edit is undone with it', async () => {
  const { project } = await piped('ab|04cd');
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' });
  project.keepKindOn('percent');
  project.commitEdit();
  expect([project.codeKinds, row(project, 0)]).toEqual(['pipeColors percent', 'xbcd']);
  project.undo();
  expect([project.codeKinds, row(project, 0), project.canUndo]).toEqual(['pipeColors', 'abcd', false]);
  project.redo();
  expect([project.codeKinds, row(project, 0)]).toEqual(['pipeColors percent', 'xbcd']);

  // with no edit open it's a step of its own, and a kind that's on makes none
  project.keepKindOn('at');
  expect(project.codeKinds).toBe('pipeColors at percent');
  const last = project.history.last;
  project.keepKindOn('at');
  expect(project.history.last).toBe(last);
  project.undo();
  expect([project.codeKinds, row(project, 0)]).toEqual(['pipeColors percent', 'xbcd']);
});

test('kinds set while an edit holds one are a step after it, and redo puts each back as it was', async () => {
  const { project } = await piped('ab|04cd');
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' });
  project.keepKindOn('percent');
  project.setCodeKinds('pipeColors at percent'); // the typing run still open
  project.undo();
  project.undo();
  expect([project.codeKinds, row(project, 0)]).toEqual(['pipeColors', 'abcd']);
  project.redo();
  expect([project.codeKinds, row(project, 0)]).toEqual(['pipeColors percent', 'xbcd']);
  project.redo();
  expect(project.codeKinds).toBe('pipeColors at percent');
});

test('an artist\'s shift moves neither list', async () => {
  const { project } = await piped('ab|04cd');
  project.setCode(3, 0, '^A,');
  project._sharing = { role: 'artist' };
  project.typeAt(0, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  expect([project.colorCodes, project.codes]).toEqual(['2,0|04', { '3,0': { text: '^A,' } }]);
  project._sharing = null;
  project.commitEdit();
});

test('a host\'s shift undone after the host became an artist leaves the list to the new host', async () => {
  const { project } = await drawing();
  project.setCodeKinds('ctrlA at');
  type(project, 0, 0, 'abcdef');
  project.setCode(3, 0, '^A,');
  project.typeAt(1, 0, 'x', { fg: '#aaaaaa' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project.continueAsArtist({ send: () => {}, me: 'me' }); // the host on as an artist, its stroke steps kept (handover.js)
  project.undo();
  expect(project.codes).toEqual({ '4,0': { text: '^A,' } });
  project._sharing = null;
});

describe('laid-out rows', () => {
  const INK = { fg: '#aaaaaa' };
  // A canvas 24 wide, Layer 1 typed P scan on row 0, @POS:20@ after scan, which pads to column 19, and | there: the
  // padding's cells hold nothing on Layer 1.
  async function posRow(pos = '@POS:20@') {
    const { project, workspace } = await createTestApp();
    await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 6 });
    await settle(project);
    type(project, 0, 0, 'P scan');
    expect(project.setCode(6, 0, pos)).toBe(true);
    const [{ col, width }] = project.laidCodes.rows.get(0);
    type(project, col + width, 0, '|');
    return { project, workspace };
  }
  const text = (project, at = 0) => Array.from({ length: project.cols }, (_, col) => project.editCellAt(col, at)?.char ?? '.').join('');

  test('Insert typing before @POS:20@ moves the text to it and leaves the art after it; Backspace closes it up, the POS taking the cell back', async () => {
    const { project } = await posRow();
    expect([text(project), project.codes]).toEqual(['P scan.............|....', { '6,0': { text: '@POS:20@' } }]);
    project.typeAt(2, 0, 'x', INK, { mode: 'insert' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P xscan............|....', { '7,0': { text: '@POS:20@' } }]);
    expect(project.laidCodes.rows.get(0)[0]).toMatchObject({ col: 7, width: 12 });
    project.backspaceAt(3, 0, INK, { mode: 'insert' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P scan.............|....', { '6,0': { text: '@POS:20@' } }]);
    project.deleteAt(2, 0, { mode: 'insert' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P can..............|....', { '5,0': { text: '@POS:20@' } }]);
    project.undo();
    expect([text(project), project.codes]).toEqual(['P scan.............|....', { '6,0': { text: '@POS:20@' } }]);
  });

  test('Backspace or Delete on the last character before the @POS@, or its column taken out, pulls the @POS@ along', async () => {
    const { project } = await posRow();
    project.backspaceAt(6, 0, INK, { mode: 'insert' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P sca..............|....', { '5,0': { text: '@POS:20@' } }]);
    project.undo();
    project.deleteAt(5, 0, { mode: 'partial' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P sca..............|....', { '5,0': { text: '@POS:20@' } }]);
    project.undo();
    expect(project.deleteColumn(5)).toBe(true);
    expect([text(project), project.codes]).toEqual(['P sca..............|....', { '5,0': { text: '@POS:20@' } }]);
  });

  test('typing on Layer 1 over the base\'s art leaves the @POS@ where it is: it follows what moves, so no gap opens', async () => {
    const { project } = await createTestApp();
    await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 6 });
    await settle(project);
    const layer1 = project.editId;
    project.useLayer('base');
    type(project, 0, 0, 'P scan|');
    expect(project.setCode(6, 0, '@POS:20@')).toBe(true);
    project.useLayer(layer1);
    project.typeAt(2, 0, 'x', INK, { mode: 'insert' });
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['..x.....................', { '6,0': { text: '@POS:20@' } }]);
    expect(project.laidCodes.rows.get(0)[0]).toMatchObject({ col: 6, width: 13 });
  });

  test('with no room left in the @POS@, the rest of the row moves', async () => {
    const { project } = await posRow('@POS:8@');
    expect([text(project).slice(0, 10), project.codes]).toEqual(['P scan.|..', { '6,0': { text: '@POS:8@' } }]);
    project.typeAt(2, 0, 'x', INK, { mode: 'insert' }); // its one cell of room taken
    expect([text(project).slice(0, 10), project.codes]).toEqual(['P xscan|..', { '7,0': { text: '@POS:8@' } }]);
    project.typeAt(2, 0, 'y', INK, { mode: 'insert' });
    project.commitEdit();
    expect([text(project).slice(0, 10), project.codes]).toEqual(['P yxscan|.', { '8,0': { text: '@POS:8@' } }]);
  });

  test('Alt+Right and Alt+Left on the row stop at the @POS@ the same way', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'abc');
    expect(project.insertColumn(2)).toBe(true);
    expect([text(project), text(project, 1), project.codes]).toEqual(['P .scan............|....', 'ab.c....................', { '7,0': { text: '@POS:20@' } }]);
    expect(project.deleteColumn(2)).toBe(true);
    expect([text(project), text(project, 1), project.codes]).toEqual(['P scan.............|....', 'abc.....................', { '6,0': { text: '@POS:20@' } }]);
    project.undo();
    expect([text(project), project.codes]).toEqual(['P .scan............|....', { '7,0': { text: '@POS:20@' } }]);
  });

  test('R19: a character typed in a code\'s cells is refused with a toast, and nothing changes', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'Q list');
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    expect(text(project, 1)).toBe('Q     list..............'); // its cells in l's colors, the cell it came before
    const before = [project.editCells, project.history.version];
    toastMessage.value = null;
    expect(project.typeAt(3, 1, 'z', INK)).toBe(null);
    expect([project.editCells, project.history.version, project._stroke, toastMessage.value]).toEqual([...before, null, t('codes.cellTaken')]);
  });

  test('Backspace or Delete before an @-code in Insert mode pulls the code along with the text', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'AB  menu');
    expect(project.setCode(3, 1, '@FileNoun@')).toBe(true);
    expect([text(project, 1).slice(0, 13), project.codes['3,1']]).toEqual(['AB .... menu.', { text: '@FileNoun@' }]);
    expect(project.backspaceAt(2, 1, INK, { mode: 'insert' })).toBe(1); // B
    project.commitEdit();
    expect([text(project, 1).slice(0, 13), project.codes['2,1'], project.codes['3,1']]).toEqual(['A .... menu..', { text: '@FileNoun@' }, undefined]);
    expect(project.laidCodes.rows.get(1)[0]).toMatchObject({ col: 2, width: 4 });
    project.undo();
    expect(project.deleteAt(0, 1, { mode: 'insert' })).toBe(true); // A
    project.commitEdit();
    expect([text(project, 1).slice(0, 13), project.codes['2,1']]).toEqual(['B .... menu..', { text: '@FileNoun@' }]);
    project.undo();
    expect(project.typeAt(1, 1, 'x', INK, { mode: 'insert' })).toBe(true); // and typing pushes it, the inverse
    project.commitEdit();
    expect([text(project, 1).slice(0, 14), project.codes['4,1']]).toEqual(['AxB .... menu.', { text: '@FileNoun@' }]);
  });

  test('Alt+Right and Alt+Left before an @-code carry it with the text, and one at a code\'s cell is refused', async () => {
    const { project } = await createTestApp();
    await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 6 });
    await settle(project);
    type(project, 0, 0, 'AB  menu');
    expect(project.setCode(3, 0, '@FileNoun@')).toBe(true);
    expect([text(project).slice(0, 14), project.codes]).toEqual(['AB .... menu..', { '3,0': { text: '@FileNoun@' } }]);
    expect(project.insertColumn(1)).toBe(true); // the cursor at col 1
    expect([text(project).slice(0, 14), project.codes]).toEqual(['A.B .... menu.', { '4,0': { text: '@FileNoun@' } }]);
    expect(project.laidCodes.rows.get(0)[0]).toMatchObject({ col: 4, width: 4 });
    expect(project.deleteColumn(1)).toBe(true);
    expect([text(project).slice(0, 14), project.codes]).toEqual(['AB .... menu..', { '3,0': { text: '@FileNoun@' } }]);
    for (const step of [() => project.deleteColumn(3), () => project.insertColumn(4)]) {
      const before = [project.editCells, project.history.version, project.codes];
      toastMessage.value = null;
      expect([step(), project.editCells, project.history.version, project.codes, project._stroke, toastMessage.value]).toEqual([false, ...before, null, t('codes.cellTaken')]);
    }
  });

  test('Alt+Up and Alt+Down carry an @-code with its line when it\'s the layer in use\'s, and leave it when it\'s the base\'s', async () => {
    // AB @FileNoun@ menu on row 1 of Layer 1 or the base: on Layer 1 nothing holds the code's cells, so it's the layer in
    // use's; on the base, the base's pins do.
    async function menuRow(onBase) {
      const { project } = await createTestApp();
      await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 6 });
      await settle(project);
      const layer1 = project.editId;
      if (onBase) project.useLayer('base');
      type(project, 0, 1, 'AB  menu');
      expect(project.setCode(3, 1, '@FileNoun@')).toBe(true);
      return { project, layer1 };
    }
    const at = (project) => Object.keys(project.codes);
    const { project } = await menuRow(false);
    expect(project.editCellAt(3, 1)).toBe(undefined);
    expect(project.insertLine(0)).toBe(true); // a line put in above the menu's row
    expect([at(project), text(project, 2).slice(0, 12)]).toEqual([['3,2'], 'AB .... menu']);
    expect(project.laidCodes.rows.get(2)[0]).toMatchObject({ col: 3, width: 4 });
    project.undo();
    expect([at(project), text(project, 1).slice(0, 12)]).toEqual([['3,1'], 'AB .... menu']);
    expect(project.deleteLine(0)).toBe(true); // the line above taken out
    expect([at(project), text(project, 0).slice(0, 12)]).toEqual([['3,0'], 'AB .... menu']);

    const base = await menuRow(true);
    expect(base.project.insertLine(0)).toBe(true);
    expect([at(base.project), base.project.baseRecords.pins.get('0,2')]).toEqual([['3,2'], 'A']);
    base.project.undo();
    base.project.useLayer(base.layer1); // nothing on the menu's row: the base's art and its code stay
    expect(base.project.insertLine(0)).toBe(true);
    expect(at(base.project)).toEqual(['3,1']);
  });

  test('Insert typing at a code\'s first cell goes in before the code, which moves along: a @POS@\'s first padding cell too', async () => {
    const { project } = await posRow();
    expect(project.typeAt(6, 0, 'x', INK, { mode: 'insert' })).toBe(true); // the cursor right after scan
    project.commitEdit();
    expect([text(project), project.codes]).toEqual(['P scanx............|....', { '7,0': { text: '@POS:20@' } }]);
    expect(project.laidCodes.rows.get(0)[0]).toMatchObject({ col: 7, width: 12 });
    type(project, 0, 1, 'Q list');
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    expect(project.typeAt(2, 1, 'x', INK, { mode: 'partial' })).toBe(true); // at @FileNoun@'s first cell
    project.commitEdit();
    expect([text(project, 1).slice(0, 12), project.codes['3,1']]).toEqual(['Q x    list.', { text: '@FileNoun@' }]);
    // Inside its cells past the first, and Overwrite anywhere in them, stay refused.
    for (const [col, mode] of [[4, 'insert'], [3, 'overwrite']]) {
      const before = [project.editCells, project.history.version, project.codes];
      toastMessage.value = null;
      expect([project.typeAt(col, 1, 'z', INK, { mode }), project.editCells, project.history.version, project.codes, toastMessage.value]).toEqual([null, ...before, t('codes.cellTaken')]);
    }
  });

  test('an artist\'s Insert typing that would push a character into a code\'s cells is refused, the code being the host\'s to move', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'ABC');
    expect(project.setCode(3, 1, '@FileNoun@')).toBe(true);
    project.continueAsArtist({ send: () => {}, me: 'me' });
    const before = [project.editCells, project.codes];
    toastMessage.value = null;
    expect([project.typeAt(0, 1, 'x', INK, { mode: 'insert' }), project.editCells, project.codes, toastMessage.value]).toEqual([null, ...before, t('codes.cellTaken')]);
    expect([project.typeAt(3, 1, 'x', INK, { mode: 'insert' }), project.editCells, project.codes]).toEqual([null, ...before]); // at its first cell too: it doesn't move for an artist
    expect(project.typeAt(8, 1, 'y', INK, { mode: 'insert' })).toBe(true); // after the code, nothing lands in it
    project.commitEdit();
    expect(text(project, 1).slice(0, 10)).toBe('ABC.....y.');
    project._sharing = null;
  });

  test('Insert typing that pushes a code past the row\'s end onto the next row\'s art is refused', async () => {
    const { project } = await posRow();
    type(project, 18, 1, 'AB'); // right before the code, which follows them
    expect(project.setCode(20, 1, '@FileNoun@')).toBe(true);
    type(project, 0, 2, 'xyz');
    for (let i = 0; i < 3; i++) expect(project.typeAt(18, 1, 'q', INK, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect(Object.keys(project.codes).filter((key) => key !== '6,0')).toEqual(['23,1']);
    const before = [project.editCells, project.codes];
    toastMessage.value = null;
    expect([project.typeAt(18, 1, 'q', INK, { mode: 'insert' }), project.editCells, project.codes, toastMessage.value]).toEqual([null, ...before, t('codes.cellTaken')]);
  });

  test('R19: Backspace or Delete that takes a code\'s cell, or pulls a character into a room that stays, is refused with a toast, and nothing changes', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'Q list');
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    const refused = (call, expected) => {
      const before = [project.editCells, project.history.version, project.codes];
      toastMessage.value = null;
      expect([call(), project.editCells, project.history.version, project.codes, project._stroke, toastMessage.value]).toEqual([expected, ...before, null, t('codes.cellTaken')]);
    };
    refused(() => project.backspaceAt(6, 1, INK, { mode: 'insert' }), 0); // the cursor right after @FileNoun@'s cells
    refused(() => project.backspaceAt(6, 1, INK, { mode: 'overwrite' }), 0);
    refused(() => project.deleteAt(3, 1, { mode: 'overwrite' }), false); // on a code's cell
    // The base holds the cells of a code on row 2, so its room stays as Layer 1's list is pulled: its l would land in it.
    project.useLayer('base');
    type(project, 2, 2, ' ');
    project.useLayer('edit');
    expect(project.setCode(2, 2, '@FileNoun@')).toBe(true);
    expect(project.baseRecords.pins.get('2,2')).toBe(' ');
    type(project, 6, 2, 'list');
    refused(() => project.deleteAt(1, 2, { mode: 'insert' }), false);
    // Before row 1's code, Layer 1's space goes and the code comes along with list: allowed.
    expect(project.deleteAt(1, 1, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect([text(project, 1).slice(0, 10), project.codes['1,1']]).toEqual(['Q    list.', { text: '@FileNoun@' }]);
    expect(project.deleteAt(8, 1, { mode: 'insert' })).toBe(true); // after them, as before
    project.commitEdit();
    expect(text(project, 1).slice(0, 10)).toBe('Q    lis..');
  });

  test('R19: a Brush stroke across a code\'s cells changes the value\'s colors and the code\'s text still shows', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'Q list');
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    const shown = () => callerCells(project.cells, project.cols, project.laidCodes).slice(project.cols + 2, project.cols + 6);
    const was = shown();
    expect(was.map(({ char }) => char).join('')).toBe('File');
    const across = [2, 3, 4, 5].flatMap((x) => [{ x, y: 2, alpha: 1 }, { x, y: 3, alpha: 1 }]);
    const held = [2, 3, 4, 5].map((col) => project.editCellAt(col, 1)); // spaces in l's colors, the cell the code came before
    project.paintStroke(across, '#ff0000');
    project.commitEdit();
    const now = shown(), first = project.cells[project.cols + 2];
    expect(now.map(({ char }) => char).join('')).toBe('File');
    expect([now[0].fg, now[0].bg, now[3].bg]).toEqual([first.fg, first.bg, first.bg]);
    expect(now[0].bg).not.toBe(was[0].bg);
    expect([2, 3, 4, 5].map((col) => project.editCellAt(col, 1))).toEqual(held); // no character written
    // Half-block's ▄ is paint too: it stays.
    project.paintStroke(across, '#00ff00', { blockChars: true });
    project.commitEdit();
    expect([2, 3, 4, 5].every((col) => isPaintBlock(project.editCellAt(col, 1)))).toBe(true);
    expect(shown().map(({ char }) => char).join('')).toBe('File');
  });

  test('R19: Pencil\'s character on a code\'s cell is a space in its colors, on a layer and on the base, and a paste\'s too', async () => {
    const { project } = await posRow();
    type(project, 0, 1, 'Q list');
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    project.writeEditCells([{ col: 3, row: 1, attrs: { char: 'Q', fg: '#ff0000', bg: '#0000ff' } }, { col: 7, row: 1, attrs: { char: 'Q', fg: '#ff0000' } }], { clearPaint: true });
    project.commitEdit();
    expect([project.editCellAt(3, 1), project.editCellAt(7, 1).char]).toEqual([{ char: ' ', fg: '#ff0000', bg: '#0000ff' }, 'Q']);
    project.pasteAt({ w: 2, h: 1, cells: [{ char: 'Z', fg: '#00ff00' }, { char: 'Z', fg: '#00ff00' }] }, 5, 1); // a paste's: its last cell is list's l
    expect([project.editCellAt(5, 1), project.editCellAt(6, 1).char]).toEqual([{ char: ' ', fg: '#00ff00' }, 'Z']);
    // A wide character whose second column is the code's first cell: a space too, Pencil's and a paste's.
    project.writeEditCells([{ col: 1, row: 1, attrs: { char: '漢', fg: '#ff0000' } }]);
    project.commitEdit();
    expect(project.editCellAt(1, 1)).toEqual({ char: ' ', fg: '#ff0000' });
    project.pasteAt({ w: 2, h: 1, cells: [{ char: '漢', fg: '#00ff00' }, null] }, 1, 1);
    expect(project.editCellAt(1, 1)).toEqual({ char: ' ', fg: '#00ff00' });
    project.useLayer('base');
    project.writeEditCells([{ col: 4, row: 1, attrs: { char: 'Q', fg: '#ff0000', bg: '#0000ff' } }]);
    project.commitEdit();
    expect(project.baseRecords.pins.get('4,1')).toBe(' ');
    // A paste on the base (landOnBottom): its character there a space too, a frozen cell pasted kept (R3), list's l kept.
    project.pasteAt({ w: 3, h: 1, cells: [{ char: 'F', fg: '#00ff00', bg: '#000000', frozen: true }, { char: 'Z', fg: '#00ff00' }, { char: 'Z', fg: '#00ff00' }] }, 4, 1);
    project.commitEdit();
    expect(['4,1', '5,1', '6,1'].map((key) => project.baseRecords.pins.get(key))).toEqual(['F', ' ', 'Z']);
  });

  test('@ALIAS@ typed in Edit Mode with @-codes on stays text: no record is made', async () => {
    const { project } = await posRow();
    type(project, 0, 2, '@ALIAS@');
    expect([text(project, 2).slice(0, 8), project.codes, project.kinds]).toEqual(['@ALIAS@.', { '6,0': { text: '@POS:20@' } }, ['at']]);
  });

  test('a crop from the left keeps each @POS@ where its art is', async () => {
    const { project } = await posRow();
    project.cropTo({ c0: 5, r0: 0, c1: 23, r1: 2 });
    expect([text(project).slice(0, 16), project.codes]).toEqual(['n.............|.', { '1,0': { text: '@POS:15@' } }]);
    expect(project.laidCodes.rows.get(0)[0]).toMatchObject({ col: 1, width: 13 });
    project.undo();
    expect(project.codes).toEqual({ '6,0': { text: '@POS:20@' } });
  });

  // 'Main Menu' centered on a menu's base (its place 35, 80 columns), Layer 1 in use above it with paint on column 36.
  async function centered() {
    const { project, workspace } = await synchronetApp();
    await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
    await project.openArtFile(new File(['@CENTER@Main Menu'], 'menu.msg'));
    await settle(project);
    project.paintStroke([{ x: 36, y: 0, alpha: 1 }, { x: 36, y: 1, alpha: 1 }], '#ff0000');
    project.commitEdit();
    return { project, workspace };
  }
  const shows = (project) => Array.from({ length: 14 }, (_, i) => project.cells[32 + i].char).join(''); // columns 32 to 45
  const mark = (project) => [35, 36].map((col) => !!project.paintOf('edit')?.hasPaintIn({ c0: col, r0: 0, c1: col, r1: 0 }));

  test('typing on a centered row centers it again, in the keystroke\'s undo step', async () => {
    const { project } = await centered();
    const before = [shows(project), mark(project), project.codes];
    expect(before).toEqual(['   Main Menu  ', [false, true], { '35,0': { text: '@CENTER@' } }]);
    project.typeAt(44, 0, '!', INK);
    expect([shows(project), project._recentered, project.codes]).toEqual(['   Main Menu! ', 0, { '35,0': { text: '@CENTER@' } }]);
    project.typeAt(45, 0, 's', INK);
    expect([shows(project), project._recentered, mark(project), project.codes]).toEqual(['  Main Menu!s ', -1, [true, false], { '34,0': { text: '@CENTER@' } }]);
    project.commitEdit();
    project.undo();
    await settle(project); // an undo draws the cells again after it
    expect([shows(project), mark(project), project.codes]).toEqual(before);
    project.redo();
    await settle(project);
    expect([shows(project), project.codes]).toEqual(['  Main Menu!s ', { '34,0': { text: '@CENTER@' } }]);
    project.backspaceAt(45, 0, INK);
    expect([shows(project), project._recentered, project.codes]).toEqual(['   Main Menu! ', 1, { '35,0': { text: '@CENTER@' } }]);
    project.backspaceAt(45, 0, INK);
    expect([shows(project), project._recentered, project.codes]).toEqual(['   Main Menu  ', 0, { '35,0': { text: '@CENTER@' } }]);
    project.commitEdit();
  });

  test('the Text tool\'s cursor follows the text when typing centers its row again', async () => {
    const { project, workspace } = await centered();
    app = createApp({ setup() { useTextTool(project, workspace, null); return () => null; } }).use(pinia).use(i18n);
    app.mount(document.createElement('div'));
    workspace.editorTab = 'output';
    workspace.setActiveTool('text');
    workspace.textCursor = { col: 44, row: 0 };
    const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('!');
    expect([workspace.textCursor, project.codes]).toEqual([{ col: 45, row: 0 }, { '35,0': { text: '@CENTER@' } }]);
    press('s'); // 11 long: it moves one left, and the cursor with it
    expect([workspace.textCursor, project.codes, shows(project)]).toEqual([{ col: 45, row: 0 }, { '34,0': { text: '@CENTER@' } }, '  Main Menu!s ']);
    press('Backspace');
    expect([workspace.textCursor, project.codes]).toEqual([{ col: 45, row: 0 }, { '35,0': { text: '@CENTER@' } }]);
    project.commitEdit();
  });

  test('typing that centers a row again keeps a code on it in its colors, on the base and on Layer 1', async () => {
    for (const layer of ['base', 'edit']) {
      const { project } = await synchronetApp();
      await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
      await project.openArtFile(new File(['@CENTER@\x01H\x01CMain \x01Y@FileNoun@ menu'], 'menu.msg'), { layer });
      await settle(project);
      const code = () => project.laidCodes.rows.get(0).flatMap(({ parts }) => parts).find(({ text }) => text === '@FileNoun@');
      const colors = () => {
        const { fg, bg } = project.callersView(project.cells)[code().at];
        return [code().at, fg.hex ?? fg, bg.hex ?? bg];
      };
      const sent = [];
      const written = async () => {
        await project.exportFile(solverRef(SYNCHRONET, 'ctrl-a'), { filename: 'menu', deliver: (blob) => sent.push(blob) });
        return String.fromCharCode(...new Uint8Array(await sent.at(-1).arrayBuffer())).replaceAll('\x01', '^A');
      };
      expect(colors()).toEqual([38, '#ffff55', '#000000']);
      project.useLayer(layer);
      expect(project.typeAt(47, 0, '!', { fg: '#ffff55' }, { mode: 'insert' })).toBe(true);
      project.commitEdit();
      expect([colors(), project._recentered]).toEqual([[37, '#ffff55', '#000000'], -1]);
      expect(await written()).toContain('Main ^AY@FileNoun@ menu!');
    }
  });

  test('an artist\'s typing on a centered row doesn\'t center it again: the codes are the host\'s', async () => {
    const { project } = await centered();
    project.continueAsArtist({ send: () => {}, me: 'me' });
    toastMessage.value = null;
    project.typeAt(44, 0, '!', INK);
    project.typeAt(45, 0, 's', INK);
    expect([shows(project), project._recentered, project.codes, toastMessage.value]).toEqual(['   Main Menu!s', 0, { '35,0': { text: '@CENTER@' } }, null]);
    project.commitEdit();
    project._sharing = null;
  });

  test('a centered row with frames isn\'t re-centered, and says nothing', async () => {
    const { project } = await centered();
    project.addFrame();
    toastMessage.value = null;
    project.typeAt(44, 0, '!', INK);
    project.typeAt(45, 0, 's', INK);
    project.commitEdit();
    expect([shows(project), project._recentered, project.codes, toastMessage.value]).toEqual(['   Main Menu!s', 0, { '35,0': { text: '@CENTER@' } }, null]);
  });

  // R19 against every layer: a menu opened as a .msg onto the base (or by Edit artwork onto Layer 1), 80 columns.
  async function opened(text, layer = 'base') {
    const { project } = await synchronetApp();
    await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
    await project.openArtFile(new File([text], 'menu.msg'), { layer });
    await settle(project);
    return project;
  }
  const refusedStep = (project, step, expected) => {
    const before = [project.cellsOf('edit'), project.baseRecords, project.codes, project.history.version];
    toastMessage.value = null;
    expect([step(), project.cellsOf('edit'), project.baseRecords, project.codes, project.history.version, project._stroke, toastMessage.value])
      .toEqual([expected, ...before, null, t('codes.cellTaken')]);
  };

  test('R19: a code goes with the cells it sits on, and typing that would land a character in it, a hidden layer\'s too, is refused', async () => {
    const project = await opened('AB @FileNoun@ scan'); // the base holds the code's cells
    project.useLayer('edit');
    type(project, 0, 0, 'x');
    const pins = project.baseRecords.pins;
    expect(project.typeAt(0, 0, 'y', INK, { mode: 'insert' })).toBe(true); // Layer 1's shift leaves the base's code
    expect(project.typeAt(0, 0, 'y', INK, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect([project.codes, project.baseRecords.pins]).toEqual([{ '3,0': { text: '@FileNoun@' } }, pins]);
    refusedStep(project, () => project.typeAt(0, 0, 'y', INK, { mode: 'insert' }), null); // x would land in its cells
    // On the base, the code goes with its cells, and a hidden layer's character in the way counts.
    const hidden = await opened('AB @FileNoun@');
    const layer2 = hidden.addLayer('cells', 'edit');
    hidden.useLayer(layer2);
    type(hidden, 7, 0, 'Z');
    hidden.setLayerHidden(layer2, true);
    hidden.useLayer('base');
    refusedStep(hidden, () => hidden.typeAt(0, 0, 'y', INK, { mode: 'insert' }), null); // @FileNoun@ at 4 would cover Z at 7
    // By Edit artwork the code's cells are Layer 1's: typing before it there moves it.
    const edited = await opened('AB @FileNoun@ scan', 'edit');
    edited.useLayer('edit');
    expect(edited.typeAt(0, 0, 'y', INK, { mode: 'insert' })).toBe(true);
    edited.commitEdit();
    expect(edited.codes).toEqual({ '4,0': { text: '@FileNoun@' } });
  });

  test('R19: a line put in or taken out that would land a character in a code\'s cells is refused, on Layer 1 and on the base', async () => {
    // The menu on the base's line 1, Layer 1's Q above its @FileNoun@: the code goes with the base's cells, so it stays.
    const project = await opened('\r\nAB @FileNoun@ scan');
    project.useLayer('edit');
    type(project, 4, 0, 'Q');
    refusedStep(project, () => project.insertLine(0), false);
    expect(project.insertLine(1)).toBe(true); // at the menu's line, below Q: nothing lands
    // A line taken out above Layer 1's letter brings it up into the code's cells.
    const below = await opened('P @FileNoun@ scan\r\n@CENTER@Main Menu');
    below.useLayer('edit');
    type(below, 3, 1, 'Q');
    refusedStep(below, () => below.deleteLine(0), false);
    // The menu on Layer 1 by Edit artwork, the base's Q above it.
    const base = await opened('\r\nAB @FileNoun@ scan', 'edit');
    base.useLayer('base');
    type(base, 4, 0, 'Q');
    refusedStep(base, () => base.insertLine(0), false);
  });

  test('with frames a laid code doesn\'t follow typing, a column step or a line step, so one that would push into it is refused', async () => {
    const { project } = await drawing();
    project.useLayer('base'); // the base's art is every frame's
    type(project, 0, 0, 'AB');
    expect(project.setCode(2, 0, '@FileNoun@')).toBe(true);
    project.addFrame();
    refusedStep(project, () => project.typeAt(0, 0, 'x', INK, { mode: 'insert' }), null); // B would land in its cells
    expect(project.typeAt(7, 0, 'y', INK, { mode: 'insert' })).toBe(true); // after the code, as before
    project.commitEdit();
    expect([project.codes, project.baseRecords.pins.get('7,0')]).toEqual([{ '2,0': { text: '@FileNoun@' } }, 'y']);
    // A column or line step that would land a character in it is refused too: the base's B, and Layer 1's Q a line below.
    refusedStep(project, () => project.insertColumn(0), false);
    project.useLayer('edit');
    type(project, 3, 1, 'Q');
    refusedStep(project, () => project.deleteLine(0), false);
  });

  test('a code no layer holds is the layer in use\'s: typing, a column step and a line step carry it, a bare one at column 0 too', async () => {
    const { project } = await createTestApp();
    await project.setBlankCanvas({ withLayer: true, cols: 24, rows: 8 });
    await settle(project);
    type(project, 0, 1, 'AB');
    expect(project.setCode(4, 1, '@FileNoun@')).toBe(true); // two empty cells before it, and none holds its own
    expect([3, 4].map((col) => project.editCellAt(col, 1)).concat(project.baseRecords.pins.size)).toEqual([undefined, undefined, 0]);
    const steps = [
      [() => project.typeAt(0, 1, 'x', INK, { mode: 'insert' }) && (project.commitEdit(), true), '5,1'],
      [() => project.deleteAt(2, 1, { mode: 'insert' }) && (project.commitEdit(), true), '3,1'],
      [() => project.insertColumn(0), '5,1'],
      [() => project.insertLine(0), '4,2'],
    ];
    for (const [step, at] of steps) {
      expect(step()).toBe(true);
      expect(Object.keys(project.codes)).toEqual([at]);
      for (const [move, place] of [['undo', '4,1'], ['redo', at], ['undo', '4,1']]) {
        project[move]();
        expect(Object.keys(project.codes)).toEqual([place]);
      }
    }
    // A bare code at column 0 on an empty line goes with its line when one's put in above it (Alt+Up).
    expect(project.setCode(0, 2, '@FileNoun@')).toBe(true);
    expect(project.insertLine(0)).toBe(true);
    expect(Object.keys(project.codes).sort()).toEqual(['0,3', '4,2']);
    project.undo();
    expect(Object.keys(project.codes).sort()).toEqual(['0,2', '4,1']);
  });

  test('a code\'s cell held by more than one layer is the topmost\'s: typing on it moves the code, on the base under it leaves it', async () => {
    const project = await opened('AB @FileNoun@ scan'); // the base holds the code's cells, 3 to 6
    project.useLayer('edit');
    project.writeEditCells([3, 4, 5, 6].map((col) => ({ col, row: 0, attrs: { char: ' ', fg: '#ff0000' } }))); // and Layer 1 too, in red
    project.commitEdit();
    expect(project.typeAt(0, 0, 'y', INK, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect(project.codes).toEqual({ '4,0': { text: '@FileNoun@' } });
    project.undo();
    project.useLayer('base');
    expect(project.typeAt(0, 0, 'z', INK, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect([project.codes, project.baseRecords.pins.get('0,0'), project.baseRecords.pins.get('9,0')]).toEqual([{ '3,0': { text: '@FileNoun@' } }, 'z', 's']);
  });

  test('a hidden layer holds a code\'s cell only when no layer that shows does: with Layer 1 hidden, typing on the base under it moves the code', async () => {
    const project = await opened('AB @FileNoun@ scan'); // the base holds the code's cells, 3 to 6
    project.useLayer('edit');
    project.writeEditCells([3, 4, 5, 6].map((col) => ({ col, row: 0, attrs: { char: ' ', fg: '#ff0000' } }))); // and Layer 1 too
    project.commitEdit();
    project.setLayerHidden('edit', true);
    project.useLayer('base');
    expect(project.typeAt(0, 0, 'z', INK, { mode: 'insert' })).toBe(true);
    project.commitEdit();
    expect([project.codes, project.baseRecords.pins.get('0,0')]).toEqual([{ '4,0': { text: '@FileNoun@' } }, 'z']);
  });

  test('Partial typing at a code\'s first cell moves the code when the layer in use holds the cell, by a paint block too', async () => {
    const { project } = await posRow();
    project.paintStroke([{ x: 2, y: 2, alpha: 1 }, { x: 2, y: 3, alpha: 1 }], '#00ff00', { blockChars: true }); // Half-block's ▄
    project.commitEdit();
    expect(isPaintBlock(project.editCellAt(2, 1))).toBe(true);
    expect(project.setCode(2, 1, '@FileNoun@')).toBe(true);
    expect(project.typeAt(2, 1, 'x', INK, { mode: 'partial' })).toBe(true);
    project.commitEdit();
    expect([project.codes['3,1'], project.editCellAt(2, 1).char]).toEqual([{ text: '@FileNoun@' }, 'x']);
  });
});
