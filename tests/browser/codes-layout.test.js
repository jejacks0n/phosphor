// A placeholder or a code's text that changes a record's width moves the rest of its row (setCodeAndValues in
// store/project/codes.js, through relay in store/project/shared.js): up to the next @POS:@, which takes up the
// difference, in every cells layer and the base, as one undo step, or refused with nothing changed.
import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { rectShape } from '@/document/shapes.js';

const INK = { fg: '#aaaaaa' };

let pinia = null; // the test's, with Synchronet on: dropped after it, as the registry outlives a Pinia
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'codes-layout')(); // before any store is made
  ownHangMark('codes-layout');
});
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  pinia = null;
  vi.restoreAllMocks();
});

// An app with the Synchronet plugin on, which opens a .msg and keeps a Ctrl-A code typed.
async function app() {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the test's last app
  const made = await createTestApp();
  ({ pinia } = made);
  await onSynchronet({ pinia });
  return made;
}

// A menu opened as a .msg: its art on the base, its @-codes laid out, and Layer 1 ('edit') above it, empty.
async function menu(text) {
  const { project, workspace } = await app();
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
  await project.openArtFile(new File([text], 'menu.msg'));
  await settle(project);
  return { project, workspace };
}
const baseRow = (project, row = 0, to = 24) => Array.from({ length: to }, (_, col) => project.baseRecords.pins.get(`${col},${row}`) ?? '.').join('');
const layerRow = (project, row = 0, to = 24, id = 'edit') => Array.from({ length: to }, (_, col) => project.cellsOf(id).get(`${col},${row}`)?.char ?? '.').join('');
const painted = (project, col, row = 0, id = 'edit') => !!project.paintOf(id)?.hasPaintIn({ c0: col, r0: row, c1: col, r1: row });
const state = (project) => [baseRow(project), layerRow(project), painted(project, 7), painted(project, 8), project.codes, project.codeValues, project.colorCodes];

// Layer 1 with a mark on the space before "scan" and paint on its s, and a color record on each of those cells and on |.
function marked(project) {
  project.typeAt(6, 0, 'X', INK);
  project.commitEdit();
  project.paintStroke([{ x: 7, y: 0, alpha: 1 }, { x: 7, y: 1, alpha: 1 }], '#ff0000');
  project.commitEdit();
  project.colorCodes = '6,0|04 19,0|07';
}

test('a longer placeholder moves the row to the next @POS@, in every layer, with its paint and color records', async () => {
  const { project } = await menu('P @FileNoun@ scan@POS:20@|');
  marked(project);
  expect(state(project)).toEqual(['P      scan        |    ', '......X.................', true, false, { '2,0': { text: '@FileNoun@' }, '11,0': { text: '@POS:20@' } }, {}, '6,0|04 19,0|07']);
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(true);
  expect(state(project)).toEqual(['P       scan       |    ', '.......X................', false, true, { '2,0': { text: '@FileNoun@' }, '12,0': { text: '@POS:20@' } }, { FileNoun: 'Files' }, '7,0|04 19,0|07']);
});

test('a shorter one closes it up', async () => {
  const { project } = await menu('P @FileNoun@ scan@POS:20@|');
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Fi' })).toBe(true);
  expect([baseRow(project), project.codes]).toEqual(['P    scan          |    ', { '2,0': { text: '@FileNoun@' }, '9,0': { text: '@POS:20@' } }]);
});

test('no POS after it moves the rest of the row, past a code that takes no cells', async () => {
  const { project } = await menu('P @FileNoun@ scan\x01,|');
  expect([baseRow(project), project.codes]).toEqual(['P      scan|            ', { '2,0': { text: '@FileNoun@' }, '11,0': { text: '^A,' } }]);
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(true);
  expect([baseRow(project), project.codes]).toEqual(['P       scan|           ', { '2,0': { text: '@FileNoun@' }, '12,0': { text: '^A,' } }]);
});

test('a centered row centers again', async () => {
  const { project } = await menu('@CENTER@Main @FileNoun@ menu');
  expect([baseRow(project, 0, 48).slice(30), project.codes]).toEqual(['   Main      menu ', { '33,0': { text: '@CENTER@' }, '38,0': { text: '@FileNoun@' } }]);
  expect(project.setCodeAndValues(38, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(true);
  expect([baseRow(project, 0, 48).slice(30), project.codes]).toEqual(['  Main       menu ', { '32,0': { text: '@CENTER@' }, '37,0': { text: '@FileNoun@' } }]);
});

test('refused at the edge, with nothing changed; what a move leaves at the edge is blank', async () => {
  const { project } = await menu('P @FileNoun@ scan');
  project.typeAt(78, 0, 'Z', INK);
  project.commitEdit();
  const version = project.history.version;
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(true); // Z to the last column
  expect(project.cellsOf('edit').get('79,0')?.char).toBe('Z');
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Fil' })).toBe(true); // and back two
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Disks' })).toBe(true); // the cells it left are blank
  const before = [baseRow(project, 0, 80), project.cellsOf('edit'), project.codes, project.codeValues];
  expect(project.history.version).toBe(version + 3);
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Drives' })).toBe('noRoom');
  expect([baseRow(project, 0, 80), project.cellsOf('edit'), project.codes, project.codeValues, project.history.version]).toEqual([...before, version + 3]);
  expect(project.setCode(2, 0, '@FileNoun@^A,')).toBe(true); // a change that moves nothing still goes
  project.undo();
  expect([baseRow(project, 0, 80), project.cellsOf('edit'), project.codes, project.codeValues]).toEqual(before);
});

test('the edge is each layer that moves: a hidden layer\'s mark refuses, a vector shape doesn\'t, and the line refused on is kept', async () => {
  const { project } = await menu('A\r\nB\r\nC\r\nP @FileNoun@ scan');
  expect(project.addShape(rectShape(76, 6, 80, 8, { fill: '#ff0000' }))).toBeTruthy(); // over line 3's last cells, under Layer 1: it doesn't move
  project.typeAt(79, 3, 'Z', INK);
  project.commitEdit();
  project.setLayerHidden('edit', true);
  const before = [baseRow(project, 3), project.cellsOf('edit'), project.codes, project.codeValues];
  expect(project.setCodeAndValues(2, 3, '@FileNoun@', { FileNoun: 'Files' })).toBe('noRoom');
  expect([baseRow(project, 3), project.cellsOf('edit'), project.codes, project.codeValues, project._refusedRow]).toEqual([...before, 3]);
  project.undo(); // the Z goes
  expect(project.setCodeAndValues(2, 3, '@FileNoun@', { FileNoun: 'Files' })).toBe(true);
  expect([baseRow(project, 3), project._refusedRow]).toEqual(['P       scan            ', null]);
});

test('the base\'s own art at the edge refuses, a space written there doesn\'t', async () => {
  for (const [end, result] of [[' ', true], ['|', 'noRoom']]) {
    const { project } = await menu(`P @FileNoun@ scan${' '.repeat(68)}${end}`);
    expect(project.baseRecords.pins.get('79,0')).toBe(end);
    expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(result);
  }
});

test('a record pushed past the edge is refused when no art moves too', async () => {
  const { project } = await app();
  await project.setBlankCanvas({ withLayer: true, cols: 40, rows: 6 });
  await settle(project);
  expect(project.setCode(35, 0, '@FileNoun@')).toBe(true);
  expect(project.setCode(39, 0, '@X@')).toBe(true);
  const before = [project.codes, project.codeValues, project.history.version];
  expect(before[0]).toEqual({ '35,0': { text: '@FileNoun@' }, '39,0': { text: '@X@' } });
  expect(project.setCodeAndValues(35, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe('noRoom');
  expect([project.codes, project.codeValues, project.history.version, project._refusedRow]).toEqual([...before, 0]);
});

test('the layers\' memories of what typing pushed past the edge stay their own', async () => {
  const { project } = await menu('P @FileNoun@ scan');
  expect(project.editId).toBe('edit');
  project.typeAt(78, 0, 'Q', INK);
  project.typeAt(79, 0, 'R', INK);
  project.commitEdit();
  project.shiftCells(0, 70, 2, { paint: true }); // Insert typing pushes Q and R off Layer 1
  project.commitEdit();
  const edge = () => [layerRow(project, 0, 80).slice(76), baseRow(project, 0, 80).slice(76)];
  expect(edge()).toEqual(['....', '    ']);
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Fil' })).toBe(true);
  expect(edge()).toEqual(['...Q', '    ']);
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Fi' })).toBe(true);
  expect(edge()).toEqual(['..QR', '    ']);
});

test('a placeholder a drawing can\'t hold is refused, with nothing changed', async () => {
  const { project } = await menu('P @FileNoun@ scan');
  const before = [baseRow(project), project.codes, project.codeValues, project.history.version];
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'a@b' })).toBe('refused');
  expect([baseRow(project), project.codes, project.codeValues, project.history.version, project._refusedRow]).toEqual([...before, null]);
});

test('a blank canvas has room, a code that opens a row turns its kind on in that step, and one that moves nothing is a settings step, as before', async () => {
  const { project } = await app();
  await project.setBlankCanvas({ withLayer: true, cols: 20, rows: 6 });
  await settle(project);
  [...'P scan'].forEach((char, i) => project.typeAt(i, 0, char, INK));
  project.commitEdit();
  expect(project.setCode(2, 0, '^A,')).toBe(true);
  expect([project.history.last.settingsOnly, project.codeKinds]).toEqual([true, 'ctrlA']);
  expect(project.setCode(1, 0, '@FileNoun@')).toBe(true); // added: the row opens for it
  expect([layerRow(project, 0, 12), project.codes, project.codeKinds]).toEqual(['P.... scan..', { '1,0': { text: '@FileNoun@' }, '6,0': { text: '^A,' } }, 'ctrlA at']);
  project.undo();
  expect([layerRow(project, 0, 12), project.codes, project.codeKinds]).toEqual(['P scan......', { '2,0': { text: '^A,' } }, 'ctrlA']);
});

test('every line a placeholder reaches moves, or none does', async () => {
  const { project } = await menu('P @FileNoun@ scan\r\nQ @FileNoun@ list');
  project.typeAt(79, 1, 'Z', INK);
  project.commitEdit();
  const rows = () => [baseRow(project, 0), baseRow(project, 1), project.codes, project.codeValues];
  const before = rows();
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe('noRoom');
  expect(rows()).toEqual(before);
  project.undo(); // the Z goes
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(true);
  expect(rows()).toEqual(['P       scan            ', 'Q       list            ', { '2,0': { text: '@FileNoun@' }, '2,1': { text: '@FileNoun@' } }, { FileNoun: 'Files' }]);
  project.undo();
  expect(rows()).toEqual(before);
});

test('refused with frames', async () => {
  const { project } = await menu('P @FileNoun@ scan');
  project.addFrame();
  expect(project.frames.length).toBe(2);
  const before = [baseRow(project), project.codes, project.codeValues];
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe('frames');
  expect([baseRow(project), project.codes, project.codeValues]).toEqual(before);
});

test('refused over an art layer\'s ink, and inside an art layer a change that moves nothing is still a step, and typing at a code\'s first cell is refused', async () => {
  const { project, workspace } = await menu('P @FileNoun@ scan');
  project.addLayer('vector', 'edit');
  project.typeAt(30, 0, 'H', INK);
  project.commitEdit();
  workspace.selection = { c0: 30, r0: 0, c1: 30, r1: 0 };
  const key = project.makeArtLayer();
  expect(key).toBeTruthy();
  const before = [baseRow(project), project.codes, project.codeValues];
  expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe('art');
  expect([baseRow(project), project.codes, project.codeValues]).toEqual(before);
  expect(project.enterArt(key)).toBe(true);
  const inside = [new Map(project.editCells), project.codes];
  expect([project.typeAt(2, 0, 'x', INK, { mode: 'insert' }), project.editCells, project.codes]).toEqual([null, ...inside]); // the records don't move in here (R19)
  expect(project.setCode(10, 0, '^A,')).toBe(true);
  expect(project.codes['10,0']).toEqual({ text: '^A,' });
  project.undo();
  expect(project.codes['10,0']).toBe(undefined);
});

test('undo puts every layer back, the records and the placeholders with them, and redo again', async () => {
  const { project } = await menu('P @FileNoun@ scan@POS:20@|');
  marked(project);
  const before = state(project);
  project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' });
  const after = state(project);
  project.undo();
  expect(state(project)).toEqual(before);
  project.redo();
  expect(state(project)).toEqual(after);
});

test('a drag closes one row and opens another, one step', async () => {
  const { project } = await menu('P @FileNoun@ scan|\r\nQ list|');
  const before = [baseRow(project, 0), baseRow(project, 1), project.codes];
  expect(before).toEqual(['P      scan|            ', 'Q list|                 ', { '2,0': { text: '@FileNoun@' } }]);
  project._refusedRow = 4; // as a refusal before it left it
  expect([project.moveCode({ col: 2, row: 0 }, { col: 200, row: 0 }), project._refusedRow]).toEqual([false, null]); // off the grid
  expect(project.moveCode({ col: 2, row: 0 }, { col: 2, row: 1 })).toBe(true);
  expect([baseRow(project, 0), baseRow(project, 1), project.codes]).toEqual(['P  scan|                ', 'Q     list|             ', { '2,1': { text: '@FileNoun@' } }]);
  project.undo();
  expect([baseRow(project, 0), baseRow(project, 1), project.codes]).toEqual(before);
});

test('in a room only the host', async () => {
  const { project } = await menu('P @FileNoun@ scan');
  project.startSharing({ send: () => {}, role: 'artist', me: 'mine' });
  try {
    expect(project.setCodeAndValues(2, 0, '@FileNoun@', { FileNoun: 'Files' })).toBe(undefined);
    expect([baseRow(project), project.codeValues]).toEqual(['P      scan             ', {}]);
  } finally {
    project.stopSharing();
  }
});
