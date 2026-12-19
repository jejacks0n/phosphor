import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from 'vitest';
import { readManifest, ManifestError, API_LEVEL, COLOR_SLOTS, MOST_MANIFEST_BYTES, fontStack } from '../../src/plugins/manifest.js';

const text = readFileSync(new URL('../../plugins/midnight/phosphor-plugin.json', import.meta.url), 'utf8');
const good = () => JSON.parse(text);
const refused = (change) => {
  const raw = good();
  change(raw);
  try { readManifest(JSON.stringify(raw)); } catch (error) { return error; }
  return null;
};

test('the example reads as itself, frozen', () => {
  const m = readManifest(JSON.stringify(good()));
  expect(m).toEqual({ ...good(), script: '', preview: '' });
  expect(Object.isFrozen(m.themes[0].colors)).toBe(true);
});

// "phosphor" is the API level a plugin needs (API_LEVEL). A field this copy doesn't know isn't left out: at a level it
// knows that's a slip, and something of a newer Phosphor's comes with a higher level, which is refused as newer first.
test('a field Phosphor doesn\'t know refuses the manifest, named, in the manifest and in a theme', () => {
  const unknown = (change) => { const error = refused(change); return [error?.code, error?.detail]; };
  expect(unknown((m) => { m.extra = 1; })).toEqual(['unknownField', { field: 'extra' }]);
  expect(unknown((m) => { m.fonts = { ui: 'serif' }; })).toEqual(['unknownField', { field: 'fonts' }]);
  expect(unknown((m) => { m.themes[0].fonts = { ui: 'serif' }; })).toEqual(['unknownField', { field: 'themes[0].fonts' }]);
  expect(unknown((m) => { m.Name = 'Midnight'; })).toEqual(['unknownField', { field: 'Name' }]); // a field's name is exact
  expect(unknown((m) => { m['x'.repeat(100)] = 1; })).toEqual(['unknownField', { field: 'x'.repeat(40) }]); // shown, so cut short
});

test('the level: a whole number from 1 to this Phosphor\'s own is taken and kept, a higher one is newer whatever else it has', () => {
  expect(API_LEVEL).toBe(7);
  expect(readManifest(JSON.stringify({ ...good(), phosphor: 5 })).phosphor).toBe(5);
  expect(readManifest(JSON.stringify(good())).phosphor).toBe(1);
  for (const level of [API_LEVEL + 1, 8, API_LEVEL + 0.5]) {
    const error = refused((m) => { m.phosphor = level; m.fonts = {}; m.themes[0].fonts = {}; });
    expect([level, error?.code]).toEqual([level, 'newer']);
  }
  for (const level of [0, -1, 1.5, '1', null, undefined, true, NaN]) {
    const error = refused((m) => { m.phosphor = level; });
    expect([level, error?.code, error?.detail]).toEqual([level, 'badField', { field: 'phosphor' }]);
  }
});

test.each([
  ['not JSON', () => readManifest('{nope'), 'notJson'],
  ['not an object', () => readManifest('[]'), 'notJson'],
  ['too big', () => readManifest(' '.repeat(MOST_MANIFEST_BYTES + 1)), 'tooBig'],
])('%s is refused', (_, read, code) => {
  expect(read).toThrow(ManifestError);
  try { read(); } catch (error) { expect(error.code).toBe(code); }
});

test.each([
  [(m) => { m.phosphor = API_LEVEL + 1; }, 'newer', {}],
  [(m) => { m.themes = []; }, 'nothing', {}],
  [(m) => { m.id = 'Jane.Midnight'; }, 'badField', { field: 'id' }],
  [(m) => { m.id = 'midnight'; }, 'badField', { field: 'id' }],
  [(m) => { m.id = '---.---'; }, 'badField', { field: 'id' }],
  [(m) => { m.id = 'jane.-midnight'; }, 'badField', { field: 'id' }],
  [(m) => { m.id = 'jane-.midnight'; }, 'badField', { field: 'id' }],
  [(m) => { m.themes[0].id = '-midnight'; }, 'badField', { field: 'themes[0].id' }],
  [(m) => { m.name = 'Midnight\nOfficial'; }, 'badField', { field: 'name' }],
  [(m) => { m.name = 'Midnight\u202Egnp.exe'; }, 'badField', { field: 'name' }],
  [(m) => { m.author = 'Jane\u0007'; }, 'badField', { field: 'author' }],
  [(m) => { m.description = 'One line.\u2028Another.'; }, 'badField', { field: 'description' }],
  [(m) => { m.license = 'MIT\u200F'; }, 'badField', { field: 'license' }],
  [(m) => { m.themes[0].name = 'Mid\tnight'; }, 'badField', { field: 'themes[0].name' }],
  [(m) => { m.version = 'one'; }, 'badField', { field: 'version' }],
  [(m) => { delete m.author; }, 'badField', { field: 'author' }],
  [(m) => { m.name = 'x'.repeat(61); }, 'badField', { field: 'name' }],
  [(m) => { m.homepage = 'http://example.com'; }, 'badField', { field: 'homepage' }],
  [(m) => { m.homepage = 'javascript:alert(1)'; }, 'badField', { field: 'homepage' }],
  [(m) => { m.themes[0].base = 'sepia'; }, 'badField', { field: 'themes[0].base' }],
  [(m) => { m.themes.push({ ...m.themes[0] }); }, 'badField', { field: 'themes[1].id' }],
  [(m) => { m.themes[0].colors.logo = '#fff'; }, 'unknownColor', { theme: 'Midnight', key: 'logo' }],
  [(m) => { m.themes[0].colors = JSON.parse('{"__proto__":"#fff"}'); }, 'unknownColor', { theme: 'Midnight', key: '__proto__' }],
  [(m) => { m.themes[0].colors.accent = 'url(https://example.com/x)'; }, 'badColor', { theme: 'Midnight', key: 'accent', value: 'url(https://example.com/x)' }],
  [(m) => { m.themes[0].colors.accent = 'red'; }, 'badColor', { theme: 'Midnight', key: 'accent', value: 'red' }],
])('a bad manifest is refused: %#', (change, code, detail) => {
  const error = refused(change);
  expect(error).toBeInstanceOf(ManifestError);
  expect({ code: error.code, detail: error.detail }).toEqual({ code, detail });
});

// A theme's fonts are level 2: at level 1 the field isn't known (the test above), and a level-2 manifest has them.
const withFonts = (fonts) => { const raw = good(); raw.phosphor = 2; raw.themes[0].fonts = fonts; return JSON.stringify(raw); };
const fontsRefused = (fonts) => { try { readManifest(withFonts(fonts)); } catch (error) { return [error.code, error.detail.field]; } return null; };

// The checkerboard's light squares are a slot of level 2: a level-1 theme that sets it is refused as a copy from before
// the slot would refuse it, and a level-2 one keeps it.
test('the checkerboard slot is level 2', () => {
  const raw = good();
  raw.themes[0].colors.checkerboard = '#000000';
  expect(() => readManifest(JSON.stringify(raw))).toThrow(expect.objectContaining({ code: 'unknownColor', detail: { theme: 'Midnight', key: 'checkerboard' } }));
  raw.phosphor = 2;
  expect(readManifest(JSON.stringify(raw)).themes[0].colors.checkerboard).toBe('#000000');
});

// Words by language are level 3: the name, the description, the preview and a theme's name may each be an object of
// language tags to words, kept as given, frozen; at level 2 each is refused at its field. A theme named so is named in a
// color's refusal by its first words.
test('words by language are level 3, for the name, description, preview and a theme\'s name', () => {
  const fields = [
    ['name', (m, w) => { m.name = w; }, { en: 'Midnight', fr: 'Minuit' }],
    ['description', (m, w) => { m.description = w; }, { en: 'A dark theme.', fr: 'Un thème sombre.' }],
    ['preview', (m, w) => { m.preview = w; }, { en: 'dark\nblue', fr: 'sombre\nbleu' }],
    ['themes[0].name', (m, w) => { m.themes[0].name = w; }, { en: 'Midnight', fr: 'Minuit' }],
  ];
  for (const [field, put, words] of fields) {
    const raw = good();
    raw.phosphor = 3;
    put(raw, words);
    const m = readManifest(JSON.stringify(raw));
    const kept = field === 'themes[0].name' ? m.themes[0].name : m[field];
    expect([field, kept, Object.isFrozen(kept)]).toEqual([field, words, true]);
    const error = refused((m) => { m.phosphor = 2; put(m, words); });
    expect([field, error?.code, error?.detail]).toEqual([field, 'badField', { field }]);
  }
  const raw = good();
  raw.phosphor = 3;
  raw.themes[0].name = { en: 'Midnight', fr: 'Minuit' };
  raw.themes[0].colors.sky = '#000000';
  expect(() => readManifest(JSON.stringify(raw))).toThrow(expect.objectContaining({ code: 'unknownColor', detail: { theme: 'Midnight', key: 'sky' } }));
  // each language's words keep the field's own rules: a preview's lines, a name's length
  raw.themes[0].colors = good().themes[0].colors;
  raw.preview = { en: 'a\nb\nc\nd' };
  expect(() => readManifest(JSON.stringify(raw))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'preview' } }));
  raw.preview = '';
  raw.name = { en: 'Midnight', fr: 'x'.repeat(61) };
  expect(() => readManifest(JSON.stringify(raw))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'name' } }));
});

test('a theme\'s fonts read as themselves, frozen; each part may be left out', () => {
  const fonts = { ui: ['IBM VGA 8x16', 'monospace'], mono: ['Fira Code', 'ui-monospace'], scale: 1.25, snap: 8 };
  const [theme] = readManifest(withFonts(fonts)).themes;
  expect(theme.fonts).toEqual(fonts);
  expect(Object.isFrozen(theme.fonts) && Object.isFrozen(theme.fonts.ui)).toBe(true);
  expect(readManifest(withFonts({ scale: 0.75 })).themes[0].fonts).toEqual({ scale: 0.75 });
  expect(readManifest(withFonts({})).themes[0].fonts).toEqual({});
  expect(readManifest(manifestWith({ phosphor: 2 })).themes[0].fonts).toBe(undefined);
});

// A family goes into a CSS property, so it's a generic family or a plain name, and nothing that could end the value.
test.each([
  [[], ['badField', 'themes[0].fonts']],
  ['serif', ['badField', 'themes[0].fonts']],
  [{ ui: 'serif' }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: [] }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: Array(9).fill('serif') }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: ['Fira"; color: red'] }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: ['a; } body { display: none'] }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: ['url(x)'] }, ['badField', 'themes[0].fonts.ui']],
  [{ ui: ['Fira\\'] }, ['badField', 'themes[0].fonts.ui']],
  [{ mono: [' Fira'] }, ['badField', 'themes[0].fonts.mono']],
  [{ mono: ['x'.repeat(61)] }, ['badField', 'themes[0].fonts.mono']],
  [{ mono: [5] }, ['badField', 'themes[0].fonts.mono']],
  [{ scale: 3 }, ['badField', 'themes[0].fonts.scale']],
  [{ scale: 0.5 }, ['badField', 'themes[0].fonts.scale']],
  [{ scale: '1.2' }, ['badField', 'themes[0].fonts.scale']],
  [{ snap: 0 }, ['badField', 'themes[0].fonts.snap']],
  [{ snap: 17 }, ['badField', 'themes[0].fonts.snap']],
  [{ snap: 2.5 }, ['badField', 'themes[0].fonts.snap']],
  [{ display: ['serif'] }, ['unknownField', 'themes[0].fonts.display']],
])('bad fonts are refused, named: %j', (fonts, refusal) => {
  expect(fontsRefused(fonts)).toEqual(refusal);
});

test('a list of families is written for CSS: a generic family bare, a name quoted', () => {
  expect(fontStack(['IBM VGA 8x16', 'Fira Code', 'monospace'])).toBe('"IBM VGA 8x16", "Fira Code", monospace');
  expect(fontStack(['system-ui', 'sans-serif'])).toBe('system-ui, sans-serif');
});

const manifestWith = (change) => {
  const raw = { ...good(), ...change };
  for (const key of Object.keys(raw)) if (raw[key] === undefined) delete raw[key];
  return JSON.stringify(raw);
};

test('an id may have hyphens inside, and a name any plain text: other scripts, an emoji joined of several', () => {
  expect(readManifest(manifestWith({ id: 'jane-doe.mid-night-2' })).id).toBe('jane-doe.mid-night-2');
  expect(readManifest(manifestWith({ id: 'a.b' })).id).toBe('a.b');
  for (const name of ['Minuit étoilé', '真夜中', 'شب', 'Night 👩\u200D🚀']) expect(readManifest(manifestWith({ name })).name).toBe(name);
});

test('takes a script path relative to the manifest', () => {
  expect(readManifest(manifestWith({ script: 'outlines.js' })).script).toBe('outlines.js');
  expect(readManifest(manifestWith({ script: 'src/outlines.mjs' })).script).toBe('src/outlines.mjs');
  expect(readManifest(manifestWith({ script: 'a/.b/x.js' })).script).toBe('a/.b/x.js'); // a folder whose name starts with .
});

test("refuses a script path that leaves the folder, is absolute, has an empty or . folder, or isn't JavaScript", () => {
  for (const script of ['../x.js', '/x.js', 'a/../../x.js', 'x.ts', 'x.js?y', 'a\\x.js', 'x'.repeat(200) + '.js', 'a//x.js', 'a/./x.js']) {
    expect(() => readManifest(manifestWith({ script }))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'script' } }));
  }
});

test('a script without themes is enough; neither is nothing', () => {
  expect(readManifest(manifestWith({ script: 'x.js', themes: undefined })).themes).toEqual([]);
  expect(readManifest(manifestWith({ script: 'x.js', themes: [] })).themes).toEqual([]);
  expect(() => readManifest(manifestWith({ themes: undefined }))).toThrow(expect.objectContaining({ code: 'nothing' }));
});

test('themes that are not a list, and a script that is not text, are badField', () => {
  for (const themes of [null, {}, 'x', 5]) {
    for (const script of [undefined, 'x.js']) {
      expect(() => readManifest(manifestWith({ themes, script }))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'themes' } }));
    }
  }
  for (const script of [null, 5, {}]) {
    expect(() => readManifest(manifestWith({ script }))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'script' } }));
  }
});

test('optional fields left out read as empty', () => {
  const raw = good();
  delete raw.description; delete raw.homepage; delete raw.license;
  expect(readManifest(JSON.stringify(raw))).toMatchObject({ description: '', homepage: '', license: '' });
});

// A slot added to global.css and forgotten here would be a color no theme can set.
test('the slots are the color properties of :root in global.css', () => {
  const css = readFileSync(new URL('../../src/assets/global.css', import.meta.url), 'utf8');
  const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  const NOT_SLOTS = ['logo', 'display-font-family', 'display-font-size', 'display-line-height'];
  const declared = [...root.matchAll(/^\s*--([a-z0-9-]+):/gm)].map(([, name]) => name)
    .filter((name) => !NOT_SLOTS.includes(name) && !name.startsWith('ui-')); // the interface's fonts and sizes: a theme's fonts
  expect([...COLOR_SLOTS]).toEqual(declared);
  // The slots a theme has had since the first: none may go, or a kept theme would be refused.
  for (const slot of ['background', 'accent', 'surface-0', 'border', 'text', 'text-inverted']) expect(COLOR_SLOTS).toContain(slot);
  for (const slot of ['text-on-accent', 'tooltip', 'accent-glow', 'shadow', 'guide', 'toast', 'toast-text', 'wand-fill']) expect(COLOR_SLOTS).toContain(slot);
  expect(COLOR_SLOTS).toHaveLength(34);
});

// A slot is named for what it colors, and a slot can never be taken away once a theme may set it: so none is kept that
// nothing uses (border-dark was one), and none is named for a color (white and black were: the words on the accent and
// on a tooltip, and a tooltip's ground).
test('every slot colors something: each is used in the app beyond where it\'s declared', () => {
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((each) => {
    const path = `${dir}/${each.name}`;
    return each.isDirectory() ? files(path) : /\.(vue|css|js)$/.test(each.name) ? [path] : [];
  });
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const source = [...files(`${root}src`), `${root}index.html`].map((path) => readFileSync(path, 'utf8')).join('\n');
  const unused = COLOR_SLOTS.filter((slot) => !new RegExp(`--${slot}(?![\\w-])(?!\\s*:)`).test(source));
  expect(unused).toEqual([]);
  for (const gone of ['white', 'black', 'border-dark']) {
    expect(COLOR_SLOTS).not.toContain(gone);
    expect(new RegExp(`--${gone}(?![\\w-])`).test(source), gone).toBe(false);
  }
});

// The store reads a kept manifest again on every load: what was accepted once must be accepted again.
test('a manifest read once reads again as itself, optional fields left out or empty', () => {
  const bare = good();
  delete bare.description; delete bare.homepage; delete bare.license;
  for (const raw of [good(), bare, { ...good(), script: 'x.js', themes: [] }, { ...good(), homepage: '', license: '' }]) {
    const once = readManifest(JSON.stringify(raw));
    expect(readManifest(JSON.stringify({ ...once, script: once.script || undefined }))).toEqual(once);
  }
});

test('preview: left out is empty, up to 3 short lines are kept, anything else is refused', () => {
  expect(readManifest(JSON.stringify(good())).preview).toBe('');
  expect(readManifest(JSON.stringify({ ...good(), preview: 'ab\ncd' })).preview).toBe('ab\ncd');
  expect(readManifest(JSON.stringify({ ...good(), preview: 'x'.repeat(24) })).preview).toBe('x'.repeat(24));
  for (const preview of ['a\nb\nc\nd', 'x'.repeat(25), 'a\tb', 'a\u0007b', 'a\u202Eb', 5, ['a']]) {
    const error = refused((raw) => { raw.preview = preview; });
    expect(error, JSON.stringify(preview)).toBeInstanceOf(ManifestError);
    expect([error.code, error.detail]).toEqual(['badField', { field: 'preview' }]);
  }
});

test('the official Outlines manifest reads with its preview', () => {
  const outlines = readFileSync(new URL('../../plugins/outlines/phosphor-plugin.json', import.meta.url), 'utf8');
  expect(readManifest(outlines).preview).toBe(' ╱──╲ \n│    │\n ╲──╱ ');
});

test('a theme-only manifest reads again from its own output', () => {
  const text = JSON.stringify({ phosphor: 1, id: 'kim.dusk', name: 'Dusk', version: '1.0.0', author: 'Kim', themes: [{ id: 'dusk', name: 'Dusk', base: 'dark', colors: {} }] });
  const once = readManifest(text);
  expect(once.script).toBe('');
  expect(readManifest(JSON.stringify(once)).id).toBe('kim.dusk');
});

// What's drawn over the art (the Brush's circle, a selection's dashes) and the black behind a picture must show on
// any art under any theme, so they're true white and black, not the slots a theme may set for its lightest and darkest
// (text-on-accent and tooltip, which were named white and black).
test('the marks over the art and the ground behind a picture use no slot for their white or black', () => {
  for (const file of ['EditorViewport.vue', 'PluginMarket.vue', 'social/RoomCard.vue']) {
    const source = readFileSync(new URL(`../../src/components/${file}`, import.meta.url), 'utf8');
    expect([file, /var\(--(text-on-accent|tooltip|white|black)\)/.test(source)]).toEqual([file, false]);
  }
});

// The official themes each set every slot of their level, so any of them changes the whole interface: Midnight and OLED
// dark, Rain light, all level 1, which hasn't the checkerboard (theirs follows surface-0, as it always has). OLED's
// background, and the checkerboard's dark squares, are black: an OLED screen's pixels off.
test('Midnight and OLED are dark themes and Rain a light one, each setting every color slot of level 1', () => {
  for (const [path, base] of [['../../plugins/midnight/phosphor-plugin.json', 'dark'], ['../../plugins/rain/phosphor-plugin.json', 'light'], ['../../plugins/oled/phosphor-plugin.json', 'dark']]) {
    const [theme] = readManifest(readFileSync(new URL(path, import.meta.url), 'utf8')).themes;
    expect([path, theme.base]).toEqual([path, base]);
    expect(Object.keys(theme.colors).sort()).toEqual(COLOR_SLOTS.filter((slot) => slot !== 'checkerboard').sort());
  }
  const [oled] = readManifest(readFileSync(new URL('../../plugins/oled/phosphor-plugin.json', import.meta.url), 'utf8')).themes;
  expect([oled.colors.background, oled.colors['surface-dark']]).toEqual(['#000000', '#000000']);
});

// BBS is text mode: every color one of the 16 CGA colors (ColorUtils.js), see-through only where a slot has to be (the
// Magic Wand's tint, over the art) or is off (the glow over the art's corner), and the interface in IBM's VGA font,
// its sizes snapped to eights so the font is drawn at its own 16 pixels or 8.
test('BBS is a dark theme of the 16 CGA colors in the VGA font, setting every color slot', async () => {
  const { CGA_COLORS_STR } = await import('../../src/lib/ColorUtils.js');
  const manifest = readManifest(readFileSync(new URL('../../plugins/bbs/phosphor-plugin.json', import.meta.url), 'utf8'));
  const [bbs] = manifest.themes;
  expect([manifest.phosphor, bbs.base]).toEqual([2, 'dark']);
  expect([bbs.colors.background, bbs.colors.checkerboard, bbs.colors['surface-dark']]).toEqual(['#000000', '#000000', '#000000']); // around the art, black
  expect(Object.keys(bbs.colors).sort()).toEqual([...COLOR_SLOTS].sort());
  const cga = CGA_COLORS_STR.split(' ');
  const notCga = Object.entries(bbs.colors).filter(([slot, hex]) => !cga.includes(hex.slice(0, 7)) || (hex.length > 7 && !['wand-fill', 'background-highlight'].includes(slot)));
  expect(notCga).toEqual([]);
  expect(bbs.fonts).toEqual({ ui: ['IBM VGA 8x16', 'monospace'], mono: ['IBM VGA 8x16', 'monospace'], scale: 1.3333, snap: 8 });
  for (const words of ['text', 'text-dim', 'text-muted', 'text-faint']) { // faint too: it's a field's placeholder, on blue
    for (const ground of ['background', 'surface-0', 'surface-1', 'surface-2', 'surface-3']) {
      expect([words, ground, contrast(bbs.colors[words], bbs.colors[ground]) >= 4.5]).toEqual([words, ground, true]);
    }
  }
  // surface-4 is CGA's dark gray: only the Animate switch's track, a hovered clear button and a chosen command's keys
  // are on it, in text; the switch's thumb, in text-dim, is a part of a control, held to 3:1.
  expect(contrast(bbs.colors.text, bbs.colors['surface-4'])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(bbs.colors['text-dim'], bbs.colors['surface-4'])).toBeGreaterThanOrEqual(3);
  expect(contrast(bbs.colors['text-on-accent'], bbs.colors.accent)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(bbs.colors['text-on-accent'], bbs.colors.tooltip)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(bbs.colors['text-inverted'], bbs.colors['accent-hot'])).toBeGreaterThanOrEqual(4.5);
  for (const ground of ['danger', 'danger-hover']) expect(contrast(bbs.colors['text-on-accent'], bbs.colors[ground])).toBeGreaterThanOrEqual(4.5);
});

// WCAG's contrast ratio of two #rrggbb colors, from their relative luminance.
const luminance = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('OLED\'s words pass WCAG AA (4.5:1) on black and on every surface: text, dim and muted', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  const { colors } = readManifest(readFileSync(new URL('../../plugins/oled/phosphor-plugin.json', import.meta.url), 'utf8')).themes[0];
  for (const words of ['text', 'text-dim', 'text-muted']) {
    for (const ground of ['background', 'surface-0', 'surface-1', 'surface-2', 'surface-3', 'surface-4']) {
      expect([words, ground, contrast(colors[words], colors[ground]) >= 4.5]).toEqual([words, ground, true]);
    }
  }
});

// opens (level 3): the extensions a plugin's formats open, so Phosphor can offer the plugin for a file it can't read. Each
// as a format's extensions are, none Phosphor keeps for itself, none twice, 1 to 16; only with a script. Left out, it's
// left out of what's read too, so a read manifest reads again as itself (the Marketplace's list keeps manifests so).
const opensWith = (change) => {
  const raw = { phosphor: 3, id: 'jane.pipes', name: 'Pipes', version: '1.0.0', author: 'Jane', script: 'pipes.js', opens: ['msg', 'asc'] };
  change(raw);
  for (const key of Object.keys(raw)) if (raw[key] === undefined) delete raw[key];
  return JSON.stringify(raw);
};
test('opens at level 3 reads as itself, frozen; left out, it isn\'t there', () => {
  const m = readManifest(opensWith(() => {}));
  expect(m.opens).toEqual(['msg', 'asc']);
  expect(Object.isFrozen(m.opens)).toBe(true);
  expect(readManifest(opensWith((raw) => { raw.opens = undefined; }))).not.toHaveProperty('opens');
});

test('a manifest read reads again as itself, with opens and without', () => {
  for (const source of [opensWith(() => {}), text, readFileSync(new URL('../../plugins/synchronet/phosphor-plugin.json', import.meta.url), 'utf8')]) {
    const once = readManifest(source);
    expect(readManifest(JSON.stringify(once))).toEqual(once);
  }
});

test.each([
  ['empty', (raw) => { raw.opens = []; }],
  ['17 of them', (raw) => { raw.opens = Array.from({ length: 17 }, (_, i) => `e${i}`); }],
  ['upper case', (raw) => { raw.opens = ['MSG']; }],
  ['with a dot', (raw) => { raw.opens = ['.msg']; }],
  ['too long', (raw) => { raw.opens = ['abcdefghijk']; }],
  ['reserved', (raw) => { raw.opens = ['png']; }],
  ['twice', (raw) => { raw.opens = ['msg', 'msg']; }],
  ['not a list', (raw) => { raw.opens = 'msg'; }],
  ['not text', (raw) => { raw.opens = [5]; }],
  ['level 2', (raw) => { raw.phosphor = 2; }],
  ['level 2, empty', (raw) => { raw.phosphor = 2; raw.opens = []; }],
  ['no script', (raw) => { raw.script = undefined; raw.themes = [{ id: 'x', name: 'X', base: 'dark', colors: {} }]; }],
])('opens %s is badField at opens', (_, change) => {
  expect(() => readManifest(opensWith(change))).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'opens' } }));
});

test('opens takes 16 extensions', () => {
  expect(readManifest(opensWith((raw) => { raw.opens = Array.from({ length: 16 }, (_, i) => `e${i}`); })).opens).toHaveLength(16);
});

// about (level 4): the detail view's long text, lines of plain text up to 4,000 characters, a string or words by language.
// Left out, it's left out of what's read, as opens is.
const aboutWith = (about, level = 4) => JSON.stringify({ phosphor: level, id: 'jane.pipes', name: 'Pipes', version: '1.0.0', author: 'Jane', script: 'pipes.js', about });
test('about at level 4 keeps its lines, in one language or several; left out, it isn\'t there', () => {
  const about = 'Pipes draws pipes.\n\n## Where to find it\n- Characters';
  expect(readManifest(aboutWith(about)).about).toBe(about);
  expect(readManifest(aboutWith({ en: about, fr: 'Des tuyaux.' })).about).toEqual({ en: about, fr: 'Des tuyaux.' });
  expect(readManifest(aboutWith('x'.repeat(4000))).about).toHaveLength(4000);
  expect(readManifest(aboutWith(undefined))).not.toHaveProperty('about');
  const once = readManifest(aboutWith(about));
  expect(readManifest(JSON.stringify(once))).toEqual(once);
});

test.each([
  ['at level 3', aboutWith('Pipes.', 3)],
  ['empty', aboutWith('')],
  ['too long', aboutWith('x'.repeat(4001))],
  ['with a tab', aboutWith('Pipes\tdraws.')],
  ['with a carriage return', aboutWith('Pipes.\r\nMore.')],
  ['turned around', aboutWith('Pipes‮.')],
  ['not text', aboutWith(5)],
])('about %s is badField at about', (_, source) => {
  expect(() => readManifest(source)).toThrow(expect.objectContaining({ code: 'badField', detail: { field: 'about' } }));
});
