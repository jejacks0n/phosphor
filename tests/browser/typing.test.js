// Typing at the Text tool's cursor (useTextTool's typeAtCursor and typeText): what fits on the grid,
// and how runs of typing and pastes become undo steps.
import { test, expect, vi, onTestFinished } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { setActivePinia } from 'pinia';
import { i18n } from '@/i18n';
import { createTestApp, loadImage, settle, frames } from '../support/app.js';
import AnsiEditor from '@/components/AnsiEditor.vue';
import EditWorkspace from '@/components/EditWorkspace.vue';
import ControlPanel from '@/components/ControlPanel.vue';
import SidePanel, { sidePanelPull } from '@/components/SidePanel.vue';
import { settingsPull } from '@/composables/useDrawerSwipes';
import { typeText, typeAtCursor } from '@/composables/useTextTool';
import text from '@/tools/text';
import { cellIndex } from '@/lib/Cells';

const COLS = 20, ROWS = 20; // 10 character rows

async function blank() {
  const { project, workspace, pinia } = await createTestApp();
  await loadImage(project, '/tests/fixtures/images/gradient.png', { cols: COLS, rows: ROWS });
  workspace.editFgColor = '#ffffff';
  workspace.editBgColor = '#000000';
  return { project, workspace, pinia };
}

// Row r's edit cells as characters, '.' where there's none.
const edited = (project, r) => Array.from({ length: COLS }, (_, c) => project.editCellAt(c, r)?.char ?? '.').join('');

// Row r as characters, with a wide character's trail shown as '>'.
const line = (project, r) => Array.from({ length: COLS }, (_, c) => {
  const cell = project.cells[cellIndex(c, r, COLS)];
  return cell.wide === 'trail' ? '>' : cell.char;
}).join('');

const typeAll = (project, workspace, chars) => { for (const ch of chars) typeAtCursor(project, workspace, ch); };

test('a paste drops the lines that have no row left, instead of piling them onto the last row', async () => {
  const { project, workspace } = await blank();
  const last = ROWS / 2 - 1;
  workspace.textCursor = { col: 0, row: last - 1 };
  typeText(project, workspace, 'AAAA\nBBBB\nCC');
  expect(edited(project, last - 1).slice(0, 4)).toBe('AAAA');
  expect(edited(project, last).slice(0, 4)).toBe('BBBB');
});

test('a paste is its own undo step, even right after typing', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 0, row: 0 };
  typeAll(project, workspace, 'ab');
  typeText(project, workspace, 'XYZ'); // within the typing pause
  typeAll(project, workspace, 'c');
  project.undo();
  expect(edited(project, 0).slice(0, 6)).toBe('abXYZ.');
  project.undo();
  expect(edited(project, 0).slice(0, 6)).toBe('ab....');
});

test('a click elsewhere with the Text tool ends the run of typing (two undo steps)', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 0, row: 0 };
  typeAll(project, workspace, 'ab');
  text.begin({ project, workspace }, { x: 0, y: 6 }); // the cell at column 0, row 3
  text.end();
  expect(workspace.textCursor).toEqual({ col: 0, row: 3 });
  typeAll(project, workspace, 'cd');
  project.undo();
  expect(edited(project, 0).slice(0, 2)).toBe('ab');
  expect(edited(project, 3).slice(0, 2)).toBe('..');
});

test('insert mode: typing at the cursor before a wide character pushes it whole', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 0, row: 0 };
  typeText(project, workspace, 'a漢b');
  workspace.typingMode = 'insert';
  workspace.textCursor = { col: 1, row: 0 };
  typeAtCursor(project, workspace, 'x');
  expect(line(project, 0).slice(0, 5)).toBe('ax漢>b');
});

// The three typing modes (workspace.typingMode, docs/characters.md): Overwrite replaces the cell; Insert pushes the
// row's characters and its paint along; Partial pushes the characters and leaves the paint where it is (docs/model.md R1).
const RED_PAINT = { r: 255, g: 0, b: 0, a: 1 };
const paintedCols = (project, r) => Array.from({ length: COLS }, (_, c) => c).filter((c) => project.paintLayer.pixelAt(c, 2 * r));

test.each([['insert', [6, 5, 4]], ['partial', [5, 5, 5]]])('%s mode: typing, Backspace and Delete move the characters after the cursor, and the paint goes to %j', async (mode, [typed, backspaced, deleted]) => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 2, row: 0 };
  typeAll(project, workspace, 'ab');
  project.paintEditPixels([{ x: 5, y: 0, r: 255, g: 0, b: 0, alpha: 1 }, { x: 5, y: 1, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  expect(project.typeAt(2, 0, 'x', { fg: '#ffffff' }, { mode })).toBe(true);
  project.commitEdit();
  expect(edited(project, 0).slice(0, 7)).toBe('..xab..');
  expect(paintedCols(project, 0)).toEqual([typed]);
  expect(project.paintLayer.pixelAt(typed, 1)).toMatchObject(RED_PAINT);
  expect(project.backspaceAt(3, 0, { fg: '#ffffff' }, { mode })).toBe(1);
  project.commitEdit();
  expect(edited(project, 0).slice(0, 7)).toBe('..ab...');
  expect(paintedCols(project, 0)).toEqual([backspaced]);
  project.deleteAt(2, 0, { mode });
  project.commitEdit();
  expect(edited(project, 0).slice(0, 7)).toBe('..b....');
  expect(paintedCols(project, 0)).toEqual([deleted]);
  project.undo(); // the Delete
  project.undo(); // the Backspace
  project.undo(); // the typed x: the row and its paint as they were
  expect(edited(project, 0).slice(0, 7)).toBe('..ab...');
  expect(paintedCols(project, 0)).toEqual([5]);
});

test('insert mode moves a paint block and a frozen cell with their paint, and pushes the last cell off the row', async () => {
  const { project } = await blank();
  project.paintEditPixels([4, COLS - 1].flatMap((x) => [{ x, y: 0, r: 255, g: 0, b: 0, alpha: 1 }, { x, y: 1, r: 255, g: 0, b: 0, alpha: 1 }]));
  project.writeEditCells([{ col: 4, row: 0, attrs: { char: '▄' } }]);
  project.commitEdit();
  project.setEditCells(new Map([...project.editCells, [`${COLS - 2},0`, Object.freeze({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true })]]), [`${COLS - 2},0`]);
  project.commitEdit();
  project.typeAt(1, 0, 'x', { fg: '#ffffff' }, { mode: 'insert' });
  project.commitEdit();
  expect(project.editCellAt(5, 0)).toEqual({ char: '▄' }); // the block, over its paint
  expect(project.editCellAt(4, 0)).toBeUndefined();
  expect(project.editCellAt(COLS - 1, 0)).toEqual({ char: '%', fg: '#ff0000', bg: '#ffffff', frozen: true });
  expect(paintedCols(project, 0)).toEqual([5]); // the last column's paint went off the row
});

test('overwrite mode: typing replaces the cell and moves nothing; Delete pulls the characters, not the paint', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 2, row: 0 };
  typeAll(project, workspace, 'ab');
  project.paintEditPixels([{ x: 5, y: 0, r: 255, g: 0, b: 0, alpha: 1 }]);
  project.commitEdit();
  project.typeAt(2, 0, 'x', { fg: '#ffffff' });
  project.commitEdit();
  expect(edited(project, 0).slice(0, 5)).toBe('..xb.');
  project.deleteAt(2, 0);
  project.commitEdit();
  expect(edited(project, 0).slice(0, 5)).toBe('..b..');
  expect(paintedCols(project, 0)).toEqual([5]);
});

test('the Insert key goes from Overwrite to Insert to Partial and back', async () => {
  const { workspace } = await blank();
  const seen = [workspace.typingMode];
  for (let k = 0; k < 3; k++) { workspace.cycleTypingMode(); seen.push(workspace.typingMode); }
  expect(seen).toEqual(['overwrite', 'insert', 'partial', 'overwrite']);
});

// A space has no ink: typing one sets the cell's background and leaves the foreground it had (docs/characters.md).
test('a typed space, and the space Backspace leaves, take the background and no foreground', async () => {
  const { project } = await blank();
  const ATTRS = { fg: '#ff0000', bg: '#0000ff', fgIndex: 9, bgIndex: 12 };
  project.typeAt(2, 0, ' ', ATTRS);
  project.typeAt(3, 0, '\u00a0', ATTRS); // a no-break space is as empty
  project.typeAt(5, 0, 'A', { fg: '#00ff00' });
  project.typeAt(5, 0, ' ', ATTRS); // over a letter: its foreground stays, unseen
  project.typeAt(8, 0, 'B', ATTRS);
  expect(project.backspaceAt(9, 0, ATTRS)).toBe(1);
  project.commitEdit();
  expect(project.editCellAt(2, 0)).toEqual({ char: ' ', bg: '#0000ff', bgIndex: 12 });
  expect(project.editCellAt(3, 0)).toEqual({ char: '\u00a0', bg: '#0000ff', bgIndex: 12 });
  expect(project.editCellAt(5, 0)).toEqual({ char: ' ', fg: '#00ff00', bg: '#0000ff', bgIndex: 12 });
  expect(project.editCellAt(8, 0)).toEqual({ char: ' ', fg: '#ff0000', bg: '#0000ff', fgIndex: 9, bgIndex: 12 }); // B's own, kept
});

test('Delete in overwrite mode removes a cell typed in the same run', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 0, row: 0 };
  typeAll(project, workspace, 'abc');
  project.deleteAt(1, 0);
  expect(edited(project, 0).slice(0, 3)).toBe('ac.');
});

test('a grid resize right after typing leaves the typing undoable', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 0, row: 0 };
  typeAll(project, workspace, 'abc');
  project.cols = COLS + 4; // within the typing pause
  project.render();
  await new Promise((r) => setTimeout(r, 50));
  project.ensureLayer();
  project.undo(); // the size first: it's a step of its own
  expect(project.cols).toBe(COLS);
  expect(project.editCellAt(0, 0)?.char).toBe('a');
  project.undo();
  expect(project.editCellAt(0, 0)).toBeUndefined();
});

test('undo puts the cursor back where the undone typing started', async () => {
  const { project, workspace } = await blank();
  workspace.textCursor = { col: 2, row: 1 };
  typeAll(project, workspace, 'Hello');
  expect(workspace.textCursor).toEqual({ col: 7, row: 1 });
  project.undo();
  expect(edited(project, 1).slice(2, 7)).toBe('.....');
  expect(workspace.textCursor).toEqual({ col: 2, row: 1 });
  // Left typing (Escape), undo doesn't bring the cursor back, nor the keys to typing; T comes back where it started.
  project.redo();
  [workspace.lastTextCursor, workspace.textCursor] = [workspace.textCursor, null];
  project.undo();
  expect(edited(project, 1).slice(2, 7)).toBe('.....');
  expect(workspace.textCursor).toBeNull();
  expect(workspace.lastTextCursor).toEqual({ col: 2, row: 1 });
  project.redo();
  expect(edited(project, 1).slice(2, 7)).toBe('Hello');
  expect(workspace.textCursor).toBeNull();
});

// A touch screen's own keyboard: the typing pad's Keyboard button focuses the ANSI view's textarea in its own click
// (a phone opens the keyboard for nothing later), and that keyboard's Backspace and Enter, which may come as edits of the
// field with no key to read, do the keys' work. A press on the art keeps it; another tool shuts it.
async function typingView(...more) {
  const { project, workspace, pinia } = await blank();
  workspace.editorTab = 'output';
  const host = Object.assign(document.createElement('div'), { style: 'position: fixed; left: 0; top: 0; width: 400px; height: 400px; display: flex; flex-direction: column' });
  document.body.append(host);
  const app = createApp({ setup: () => () => [h(AnsiEditor), ...more.map((c) => h(c))] }).use(pinia).use(i18n);
  app.mount(host);
  await settle(project);
  await frames(2);
  return { project, workspace, host, app, pinia };
}

test('the typing pad\'s Keyboard button opens a touch screen\'s keyboard on the cursor; its Backspace and Enter type, a press on the art keeps it', async () => {
  const { project, workspace, host, app } = await typingView();
  try {
    workspace.typingPadOpen = true;
    workspace.setActiveTool('text');
    workspace.textCursor = { col: 2, row: 1 };
    await nextTick();
    const field = host.querySelector('[data-text-input]'), button = host.querySelector('[data-pad="keyboard"]');
    button.click();
    expect(workspace.softKeyboard).toBe(true);
    expect(document.activeElement).toBe(field); // in the click, not after it
    expect(field.inputMode).toBe('text');
    await nextTick();
    expect(button.getAttribute('aria-pressed')).toBe('true');

    field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'A', bubbles: true }));
    expect(edited(project, 1).slice(2, 3)).toBe('A');
    const edit = (inputType) => {
      const e = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
      field.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(edit('deleteContentBackward')).toBe(true);
    expect(workspace.textCursor).toEqual({ col: 2, row: 1 });
    expect(edited(project, 1).slice(2, 3)).not.toBe('A');
    expect(edit('insertLineBreak')).toBe(true);
    expect(workspace.textCursor).toEqual({ col: 0, row: 2 });

    const art = host.querySelector('article').getBoundingClientRect();
    host.querySelector('article').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0, clientX: art.left + 5, clientY: art.top + 5 }));
    expect(document.activeElement).toBe(field);
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: art.left + 5, clientY: art.top + 5 }));

    workspace.setActiveTool('brush');
    await new Promise((resolve) => setTimeout(resolve, 10)); // past typing's watch
    expect(workspace.softKeyboard).toBe(false);
    expect(document.activeElement).not.toBe(field);

    workspace.setActiveTool('text');
    await nextTick();
    host.querySelector('[data-pad="keyboard"]').click();
    expect(workspace.softKeyboard).toBe(true);
    app.unmount(); // another tab: the view goes, and the keyboard with it
    expect(workspace.softKeyboard).toBe(false);
  } finally {
    if (app._instance) app.unmount();
    host.remove();
  }
});

// A phone's drawer swiped open or shut settles after the finger is up, with no press under way: it doesn't take the focus
// from typing (the settings' first control, the side panel's »), so the keyboard stays up, as with ☰ or « tapped. With
// reduced motion a swipe settles as it's let go, here while this test's Pinia is the active one (the drawers find the
// store as they settle, and an earlier test's leftover work can make its own active over a settle's 400 ms).
test('a drawer swiped open or shut with the keyboard up leaves it up', async () => {
  const { workspace, host, app, pinia } = await typingView(ControlPanel, SidePanel);
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => (query === '(prefers-reduced-motion: reduce)' ? { matches: true } : media(query)));
  onTestFinished(() => vi.restoreAllMocks());
  try {
    workspace.typingPadOpen = true;
    workspace.setActiveTool('text');
    workspace.textCursor = { col: 2, row: 1 };
    await nextTick();
    const field = host.querySelector('[data-text-input]');
    host.querySelector('[data-pad="keyboard"]').click();
    expect(workspace.softKeyboard).toBe(true);
    const swipe = async (drawer, open, shown) => {
      setActivePinia(pinia);
      drawer.pull(open ? drawer.size() * 0.75 : drawer.size() * 0.25);
      drawer.release(0);
      expect(shown()).toBe(open);
      await new Promise((resolve) => setTimeout(resolve, 10)); // past typing's watch and a focus handed on
      expect(document.activeElement).toBe(field);
      expect(workspace.softKeyboard).toBe(true);
    };
    await swipe(settingsPull, true, () => workspace.settingsOpen);
    await swipe(settingsPull, false, () => workspace.settingsOpen);
    await swipe(sidePanelPull, true, () => workspace.sidePanelOpen);
    await swipe(sidePanelPull, false, () => workspace.sidePanelOpen);
  } finally {
    app.unmount();
    host.remove();
  }
});

// A finger's tap on the art with the Text tool opens it too, in the touch's end, where it placed the cursor. With
// another tool, a tap opens nothing.
test('a finger\'s tap on the art with the Text tool places the cursor and opens the keyboard; with the Pencil it doesn\'t', async () => {
  const { workspace, host, app } = await typingView();
  try {
    const art = host.querySelector('article'), field = host.querySelector('[data-text-input]');
    const tap = () => {
      const box = host.querySelector('.display').getBoundingClientRect(); // the cells
      const touch = new Touch({ identifier: 1, target: art, clientX: box.left + 30, clientY: box.top + 40 });
      art.dispatchEvent(new TouchEvent('touchstart', { touches: [touch], changedTouches: [touch], bubbles: true, cancelable: true }));
      art.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touch], bubbles: true, cancelable: true }));
    };
    workspace.setActiveTool('pencil');
    tap();
    expect(workspace.softKeyboard).toBe(false);

    workspace.setActiveTool('text');
    const before = workspace.textCursor;
    tap();
    expect(workspace.textCursor).not.toEqual(before);
    expect(workspace.softKeyboard).toBe(true);
    expect(document.activeElement).toBe(field); // in the touch's end
    expect(field.inputMode).toBe('text');
  } finally {
    app.unmount();
    host.remove();
  }
});

// The typing pad's arrows move the cursor as the arrow keys do, and one held repeats, as a key does, until it's let go.
// Folded, the pad is one button that opens it.
test('the typing pad: its arrows move the cursor, one held repeats until let go; it folds to one button and opens again', async () => {
  const { workspace, host, app } = await typingView();
  try {
    workspace.typingPadOpen = false;
    workspace.setActiveTool('text');
    workspace.textCursor = { col: 2, row: 1 };
    await nextTick();
    const pad = (id) => host.querySelector(`[data-pad="${id}"]`);
    expect(pad('right')).toBeNull();
    pad('open').click();
    await nextTick();
    expect(workspace.typingPadOpen).toBe(true);

    const down = (id) => pad(id).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    const up = (id) => pad(id).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    down('down');
    up('down');
    down('left');
    up('left');
    expect(workspace.textCursor).toEqual({ col: 1, row: 2 });

    // The repeat on the test's clock: on the page's, a loaded run's timers fire late, and a hold of 600 ms saw no repeat.
    vi.useFakeTimers();
    onTestFinished(() => vi.useRealTimers());
    down('right');
    vi.advanceTimersByTime(600); // past the repeat's start (400 ms), a step each 80 ms after it
    up('right');
    const held = workspace.textCursor.col;
    expect(held).toBe(4); // from 1: the press, then the repeats at 480 and 560 ms
    vi.advanceTimersByTime(200);
    expect(workspace.textCursor.col).toBe(held); // let go: no more
    vi.useRealTimers();

    pad('fold').click();
    await nextTick();
    expect(workspace.typingPadOpen).toBe(false);
    expect(pad('open')).not.toBeNull();
  } finally {
    app.unmount();
    host.remove();
  }
});

// A touch screen's button over the art, on every art view whatever the tool: outside Edit Mode it opens the command list,
// and in Edit Mode it's the typing pad, with Commands among its keys. The setting off takes it away.
async function overTheArt() {
  const { project, workspace, pinia } = await blank();
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp(EditWorkspace).use(pinia).use(i18n);
  app.mount(host);
  await settle(project);
  const pad = (id) => host.querySelector(`[data-pad="${id}"]`);
  const keys = () => [...host.querySelectorAll('[data-pad]')].map((el) => el.dataset.pad);
  return { workspace, host, pad, keys, gone: () => { app.unmount(); host.remove(); } };
}

test('the button over the art opens the command list outside Edit Mode, with any tool, on PIXEL, ANSI and VECTOR', async () => {
  const { workspace, pad, keys, gone } = await overTheArt();
  try {
    for (const tab of ['input', 'output', 'vector']) {
      workspace.editorTab = tab;
      workspace.setActiveTool(tab === 'vector' ? 'vselect' : 'hand');
      await nextTick();
      expect(keys(), tab).toEqual(['commands']);
      expect(pad('commands').getAttribute('aria-label')).toBe('Commands');
      pad('commands').click();
      expect(workspace.commandListOpen, tab).toBe(true);
      workspace.commandListOpen = false;
    }
  } finally {
    gone();
  }
});

test('the start screen has the button too: Commands, whatever tool is kept, and none with the setting off', async () => {
  const { project, workspace, pinia } = await createTestApp();
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp(EditWorkspace).use(pinia).use(i18n);
  app.mount(host);
  try {
    workspace.editorTab = 'output';
    workspace.setActiveTool('text'); // kept for ANSI, but there's no drawing to type in
    await nextTick();
    expect(project.image).toBeFalsy();
    const keys = () => [...host.querySelectorAll('[data-pad]')].map((el) => el.dataset.pad);
    expect(keys()).toEqual(['commands']);
    host.querySelector('[data-pad="commands"]').click();
    expect(workspace.commandListOpen).toBe(true);
    workspace.touchButton = false;
    await nextTick();
    expect(keys()).toEqual([]);
  } finally {
    app.unmount();
    host.remove();
  }
});

test('in Edit Mode the pad keeps its keys and adds Commands', async () => {
  const { workspace, pad, keys, gone } = await overTheArt();
  try {
    workspace.editorTab = 'output';
    workspace.typingPadOpen = false;
    workspace.setActiveTool('text');
    await nextTick();
    expect(keys()).toEqual(['open']);
    pad('open').click();
    await nextTick();
    expect(keys().sort()).toEqual(['commands', 'down', 'fold', 'keyboard', 'left', 'right', 'up']);
    workspace.setActiveTool('hand'); // out of Edit Mode: Commands alone, the pad still open for coming back
    await nextTick();
    expect(keys()).toEqual(['commands']);
    workspace.setActiveTool('text');
    await nextTick();
    expect(keys()).toHaveLength(7);
    workspace.softKeyboard = true;
    pad('commands').click();
    expect(workspace.commandListOpen).toBe(true);
    expect(workspace.typingPadOpen).toBe(true); // the pad as it was, under the list
    await nextTick();
    workspace.softKeyboard = false; // the list's field took the focus, and the keyboard with it (useTextTool's onFocusOut)
    workspace.commandListOpen = false;
    await nextTick();
    expect(workspace.softKeyboard).toBe(true); // closed: the keyboard's back for typing

    pad('commands').click();
    await nextTick();
    workspace.softKeyboard = false;
    workspace.setActiveTool('hand'); // a command that leaves Edit Mode: no keyboard to give back
    workspace.commandListOpen = false;
    await nextTick();
    expect(workspace.softKeyboard).toBe(false);
  } finally {
    gone();
  }
});

test('an arrow held as Edit Mode ends stops moving the cursor', async () => {
  const { workspace, pad, gone } = await overTheArt();
  try {
    workspace.editorTab = 'output';
    workspace.typingPadOpen = true;
    workspace.setActiveTool('text');
    workspace.textCursor = { col: 2, row: 1 };
    await nextTick();
    pad('right').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    workspace.setActiveTool('hand'); // the arrow goes with Edit Mode, never let go
    await nextTick();
    const at = workspace.textCursor?.col;
    await new Promise((resolve) => setTimeout(resolve, 600)); // past the repeat's start
    expect(workspace.textCursor?.col).toBe(at);
  } finally {
    gone();
  }
});

test('the setting off takes the button over the art away', async () => {
  const { workspace, keys, gone } = await overTheArt();
  try {
    workspace.touchButton = false;
    for (const tab of ['input', 'output', 'vector']) {
      workspace.editorTab = tab;
      await nextTick();
      expect(keys(), tab).toEqual([]);
    }
    workspace.editorTab = 'output';
    workspace.setActiveTool('text');
    await nextTick();
    expect(keys()).toEqual([]);
  } finally {
    gone();
  }
});
