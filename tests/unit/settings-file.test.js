// A settings file (Settings > Back up): read back, refused when it's something else, and written.
import { test, expect } from 'vitest';
import { SETTINGS_FORMAT, readSettingsFile, sameValue, settingsFileText } from '../../src/lib/settingsFile.js';

test('a file that isn\'t a settings file is refused', () => {
  for (const text of ['nope', '[]', '{"phosphor":"project","format":1}', '{"phosphor":"settings"}', '{"phosphor":"settings","format":0}', 'null']) {
    expect(readSettingsFile(text), text).toEqual({ error: 'notSettings' });
  }
});

test('a settings file reads back its settings and keys, and says when a newer Phosphor wrote it', () => {
  const keys = { mac: { 'file.export': ['Mod+E', 'Alt+Mod+KeyE'] }, other: {} };
  const text = settingsFileText({ settings: { toastTime: 5, theme: 'light' }, keys });
  expect(JSON.parse(text)).toMatchObject({ phosphor: 'settings', format: SETTINGS_FORMAT });
  expect(readSettingsFile(text)).toEqual({ format: 1, newer: false, settings: { toastTime: 5, theme: 'light' }, keys });
  const newer = readSettingsFile(JSON.stringify({ phosphor: 'settings', format: 2, settings: 'x', keys: { mac: { a: 'Mod+J' }, other: [] } }));
  expect(newer).toEqual({ format: 2, newer: true, settings: {}, keys: { mac: {}, other: {} } });
});

test('sameValue compares by value, whatever the order of an object\'s keys', () => {
  expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
  expect(sameValue({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  expect(sameValue([1, 2], [2, 1])).toBe(false);
});
