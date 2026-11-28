import { test, expect } from 'vitest';
import { themeRef, isPluginTheme, pluginOfTheme, pluginsOff, readThemeCache, resolveTheme, fontProperties } from '../../src/plugins/themes.js';

const MIDNIGHT = 'plugin:phosphor.midnight/midnight';
const BBS = 'plugin:phosphor.bbs/bbs';
const VGA = { ui: ['IBM VGA 8x16', 'monospace'], scale: 1.25, snap: 8 };
const themes = [{ ref: MIDNIGHT, base: 'dark', colors: { 'surface-0': '#10162b' }, fonts: {} }, { ref: BBS, base: 'dark', colors: {}, fonts: VGA }];
const cached = { theme: 'plugin:sam.dusk/dusk', base: 'light', colors: { text: '#123456' }, fonts: { mono: ['Fira Code'] } };

const ROWS = [
  ['dark', {}, { base: 'dark', colors: {}, fonts: {}, known: true }],
  ['light', {}, { base: 'light', colors: {}, fonts: {}, known: true }],
  ['system', { prefersLight: true }, { base: 'light', colors: {}, fonts: {}, known: true }],
  ['system', { prefersLight: false }, { base: 'dark', colors: {}, fonts: {}, known: true }],
  [MIDNIGHT, {}, { base: 'dark', colors: { 'surface-0': '#10162b' }, fonts: {}, known: true }],
  [BBS, {}, { base: 'dark', colors: {}, fonts: VGA, known: true }],
  ['plugin:sam.dusk/dusk', { cached }, { base: 'light', colors: { text: '#123456' }, fonts: { mono: ['Fira Code'] }, known: false }],
  ['plugin:sam.other/other', { cached }, { base: 'dark', colors: {}, fonts: {}, known: false }],
  ['sepia', {}, { base: 'dark', colors: {}, fonts: {}, known: false }],
];

test.each(ROWS.flatMap(([value, options, result]) => [[value, false, options, result], [value, true, options, result]]))(
  '%s with plugins off %s resolves',
  (value, off, options, result) => {
    expect(resolveTheme(value, { themes, prefersLight: false, ...options, off }))
      .toEqual(off ? { ...result, colors: {}, fonts: {} } : result);
  },
);

test('the flag is plugins=off in the query, whatever else is there', () => {
  expect(pluginsOff('?plugins=off')).toBe(true);
  expect(pluginsOff('?a=1&plugins=off')).toBe(true);
  expect(pluginsOff('?plugins=on')).toBe(false);
  expect(pluginsOff('')).toBe(false);
});

test.each([null, '', '{nope', '[]', '{"theme":"plugin:a.b/c","base":"sepia","colors":{}}',
  '{"theme":"plugin:a.b/c","base":"dark","colors":{"logo":"#fff"}}',
  '{"theme":"plugin:a.b/c","base":"dark","colors":{"accent":"url(x)"}}',
  '{"theme":"plugin:a.b/c","base":"dark","colors":{},"fonts":{"ui":["a\\"; } body { x: y"]}}',
  '{"theme":"plugin:a.b/c","base":"dark","colors":{},"fonts":{"scale":9}}',
  '{"theme":"plugin:a.b/c","base":"dark","colors":{},"fonts":"serif"}',
])('a damaged kept copy reads as none: %s', (text) => {
  expect(readThemeCache(text)).toBe(null);
});

test('a good kept copy reads as itself; one from before themes had fonts has none', () => {
  expect(readThemeCache(JSON.stringify(cached))).toEqual(cached);
  const { fonts, ...older } = cached;
  expect(fonts).toBeTruthy();
  expect(readThemeCache(JSON.stringify(older))).toEqual({ ...older, fonts: {} });
});

test('a theme\'s fonts are the interface\'s custom properties, each it leaves out as Phosphor has it', () => {
  expect(fontProperties(VGA)).toEqual({
    '--ui-font-family': '"IBM VGA 8x16", monospace', '--ui-mono-font-family': null, '--ui-font-scale': '1.25', '--ui-font-snap': '8px',
  });
  expect(Object.values(fontProperties({}))).toEqual([null, null, null, null]);
  expect(Object.keys(fontProperties({}))).not.toContain('--display-font-family'); // the art's font is the drawing's
});

// The copy kept for the first paint may be from before white, black and border-dark went (manifest.js keptColors): read
// with the old names as the new, or a light theme's first load after the change would start dark.
test('a kept copy with the slots\' old names reads with the new ones', () => {
  const old = { theme: 'plugin:phosphor.rain/rain', base: 'light', colors: { white: '#ffffff', black: '#1f2a33', 'border-dark': '#aab8c4', text: '#123456' } };
  expect(readThemeCache(JSON.stringify(old))).toEqual({ ...old, colors: { 'text-on-accent': '#ffffff', tooltip: '#1f2a33', text: '#123456' }, fonts: {} });
});

test('a name round-trips', () => {
  expect(themeRef('phosphor.midnight', 'midnight')).toBe(MIDNIGHT);
  expect(isPluginTheme(MIDNIGHT)).toBe(true);
  expect(isPluginTheme('dark')).toBe(false);
  expect(pluginOfTheme(MIDNIGHT)).toBe('phosphor.midnight');
  expect(pluginOfTheme('dark')).toBe(null);
});
