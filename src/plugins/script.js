// A plugin's script (docs/plugins.md): hashed, imported from a blob: address (in Orca, a file of the build's), and its default export's solvers, brushes,
// shapes, filters and formats checked and frozen. A script imports nothing, so one blob is the whole module.
import { ManifestError, API_LEVEL, CELL_DATA_LEVEL, FILE_LEVEL, LAYOUT_LEVEL, PANEL_LEVEL, readWords, WORDS_LEVEL, plainText } from './manifest.js';
import { positionParts, valid } from './solvers.js';
import { isWideChar, MAX_COLS } from '@/lib/Cells';
import { ART_EXTENSIONS } from '@/lib/ArtFile';
import { sha256 } from './hash.js';
import { cleanIcon } from './icon.js';
import { RESERVED_EXTENSIONS, goodExtension } from './extensions.js';

export { sha256, RESERVED_EXTENSIONS };

export const MOST_REACH = 4;
const MOST_EACH = 8, MOST_WHEN = 8, MOST_OUTLINES = 200, MOST_POINTS = 500, MOST_OPTIONS = 12, MOST_CHOICES = 20, MOST_NAME = 40, MOST_CHARS = 32, MOST_SHADER = 64 * 1024;
const STYLES = ['ansi', 'colorAscii', 'ascii'];
// A solver's, brush's, shape's, filter's or format's id in its plugin: 1 to 40 lowercase letters, digits and hyphens, the first and
// the last a letter or a digit.
export const ID = /^(?=.{1,40}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const MOST_COPY = 1000; // a longer array is over every cap; not walked (undefined fills, which no check passes)
export const OPTION_ID = /^[a-z](?:[a-z0-9]|_(?!_)){0,31}$/; // a GLSL identifier suffix (the shader's uniform is opt_<id>): no __, which GLSL reserves

// Orca's frame (docs/orca.md) refuses a blob: script: there a script is the file the build shipped for it, named for
// its hash (vite.config.js, orcaPlugins), so only a plugin the build shipped runs, and only as the build shipped it.
const ORCA = import.meta.env.VITE_ORCA === '1';

export async function importScript(text) {
  const url = ORCA ? new URL(`plugins/${await sha256(text)}.js`, document.baseURI).href : URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ url);
  } catch (error) {
    throw new ManifestError('scriptLoad', { message: String(error?.message ?? error) });
  } finally {
    if (!ORCA) URL.revokeObjectURL(url);
  }
}

const shape = (field) => new ManifestError('scriptShape', { field });
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// A name's or a choice's words (manifest.js readWords): plain text, 1 to 40 characters, or such words by language at
// level 3. Words by language below it are refused at the field itself (at), as a field of a later level is; anything
// else that isn't good words is refused at `refused` (the field, or for an option the whole option, as it always was).
const words = (value, at, level, refused = at) => {
  const read = readWords(value, { most: MOST_NAME, level });
  if (read !== null) return read;
  throw shape(isObject(value) && level < WORDS_LEVEL ? at : refused);
};
const num = (value) => typeof value === 'number' && Number.isFinite(value);

// A field of a stranger's object that Phosphor doesn't know refuses the plugin, named (cut short: it's a stranger's
// word, shown): a slip, or something of a newer Phosphor's that the manifest's level should have said (manifest.js
// API_LEVEL). keys: the object's own, read once.
const onlyKnown = (keys, known, at) => {
  const key = keys.find((each) => !known.includes(each));
  if (key !== undefined) throw shape(`${at ? `${at}.` : ''}${key.slice(0, 40)}`);
};
// A stranger's object can be a getter or a Proxy: its keys are read once, each field is read once, into a local, and
// only the locals are checked and kept. An array is copied once and only the copy is looked at.
const pick = (raw, keys, at) => {
  onlyKnown(Object.keys(raw), keys, at);
  return Object.fromEntries(keys.map((key) => [key, raw[key]]));
};
// (An array's iterator re-reads its length each step, so the length is read here, once.)
const copy = (value) => {
  if (!Array.isArray(value)) return null;
  const length = value.length;
  return length > MOST_COPY ? Array.from({ length: MOST_COPY + 1 }) : Array.from({ length }, (_, i) => value[i]);
};
// Any error a stranger's code raises while being read is a refusal, not a crash.
const guarded = (field, read) => {
  try {
    return read();
  } catch (error) {
    throw error instanceof ManifestError ? error : shape(field);
  }
};

// The fields each kind of option has; every kind has an id, a kind, a name and a default.
const OPTION_FIELDS = { slider: ['min', 'max', 'step'], checkbox: [], color: [], choice: ['choices'] };

// text and number (level 5) are a cell data kind's fields alone: in any other list they're no kind of option, refused as
// one. A number is a slider's numbers typed in a box. panel (level 8, a layer setting's fields alone) adds a field's
// when, a number's off and the position kind.
function readOption(raw, field, level, { text = false, panel = false } = {}) {
  if (!isObject(raw)) throw shape(field);
  const keys = Object.keys(raw);
  const option = Object.fromEntries(['id', 'kind', 'name', 'min', 'max', 'step', 'default', 'choices', 'most', 'off', 'when'].map((key) => [key, raw[key]]));
  if (typeof option.id !== 'string' || !OPTION_ID.test(option.id)) throw shape(field);
  const name = words(option.name, `${field}.name`, level, field);
  const { id, kind, min, max, step, off, default: value } = option;
  if (typeof kind !== 'string' || !(Object.hasOwn(OPTION_FIELDS, kind) || (text && (kind === 'text' || kind === 'number')) || (panel && kind === 'position'))) throw shape(field); // the text itself: an object that reads as a kind's name isn't one
  const own = kind === 'text' ? ['most'] : kind === 'position' ? [] : kind === 'number' ? [...OPTION_FIELDS.slider, ...(panel ? ['off'] : [])] : OPTION_FIELDS[kind];
  onlyKnown(keys, ['id', 'kind', 'name', 'default', ...own, ...(panel ? ['when'] : [])], field);
  const when = option.when === undefined ? {} : { when: readWhen(option.when, field) };
  if (kind === 'text') {
    const { most } = option;
    if ((most !== undefined && (!Number.isInteger(most) || most < 1)) || typeof value !== 'string' || (most !== undefined && value.length > most) || !plainText(value)) throw shape(field);
    return Object.freeze({ id, kind, name, default: value, ...(most !== undefined && { most }), ...when });
  }
  if (kind === 'position') {
    if (positionParts(value) === null) throw shape(field);
    return Object.freeze({ id, kind, name, default: value, ...when });
  }
  if (kind === 'slider' || kind === 'number') {
    // off (a number's, level 8): the value that means none, outside min..max; the default is in range or it.
    if (![min, max, step].every(num) || !(min < max) || !(step > 0) || (off !== undefined && (!num(off) || (off >= min && off <= max)))) throw shape(field);
    if (!num(value) || ((value < min || value > max) && value !== off)) throw shape(field);
    return Object.freeze({ id, kind, name, min, max, step, default: value, ...(off !== undefined && { off }), ...when });
  }
  if (kind === 'checkbox') {
    if (typeof value !== 'boolean') throw shape(field);
    return Object.freeze({ id, kind, name, default: value, ...when });
  }
  if (kind === 'color') {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw shape(field);
    return Object.freeze({ id, kind, name, default: value.toLowerCase(), ...when });
  }
  // a choice
  const choices = copy(option.choices);
  if (!choices || choices.length < 1 || choices.length > MOST_CHOICES || !Number.isInteger(value) || value < 0 || value >= choices.length) throw shape(field);
  return Object.freeze({ id, kind, name, choices: Object.freeze(choices.map((choice, i) => words(choice, `${field}.choices[${i}]`, level, field))), default: value, ...when });
}

// A field's when (level 8), { field id: value or [values] }, as { field id: [values] }, frozen: at least one field, and
// 1 to MOST_WHEN values each. What it names is checked by readOptions, once every field is read.
function readWhen(raw, field) {
  if (!isObject(raw)) throw shape(field);
  const ids = Object.keys(raw);
  if (!ids.length || ids.length > MOST_OPTIONS) throw shape(field);
  return Object.freeze(Object.fromEntries(ids.map((id) => {
    const value = raw[id];
    const list = Array.isArray(value) ? copy(value) : [value];
    if (!list.length || list.length > MOST_WHEN) throw shape(field);
    return [id, Object.freeze(list)];
  })));
}

function readChars(chars, field) {
  if (chars === undefined) return '';
  if (typeof chars !== 'string' || [...chars].length > MOST_CHARS) throw shape(field);
  for (const char of chars) {
    if (/\p{Cc}/u.test(char) || /\p{M}/u.test(char) || isWideChar(char)) throw new ManifestError('badChar', { char });
  }
  return chars;
}

// A solver's shader: each pass's body, and helpers, GLSL put before the pass's function in both (functions and constants
// a body can't declare, being one function's).
function readShader(raw, field) {
  if (raw === undefined) return Object.freeze({ helpers: null, solve: null, refine: null });
  if (!isObject(raw)) throw shape(field);
  const { helpers, solve, refine } = pick(raw, ['helpers', 'solve', 'refine'], field);
  const one = (value) => {
    if (value === undefined) return null;
    if (typeof value !== 'string' || value.length > MOST_SHADER) throw shape(field);
    return value;
  };
  return Object.freeze({ helpers: one(helpers), solve: one(solve), refine: one(refine) });
}

function readSolver(raw, index, level) {
  const at = `solvers[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const { id, name: rawName, reach, solve, refine, chars: rawChars, shader, ...rest } = pick(raw, ['id', 'name', 'styles', 'reach', 'chars', 'options', 'solve', 'refine', 'shader'], at);
    if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
    const name = words(rawName, `${at}.name`, level);
    const styles = copy(rest.styles);
    if (!styles || !styles.length || !styles.every((style) => STYLES.includes(style))) throw shape(`${at}.styles`);
    if (!Number.isInteger(reach) || reach < 0 || reach > MOST_REACH) throw shape(`${at}.reach`);
    if (typeof solve !== 'function') throw shape(`${at}.solve`);
    if (refine != null && typeof refine !== 'function') throw shape(`${at}.refine`);
    const chars = readChars(rawChars, `${at}.chars`);
    const rawOptions = rest.options === undefined ? [] : copy(rest.options);
    if (!rawOptions || rawOptions.length > MOST_OPTIONS) throw shape(`${at}.options`);
    const options = rawOptions.map((option, i) => readOption(option, `${at}.options[${i}]`, level));
    if (new Set(options.map((option) => option.id)).size < options.length) throw shape(`${at}.options`);
    return Object.freeze({
      id, name, styles: Object.freeze(styles), reach, chars, options: Object.freeze(options),
      solve, refine: refine ?? null, shader: readShader(shader, `${at}.shader`),
    });
  });
}

// A list of options, checked (at most MOST_OPTIONS, unique ids) and frozen. name: the list's field (a cell data kind's
// are its `fields`); text: whether the list may hold text fields.
// panel: whether a field may have a when (level 8, a layer setting's), each naming another field of the list, one with
// no when of its own, by values good for it.
function readOptions(raw, at, level, { text = false, panel = false, name = 'options' } = {}) {
  const list = raw === undefined ? [] : copy(raw);
  if (!list || list.length > MOST_OPTIONS) throw shape(`${at}.${name}`);
  const options = list.map((option, i) => readOption(option, `${at}.${name}[${i}]`, level, { text, panel }));
  if (new Set(options.map((option) => option.id)).size < options.length) throw shape(`${at}.${name}`);
  options.forEach((option, i) => {
    if (!option.when) return;
    for (const [id, values] of Object.entries(option.when)) {
      const named = options.find((other) => other.id === id);
      if (!named || named === option || named.when || !values.every((value) => valid(named, value))) throw shape(`${at}.${name}[${i}]`);
    }
  });
  return Object.freeze(options);
}

// A brush's or shape's id, name and icon (an SVG string, rebuilt by cleanIcon or refused).
function readHead(raw, at, level) {
  const { id, icon } = raw;
  if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
  const name = words(raw.name, `${at}.name`, level);
  if (typeof icon !== 'string') throw shape(`${at}.icon`);
  try {
    return { id, name, icon: cleanIcon(icon) };
  } catch {
    throw shape(`${at}.icon`);
  }
}

// A function a script keeps (move, outline, begin, end): read once here, never called while reading.
const fn = (value, at, optional) => {
  if (optional && value == null) return null;
  if (typeof value !== 'function') throw shape(at);
  return value;
};

function readBrush(raw, index, level) {
  const at = `brushes[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const fields = pick(raw, ['id', 'name', 'icon', 'key', 'size', 'options', 'begin', 'move', 'end'], at);
    const head = readHead(fields, at, level);
    const options = readOptions(fields.options, at, level);
    let key = null;
    if (fields.key != null) {
      if (typeof fields.key !== 'string' || !/^(shift\+)?[a-z]$/i.test(fields.key)) throw shape(`${at}.key`);
      const letter = fields.key.slice(-1).toUpperCase();
      key = fields.key.length > 1 ? `Shift+${letter}` : letter;
    }
    let size = null;
    if (fields.size != null) {
      if (typeof fields.size !== 'string' || !options.some((o) => o.id === fields.size && o.kind === 'slider')) throw shape(`${at}.size`);
      size = fields.size;
    }
    return Object.freeze({
      ...head, key, size, options,
      begin: fn(fields.begin, `${at}.begin`, true), move: fn(fields.move, `${at}.move`), end: fn(fields.end, `${at}.end`, true),
    });
  });
}

function readShape(raw, index, level) {
  const at = `shapes[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const fields = pick(raw, ['id', 'name', 'icon', 'options', 'outline'], at);
    const head = readHead(fields, at, level);
    return Object.freeze({ ...head, options: readOptions(fields.options, at, level), outline: fn(fields.outline, `${at}.outline`) });
  });
}

function readFilter(raw, index, level) {
  const at = `filters[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const { id, name: rawName, options, helpers = null, passes: rawPasses } = pick(raw, ['id', 'name', 'options', 'helpers', 'passes'], at);
    if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
    const name = words(rawName, `${at}.name`, level);
    const passes = copy(rawPasses);
    if (!passes || passes.length < 1 || passes.length > 4) throw shape(`${at}.passes`);
    passes.forEach((pass, i) => {
      if (typeof pass !== 'string' || !pass.length || pass.length > MOST_SHADER) throw shape(`${at}.passes[${i}]`);
    });
    if (helpers !== null && (typeof helpers !== 'string' || helpers.length > MOST_SHADER)) throw shape(`${at}.helpers`); // before every pass's function
    // A filter runs only while one of its options is off its default (plugins/filters.js), so one with none never would.
    const read = readOptions(options, at, level);
    if (!read.length) throw shape(`${at}.options`);
    return Object.freeze({ id, name, options: read, helpers, passes: Object.freeze(passes) });
  });
}

// One kind's list: at most MOST_EACH, ids unique. (Solvers say twoSolvers; the others are a shape refusal at the id.)
function readKind(exported, kind, read, level) {
  const list = guarded(kind, () => (exported[kind] === undefined ? [] : copy(exported[kind])));
  if (!list || list.length > MOST_EACH) throw shape(kind);
  const defs = list.map((raw, i) => read(raw, i, level));
  const seen = new Set();
  defs.forEach(({ id }, i) => {
    if (seen.has(id)) {
      if (kind === 'solvers') throw new ManifestError('twoSolvers', { id });
      throw shape(`${kind}[${i}].id`);
    }
    seen.add(id);
  });
  return Object.freeze(defs);
}

// A cell data kind (level 5): the records a plugin keeps on grid cells, with the fields each has and how it draws; and
// from level 7, accepts, which says which layers take them (read here, never called while reading).
function readCellKind(raw, index, level) {
  const at = `cellData[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const { id, name: rawName, fields, draw, accepts } = pick(raw, ['id', 'name', 'fields', 'draw', ...(level >= LAYOUT_LEVEL ? ['accepts'] : [])], at);
    if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
    const name = words(rawName, `${at}.name`, level);
    return Object.freeze({ id, name, fields: readOptions(fields, at, level, { text: true, name: 'fields' }), draw: fn(draw, `${at}.draw`), accepts: fn(accepts, `${at}.accepts`, true) });
  });
}

// A layer setting kind (level 7): a record a plugin keeps on a layer, with fields as a cell data kind's, and accepts, which
// says which layers take it (read here, never called while reading).
function readLayerSetting(raw, index, level) {
  const at = `layerSettings[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const { id, name: rawName, fields, accepts } = pick(raw, ['id', 'name', 'fields', 'accepts'], at);
    if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
    const name = words(rawName, `${at}.name`, level);
    return Object.freeze({ id, name, fields: readOptions(fields, at, level, { text: true, panel: level >= PANEL_LEVEL, name: 'fields' }), accepts: fn(accepts, `${at}.accepts`, true) });
  });
}

const MOST_STARTS = 16, MOST_EXTENSIONS = 8, MOST_CHAR_BYTES = 8;

// An optional object of a format (read, write): null when left out.
const section = (value, at) => {
  if (value == null) return null;
  if (!isObject(value)) throw shape(at);
  return value;
};
// One of a few words.
const oneOf = (value, words, at) => {
  if (typeof value !== 'string' || !words.includes(value)) throw shape(at);
  return value;
};

function readReader(raw, at) {
  const { text: kind, width, starts: rawStarts, begin, code, end } = pick(raw, ['text', 'width', 'starts', 'begin', 'code', 'end'], at);
  const encoding = oneOf(kind, ['either', 'cp437', 'utf8'], `${at}.text`);
  if (!(Number.isInteger(width) && width >= 0 && width <= MAX_COLS)) throw shape(`${at}.width`);
  const starts = copy(rawStarts);
  const most = encoding === 'cp437' ? 255 : 127;
  if (!starts || !starts.length || starts.length > MOST_STARTS || !starts.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= most)) throw shape(`${at}.starts`);
  return Object.freeze({
    text: encoding, width, starts: Object.freeze(starts),
    begin: fn(begin, `${at}.begin`, true), code: fn(code, `${at}.code`), end: fn(end, `${at}.end`, true),
  });
}

// A writer's cannot: a solver's chars, but never '?', which is what any character it can't write falls back to.
function readCannot(cannot, at) {
  const chars = readChars(cannot, at);
  if (chars.includes('?')) throw shape(at);
  return chars;
}

// A writer with file (level 6) writes the whole file itself, so it takes none of a cell writer's fields.
const CELL_WRITER = ['text', 'blink', 'sauce', 'chars', 'cannot', 'start', 'color', 'lineEnd', 'end'];

function readWriter(raw, at, level) {
  const fields = pick(raw, ['colors', 'notes', 'options', ...CELL_WRITER, ...(level >= FILE_LEVEL ? ['file'] : []), ...(level >= LAYOUT_LEVEL ? ['layout'] : [])], at);
  if (fields.layout !== undefined && fields.file === undefined) throw shape(`${at}.layout`); // layout (level 7) lays out what file writes
  if (fields.file !== undefined) {
    for (const key of CELL_WRITER) if (fields[key] !== undefined) throw shape(`${at}.${key}`);
    const options = readOptions(fields.options, at, level);
    options.forEach((option, i) => {
      if (option.kind !== 'checkbox' && option.kind !== 'choice') throw shape(`${at}.options[${i}]`);
    });
    return Object.freeze({
      colors: oneOf(fields.colors, ['cga', 'vga', 'any'], `${at}.colors`), file: fn(fields.file, `${at}.file`), layout: fn(fields.layout, `${at}.layout`, true),
      notes: fn(fields.notes, `${at}.notes`, true), options,
      text: null, blink: false, sauce: null, chars: Object.freeze({}), cannot: Object.freeze([]),
      start: null, color: null, lineEnd: null, end: null,
    });
  }
  const encoding = oneOf(fields.text, ['cp437', 'utf8'], `${at}.text`);
  if (fields.blink !== undefined && typeof fields.blink !== 'boolean') throw shape(`${at}.blink`);
  const sauce = fields.sauce == null ? null : oneOf(fields.sauce, ['ascii', 'ansi'], `${at}.sauce`);
  const chars = {};
  if (fields.chars !== undefined) {
    if (!isObject(fields.chars)) throw shape(`${at}.chars`);
    const keys = Object.keys(fields.chars);
    if (keys.length > MOST_CHARS) throw shape(`${at}.chars`);
    for (const key of keys) {
      const bytes = copy(fields.chars[key]);
      if ([...key].length !== 1 || /\p{Cc}|\p{M}/u.test(key) || isWideChar(key) || !bytes || !bytes.length || bytes.length > MOST_CHAR_BYTES
        || !bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw shape(`${at}.chars`);
      chars[key] = Object.freeze(bytes);
    }
  }
  const options = readOptions(fields.options, at, level);
  options.forEach((option, i) => {
    if (option.kind !== 'checkbox' && option.kind !== 'choice') throw shape(`${at}.options[${i}]`);
  });
  return Object.freeze({
    colors: oneOf(fields.colors, ['cga', 'vga', 'any'], `${at}.colors`), text: encoding, blink: fields.blink ?? false, sauce,
    chars: Object.freeze(chars), cannot: readCannot(fields.cannot, `${at}.cannot`),
    start: fn(fields.start, `${at}.start`, true), color: fn(fields.color, `${at}.color`), lineEnd: fn(fields.lineEnd, `${at}.lineEnd`),
    end: fn(fields.end, `${at}.end`, true), notes: fn(fields.notes, `${at}.notes`, true), options,
  });
}

function readFormat(raw, index, level) {
  const at = `formats[${index}]`;
  return guarded(at, () => {
    if (!isObject(raw)) throw shape(at);
    const { id, name: rawName, extensions: rawExtensions, claims, read, write } = pick(raw, ['id', 'name', 'extensions', 'claims', 'read', 'write'], at);
    if (typeof id !== 'string' || !ID.test(id)) throw shape(`${at}.id`);
    const name = words(rawName, `${at}.name`, level);
    const wholeFile = !!write && isObject(write) && write.file !== undefined && read == null; // may have no extensions (below level 6, file is refused at write.file)
    const extensions = wholeFile && rawExtensions === undefined ? [] : copy(rawExtensions);
    if (!extensions || (!extensions.length && !wholeFile) || extensions.length > MOST_EXTENSIONS || new Set(extensions).size < extensions.length
      || !extensions.every(goodExtension)) throw shape(`${at}.extensions`);
    const kept = fn(claims, `${at}.claims`, true);
    if (!kept && extensions.some((ext) => ART_EXTENSIONS.includes(ext))) throw shape(`${at}.claims`); // an extension Phosphor reads itself needs a say
    const reader = section(read, `${at}.read`), writer = section(write, `${at}.write`);
    if (!reader && !writer) throw shape(at);
    const readerDef = reader && readReader(reader, `${at}.read`), writerDef = writer && readWriter(writer, `${at}.write`, level);
    return Object.freeze({
      id, name, extensions: Object.freeze(extensions), claims: kept, read: readerDef, write: writerDef,
      options: writerDef ? writerDef.options : Object.freeze([]),
    });
  });
}

// A script's default export read into frozen parts: { solvers, brushes, shapes, filters, formats, cellData, layerSettings }, each possibly
// empty, never all, and save, a function or null. `level` is the manifest's: a list or field of a later level is a field this one doesn't know, and words by
// language below level 3 are refused at their field.
export function readScript(namespace, level = API_LEVEL) {
  const exported = guarded('default', () => {
    const value = namespace?.default;
    if (!isObject(value)) throw shape('default');
    onlyKnown(Object.keys(value), [...(level >= 3 ? ['solvers', 'brushes', 'shapes', 'filters', 'formats'] : ['solvers', 'brushes', 'shapes', 'filters']), ...(level >= CELL_DATA_LEVEL ? ['cellData', 'save'] : []), ...(level >= LAYOUT_LEVEL ? ['layerSettings'] : [])], '');
    return value;
  });
  const lists = Object.freeze({
    solvers: readKind(exported, 'solvers', readSolver, level),
    brushes: readKind(exported, 'brushes', readBrush, level),
    shapes: readKind(exported, 'shapes', readShape, level),
    filters: readKind(exported, 'filters', readFilter, level),
    formats: readKind(exported, 'formats', readFormat, level),
    cellData: readKind(exported, 'cellData', readCellKind, level),
    layerSettings: readKind(exported, 'layerSettings', readLayerSetting, level),
  });
  // save is the script's one hook on the Save, for the data its kinds keep (on cells or layers): without a kind there's
  // nothing for it to save.
  const save = guarded('save', () => fn(exported.save, 'save', true));
  if (save && !lists.cellData.length && !lists.layerSettings.length) throw shape('save');
  if (!Object.values(lists).some((list) => list.length)) throw shape('default');
  return Object.freeze({ ...lists, save });
}

// A shape's outline function's answer, read into frozen outlines: each { closed, points }, a point being
// [x, y, inX, inY, outX, outY] (a 2-number point has no handles). 1-200 outlines, 500 points in all, every number finite.
export function readOutlines(raw) {
  try {
    const list = copy(raw);
    if (!list || list.length < 1 || list.length > MOST_OUTLINES) throw shape('outline');
    let total = 0;
    const outlines = list.map((item) => {
      if (!isObject(item)) throw shape('outline');
      const { closed, points: rawPoints } = pick(item, ['closed', 'points'], 'outline');
      const points = copy(rawPoints);
      if (typeof closed !== 'boolean' || !points || points.length < 2) throw shape('outline');
      total += points.length;
      if (total > MOST_POINTS) throw shape('outline');
      return Object.freeze({
        closed,
        points: Object.freeze(points.map((point) => {
          const numbers = copy(point);
          if (!numbers || (numbers.length !== 2 && numbers.length !== 6) || !numbers.every(num)) throw shape('outline');
          return Object.freeze(numbers.length === 2 ? [...numbers, 0, 0, 0, 0] : numbers);
        })),
      });
    });
    return Object.freeze(outlines);
  } catch (error) {
    throw error instanceof ManifestError ? error : shape('outline');
  }
}
