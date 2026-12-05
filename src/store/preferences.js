// A person's preferences as one table (Settings > Back up): what a settings file holds, each read from and written to
// where the app keeps it (a store's field, never storage: index.html reads phosphor.theme raw, and each field keeps its
// own serializer), with what it may hold now. Drawings, the drawing's settings, installed plugins, SOCIAL's pass and
// consent, panel widths and folds, the moment's state and fonts loaded from the computer are left out.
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
import { isKey, keysFor, sameKey } from '@/lib/keymap';
import { keyChanges, setKeys } from '@/lib/keyChanges';
import { refusal, remappableRows, sameSpot } from '@/lib/remap';
import { readSettingsFile, sameValue, settingsFileText } from '@/lib/settingsFile';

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

export const exportSettings = (stores) => settingsFileText({
  settings: Object.fromEntries(PREFERENCES.map((entry) => [entry.key, entry.get(stores)])),
  keys: keyChanges.value,
});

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
// unknown, bad, waits, keyGone, keyBad, keyRefused, tookKey). Each setting the file names that's good now is applied;
// one it doesn't name stays as it is. Its keys replace this browser's changes on both platforms.
export function importSettings(text, stores) {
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
  return { applied, newer: file.newer, listed };
}
