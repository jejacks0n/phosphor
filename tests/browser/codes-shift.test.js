// A drawing's kept codes and its color list follow the cells they come before when an edit shifts them (src/lib/codes.js:
// rowShifted, linesMoved, cropped), inside that edit's undo step: Insert typing, Backspace, lines inserted and deleted,
// Crop. A kind turned on inside an edit (keepKindOn) is in its step too. The official Synchronet plugin is on, as a code
// set is asked of it and a .msg opened through it.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { readArtFile } from '@/lib/ArtFile';

let pinia = null;
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the registry outlives a Pinia
  pinia = null;
  vi.restoreAllMocks(); // ownHangMark's
});

// An app with Synchronet on.
async function synchronetApp() {
  await ownDatabase('phosphor-plugins', 'codes-shift')(); // before any store is made
  ownHangMark('codes-shift');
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
