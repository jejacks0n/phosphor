// A drawing's kept codes follow the cells they come before when an edit shifts them (src/lib/codes.js: rowShifted,
// linesMoved, cropped), inside that edit's undo step: Insert typing, Backspace, lines inserted and deleted, Crop. The
// official Synchronet plugin is on, as a code set is asked of it and a .msg opened through it.
import { test, expect, afterEach, vi } from 'vitest';
import { createTestApp } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';

let pinia = null;
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the registry outlives a Pinia
  pinia = null;
  vi.restoreAllMocks(); // ownHangMark's
});

async function drawing() {
  await ownDatabase('phosphor-plugins', 'codes-shift')(); // before any store is made
  ownHangMark('codes-shift');
  const made = await createTestApp();
  ({ pinia } = made);
  await onSynchronet({ pinia });
  const { project, workspace } = made;
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 }); // 6 grid rows are 3 lines
  return { project, workspace };
}
const type = (project, col, row, text) => { [...text].forEach((char, i) => project.typeAt(col + i, row, char, { fg: '#aaaaaa' })); project.commitEdit(); };

test('typing in Insert mode carries a chip with its cell, and undo and redo put it back each time', async () => {
  const { project } = await drawing();
  project.setCodeKind('synchronet');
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
  project.setCodeKind('synchronet');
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
  project.setCodeKind('synchronet');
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
  project.setCodeKind('synchronet');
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
  project.setCodeKind('synchronet');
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
  project.setCodeKind('synchronet');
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

test('a host\'s shift undone after the host became an artist leaves the list to the new host', async () => {
  const { project } = await drawing();
  project.setCodeKind('synchronet');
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
