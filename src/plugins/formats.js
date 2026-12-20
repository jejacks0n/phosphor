// Opening and exporting a file with a plugin's format (docs/plugins.md, Writing a format): the formats on offer, the
// extensions they add to what Phosphor opens, which one claims a file, the file read through it, and a drawing written
// through it with what the Export dialog shows first (its palette refusal, its notes): its cells, or the whole file its
// write.file answers (fileBytes). A refusal is the format's words; a
// call that throws or answers badly is the plugin's failure, said in Phosphor's words and kept on its row; Phosphor's
// own errors (too big, empty) stay its own, whichever call they came out of. Every claims, read, write and notes runs
// under the hang mark. Nothing here gates formats in a room: a file is read in this browser, into ordinary cells.
import { ART_EXTENSIONS, extensionOf, isArtFile, readArtFile } from '@/lib/ArtFile';
import { gridFits, MAX_LINES } from '@/lib/Cells';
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
const MOST_FILE_BYTES = 16 * 2 ** 20; // a whole file's
// How long a file that a format may read waits for the plugins' first load: a script whose import never ends (a
// top-level await) mustn't stop every open, so after this the file opens with the formats that are there.
export const FORMATS_WAIT_MS = 3000;

// The formats of the plugins that are on (none with plugins off), [[ref, pluginId, def, hash]], in the order in
// Settings > Plugins and then each script's. plugins is the plugin store: its formats slice is read first, so a computed over this
// runs again when the scripts' parts change.
export function offeredFormats(plugins) {
  const slice = plugins.formats;
  if (plugins.off) return [];
  return plugins.plugins.filter(({ enabled }) => enabled).flatMap(({ id }) => allOf('formats')
    .filter(([ref, pluginId]) => pluginId === id && slice[ref])
    .map(([ref, pluginId, def]) => [ref, pluginId, def, registeredHash(pluginId)]));
}

// The formats the Export dialog offers, and the command list opens it on: those on offer that write and have an
// extension. One with none writes for the render service alone (exportFile by its ref).
export const exportFormats = (plugins) => offeredFormats(plugins).filter(([, , def]) => def.write && def.extensions.length);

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
// reads it, else "can't open". knownBlocks as readArtFile's; plugins as isOpenableArt's. Throws an error with its
// userMessage for a refusal, Phosphor's own errors, and a plugin's failure (kept on its row too). An XBin's bytes are its
// own reader's whatever the name, so no format is asked.
export async function readArt(file, knownBlocks, plugins = usePluginStore()) {
  await formatsReady(file.name, plugins);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chosen = isXBin(bytes) ? null : chooseFormat(bytes, file.name, plugins);
  if (chosen?.refused) fail(chosen.refused);
  if (!chosen) {
    if (!isArtFile(file.name)) fail(t('actions.cantOpen', { name: file.name }));
    return readArtFile(bytes, file.name, knownBlocks); // Phosphor's own reading
  }
  return run(plugins, 'plugins.errors.formatRead', chosen, file.name, () => readArtFile(bytes, file.name, knownBlocks, chosen.def));
}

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

// A drawing written through a format ({ pluginId, def }): write(def.write, options) makes the file, options being the
// format's values (the person's, else each one's default) by id. A failure is the plugin's, thrown with its words.
export const writeArt = (format, name, options, write, plugins) =>
  run(plugins, 'plugins.errors.formatWrite', format, name, () => write(format.def.write, Object.freeze(optionValues(format.def, options))));

// A color as a format's cells have it: a palette index for 'cga' and 'vga' (the c of a palette's color), { r, g, b }
// for 'any'.
const BLANK_FG = PALETTES.cga[7], BLANK_BG = PALETTES.cga[0];
const indexOf = (color) => (Number.isInteger(Number(color.c)) ? Number(color.c) : 0);
const rgbOf = (color) => {
  const [r, g, b] = Array.isArray(color.c) ? color.c : [color.r, color.g, color.b];
  return Object.freeze({ r, g, b });
};

// A drawing's cells (one after another, the characters as text) as a format is handed them, in notes and in a whole
// file's drawing: rows of { char, fg, bg }, colors as its colors say, every row, cell and color frozen. A wide
// character's second column is a copy of its first, so it has the character again in notes; with blankTrail (a whole
// file's) its character is '', as save's cells and draw's look have it.
export function cellRows(cells, cols, rows, colors, { blankTrail = false } = {}) {
  const colorOf = colors === 'any' ? rgbOf : indexOf;
  return Object.freeze(Array.from({ length: rows }, (_, row) => Object.freeze(Array.from({ length: cols }, (_, col) => {
    const cell = cells[row * cols + col];
    return Object.freeze({ char: blankTrail && cell?.wide === 'trail' ? '' : cell?.char ?? ' ', fg: colorOf(cell?.fg ?? BLANK_FG), bg: colorOf(cell?.bg ?? BLANK_BG) });
  }))));
}

// What a write.file answered, as the file's bytes: a Uint8Array or an ArrayBuffer, 16 MB at most. Anything else (a
// promise: file is synchronous) is the plugin's failure at file; a promise's own rejection is let go, as that failure
// says it, and isn't left unhandled.
export function fileBytes(answer) {
  const bytes = answer instanceof ArrayBuffer ? new Uint8Array(answer) : answer;
  if (bytes instanceof Uint8Array && bytes.length <= MOST_FILE_BYTES) return bytes;
  try {
    if (typeof answer?.then === 'function') answer.then(null, () => {});
  } catch { /* a stranger's then: the failure is at file all the same */ }
  throw new FormatError('file');
}

// The most a scale box's numbers reach either way, in columns or lines: a hundred times the tallest grid, so a picture
// many times wider than the grid filling it (a panorama in a tall grid) fits, and nothing past that is asked for.
// ponytail: bounds each side, not the work: a base box thousands of grid pixels each way is its picture processed that
// large at the grid's scale, seconds to render (capped by the GPU's longest side); bound the box's area against the
// grid's if that matters.
const MOST_BOX = 100 * MAX_LINES;

// A scale box ({ col, row, cols, rows } in cells, rows in lines) checked and rounded to grid pixels: col and cols to
// whole columns, row and rows to half lines, a size that rounds to nothing held to one grid pixel. Each number is read
// once, finite and within MOST_BOX, cols and rows above 0; anything else is the plugin's failure at layout.
function scaleBox(box) {
  if (box === null || typeof box !== 'object' || Array.isArray(box)) throw new FormatError('layout');
  const [col, row, cols, rows] = ['col', 'row', 'cols', 'rows'].map((key) => box[key]);
  if (![col, row, cols, rows].every((n) => Number.isFinite(n) && Math.abs(n) <= MOST_BOX) || cols <= 0 || rows <= 0) throw new FormatError('layout');
  const half = (n) => Math.round(2 * n) / 2 + 0; // + 0: never -0
  return Object.freeze({ col: Math.round(col) + 0, row: half(row), cols: Math.max(1, Math.round(cols)), rows: Math.max(0.5, half(rows)) });
}

// What a write.layout answered, checked: null, or { cols, rows, layers: { [layer id]: Int32Array | { scale } } }, frozen
// (the maps are copies). cols and rows are whole and fit the grid; each map is cols × rows whole numbers from -1 to the
// drawn cell count minus 1; a layer's other answer is { scale: box } (scaleBox's, rounded), with smooth, true or false, if
// it says how the paint is resampled, and nothing else; each id is a base or cells layer of the drawing, or a vector
// layer with a box. Anything else is the plugin's failure at layout.
function layoutAnswer(answer, { cols: drawnCols, rows: drawnRows, layers: stack }) {
  if (answer === null) return null;
  const own = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!own(answer)) throw new FormatError('layout');
  const { cols, rows, layers } = answer;
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || !gridFits(cols, 2 * rows) || !own(layers)) throw new FormatError('layout');
  const drawn = drawnCols * drawnRows, size = cols * rows, maps = Object.create(null);
  for (const id of Object.keys(layers)) {
    const map = layers[id];
    const kind = stack.find((layer) => layer.id === id)?.kind;
    if (kind !== 'base' && kind !== 'cells' && kind !== 'vector') throw new FormatError('layout');
    if (own(map) && !(map instanceof Int32Array)) {
      const keys = Object.keys(map), smooth = keys.includes('smooth') ? map.smooth : undefined;
      if (!keys.includes('scale') || keys.some((key) => key !== 'scale' && key !== 'smooth')) throw new FormatError('layout');
      if (smooth !== undefined && typeof smooth !== 'boolean') throw new FormatError('layout');
      maps[id] = Object.freeze({ scale: scaleBox(map.scale), ...(smooth === undefined ? {} : { smooth }) });
      continue;
    }
    if (kind === 'vector' || !(Array.isArray(map) || map instanceof Int32Array) || map.length !== size) throw new FormatError('layout'); // a vector layer's shapes have no cells to map
    const out = new Int32Array(size); // each entry is read once: a getter or a Proxy can't pass the check and hand other values
    for (let i = 0; i < size; i++) {
      const value = map[i];
      if (!Number.isInteger(value) || value < -1 || value >= drawn) throw new FormatError('layout');
      out[i] = value;
    }
    maps[id] = out;
  }
  return Object.freeze({ cols, rows, layers: Object.freeze(maps) });
}

// What a format's write.layout says of a drawing (the one write.file would be handed, at the drawn size) and info
// ({ size, options, language }), under the hang mark: null, or the checked answer. A failure, a bad answer included, is
// kept on the plugin's row and thrown with its words, as a bad file answer is.
export function formatLayout(format, drawing, info, plugins) {
  return run(plugins, 'plugins.errors.formatWrite', format, '', () => layoutAnswer(format.def.write.layout(drawing, info), drawing));
}

// What a format's notes say of a drawing ({ cols, rows, cells, iceColors }, cells its steady cells one after another, the
// characters as text), under the hang mark: up to 4 words. None when it has no notes, or when it fails: then it's kept
// on its plugin's row and nothing is said, as the dialog shows no note (Phosphor's own error, which isn't the plugin's,
// is warned of in the console).
export function formatNotes(format, { cols, rows, cells, iceColors }, plugins) {
  const { notes, colors } = format.def.write;
  if (!notes) return [];
  const lines = cellRows(cells, cols, rows, colors);
  try {
    return run(plugins, 'plugins.errors.formatNotes', format, '', () => {
      const answer = notes(Object.freeze({ cols, rows, cells: lines, iceColors, language: locale.value }));
      const words = Array.isArray(answer) ? [...answer] : null;
      if (!words || words.length > MOST_NOTES || !words.every((said) => plainText(said) && said.length <= MOST_WORDS)) throw new FormatError('notes');
      return words.filter(Boolean);
    });
  } catch (error) {
    if (isAppError(error)) console.warn('A format\'s notes ran into Phosphor\'s own error', error); // a plugin's failure is on its row
    return [];
  }
}
