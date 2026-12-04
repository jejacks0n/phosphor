// Opening and exporting a file with a plugin's format (docs/plugins.md, Writing a format): the formats on offer, the
// extensions they add to what Phosphor opens, which one claims a file, the file read through it, and a drawing written
// through it with what the Export dialog shows first (its palette refusal, its notes). A refusal is the format's words; a
// call that throws or answers badly is the plugin's failure, said in Phosphor's words and kept on its row; Phosphor's
// own errors (too big, empty) stay its own, whichever call they came out of. Every claims, read, write, notes and
// measure runs under the hang mark. A code a person types is asked of the format that measures it. Nothing here gates
// formats in a room: a file is read in this browser, into ordinary cells.
import { ART_EXTENSIONS, checkedMeasure, decode, extensionOf, isArtFile, readArtFile } from '@/lib/ArtFile';
import { MOST_CODE_TEXT, bytesOfCaret } from '@/lib/codes';
import { recordParts } from '@/lib/codeLayout';
import { FormatError, fail, isAppError } from '@/lib/Terminal';
import { isXBin } from '@/lib/XBinFile';
import { allOf, optionValues, registeredHash } from '@/plugins/solvers';
import { beginRun, endRun } from '@/plugins/hangMark';
import { plainText } from '@/plugins/manifest';
import { RESERVED_EXTENSIONS } from '@/plugins/script';
import { shownWords } from '@/plugins/words';
import { failedWords } from '@/tools/pluginTool';
import { usePluginStore } from '@/store/PluginStore';
import { toast } from '@/composables/useToast';
import { PALETTES } from '@/lib/ColorUtils';
import { locale, t } from '@/i18n';

const MOST_WORDS = 300; // a refusal's words, as long as a note may be
const MOST_NOTES = 4;
// How long a file that a format may read waits for the plugins' first load: a script whose import never ends (a
// top-level await) mustn't stop every open, so after this the file opens with the formats that are there.
export const FORMATS_WAIT_MS = 3000;

// The formats of the plugins that are on (none with plugins off), [[ref, pluginId, def, hash]], in the Plugins dialog's
// order and then each script's. plugins is the plugin store: its formats slice is read first, so a computed over this
// runs again when the scripts' parts change.
export function offeredFormats(plugins) {
  const slice = plugins.formats;
  if (plugins.off) return [];
  return plugins.plugins.filter(({ enabled }) => enabled).flatMap(({ id }) => allOf('formats')
    .filter(([ref, pluginId]) => pluginId === id && slice[ref])
    .map(([ref, pluginId, def]) => [ref, pluginId, def, registeredHash(pluginId)]));
}

// The extensions Phosphor opens as art: its own and those of every format on offer that reads, each once.
export const openableExtensions = (plugins) =>
  [...new Set([...ART_EXTENSIONS, ...offeredFormats(plugins).flatMap(([, , def]) => (def.read ? def.extensions : []))])];

// plugins: the plugin store, taken by a caller before any await (after one, the active Pinia may be another's in tests).
export const isOpenableArt = (name, plugins = usePluginStore()) => isArtFile(name) || openableExtensions(plugins).includes(extensionOf(name));

// A plugin's call failed: its words (the locale's key, given the format's and the file's names and the error's message,
// FormatError's said as the field Phosphor found wrong) on its row; returned for the caller to say.
function failed(plugins, key, pluginId, def, name, error) {
  const reason = error instanceof FormatError ? t('plugins.errors.scriptShape', { field: error.field }) : error;
  const words = failedWords(key, shownWords(def.name), reason, { file: name });
  plugins.problems[pluginId] = words;
  return words;
}

// Which format reads a file: { ref, pluginId, def, hash }, { refused: words }, or null for none (Phosphor's own way, or
// can't open). The formats that read and list its extension are asked in offeredFormats' order. On an extension Phosphor
// reads itself only a claims that says yes takes it; on another, a format without claims does too. A claims that throws
// or answers badly is said and kept on its plugin's row, and the next format is asked.
export function chooseFormat(bytes, name, plugins) {
  const extension = extensionOf(name), own = ART_EXTENSIONS.includes(extension);
  for (const [ref, pluginId, def, hash] of offeredFormats(plugins)) {
    if (!def.read || !def.extensions.includes(extension)) continue;
    const chosen = { ref, pluginId, def, hash };
    if (!def.claims) {
      if (own) continue; // refused when its script was read; never Phosphor's own files
      return chosen;
    }
    const { claims } = def;
    const mark = beginRun(pluginId);
    let answer;
    try {
      answer = claims(Object.freeze({ bytes: bytes.slice(), name, extension, language: locale.value }));
      if (answer !== true && answer !== false && !(plainText(answer) && answer !== '' && answer.length <= MOST_WORDS)) throw new FormatError('claims');
    } catch (error) {
      toast(failed(plugins, 'plugins.errors.formatClaim', pluginId, def, name, error));
      continue;
    } finally {
      endRun(mark);
    }
    if (answer === true) return chosen;
    if (answer !== false) return { refused: answer };
  }
  return null;
}

// What a file waits for before it's asked which kind it is, so a plugin's format is there: nothing for one with an
// extension no format may name (a picture, a project, an SVG, an XBin or BinaryText), else the plugins' first load, for
// FORMATS_WAIT_MS at most. Once a load has been given up on, the next file doesn't wait for it again.
const givenUp = new WeakMap(); // a first load's promise -> the wait for it, settled either way
export function formatsReady(name, plugins) {
  if (RESERVED_EXTENSIONS.includes(extensionOf(name))) return Promise.resolve();
  const loading = plugins.ready();
  if (!givenUp.has(loading)) {
    let timer;
    givenUp.set(loading, Promise.race([loading, new Promise((resolve) => { timer = setTimeout(resolve, FORMATS_WAIT_MS); })])
      .finally(() => clearTimeout(timer)));
  }
  return givenUp.get(loading);
}

// A file (a File or Blob with a name) read as art, once formatsReady: through the format that claims it, else as Phosphor
// reads it, else "can't open". knownBlocks as readArtFile's; plugins as isOpenableArt's; options as readArtFile's, with
// plain reading a file Phosphor reads itself (an .asc) its own way though a format claims it. Throws an error with its
// userMessage for a refusal, Phosphor's own errors, and a plugin's failure (kept on its row too). An XBin's bytes are its
// own reader's whatever the name, so no format is asked. The art says which format kept its codes (keptBy): one with
// read.measure, a format with codes a person can type too ({ pluginId, formatId }), else null; and whether a format
// claimed a file of Phosphor's own extension (guessed), plain or not.
export async function readArt(file, knownBlocks, plugins = usePluginStore(), options = {}) {
  await formatsReady(file.name, plugins);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let chosen = isXBin(bytes) ? null : chooseFormat(bytes, file.name, plugins);
  if (chosen?.refused) fail(chosen.refused);
  const guessed = !!chosen && ART_EXTENSIONS.includes(extensionOf(file.name));
  if (guessed && options.plain) chosen = null;
  if (!chosen) {
    if (!isArtFile(file.name)) fail(t('actions.cantOpen', { name: file.name }));
    return { ...readArtFile(bytes, file.name, knownBlocks, null, options), keptBy: null, guessed }; // Phosphor's own reading
  }
  const art = run(plugins, 'plugins.errors.formatRead', chosen, file.name, () => readArtFile(bytes, file.name, knownBlocks, chosen.def, options));
  return { ...art, keptBy: chosen.def.read.measure ? { pluginId: chosen.pluginId, formatId: chosen.def.id } : null, guessed };
}

// Whether a file read keeps codes: a format that keeps them read it (keptBy), or it has codes kept, whatever kept them.
// Such a file opens with Synchronet's kinds on (ctrlA and at) and says what it kept, so no code is hidden.
export const keepsCodes = (art) => !!art.keptBy || Object.keys(art.codes).length > 0;

// A call of a plugin's format ({ pluginId, def }) under the hang mark, giving what it gives. A throw is the plugin's
// failure, thrown again with failed's words as its userMessage (key's, the file named), but for Phosphor's own errors.
function run(plugins, key, { pluginId, def }, name, call) {
  const mark = beginRun(pluginId);
  try {
    return call();
  } catch (error) {
    if (isAppError(error)) throw error;
    const words = failed(plugins, key, pluginId, def, name, error);
    throw Object.assign(new Error(words), { userMessage: words });
  } finally {
    endRun(mark);
  }
}

// The format on offer that a ref names and that writes, as { pluginId, def }, or null.
export function writingFormat(ref, plugins) {
  const found = offeredFormats(plugins).find(([at, , def]) => at === ref && def.write);
  return found ? { pluginId: found[1], def: found[2] } : null;
}

// Words refusing a drawing on a palette the format can't write, or null: 'cga' writes CGA's 16 alone, 'vga' CGA's or
// VGA's 256, 'any' every palette.
export function paletteRefusal(def, quantize) {
  const { colors } = def.write;
  if (colors === 'cga' && quantize !== 'cga') return t('export.errors.formatPalette', { name: shownWords(def.name) });
  if (colors === 'vga' && quantize !== 'cga' && quantize !== 'vga') return t('export.errors.formatPaletteVga', { name: shownWords(def.name) });
  return null;
}

// The format on offer that a code starting with byte is asked about, as { pluginId, def }, or null: the first, in
// offeredFormats' order, whose reader starts a code at it and has measure (level 4).
export function codeFormat(byte, plugins) {
  const found = offeredFormats(plugins).find(([, , def]) => def.read?.measure && def.read.starts.includes(byte));
  return found ? { pluginId: found[1], def: found[2] } : null;
}

// Whether a code a person types (a chip's box, Add a code) is one its format keeps, over the formats on offer now: 'ok'
// when every Ctrl-A code in it is, as its format's measure says of it in a file of the text's bytes and a character after
// them (a cell's, which a code comes before), its @-codes being Phosphor's own, which it lays out; 'noFormat' when no
// format on offer measures a code in it, or its measure fails (the plugin's failure, kept on its row and not said here);
// 'notKept' when a code isn't kept, or the text isn't codes a record can hold. Phosphor's own error is thrown.
export function typedCodeOk(text, plugins) {
  const parts = typeof text === 'string' && text.length <= MOST_CODE_TEXT ? recordParts(text) : null, bytes = parts?.length && bytesOfCaret(text);
  if (!bytes) return 'notKept';
  const file = Uint8Array.of(...bytes, 0x78); // an x after them
  let at = 0;
  for (const { kind, text: part } of parts) {
    if (kind === 'ctrlA') {
      const format = codeFormat(bytes[at], plugins), answer = format && measured(format, file, at, text, plugins);
      if (!format || answer === undefined) return 'noFormat';
      if (!answer?.keeps) return 'notKept';
    }
    at += bytesOfCaret(part).length;
  }
  return 'ok';
}

// A format's measure of the code at `at` in bytes, as a file the reader would hand it with no terminal, under the hang
// mark: its checked answer, or undefined when it failed (said on its plugin's row in claims' words, the code its file).
// Phosphor's own error is thrown, as run throws it.
function measured(format, bytes, at, text, plugins) {
  const { measure, text: kind } = format.def.read; // called as a plain function: `this` is undefined
  try {
    return run(plugins, 'plugins.errors.formatClaim', format, text, () => {
      const chars = Object.freeze(decode(bytes, '', kind).items);
      const file = Object.freeze({ bytes: bytes.slice(), chars, name: '', sauce: null, language: locale.value, own: {}, terminal: null });
      return checkedMeasure(measure(file, at), at, chars.length);
    });
  } catch (error) {
    if (isAppError(error)) throw error;
    return undefined;
  }
}

// A drawing written through a format ({ pluginId, def }): write(def.write, options) makes the file, options being the
// format's values (the person's, else each one's default) by id. A failure is the plugin's, thrown with its words.
export const writeArt = (format, name, options, write, plugins) =>
  run(plugins, 'plugins.errors.formatWrite', format, name, () => write(format.def.write, Object.freeze(optionValues(format.def, options))));

// A color as notes are handed it: a palette index for 'cga' and 'vga' (the c of a palette's color), { r, g, b } for 'any'.
const BLANK_FG = PALETTES.cga[7], BLANK_BG = PALETTES.cga[0];
const indexOf = (color) => (Number.isInteger(Number(color.c)) ? Number(color.c) : 0);
const rgbOf = (color) => {
  const [r, g, b] = Array.isArray(color.c) ? color.c : [color.r, color.g, color.b];
  return Object.freeze({ r, g, b });
};

// What a format's notes say of a drawing ({ cols, rows, cells, iceColors }, cells its steady cells one after another, the
// characters as text, every row, cell and color frozen), under the hang mark: up to 4 words. None when it has no notes,
// or when it fails: then it's kept on its plugin's row and nothing is said, as the dialog shows no note (Phosphor's own
// error, which isn't the plugin's, is warned of in the console).
export function formatNotes(format, { cols, rows, cells, iceColors }, plugins) {
  const { notes, colors } = format.def.write;
  if (!notes) return [];
  const colorOf = colors === 'any' ? rgbOf : indexOf;
  const lines = Array.from({ length: rows }, (_, row) => Object.freeze(Array.from({ length: cols }, (_, col) => {
    const cell = cells[row * cols + col];
    return Object.freeze({ char: cell?.char ?? ' ', fg: colorOf(cell?.fg ?? BLANK_FG), bg: colorOf(cell?.bg ?? BLANK_BG) });
  })));
  try {
    return run(plugins, 'plugins.errors.formatNotes', format, '', () => {
      const answer = notes(Object.freeze({ cols, rows, cells: Object.freeze(lines), iceColors, language: locale.value }));
      const words = Array.isArray(answer) ? [...answer] : null;
      if (!words || words.length > MOST_NOTES || !words.every((said) => plainText(said) && said.length <= MOST_WORDS)) throw new FormatError('notes');
      return words.filter(Boolean);
    });
  } catch (error) {
    if (isAppError(error)) console.warn('A format\'s notes ran into Phosphor\'s own error', error); // a plugin's failure is on its row
    return [];
  }
}
