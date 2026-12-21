// A plugin's manifest (phosphor-plugin.json) is a stranger's data: read into a clean object, every string within its
// limit, every color hex for one of the app's own color slots, and no field Phosphor doesn't know. docs/plugins.md
// describes the format.
import { parse } from '../lib/semver.js';
import { goodExtension } from './extensions.js';

// The plugin API's level, which a manifest names as "phosphor": the lowest level that has everything the plugin uses.
// It goes up by one whenever something is added that a plugin can use (a manifest field, a color slot, a list or a
// field in a script, an option kind, a call on what a script is handed), so a plugin that uses the new thing names the
// new level and a copy of Phosphor from before it says the plugin is for a newer Phosphor (newer), rather than taking
// it with the new thing left out. A reader takes every level from 1 up to its own. That's why a field Phosphor doesn't
// know refuses a plugin at any level (unknownField, and the script's readers the same): at a level this copy knows,
// it's a slip, not something newer.
// Level 2 added a theme's fonts and the checkerboard slot. Level 3 added a script's formats, words by language, and opens.
// Level 4 added about. Level 5 added a script's cellData and save, and the text field. Level 6 added a format writer's file, which writes a whole file itself.
// Level 7 added drawing.layers, a plugin's records on cells layer by layer, handed to save and to a format writer's file, a format writer's layout, which says how each layer is moved before file, and a script's layerSettings, records a plugin keeps on a layer.
// Level 8 added, in a layer setting's fields alone, a field's when, a number's off and the position kind.
export const API_LEVEL = 8;
export const CELL_DATA_LEVEL = 5;
export const FILE_LEVEL = 6;
export const LAYOUT_LEVEL = 7;
export const PANEL_LEVEL = 8;
export const MOST_MANIFEST_BYTES = 65536;
export const MOST_SCRIPT_BYTES = 1048576;
export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

// The color custom properties of :root in global.css, without their dashes, in its order. --logo isn't a slot, and the
// fonts are a theme's fonts (readFonts). accent-glow is worked out from the accent unless a theme sets it. The list can grow, never shrink: a slot
// this copy doesn't know refuses a manifest, so a theme that sets a slot added later isn't read by a copy of Phosphor
// from before it.
export const COLOR_SLOTS = Object.freeze([
  'background', 'background-highlight',
  'accent', 'accent-hot', 'accent-hover', 'accent-glow', 'accent-faint', 'danger', 'danger-hover', 'warning', 'success',
  'surface-dark', 'surface-0', 'surface-1', 'surface-2', 'surface-3', 'surface-4', 'surface-light', 'checkerboard',
  'border', 'border-subtle', 'border-light',
  'text', 'text-dim', 'text-muted', 'text-faint', 'text-inverted', 'text-on-accent',
  'shadow', 'guide', 'tooltip', 'toast', 'toast-text', 'wand-fill',
]);
const SLOTS = new Set(COLOR_SLOTS);
// The level each slot came in at, where it isn't 1: a theme of a lower level that sets it is refused as for a slot this
// copy doesn't know, as a copy from before the slot would refuse it.
const SLOT_LEVELS = { checkerboard: 2 };

// The names three slots had before the first release, which a theme installed back then is still kept with: white and
// black were renamed for what they color, and border-dark, which nothing used, went. What a browser kept (a plugin's
// record, PluginStore.load, and the copy for the first paint, themes.js readThemeCache), and only that, is read with the
// old names as the new ones, so the theme stays installed and in use; colors that have the new name too keep that. A
// manifest from a file or the Marketplace has today's names or is refused.
const OLD_SLOTS = { white: 'text-on-accent', black: 'tooltip', 'border-dark': null };
export const keptColors = (colors) => Object.fromEntries(Object.entries(colors).flatMap(([key, value]) => {
  if (!Object.hasOwn(OLD_SLOTS, key)) return [[key, value]];
  const now = OLD_SLOTS[key];
  return now && !Object.hasOwn(colors, now) ? [[now, value]] : [];
}));
export function keptManifest(manifest) {
  if (!Array.isArray(manifest?.themes)) return manifest;
  return { ...manifest, themes: manifest.themes.map((theme) => (isObject(theme?.colors) ? { ...theme, colors: keptColors(theme.colors) } : theme)) };
}

// An id's part: lowercase letters, digits and hyphens, the first and the last a letter or a digit (never all hyphens).
const ID = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const MOST_ID = 64;
// A plugin's id as a manifest may have it (author.name, at most 64 characters): also what a ref's plugin part is held to.
export const goodPluginId = (value) => typeof value === 'string' && value.length <= MOST_ID && ID.test(value);
const THEME_ID = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const MOST_THEMES = 20;
// Relative to the manifest, inside its folder: no leading slash, no . or .. segment, no empty one (a//b.js), no
// backslash, JavaScript. Each segment is a name a folder can be opened by.
const SCRIPT_PATH = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))(?!.*\/\/)[A-Za-z0-9_-][A-Za-z0-9._/-]*\.m?js$/;

// code: tooBig, notJson, newer, nothing, badField { field }, unknownField { field }, unknownColor { theme, key },
// badColor { theme, key, value }. The words are the app's (plugins.errors in the locales).
export class ManifestError extends Error {
  constructor(code, detail = {}) {
    super(`${code} ${JSON.stringify(detail)}`);
    this.code = code;
    this.detail = detail;
  }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// A stranger's words are shown as one line of text among the app's own, so they hold no control character, no line or
// paragraph break, and none of the marks that turn text's direction around (which can make a name read as another).
const NOT_PLAIN = /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
export const plainText = (value) => typeof value === 'string' && !NOT_PLAIN.test(value);
// Text typed or pasted into a field that holds plain text (a cell data kind's text): each character it can't hold, a
// tab say, taken as a space, so what's kept is what was typed rather than the field's default.
const NOT_PLAIN_ALL = new RegExp(NOT_PLAIN.source, 'gu');
export const asPlainText = (value) => value.replace(NOT_PLAIN_ALL, ' ');

// Words by language (level 3): a plugin's words as a string, or as an object of 1 to MOST_LANGUAGES language tags to
// strings, the first the fallback (words.js shownWords picks one to show). Each string is 1 to `most` characters, plain
// text unless lines (the field's own test says what it may hold then), and passes test (the field's own rules). The
// words read (a fresh frozen object, its keys and each value read once: a script's object can be a getter or a Proxy),
// or null for what isn't good words; an object below WORDS_LEVEL isn't. The caller throws its own field's error.
export const WORDS_LEVEL = 3;
const TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const MOST_LANGUAGES = 20;
export function readWords(value, { most, lines = false, level, test = null }) {
  const good = (one) => typeof one === 'string' && one !== '' && [...one].length <= most && (lines || plainText(one)) && (!test || !!test(one));
  if (!isObject(value)) return good(value) ? value : null;
  if (level < WORDS_LEVEL) return null;
  const tags = Object.keys(value);
  if (!tags.length || tags.length > MOST_LANGUAGES || !tags.every((tag) => TAG.test(tag))) return null;
  const words = Object.fromEntries(tags.map((tag) => [tag, value[tag]]));
  return Object.values(words).every(good) ? Object.freeze(words) : null;
}
// The fallback of words read by readWords: the string, or the first language's.
export const firstWords = (words) => (typeof words === 'string' ? words : Object.values(words)[0]);

// lines: the field's own test says what it may hold (the preview, which has line breaks). level: the manifest's, for a
// field that may be words by language (readWords); left out, the field is a string.
const text = (raw, field, most, { required = true, test = null, lines = false, level = 1 } = {}) => {
  const value = raw[field.split('.').pop()];
  if ((value === undefined || value === '') && !required) return ''; // left out, or as this file keeps it
  // a manifest counts a string's length as JavaScript does, as it always has
  const words = readWords(value, { most, lines, level, test: (one) => one.length <= most && (!required || one.trim()) && (!test || test(one)) });
  if (words === null) throw new ManifestError('badField', { field });
  return words;
};

// about (level 4): the long text of a plugin's detail view (about.js reads it into paragraphs, bullets and headings),
// lines of plain text, so line breaks and nothing else of NOT_PLAIN; shown as text. Left out, it's left out of what's
// read, as opens is.
export const ABOUT_LEVEL = 4;
const isAbout = (value) => value.split('\n').every(plainText);

// At most 3 lines of at most 24 characters, each plain text; shown as text.
const isPreview = (value) => {
  const lines = value.split('\n');
  return lines.length <= 3 && lines.every((line) => line.length <= 24 && plainText(line));
};

// The fields a manifest and a theme may have. One that isn't among them refuses the manifest, named (cut short: it's
// a stranger's word, shown).
const FIELDS = ['phosphor', 'id', 'name', 'version', 'author', 'description', 'about', 'homepage', 'license', 'preview', 'themes', 'script', 'opens'];
const THEME_FIELDS = ['id', 'name', 'base', 'colors'];
// opens (level 3): the extensions the script's formats read, so Phosphor knows what a plugin opens before its script runs
// (checked against the script at install, extensions.js opensMismatch). Left out, it's left out of what's read, so a
// read manifest reads again as itself, as the Marketplace's list keeps it.
const OPENS_LEVEL = 3;
const MOST_OPENS = 16;
const readOpens = (opens, level, script) => {
  if (level < OPENS_LEVEL || !script || !Array.isArray(opens) || !opens.length || opens.length > MOST_OPENS
    || !opens.every(goodExtension) || new Set(opens).size < opens.length) throw new ManifestError('badField', { field: 'opens' });
  return Object.freeze([...opens]);
};
const FONTS_LEVEL = 2;
const themeFields = (level) => (level >= FONTS_LEVEL ? [...THEME_FIELDS, 'fonts'] : THEME_FIELDS);
const onlyKnown = (raw, fields, at = '') => {
  const key = Object.keys(raw).find((each) => !fields.includes(each));
  if (key !== undefined) throw new ManifestError('unknownField', { field: `${at}${key.slice(0, 40)}` });
};

// A theme's fonts (level 2): the interface's face (ui) and its monospace one (mono), each a list of family names, and
// how its text sizes go (scale, times each; snap, in px, what each is rounded to, so a pixel font lands on its own size).
// A family is a generic one (monospace) or a name of letters, digits, spaces, dots, hyphens and underscores, so a
// stranger's list can't break out of the CSS property it goes into (fontStack writes it).
export const GENERIC_FAMILIES = Object.freeze(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif',
  'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong']);
const FAMILY = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,58}[A-Za-z0-9])?$/;
const MOST_FAMILIES = 8;
export const MOST_SCALE = 2, LEAST_SCALE = 0.75, MOST_SNAP = 16;
const FONT_FIELDS = ['ui', 'mono', 'scale', 'snap'];
export const goodFamily = (name) => typeof name === 'string' && (GENERIC_FAMILIES.includes(name) || FAMILY.test(name));
// A list of families as CSS writes it: a generic family bare, a name quoted (it holds no quote or backslash).
export const fontStack = (families) => families.map((name) => (GENERIC_FAMILIES.includes(name) ? name : `"${name}"`)).join(', ');
// Whether fonts is a theme's fonts as it's kept: checked here and again on a copy kept for the first paint (themes.js).
export function goodFonts(fonts) {
  if (!isObject(fonts) || Object.keys(fonts).some((key) => !FONT_FIELDS.includes(key))) return false;
  const list = (value) => value === undefined || (Array.isArray(value) && value.length && value.length <= MOST_FAMILIES && value.every(goodFamily));
  return list(fonts.ui) && list(fonts.mono)
    && (fonts.scale === undefined || (Number.isFinite(fonts.scale) && fonts.scale >= LEAST_SCALE && fonts.scale <= MOST_SCALE))
    && (fonts.snap === undefined || (Number.isInteger(fonts.snap) && fonts.snap >= 1 && fonts.snap <= MOST_SNAP));
}
const readFonts = (raw, at) => {
  if (!isObject(raw)) throw new ManifestError('badField', { field: at });
  onlyKnown(raw, FONT_FIELDS, `${at}.`);
  const fonts = {};
  for (const key of FONT_FIELDS) {
    if (raw[key] === undefined) continue;
    if (!goodFonts({ [key]: raw[key] })) throw new ManifestError('badField', { field: `${at}.${key}` });
    fonts[key] = Array.isArray(raw[key]) ? Object.freeze([...raw[key]]) : raw[key];
  }
  return Object.freeze(fonts);
};

const readTheme = (raw, i, seen, level) => {
  const at = `themes[${i}]`;
  if (!isObject(raw)) throw new ManifestError('badField', { field: at });
  onlyKnown(raw, themeFields(level), `${at}.`);
  const id = text(raw, `${at}.id`, 40, { test: (value) => THEME_ID.test(value) && !seen.has(value) });
  seen.add(id);
  const name = text(raw, `${at}.name`, 40, { level });
  if (raw.base !== 'dark' && raw.base !== 'light') throw new ManifestError('badField', { field: `${at}.base` });
  if (!isObject(raw.colors)) throw new ManifestError('badField', { field: `${at}.colors` });
  const colors = {};
  for (const [key, value] of Object.entries(raw.colors)) {
    if (!SLOTS.has(key) || (SLOT_LEVELS[key] ?? 1) > level) throw new ManifestError('unknownColor', { theme: firstWords(name), key });
    if (typeof value !== 'string' || !HEX.test(value)) {
      throw new ManifestError('badColor', { theme: firstWords(name), key, value: String(value) });
    }
    colors[key] = value;
  }
  const theme = { id, name, base: raw.base, colors: Object.freeze(colors) };
  if (raw.fonts !== undefined) theme.fonts = readFonts(raw.fonts, `${at}.fonts`);
  return Object.freeze(theme);
};

// A manifest's text into a frozen manifest, or a ManifestError.
export function readManifest(source) {
  if (new TextEncoder().encode(source).length > MOST_MANIFEST_BYTES) throw new ManifestError('tooBig');
  let raw;
  try { raw = JSON.parse(source); } catch { throw new ManifestError('notJson'); }
  if (!isObject(raw)) throw new ManifestError('notJson');
  // The level first: a plugin for a newer Phosphor says so, whatever else of it this copy doesn't know.
  const level = raw.phosphor;
  if (typeof level === 'number' && level > API_LEVEL) throw new ManifestError('newer');
  if (!Number.isInteger(level) || level < 1) throw new ManifestError('badField', { field: 'phosphor' });
  onlyKnown(raw, FIELDS);
  const manifest = {
    phosphor: level,
    id: text(raw, 'id', MOST_ID, { test: goodPluginId }),
    name: text(raw, 'name', 60, { level }),
    version: text(raw, 'version', 60, { test: (value) => parse(`v${value}`) !== null }),
    author: text(raw, 'author', 60),
    description: text(raw, 'description', 300, { required: false, level }),
    homepage: text(raw, 'homepage', 200, { required: false, test: (value) => /^https:\/\/[^\s]+$/.test(value) }),
    script: raw.script === undefined || raw.script === '' ? '' : text(raw, 'script', 200, { test: (value) => SCRIPT_PATH.test(value) }),
    license: text(raw, 'license', 40, { required: false }),
    preview: text(raw, 'preview', 74, { required: false, test: isPreview, lines: true, level }),
  };
  if (raw.opens !== undefined) manifest.opens = readOpens(raw.opens, level, manifest.script);
  if (raw.about !== undefined) {
    if (level < ABOUT_LEVEL) throw new ManifestError('badField', { field: 'about' });
    manifest.about = text(raw, 'about', 4000, { test: isAbout, lines: true, level });
  }
  const themes = raw.themes === undefined ? [] : raw.themes;
  if (!Array.isArray(themes) || themes.length > MOST_THEMES) throw new ManifestError('badField', { field: 'themes' });
  if (!themes.length && !manifest.script) throw new ManifestError('nothing');
  const seen = new Set();
  manifest.themes = Object.freeze(themes.map((theme, i) => readTheme(theme, i, seen, level)));
  return Object.freeze(manifest);
}
