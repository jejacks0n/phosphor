// Cell data: records plugins keep on grid cells, { plugin id: { kind id: { 'col,row': record } } }. A record is a plain
// object of values under any names: numbers, booleans, text, and lists and objects of those. This is the data alone,
// checked without any plugin, so a drawing opened with a plugin off or missing keeps what it kept; whether a plugin likes
// a record is its own question. It has no limits of its own, and isn't kept in localStorage (the setting's local: false):
// autosave, in IndexedDB, brings it back. It never goes into a room.
import { MAX_COLS, maxRowsBeside } from '../lib/Cells.js';
import { ID } from '../plugins/script.js';
import { goodPluginId } from '../plugins/manifest.js';

export const placeKey = (col, row) => `${col},${row}`;
export const placeOf = (key) => key.split(',').map(Number);

const EMPTY = Object.freeze({});

// A place as placeKey writes it, so no two keys name one place, inside the largest drawing.
export function isPlace(key) {
  if (!/^\d+,\d+$/.test(key)) return false;
  const [col, row] = placeOf(key);
  return placeKey(col, row) === key && col < MAX_COLS && row < maxRowsBeside(1);
}

// An object as a stranger may have made it: plain, or made without a prototype.
const plain = (value) => {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const leaf = (v) => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || typeof v === 'string');
// A list or plain object to copy into, with where the walk is in it; null for anything else.
const opened = (v) => (Array.isArray(v) ? { v, out: new Array(v.length), keys: null, i: 0 } : plain(v) ? { v, out: {}, keys: Object.keys(v), i: 0 } : null);

// A value a record may hold, copied and frozen through, or undefined when it isn't one: a finite number, a boolean, a
// string, or a list (with no holes) or plain object of these, at any depth. Good means it's the same after a trip
// through JSON. One walk with a stack of its own checks, copies and freezes, so no depth or length runs out the call
// stack; a list or object inside itself isn't one, and one used twice is copied twice.
export function cleanValue(value) {
  if (leaf(value)) return value;
  const top = opened(value);
  if (!top) return undefined;
  const stack = [top], path = new Set([value]); // the lists and objects the walk is inside
  while (stack.length) {
    const frame = stack[stack.length - 1], { v, out, keys } = frame;
    if (frame.i === (keys ? keys.length : v.length)) {
      stack.pop();
      path.delete(v);
      Object.freeze(out);
      continue;
    }
    const key = keys ? keys[frame.i] : frame.i;
    frame.i++;
    if (!keys && !(key in v)) return undefined; // a hole, which JSON makes null
    const item = v[key], child = leaf(item) || path.has(item) ? null : opened(item);
    if (!leaf(item) && !child) return undefined;
    // Defined, not set: a name may be __proto__.
    Object.defineProperty(out, key, { value: child ? child.out : item, enumerable: true, writable: true, configurable: true });
    if (!child) continue;
    stack.push(child);
    path.add(item);
  }
  return top.out;
}

export const goodValue = (value) => cleanValue(value) !== undefined;

// A record, a plain object of good values under any names, copied and frozen through; undefined when it isn't one.
export const cleanRecord = (record) => (plain(record) ? cleanValue(record) : undefined);

// The length of a map's JSON.
export const cellDataSize = (cellData) => JSON.stringify(cellData).length;

// A map from outside (a file, the browser's storage) as a drawing may hold it: what isn't a record of a plugin's kind at
// a place is left out. Anything else is {}.
export function cleanCellData(value) {
  const clean = {};
  if (!plain(value)) return clean;
  for (const [pluginId, kinds] of Object.entries(value)) {
    if (!goodPluginId(pluginId) || !plain(kinds)) continue;
    for (const [kindId, places] of Object.entries(kinds)) {
      if (!ID.test(kindId) || !plain(places)) continue;
      for (const [key, record] of Object.entries(places)) {
        const kept = isPlace(key) ? cleanRecord(record) : undefined;
        if (kept) ((clean[pluginId] ??= {})[kindId] ??= {})[key] = kept;
      }
    }
  }
  return clean;
}

// A kind's ref's own id, after its plugin's ('plugin:jane.marks/mark' is 'mark'); its plugin is pluginOfSolver's.
export const kindIdOf = (ref) => ref.slice(ref.lastIndexOf('/') + 1);

// A kind's map of places, or one frozen empty object.
export const kindRecords = (cellData, pluginId, kindId) => cellData[pluginId]?.[kindId] ?? EMPTY;

export const hasCellData = (cellData) => !!cellData && Object.keys(cellData).length > 0;

// The map with changes ({ place key: record, or null to remove }) made to one plugin's kind. Itself when nothing
// changes; a plugin or kind left with nothing is gone, and the ones not touched keep their objects.
export function withChanges(cellData, pluginId, kindId, changes) {
  const before = kindRecords(cellData, pluginId, kindId);
  const after = { ...before };
  for (const [key, record] of Object.entries(changes)) {
    if (record === null) delete after[key];
    else after[key] = record;
  }
  const keys = Object.keys(after);
  if (keys.length === Object.keys(before).length && keys.every((key) => after[key] === before[key])) return cellData;
  const kinds = { ...cellData[pluginId] };
  if (keys.length) kinds[kindId] = after;
  else delete kinds[kindId];
  const next = { ...cellData };
  if (Object.keys(kinds).length) next[pluginId] = kinds;
  else delete next[pluginId];
  return next;
}

// A crop: every record moved by dc, dr and dropped outside cols by lines. Itself when nothing moves or goes.
export function croppedCellData(cellData, dc, dr, cols, lines) {
  if (!dc && !dr) {
    const inside = Object.values(cellData).every((kinds) => Object.values(kinds).every((places) => Object.keys(places).every((key) => {
      const [col, row] = placeOf(key);
      return col < cols && row < lines;
    })));
    if (inside) return cellData;
  }
  const next = {};
  for (const [pluginId, kinds] of Object.entries(cellData)) {
    for (const [kindId, places] of Object.entries(kinds)) {
      for (const [key, record] of Object.entries(places)) {
        const [col, row] = placeOf(key).map((v, i) => v + (i ? dr : dc));
        if (col >= 0 && col < cols && row >= 0 && row < lines) ((next[pluginId] ??= {})[kindId] ??= {})[placeKey(col, row)] = record;
      }
    }
  }
  return next;
}
