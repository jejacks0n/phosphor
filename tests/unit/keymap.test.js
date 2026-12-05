import { describe, it, expect } from 'vitest';
import { matches, keysFor, keyLabel, accelerator, parseKey, sameKey, isKey, keyFromEvent } from '../../src/lib/keymap.js';
import { readKeyChanges, keysOf, isChanged, setKeys, resetKeys, keyChanges } from '../../src/lib/keyChanges.js';

describe('matches', () => {
  it('takes a code part by e.code, modifiers exactly', () => {
    const e = { code: 'KeyN', key: '˜', altKey: true, shiftKey: true };
    expect(matches(e, 'Shift+Alt+KeyN')).toBe(true);
    expect(matches({ ...e, ctrlKey: true }, 'Shift+Alt+KeyN')).toBe(false);
    expect(matches({ ...e, shiftKey: false }, 'Shift+Alt+KeyN')).toBe(false);
  });

  it('resolves Mod through the platform', () => {
    const e = { key: 's', code: 'KeyS' };
    expect(matches({ ...e, metaKey: true }, 'Mod+KeyS', { mac: true })).toBe(true);
    expect(matches({ ...e, ctrlKey: true }, 'Mod+KeyS', { mac: false })).toBe(true);
    expect(matches({ ...e, ctrlKey: true }, 'Mod+KeyS', { mac: true })).toBe(false);
    expect(matches({ ...e, metaKey: true }, 'Mod+KeyS', { mac: false })).toBe(false);
  });

  it('leaves Shift to a symbol key value, but not to a code', () => {
    expect(matches({ key: '?', shiftKey: true }, '?')).toBe(true);
    expect(matches({ key: '[' }, '[')).toBe(true);
    expect(matches({ key: '{', shiftKey: true, code: 'BracketLeft' }, '[')).toBe(false);
    expect(matches({ key: '{', shiftKey: true, code: 'BracketLeft' }, 'Shift+BracketLeft')).toBe(true);
  });

  it('takes letters case-insensitively and compares Shift', () => {
    expect(matches({ key: 'D', shiftKey: true }, 'Shift+D')).toBe(true);
    expect(matches({ key: 'd' }, 'Shift+D')).toBe(false);
    expect(matches({ key: 'Escape' }, 'Escape')).toBe(true);
    expect(matches({ key: 'Escape', shiftKey: true }, 'Escape')).toBe(false);
  });
});

describe('parseKey', () => {
  it('splits modifiers from the part, and reads a + key', () => {
    expect(parseKey('Shift+Mod+KeyS')).toEqual({ mod: true, ctrl: false, alt: false, shift: true, code: 'KeyS' });
    expect(parseKey('Mod++')).toMatchObject({ mod: true, key: '+' });
  });
});

describe('keysFor', () => {
  it('picks a platform, and wraps a string', () => {
    const keys = { mac: ['Ctrl+Alt+ArrowUp'], other: ['Ctrl+ArrowUp'] };
    expect(keysFor(keys, { mac: true })).toEqual(['Ctrl+Alt+ArrowUp']);
    expect(keysFor(keys, { mac: false })).toEqual(['Ctrl+ArrowUp']);
    expect(keysFor('KeyA')).toEqual(['KeyA']);
    expect(keysFor(['KeyA', 'KeyB'])).toEqual(['KeyA', 'KeyB']);
  });
});

describe('labels', () => {
  it('writes each platform its own way', () => {
    expect(keyLabel('Shift+Alt+KeyN', { mac: false })).toBe('Shift+Alt+N');
    expect(keyLabel('Shift+Alt+KeyN', { mac: true })).toBe('⌥⇧N');
    expect(keyLabel('Alt+BracketRight', { mac: false })).toBe('Alt+]');
    expect(keyLabel('Mod+ArrowUp', { mac: true })).toBe('⌘↑');
    expect(keyLabel('Digit1', { mac: false })).toBe('1');
  });

  it('writes Electron accelerators', () => {
    expect(accelerator('Shift+Mod+KeyS')).toBe('Shift+CmdOrCtrl+S');
    expect(accelerator('Alt+ArrowUp')).toBe('Alt+Up');
  });
});

describe('sameKey', () => {
  it('reads a code as its character, and modifiers in any order', () => {
    expect(sameKey('Alt+KeyF', 'Alt+F')).toBe(true);
    expect(sameKey('Mod+Comma', 'Mod+,')).toBe(true);
    expect(sameKey('Shift+Mod+KeyZ', 'Mod+Shift+z')).toBe(true);
    expect(sameKey('Alt+KeyF', 'Alt+KeyG')).toBe(false);
    expect(sameKey('Mod+Minus', 'Mod+-')).toBe(true);
  });

  it('keeps Ctrl and Mod apart, unless loose (Cmd or Ctrl, as takeKey takes them)', () => {
    expect(sameKey('Ctrl+Z', 'Mod+Z')).toBe(false);
    expect(sameKey('Ctrl+Z', 'Mod+Z', { loose: true })).toBe(true);
  });
});

describe('isKey', () => {
  it('takes the grammar\'s keys and nothing else', () => {
    for (const key of ['Shift+Mod+KeyZ', 'F5', '?', 'Mod+Minus', 'Alt+ArrowUp', 'Mod++', 'Escape']) expect(isKey(key), key).toBe(true);
    for (const key of ['', 'Mod+', 'Hyper+K', 'Mod+Banana', 42, null]) expect(isKey(key), String(key)).toBe(false);
  });
});

describe('keyFromEvent', () => {
  it('writes a pressed key in the grammar: by code where it can, Mod for the platform\'s own', () => {
    expect(keyFromEvent({ key: 'ƒ', code: 'KeyF', altKey: true }, { mac: true })).toBe('Alt+KeyF');
    expect(keyFromEvent({ key: 's', code: 'KeyS', metaKey: true }, { mac: true })).toBe('Mod+KeyS');
    expect(keyFromEvent({ key: 's', code: 'KeyS', ctrlKey: true }, { mac: false })).toBe('Mod+KeyS');
    expect(keyFromEvent({ key: 's', code: 'KeyS', ctrlKey: true }, { mac: true })).toBe('Ctrl+KeyS');
    expect(keyFromEvent({ key: 'S', code: 'KeyS', shiftKey: true }, { mac: true })).toBe('Shift+KeyS');
    expect(keyFromEvent({ key: '-', code: 'Minus', metaKey: true }, { mac: true })).toBe('Mod+Minus');
    expect(keyFromEvent({ key: 'F5', code: 'F5' }, { mac: true })).toBe('F5');
  });

  it('waits on a lone modifier, and leaves the Windows key alone', () => {
    expect(keyFromEvent({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }, { mac: true })).toBe(null);
    expect(keyFromEvent({ key: 'Meta', code: 'MetaLeft', metaKey: true }, { mac: true })).toBe(null);
    expect(keyFromEvent({ key: 's', code: 'KeyS', metaKey: true }, { mac: false })).toBe(null);
  });
});

describe('key changes', () => {
  const save = { id: 'file.save', keys: 'Mod+S' };

  it('read back keeps good keys per platform and drops the rest, never the ids', () => {
    expect(readKeyChanges({ mac: { 'file.export': ['Mod+E', 'Banana+'], 'tool.plugin:x/brush': ['J'], bad: 'Mod+J' }, other: 'x' }))
      .toEqual({ mac: { 'file.export': ['Mod+E'], 'tool.plugin:x/brush': ['J'] }, other: {} });
    expect(readKeyChanges('nope')).toEqual({ mac: {}, other: {} });
    expect(readKeyChanges(null)).toEqual({ mac: {}, other: {} });
  });

  it('keysOf gives the platform\'s change, else the defaults', () => {
    const changes = { mac: { 'file.save': ['Alt+Mod+KeyS'] }, other: {} };
    expect(keysOf(save, { changes, mac: true })).toEqual(['Alt+Mod+KeyS']);
    expect(keysOf(save, { changes, mac: false })).toEqual(['Mod+S']);
    expect(isChanged('file.save', { changes, mac: true })).toBe(true);
    expect(isChanged('file.save', { changes, mac: false })).toBe(false);
  });

  it('a change back to the defaults is no change, and reset takes one or all away', () => {
    setKeys(save, ['Alt+Mod+KeyS'], { mac: true });
    expect(keyChanges.value.mac['file.save']).toEqual(['Alt+Mod+KeyS']);
    setKeys(save, ['Mod+KeyS'], { mac: true });
    expect(keyChanges.value.mac).toEqual({});
    setKeys(save, [], { mac: true });
    expect(keysOf(save, { mac: true })).toEqual([]);
    resetKeys('file.save', { mac: true });
    expect(keysOf(save, { mac: true })).toEqual(['Mod+S']);
    setKeys(save, ['Alt+Mod+KeyS'], { mac: false });
    resetKeys(undefined, { mac: false });
    expect(keyChanges.value).toEqual({ mac: {}, other: {} });
  });
});
