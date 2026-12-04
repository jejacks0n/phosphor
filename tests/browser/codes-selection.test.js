// A selection carries its codes (docs/layers.md, Codes): moved, nudged or dragged, cut and pasted, copied and pasted,
// stamped or deleted, the codes on its cells go with them, in the same undo step (src/store/project/selection.js). A code
// is in a selection when its place is in the selection's cells and it belongs to a layer the selection takes: the
// topmost shown layer holding its cell, or the layer in use when none does (codeHolder in src/store/project/shared.js).
// An artist's selection holding a code doesn't move, cut, delete, rotate or resize, nor does one in a drawing with
// frames. The official Synchronet plugin is on, as a .msg is opened through it.
import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, markRaw } from 'vue';
import { createTestApp, settle } from '../support/app.js';
import { SYNCHRONET, onSynchronet } from '../support/pluginSolvers.js';
import { ownDatabase } from '../support/socialDatabase.js';
import { ownHangMark } from '../support/ownHangMark.js';
import { usePluginStore } from '@/store/PluginStore';
import { solverRef } from '@/plugins/solvers';
import { charRowsOf } from '@/lib/Cells';
import { masked } from '@/lib/selectionMask';
import { closeToast, toastMessage, TOAST_MS } from '@/composables/useToast';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import select from '@/tools/select';
import { t } from '@/i18n';
import { flatBlock } from '@/store/project/selection.js';
import { decodeBlock, encodeBlock } from '@/composables/clipboard';
import { clipboardHtml, readClipboardHtml } from '@/lib/clipboardBlocks';
import { MOST_CODES_JSON, codeEntrySize, codesSize } from '@/lib/codes';

let pinia = null; // the test's last app's, with Synchronet on: dropped after it, as the registry outlives a Pinia
beforeEach(async () => {
  await ownDatabase('phosphor-plugins', 'codes-selection')(); // before any store is made
  ownHangMark('codes-selection');
});
afterEach(() => {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET);
  pinia = null;
  vi.restoreAllMocks();
});

// An app with the Synchronet plugin on, which opens a .msg and keeps a Ctrl-A code set.
async function app() {
  if (pinia) usePluginStore(pinia).dropScript(SYNCHRONET); // the test's last app
  const made = await createTestApp();
  ({ pinia } = made);
  await onSynchronet({ pinia });
  return made;
}

// A menu opened as a .msg, 80 columns and 4 lines: line 0 is P @FileNoun@ scan in cyan and yellow with a kept ^AP after
// scan, then two blank lines and end. By Edit artwork (layer 'edit') every cell of it is Layer 1's; onto the base, the
// base's pins.
async function menu(layer = 'edit') {
  const { project, workspace } = await app();
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
  await project.openArtFile(new File(['\x01H\x01CP @FileNoun@ \x01Yscan\x01P\r\n\r\n\r\nend'], 'menu.msg'), { layer });
  await settle(project);
  project.codeValues = { FileNoun: 'Disk' };
  return { project, workspace };
}
const LINE = { c0: 0, r0: 0, c1: 79, r1: 0 };
const START = { '2,0': { text: '@FileNoun@' }, '11,0': { text: '^AP' } };
const DOWN = { '2,2': { text: '@FileNoun@' }, '11,2': { text: '^AP' } };
// What a caller sees from col on line row, and the first cell's colors there.
const seen = (project, row, col = 0, to = 12) => {
  const cells = project.callersView(project.cells).slice(row * project.cols + col, row * project.cols + to);
  return [cells.map(({ char }) => char).join(''), cells[2 - col]?.fg?.hex ?? cells[2 - col]?.fg];
};
const ctrlA = async (project) => {
  const sent = [];
  await project.exportFile(solverRef(SYNCHRONET, 'ctrl-a'), { filename: 'menu', deliver: (blob) => sent.push(blob) });
  return String.fromCharCode(...new Uint8Array(await sent[0].arrayBuffer())).split('\x1a')[0].replaceAll('\x01', '^A');
};
// Each step undone, redone and undone again, the codes as before and after it each time.
const undoRedo = (project, before, after) => {
  for (const [step, codes] of [['undo', before], ['redo', after], ['undo', before]]) {
    project[step]();
    expect(project.codes).toEqual(codes);
  }
};

test('a menu line on Layer 1 moved two lines down takes its codes, the placeholder showing there in the code\'s colors', async () => {
  const { project } = await menu();
  expect([project.codes, seen(project, 0), seen(project, 2)]).toEqual([START, ['P Disk scan ', '#55ffff'], ['            ', '#aaaaaa']]);
  expect(project.moveSelection(LINE, ['edit'], 0, 2)).toEqual({ c0: 0, r0: 2, c1: 79, r1: 2 });
  expect([project.codes, seen(project, 2), seen(project, 0)[0].includes('Disk')]).toEqual([DOWN, ['P Disk scan ', '#55ffff'], false]);
  expect(project.laidCodes.rows.has(0)).toBe(false);
  undoRedo(project, START, DOWN);
});

test('on the base, a kept ^AP and a laid code go with the base\'s cells', async () => {
  const { project } = await menu('base');
  expect(project.codes).toEqual(START);
  expect(project.moveSelection(LINE, ['base'], 0, 2)).toEqual({ c0: 0, r0: 2, c1: 79, r1: 2 });
  expect([project.codes, seen(project, 2)]).toEqual([DOWN, ['P Disk scan ', '#55ffff']]);
  undoRedo(project, START, DOWN);
});

test('nudges move the codes, and two moves of one float are one step from where it started', async () => {
  const { project } = await menu();
  let rect = project.floatSelection(LINE, ['edit'], 0, 1);
  expect(project.codes).toEqual({ '2,1': { text: '@FileNoun@' }, '11,1': { text: '^AP' } });
  rect = project.floatSelection(rect, ['edit'], 0, 1);
  expect([rect, project.codes]).toEqual([{ c0: 0, r0: 2, c1: 79, r1: 2 }, DOWN]);
  undoRedo(project, START, DOWN);
  // Nudged left, the line's own text crosses where the code's cells were and keeps its characters.
  project.floatSelection(LINE, ['edit'], -2, 0);
  expect([project.codes, seen(project, 0, 0, 9)]).toEqual([{ '0,0': { text: '@FileNoun@' }, '9,0': { text: '^AP' } }, ['Disk scan', '#55ffff']]);
  expect(project.cellsOf('edit').get('5,0').char).toBe('s');
});

test('a code moved off the grid goes, and undo brings it back', async () => {
  const { project } = await menu();
  expect(project.moveSelection({ c0: 0, r0: 0, c1: 79, r1: 1 }, ['edit'], 0, -1)).toEqual({ c0: 0, r0: 0, c1: 79, r1: 0 });
  expect(project.codes).toEqual({});
  undoRedo(project, START, {});
});

test('a code moved onto another record joins it', async () => {
  const { project } = await menu();
  expect([project.setCode(11, 2, '^A,'), project.codes['11,2']]).toEqual([true, { text: '^A,' }]);
  const before = project.codes;
  project.moveSelection(LINE, ['edit'], 0, 2);
  expect(project.codes).toEqual({ '2,2': { text: '@FileNoun@' }, '11,2': { text: '^A,^AP' } });
  undoRedo(project, before, project.codes);
});

test('cut and pasted, the codes move; copied and pasted, they are copied, and the Ctrl-A export holds both; a stamp copies them too', async () => {
  const cut = (await menu()).project;
  const block = cut.copySelection(LINE, ['edit']);
  cut.deleteSelection(LINE, ['edit']);
  expect(cut.codes).toEqual({});
  cut.pasteSelection(block, 0, 2);
  expect([cut.codes, seen(cut, 2)]).toEqual([DOWN, ['P Disk scan ', '#55ffff']]);
  undoRedo(cut, {}, DOWN);
  cut.undo();
  expect(cut.codes).toEqual(START);

  const { project } = await menu();
  project.pasteSelection(project.copySelection(LINE, ['edit']), 0, 2);
  expect(project.codes).toEqual({ ...START, ...DOWN });
  const bytes = await ctrlA(project);
  expect(bytes.split('\r\n').filter((line) => line.includes('@FileNoun@') && line.includes('^AP'))).toHaveLength(2);
  undoRedo(project, START, { ...START, ...DOWN });

  const stamped = (await menu()).project;
  const landed = stamped.stampSelection(LINE, ['edit']);
  expect(stamped.codes).toEqual(START); // left where it is, not doubled
  stamped.floatSelection(landed, ['edit'], 0, 2);
  expect(stamped.codes).toEqual({ ...START, ...DOWN });
  undoRedo(stamped, START, { ...START, ...DOWN });
});

test('a paste\'s codes ride its float, and a paste into another drawing brings them, from another tab too', async () => {
  const { project } = await menu();
  const block = project.copySelection(LINE, ['edit']);
  const rect = project.pasteSelection(block, 0, 1);
  expect(project.codes).toEqual({ ...START, '2,1': { text: '@FileNoun@' }, '11,1': { text: '^AP' } });
  project.floatSelection(rect, ['edit'], 0, 1);
  expect(project.codes).toEqual({ ...START, ...DOWN });
  project.undo();
  expect(project.codes).toEqual({ ...START, '2,1': { text: '@FileNoun@' }, '11,1': { text: '^AP' } });
  project.undo();
  expect(project.codes).toEqual(START);

  const other = (await createTestApp()).project;
  await other.setBlankCanvas({ withLayer: true, cols: 40, rows: 6 });
  await settle(other);
  const pasted = [{ '2,1': { text: '@FileNoun@' }, '11,1': { text: '^AP' } }, 'ctrlA at'];
  other.pasteSelection(block, 0, 1);
  expect([other.codes, other.codeKinds]).toEqual(pasted);
  other.undo();
  expect([other.codes, other.codeKinds]).toEqual([{}, '']);
  other.redo();
  expect([other.codes, other.codeKinds]).toEqual(pasted);

  // Another tab's paste reads the block from the system clipboard's HTML, as Copy writes it (composables/clipboard.js).
  const far = (await createTestApp()).project;
  await far.setBlankCanvas({ withLayer: true, cols: 40, rows: 6 });
  await settle(far);
  const { phosphor } = readClipboardHtml(clipboardHtml({ phosphor: encodeBlock(flatBlock(block), 'copy') }));
  far.pasteSelection(await decodeBlock(phosphor), 0, 1);
  expect([far.codes, far.codeKinds]).toEqual(pasted);
  far.undo();
  expect([far.codes, far.codeKinds]).toEqual([{}, '']);
});

test('a paste turns on the kinds of the codes that land, not of one off the grid', async () => {
  const { project } = await menu();
  const block = project.copySelection(LINE, ['edit']);
  const narrow = (await createTestApp()).project;
  await narrow.setBlankCanvas({ withLayer: true, cols: 8, rows: 6 });
  await settle(narrow);
  narrow.pasteSelection(block, 0, 1); // its ^AP at column 11
  expect([narrow.codes, narrow.codeKinds]).toEqual([{ '2,1': { text: '@FileNoun@' } }, 'at']);
});

test('a float whose codes would be more than a drawing holds says so once and keeps them with the block, set down where it lands with room', async () => {
  const { project } = await menu();
  const block = project.copySelection(LINE, ['edit']);
  const big = (await createTestApp()).project;
  await big.setBlankCanvas({ withLayer: true, cols: 80, rows: 80 });
  await settle(big);
  // ^APs far from row 1, as many as leave room for one more on row 1 at a column under 10 and no more.
  const filler = {};
  let size = codesSize({}) + codeEntrySize('5,1', '^AP');
  for (let row = 10; row < 40; row++) {
    for (let col = 10; col < 80 && size + codeEntrySize(`${col},${row}`, '^AP') <= MOST_CODES_JSON; col++) {
      filler[`${col},${row}`] = Object.freeze({ text: '^AP' });
      size += codeEntrySize(`${col},${row}`, '^AP');
    }
  }
  big.codes = filler;
  const timers = vi.spyOn(window, 'setTimeout');
  try {
    closeToast();
    let rect = big.pasteSelection(block, -6, 1); // its @FileNoun@ off the grid, its ^AP at 5,1
    expect(big.codes).toEqual({ ...filler, '5,1': { text: '^AP' } });
    for (const dc of [6, 1]) { // both would land: too many
      rect = big.floatSelection(rect, ['edit'], dc, 0);
      expect([big.codes, toastMessage.value]).toEqual([filler, t('codes.full')]);
    }
    expect(timers.mock.calls.filter(([, ms]) => ms === TOAST_MS).length).toBe(1);
    big.floatSelection(rect, ['edit'], -6, 0); // the @FileNoun@ off the grid again, the ^AP at 6,1
    expect(big.codes).toEqual({ ...filler, '6,1': { text: '^AP' } });
    big.undo();
    expect(big.codes).toEqual({ ...filler, '5,1': { text: '^AP' } });
  } finally {
    timers.mockRestore();
  }
});

test('Delete takes the codes with the cells', async () => {
  const { project } = await menu();
  project.deleteSelection(LINE, ['edit']);
  expect(project.codes).toEqual({});
  undoRedo(project, START, {});
});

test('a masked selection that leaves a code\'s cell out leaves the code', async () => {
  const { project } = await menu();
  const mask = new Uint8Array(project.cols * charRowsOf(project.rows));
  for (const col of [0, 7, 8, 9, 10]) mask[col] = 1; // P and scan
  const sel = masked(markRaw({ view: 'output', width: project.cols, height: charRowsOf(project.rows), mask }));
  project.moveSelection(sel, ['edit'], 0, 2);
  expect([project.codes, project.cellsOf('edit').get('7,2').char]).toEqual([START, 's']);
  project.undo();
  expect([project.codes, project.cellsOf('edit').get('7,0').char, project.cellsOf('edit').get('7,2')?.char]).toEqual([START, 's', ' ']);
  project.redo();
  expect([project.codes, project.cellsOf('edit').get('7,2').char]).toEqual([START, 's']);
});

test('a selection on Layer 1 over a code the base holds leaves the code and moves Layer 1\'s cells', async () => {
  const { project } = await menu('base');
  project.typeAt(0, 0, 'X', { fg: '#ffffff' });
  project.commitEdit();
  const moved = () => [project.codes, project.cellsOf('edit').get('0,2')?.char, project.cellsOf('edit').has('0,0')];
  project.moveSelection(LINE, ['edit'], 0, 2);
  expect(moved()).toEqual([START, 'X', false]);
  project.undo();
  expect(moved()).toEqual([START, undefined, true]);
  project.redo();
  expect(moved()).toEqual([START, 'X', false]);
});

test('an artist\'s move, cut or Delete of a selection holding a code is refused, and an artist\'s paste brings no code', async () => {
  const { project } = await menu();
  const block = project.copySelection(LINE, ['edit']);
  project.continueAsArtist({ send: () => {}, me: 'me' });
  try {
    for (const step of [() => project.floatSelection(LINE, ['edit'], 0, 2), () => project.moveSelection(LINE, ['edit'], 0, 2), () => project.deleteSelection(LINE, ['edit'])]) {
      const before = [project.editCells, project.codes, project.history.version];
      toastMessage.value = null;
      step();
      expect([project.editCells, project.codes, project.history.version, project._float ?? null, toastMessage.value]).toEqual([...before, null, t('codes.hostOnly')]);
    }
    project.pasteSelection(block, 0, 2);
    expect([project.codes, project.cellsOf('edit').get('7,2').char]).toEqual([START, 's']);
  } finally {
    project._sharing = null;
  }
});

test('with frames a move, cut or Delete of a selection holding a code is refused, and a paste brings its codes', async () => {
  const { project } = await menu();
  const block = project.copySelection(LINE, ['edit']);
  project.addFrame();
  for (const step of [() => project.floatSelection(LINE, ['edit'], 0, 2), () => project.deleteSelection(LINE, ['edit'])]) {
    const before = [project.editCells, project.codes, project.history.version];
    toastMessage.value = null;
    step();
    expect([project.editCells, project.codes, project.history.version, toastMessage.value]).toEqual([...before, t('codes.framesSelection')]);
  }
  project.pasteSelection(block, 0, 2);
  expect(project.codes).toEqual({ ...START, ...DOWN });
  undoRedo(project, START, { ...START, ...DOWN });
});

// A code no layer holds, on an empty canvas with a dab of the Brush's paint on Layer 1: a selection around it has no
// characters, so it rotates and resizes, and a flip of it changes something.
async function bare() {
  const { project } = await app();
  await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
  await settle(project);
  project.paintStroke([{ x: 0, y: 0, alpha: 1 }], '#00ff00');
  project.commitEdit();
  project.setCode(2, 1, '^AP');
  return project;
}
const BOX = { c0: 0, r0: 0, c1: 5, r1: 2 };

test('for an artist and with frames, rotating or resizing a selection holding a code is refused; a flip leaves the code, and moving or deleting the flipped block is refused', async () => {
  for (const [why, refuse] of [['codes.framesSelection', (project) => project.addFrame()], ['codes.hostOnly', (project) => project.continueAsArtist({ send: () => {}, me: 'me' })]]) {
    const project = await bare();
    refuse(project);
    try {
      expect(project.hasCharacters(BOX, ['edit'])).toBe(false);
      for (const step of [() => project.turnSelection(BOX, ['edit'], 'cw'), () => project.scaleSelection(BOX, ['edit'], { c0: 0, r0: 0, w: 8, px: 6 })]) {
        const before = [project.codes, project.history.version];
        toastMessage.value = null;
        expect(step()).toBe(BOX);
        expect([project.codes, project.history.version, project._float ?? null, toastMessage.value]).toEqual([...before, null, t(why)]);
      }
      const flipped = project.turnSelection(BOX, ['edit'], 'h');
      expect(project.codes).toEqual({ '2,1': { text: '^AP' } }); // a flip keeps a code's place in the selection
      for (const step of [() => project.floatSelection(flipped, ['edit'], 1, 0), () => project.deleteSelection(flipped, ['edit'])]) {
        const before = [project.codes, project.history.version];
        toastMessage.value = null;
        step();
        expect([project.codes, project.history.version, toastMessage.value], why).toEqual([...before, t(why)]);
      }
    } finally {
      project._sharing = null;
    }
  }
});

test('a pasted block\'s codes ride a Rotate and a resize at their places from its top-left corner', async () => {
  const project = await bare();
  const pasted = { '2,1': { text: '^AP' }, '8,1': { text: '^AP' } };
  for (const step of [(rect) => project.turnSelection(rect, ['edit'], 'cw'), (rect) => project.scaleSelection(rect, ['edit'], { c0: 6, r0: 0, w: 3, px: 4 })]) {
    const landed = step(project.pasteSelection(project.copySelection(BOX, ['edit']), 6, 0));
    expect([landed === null, project.codes]).toEqual([false, pasted]);
    project.undo(); // the Rotate or resize, back to the paste as it was pasted
    expect(project.codes).toEqual(pasted);
    project.undo();
    expect(project.codes).toEqual({ '2,1': { text: '^AP' } });
  }
});

test('a floating block is judged by the codes it lifted: after a flip hands the code\'s cell to the base, moving, rotating or deleting it is still refused', async () => {
  const onFirstFrame = (project) => {
    project.addFrame();
    project.showFrame(0);
  };
  for (const [why, refuse] of [['codes.framesSelection', onFirstFrame], ['codes.hostOnly', (project) => project.continueAsArtist({ send: () => {}, me: 'me' })]]) {
    // Half-block's ▄ on Layer 1 over the base's b at 2,1, and a code there: Layer 1's, so a selection of Layer 1 lifts
    // it. The ▄ is paint, so the block rotates.
    const { project } = await app();
    await project.setBlankCanvas({ withLayer: true, cols: 12, rows: 6 });
    await settle(project);
    project.useLayer('base');
    project.typeAt(2, 1, 'b', { fg: '#aaaaaa' });
    project.commitEdit();
    project.useLayer('edit');
    project.paintStroke([{ x: 2, y: 2, alpha: 1 }, { x: 2, y: 3, alpha: 1 }], '#00ff00', { blockChars: true });
    project.commitEdit();
    project.setCode(2, 1, '^AP');
    refuse(project);
    try {
      const flipped = project.turnSelection(BOX, ['edit'], 'h');
      expect([project.codes, project.cellsOf('edit').get('3,1')?.char, project.cellsOf('edit').has('2,1')]).toEqual([{ '2,1': { text: '^AP' } }, '▄', false]);
      for (const step of [() => project.floatSelection(flipped, ['edit'], 1, 0), () => project.turnSelection(flipped, ['edit'], 'cw'), () => project.deleteSelection(flipped, ['edit'])]) {
        const before = [project.editCells, project.codes, project.history.version];
        toastMessage.value = null;
        step();
        expect([project.editCells, project.codes, project.history.version, toastMessage.value], why).toEqual([...before, t(why)]);
      }
    } finally {
      project._sharing = null;
    }
  }
});

test('a drag refused for its codes says so once, however many moves it makes', async () => {
  const { project, workspace } = await menu();
  project.addFrame();
  workspace.pickLayer('edit');
  workspace.selection = { ...LINE };
  const version = project.history.version, ctx = { project, workspace, view: 'output' };
  const at = (col, row) => ({ x: col + 0.5, y: 2 * row + 1 });
  const timers = vi.spyOn(window, 'setTimeout');
  try {
    closeToast();
    select.begin(ctx, at(2, 0), {});
    for (const row of [1, 2, 3]) select.move(ctx, at(2, row - 1), at(2, row));
    select.end(ctx);
    const shown = timers.mock.calls.filter(([, ms]) => ms === TOAST_MS).length; // each toast that goes away sets one
    expect([project.codes, project.history.version, toastMessage.value, shown]).toEqual([START, version, t('codes.framesSelection'), 1]);
  } finally {
    timers.mockRestore();
  }
});

test('a Cut refused for its codes copies nothing', async () => {
  const { project, workspace } = await menu();
  project.addFrame();
  Object.assign(workspace, { editorTab: 'output', clipboard: null });
  workspace.pickLayer('edit');
  workspace.selection = { ...LINE };
  const copied = vi.spyOn(document, 'execCommand');
  const app = createApp({ setup() { useKeyboardShortcuts(project, workspace); return () => null; } });
  app.mount(document.createElement('div'));
  try {
    const before = [project.editCells, project.codes, project.history.version];
    closeToast();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', metaKey: true, ctrlKey: true, cancelable: true }));
    await settle(project);
    expect([project.editCells, project.codes, project.history.version, workspace.clipboard, copied.mock.calls.length, toastMessage.value])
      .toEqual([...before, null, 0, t('codes.framesSelection')]);
  } finally {
    app.unmount();
    copied.mockRestore();
  }
});
