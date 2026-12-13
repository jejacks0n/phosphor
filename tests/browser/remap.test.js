// Settings > Keyboard's rules (remap.js): which commands can change, the keys refused and why, a clash with another
// command's key, and a swap.
import { test, expect, afterEach } from 'vitest';
import { createTestApp } from '../support/app.js';
import { commandById, toolCommands } from '@/lib/commands';
import { keysOf, resetKeys } from '@/lib/keyChanges';
import { clashesOf, refusal, remappableRows, swapKey, trySetKey } from '@/lib/remap';

afterEach(() => { resetKeys(undefined, { mac: true }); resetKeys(undefined, { mac: false }); });
const brushOf = (project) => toolCommands('output', project).find((c) => c.id === 'tool.brush');

test('no remappable command\'s default key clashes with another\'s, on a Mac or off one', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  const rows = remappableRows(project);
  expect(rows.map(({ id }) => id)).toEqual(expect.arrayContaining(['file.save', 'tool.brush', 'tool.pen', 'tool.pencil']));
  expect(rows.some(({ id }) => id === 'tool.amount' || id === 'select.all' || id === 'tab.keptFromBrowser')).toBe(false);
  for (const mac of [true, false]) {
    for (const row of remappableRows(project, { mac })) {
      for (const key of keysOf(row, { mac })) expect(clashesOf(row, key, { mac, project }).map(({ id }) => id), `${mac} ${row.id} ${key}`).toEqual([]);
    }
  }
});

test('a key is refused when it\'s fixed, the browser\'s or the desktop menu\'s, or bare for a command of chords', () => {
  const save = commandById('file.save'), help = commandById('general.help');
  expect(refusal(save, 'KeyS')?.path).toBe('preferences.keys.refused.needsChord');
  expect(refusal(save, 'Shift+KeyS')?.path).toBe('preferences.keys.refused.needsChord');
  expect(refusal(save, 'Alt+Mod+KeyS', { mac: true })).toBe(null); // off a Mac, Ctrl+Alt is AltGr (below)
  expect(refusal(help, 'KeyH')).toBe(null);
  expect(refusal(help, 'Mod+KeyW', { desktop: false })?.path).toBe('preferences.keys.refused.browser');
  expect(refusal(help, 'Mod+KeyH', { desktop: true, mac: true })?.path).toBe('preferences.keys.refused.menu');
  expect(refusal(help, 'Mod+KeyH', { desktop: false, mac: true })).toBe(null);
  for (const key of ['Mod+KeyC', 'Escape', 'ArrowUp', 'Shift+ArrowLeft', 'Alt+ArrowDown', 'F5', 'Ctrl+Shift+F3', 'Alt+Enter', ' ']) {
    expect(refusal(help, key, { desktop: true })?.path, key).toBe('preferences.keys.refused.fixed');
  }
  expect(refusal(help, 'Ctrl+ArrowUp', { mac: false })).toBe(null); // the color steps' key: only fixed keys exactly
  expect(refusal(help, 'Mod+ArrowUp', { mac: true })?.path).toBe('preferences.keys.refused.fixed');
  expect(refusal(help, 'E')).toBe(null); // a fixed row's bare letter (E deletes a selection) is shared by context
});

test('a command\'s own default is never refused as fixed: What\'s this? goes back to F1, which no other command can have', async () => {
  const { project } = await createTestApp();
  const whatsThis = commandById('help.whatsThis'), mac = false;
  expect(trySetKey(whatsThis, 'Shift+F2', { replacing: 'F1', mac, project })).toEqual({ done: true });
  expect(keysOf(whatsThis, { mac })).toEqual(['Shift+F2']);
  expect(trySetKey(whatsThis, 'F1', { replacing: 'Shift+F2', mac, project })).toEqual({ done: true });
  expect(keysOf(whatsThis, { mac })).toEqual(['F1']);
  expect(refusal(commandById('general.help'), 'F1')?.path).toBe('preferences.keys.refused.fixed');
});

test('a key another command has is a clash, settled by a swap; one nobody has is added', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  const brush = brushOf(project), openBg = commandById('colors.openBg'), mac = true;
  expect(trySetKey(brush, 'Alt+KeyB', { replacing: 'B', mac, project })).toEqual({ clashes: [openBg] });
  expect(keysOf(brush, { mac })).toEqual(['B']);
  swapKey(brush, 'Alt+KeyB', [openBg], { replacing: 'B', mac });
  expect(keysOf(brush, { mac })).toEqual(['Alt+KeyB']);
  expect(keysOf(openBg, { mac })).toEqual([]); // a bare B would be refused it: it gets nothing in Alt+B's place

  const exported = commandById('file.export');
  expect(trySetKey(exported, 'Alt+Mod+KeyE', { mac, project })).toEqual({ done: true });
  expect(keysOf(exported, { mac })).toEqual(['Mod+E', 'Alt+Mod+KeyE']);
  expect(trySetKey(exported, 'KeyE', { mac, project })).toEqual({ refused: { path: 'preferences.keys.refused.needsChord' } });
  // A swap from an Add takes the key from the other command, which keeps the rest.
  swapKey(commandById('colors.openFg'), 'Alt+Mod+KeyE', [exported], { mac });
  expect(keysOf(exported, { mac })).toEqual(['Mod+E']);
  expect(keysOf(commandById('colors.openFg'), { mac })).toEqual(['Alt+KeyF', 'Alt+KeyA', 'Alt+Mod+KeyE']);
});

test('a swap never hands the other command a key it would refuse, and takes the key from every command that has it', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  const brush = brushOf(project), save = commandById('file.save'), mac = true;
  const { clashes } = trySetKey(brush, 'Mod+KeyS', { replacing: 'B', mac, project });
  expect(clashes.map(({ id }) => id)).toEqual(['file.save']);
  swapKey(brush, 'Mod+KeyS', clashes, { replacing: 'B', mac });
  expect(keysOf(save, { mac })).toEqual([]); // a bare B can't be Save's: it loses ⌘S and gets nothing
  expect(keysOf(brush, { mac })).toEqual(['Mod+KeyS']);

  const swap = commandById('colors.swap');
  const both = trySetKey(swap, 'P', { replacing: 'X', mac, project }).clashes;
  expect(both.map(({ id }) => id).sort()).toEqual(['tool.pen', 'tool.pencil']);
  swapKey(swap, 'P', both, { replacing: 'X', mac });
  const pen = toolCommands('vector', project).find((c) => c.id === 'tool.pen');
  expect(keysOf(pen, { mac })).toEqual(['X']);
});

test('Ctrl+Alt off a Mac is AltGr, which types: refused there, not on a Mac', () => {
  const exported = commandById('file.export');
  expect(refusal(exported, 'Alt+Mod+KeyE', { mac: false })?.path).toBe('preferences.keys.refused.altGr');
  expect(refusal(exported, 'Ctrl+Alt+KeyE', { mac: false })?.path).toBe('preferences.keys.refused.altGr');
  expect(refusal(exported, 'Alt+Mod+KeyE', { mac: true })).toBe(null);
});
