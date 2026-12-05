// Settings > Keyboard's rules (remap.js): which commands can change, the keys refused and why, a clash with another
// command's key, and a swap.
import { test, expect, afterEach } from 'vitest';
import { createTestApp } from '../support/app.js';
import { commandById, toolCommands } from '@/lib/commands';
import { keysOf, resetKeys } from '@/lib/keyChanges';
import { clashOf, refusal, remappableRows, swapKey, trySetKey } from '@/lib/remap';

afterEach(() => { resetKeys(undefined, { mac: true }); resetKeys(undefined, { mac: false }); });
const brushOf = (project) => toolCommands('output', project).find((c) => c.id === 'tool.brush');

test('no remappable command\'s default key clashes with another\'s, on a Mac or off one', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  const rows = remappableRows(project);
  expect(rows.map(({ id }) => id)).toEqual(expect.arrayContaining(['file.save', 'tool.brush', 'tool.pen', 'tool.pencil']));
  expect(rows.some(({ id }) => id === 'tool.amount' || id === 'select.all' || id === 'tab.keptFromBrowser')).toBe(false);
  for (const mac of [true, false]) {
    for (const row of rows) for (const key of keysOf(row, { mac })) expect(clashOf(row, key, { mac, project })?.id, `${mac} ${row.id} ${key}`).toBe(undefined);
  }
});

test('a key is refused when it\'s fixed, the browser\'s or the desktop menu\'s, or bare for a command of chords', () => {
  const save = commandById('file.save'), help = commandById('general.help');
  expect(refusal(save, 'KeyS')?.path).toBe('preferences.keys.refused.needsChord');
  expect(refusal(save, 'Shift+KeyS')?.path).toBe('preferences.keys.refused.needsChord');
  expect(refusal(save, 'Alt+Mod+KeyS')).toBe(null);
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

test('a key another command has is a clash, settled by a swap; one nobody has is added', async () => {
  const { project } = await createTestApp();
  await project.setBlankCanvas({ withLayer: true, cols: 8, rows: 8 });
  const brush = brushOf(project), openBg = commandById('colors.openBg'), mac = true;
  expect(trySetKey(brush, 'Alt+KeyB', { replacing: 'B', mac, project })).toEqual({ clash: openBg });
  expect(keysOf(brush, { mac })).toEqual(['B']);
  swapKey(brush, 'Alt+KeyB', openBg, { replacing: 'B', mac });
  expect(keysOf(brush, { mac })).toEqual(['Alt+KeyB']);
  expect(keysOf(openBg, { mac })).toEqual(['B']);

  const exported = commandById('file.export');
  expect(trySetKey(exported, 'Alt+Mod+KeyE', { mac, project })).toEqual({ done: true });
  expect(keysOf(exported, { mac })).toEqual(['Mod+E', 'Alt+Mod+KeyE']);
  expect(trySetKey(exported, 'KeyE', { mac, project })).toEqual({ refused: { path: 'preferences.keys.refused.needsChord' } });
  // A swap from an Add takes the key from the other command, which keeps the rest.
  swapKey(commandById('colors.openFg'), 'Alt+Mod+KeyE', exported, { mac });
  expect(keysOf(exported, { mac })).toEqual(['Mod+E']);
  expect(keysOf(commandById('colors.openFg'), { mac })).toEqual(['Alt+KeyF', 'Alt+KeyA', 'Alt+Mod+KeyE']);
});
