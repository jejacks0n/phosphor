// A person's preferences as one table (Settings > Import/export): what a settings file holds, each read from and written to
// where the app keeps it (a store's field, never storage: index.html reads phosphor.theme raw, and each field keeps its
// own serializer), with what it may hold now. Your fonts and the names of your plugins go with it (exportSettings).
// Drawings, the drawing's settings, a plugin's code, SOCIAL's pass and consent, panel widths and folds and the moment's
// state are left out.
import { KEPT } from '@/store/kept';
import { useWorkspaceStore } from '@/store/WorkspaceStore';
import { usePaletteStore } from '@/store/PaletteStore';
import { useColorLibraryStore } from '@/store/ColorLibraryStore';
import { usePluginStore } from '@/store/PluginStore';
import { useProjectStore } from '@/store/ProjectStore';
import { SUPPORTED_LOCALES, locale, setLocale } from '@/i18n';
import { toastTime, TOAST_TIMES } from '@/composables/useToast';
import { isPluginTheme, pluginOfTheme } from '@/plugins/themes';
import { pluginOfSolver } from '@/plugins/solvers';
import { MIN_FONT_SIZE, MAX_FONT_SIZE } from '@/lib/displayFonts';
import { readCharSetup } from '@/lib/charSetup';
import { isKey, keysFor, sameKey } from '@/lib/keymap';
import { keyChanges, setKeys } from '@/lib/keyChanges';
import { refusal, remappableRows, sameSpot } from '@/lib/remap';
import { readSettingsFile, sameValue, settingsFileText } from '@/lib/settingsFile';
import { addBitmapFont, addFont, loadFonts, storedFonts, storeFontPart } from '@/lib/userFonts';
import { CHARSETS, decodeBlocks, encodeBlocks, narrowWidthOf } from '@/lib/BitmapFont';
import { decodeLines, decodeSets, encodeLines, encodeSets } from '@/lib/FontLines';
import { fromBase64url, toBase64url } from '@/social/base64url';
import { shownWords } from '@/plugins/words';
import { plainText } from '@/plugins/manifest';

const bool = (v) => typeof v === 'boolean';
const whole = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
const between = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max;
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v.length > 0;
const texts = (v) => Array.isArray(v) && v.every((each) => typeof each === 'string');
const records = (...fields) => (v) => Array.isArray(v) && v.every((each) => plain(each) && fields.every((field) => typeof each[field] === 'string'));

// A workspace field.
const field = (key, good, plugin) => ({ key, good, plugin, get: ({ workspace }) => workspace[key], set: ({ workspace }, v) => { workspace[key] = v; } });
const defaultOf = (entry) => (typeof entry.default === 'function' ? entry.default() : entry.default);

export const PREFERENCES = [
  // A kept choice is good when it reads back as itself (kept.js's good, or its clean leaving it as it is). A plugin's
  // brush or shape chosen is kept though the plugin isn't installed, as kept.js keeps it.
  ...KEPT.map((entry) => field(entry.key, (v) => (entry.clean ? sameValue(entry.clean(v, defaultOf(entry)), v) : entry.good(v)), pluginOfSolver)),
  { key: 'toastTime', good: (v) => TOAST_TIMES.includes(v), get: () => toastTime.value, set: (_, v) => { toastTime.value = v; } },
  field('theme', (v) => ['dark', 'light', 'system'].includes(v) || isPluginTheme(v), pluginOfTheme),
  field('smoothText', bool),
  field('rulers', bool),
  field('rulerOpacity', between(0, 100)),
  field('displayFont', text),
  field('displayFontSizes', (v) => plain(v) && Object.values(v).every(between(MIN_FONT_SIZE, MAX_FONT_SIZE))),
  field('displayFontSetups', (v) => plain(v) && Object.values(v).every((setup) => sameValue(readCharSetup(setup), setup))),
  field('ghostStrength', between(0, 100)),
  field('ghostFramesBefore', whole(1, 5)),
  field('ghostFramesAfter', whole(0, 5)),
  field('chatTone', bool),
  field('recentColors', texts),
  field('pluginTools', plain),
  { key: 'locale', good: (v) => SUPPORTED_LOCALES.some(({ code }) => code === v), get: () => locale.value, set: (_, v) => setLocale(v) },
  { key: 'palettes', good: records('id', 'name'), get: ({ palettes }) => palettes.userPalettes, set: ({ palettes }, v) => { palettes.userPalettes = v; } },
  { key: 'activePalette', good: text, get: ({ palettes }) => palettes.activeId, set: ({ palettes }, v) => { palettes.activeId = v; } },
  { key: 'recentChars', good: texts, get: ({ palettes }) => palettes.recentChars, set: ({ palettes }, v) => { palettes.recentChars = v; } },
  { key: 'colorFavorites', good: records('slug'), get: ({ library }) => library.favorites, set: ({ library }, v) => { library.favorites = v; } },
];
const BY_KEY = new Map(PREFERENCES.map((entry) => [entry.key, entry]));

// The stores the table reads and writes, taken before any await (after one, the active Pinia may be another's in tests).
export const storesNow = () => ({
  workspace: useWorkspaceStore(), palettes: usePaletteStore(), library: useColorLibraryStore(), plugins: usePluginStore(), project: useProjectStore(),
});

// A stored font as the file holds it: its bytes, and a bitmap font's own setup in the form a drawing keeps it (its id
// is its bytes'); an outline font keeps its id, which the Font field and its sizes name it by.
const fontEntry = ({ id, name, kind, data, width, blocks, lines, sets, charset }) => (kind === 'bitmap'
  ? { kind, name, data: toBase64url(data), ...(width && { width }), ...(blocks && { blocks: encodeBlocks(blocks) }), ...(lines && { lines: encodeLines(lines) }), ...(sets && { sets: encodeSets(sets) }), ...(charset && { charset }) }
  : { kind: 'outline', id, name, data: toBase64url(new Uint8Array(data)) });

// The file's text: the settings, your keys, your fonts (bytes and all) and the plugins installed (named, never their code).
export const exportSettings = async (stores) => settingsFileText({
  settings: Object.fromEntries(PREFERENCES.map((entry) => [entry.key, entry.get(stores)])),
  keys: keyChanges.value,
  fonts: (await storedFonts()).map(fontEntry),
  plugins: stores.plugins.plugins.map(({ id, manifest, source }) => ({ id, name: shownWords(manifest.name) ?? id, source })),
});

// A bitmap font's own setup from the file, each part only when it reads as one.
const fontParts = (entry, bytes) => [
  ['width', (entry.width === 8 || (entry.width && entry.width === narrowWidthOf({ bytes }))) && entry.width],
  ['blocks', typeof entry.blocks === 'string' && decodeBlocks(entry.blocks)],
  ['lines', typeof entry.lines === 'string' && decodeLines(entry.lines)],
  ['sets', typeof entry.sets === 'string' && decodeSets(entry.sets)],
  ['charset', CHARSETS.includes(entry.charset) && entry.charset],
].filter(([, value]) => value);

// The file's fonts added to this browser's, each checked as a font loaded from the computer is (one already here is
// kept, a bitmap font taking the file's setup); one that can't be used is listed.
async function importFonts(entries, listed) {
  const here = new Set((await storedFonts()).map(({ id }) => id));
  for (const entry of entries) {
    const name = plainText(entry.name) && entry.name ? entry.name.slice(0, 64) : '?';
    try {
      const bytes = fromBase64url(String(entry.data));
      if (entry.kind === 'bitmap') {
        const font = await addBitmapFont(new File([bytes], `${name}.F${String(bytes.length / 256).padStart(2, '0')}`));
        for (const [key, value] of fontParts(entry, bytes)) await storeFontPart(font.id, key, value);
      } else if (entry.kind === 'outline' && /^user-[a-z0-9]{1,32}$/.test(entry.id)) {
        if (!here.has(entry.id)) await addFont(new File([bytes], `${name}.ttf`), { id: entry.id });
      } else {
        throw new Error('not a font');
      }
    } catch {
      listed.push({ key: name, reason: 'fontBad' });
    }
  }
}

// The file's plugins that aren't installed here, listed: a Marketplace one to find there, one from a file to load again.
// Nothing of a plugin is installed by an import: its code runs only after someone says Install.
function listPlugins(entries, { plugins }, listed) {
  for (const { id, name, source } of entries) {
    if (typeof id !== 'string' || !plainText(name) || !['marketplace', 'file'].includes(source)) continue;
    if (plugins.plugins.some((plugin) => plugin.id === id)) continue;
    listed.push({ key: id, reason: source === 'marketplace' ? 'pluginMarket' : 'pluginFile', values: { name: name.slice(0, 64) } });
  }
}

// One platform's keys from a file: each command's good keys, the rest listed. A command that isn't here is left out,
// but a tool's is kept (a plugin brush's, which comes with its plugin). A key the file gives one command is taken from
// each command the file doesn't name that would clash with it there, as Swap would.
function readHalf(half, { mac, rows, listed }) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const out = new Map();
  for (const [id, keys] of Object.entries(half)) {
    const row = byId.get(id) ?? (id.startsWith('tool.') ? { id, keys: [] } : null);
    if (!row) { listed.push({ key: id, reason: 'keyGone' }); continue; }
    const good = keys.filter((key) => {
      if (!isKey(key)) return listed.push({ key: id, reason: 'keyBad', values: { key: String(key) } }), false;
      if (refusal(row, key, { mac })) return listed.push({ key: id, reason: 'keyRefused', values: { key } }), false;
      return true;
    });
    if (keys.length && !good.length) continue; // none of its keys taken: it keeps its own (an empty list is a choice)
    out.set(row, good);
  }
  const named = new Set([...out.keys()].map(({ id }) => id));
  for (const [row, keys] of [...out]) {
    for (const key of keys) {
      for (const other of rows.filter((each) => !named.has(each.id) && sameSpot(row, each))) {
        const own = out.get(other) ?? keysFor(other.keys ?? [], { mac }), loose = !mac || (!row.strictMod && !other.strictMod); // as takeKey matches
        if (!own.some((each) => sameKey(each, key, { loose }))) continue;
        out.set(other, own.filter((each) => !sameKey(each, key, { loose })));
        listed.push({ key: other.id, reason: 'tookKey', values: { key } });
      }
    }
  }
  return out;
}

// A settings file read in: { error } when it isn't one, else what was applied and what's listed ({ key, reason, values }:
// unknown, bad, waits, keyGone, keyBad, keyRefused, tookKey, fontBad, pluginMarket, pluginFile). Each setting the file
// names that's good now is applied; one it doesn't name stays as it is. Its keys replace this browser's changes on both
// platforms. Its fonts are added to yours (none taken away), and its plugins not here are listed.
export async function importSettings(text, stores) {
  const file = readSettingsFile(text);
  if (file.error) return file;
  const listed = [];
  let applied = 0;
  for (const [key, value] of Object.entries(file.settings)) {
    const entry = BY_KEY.get(key);
    if (!entry) { listed.push({ key, reason: 'unknown' }); continue; }
    if (!entry.good(value)) { listed.push({ key, reason: 'bad' }); continue; }
    entry.set(stores, value);
    applied++;
    const plugin = entry.plugin?.(value);
    if (plugin && !stores.plugins.plugins.some(({ id }) => id === plugin)) listed.push({ key, reason: 'waits', values: { plugin } });
  }
  const halves = [true, false].map((mac) => [mac, readHalf(file.keys[mac ? 'mac' : 'other'], { mac, rows: remappableRows(stores.project, { mac }), listed })]);
  keyChanges.value = { mac: {}, other: {} };
  for (const [mac, half] of halves) for (const [row, keys] of half) setKeys(row, keys, { mac });
  listPlugins(file.plugins, stores, listed);
  if (file.fonts.length) {
    await importFonts(file.fonts, listed);
    stores.workspace.userFonts = await loadFonts();
  }
  return { applied, newer: file.newer, listed };
}
