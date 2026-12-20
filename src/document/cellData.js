// Cell data: records plugins keep on grid cells, each on a layer, { plugin id: { kind id: { layer id: { 'col,row': record } } } }
// (a layer id has no comma, a place always one). A drawing saved before records were on layers has a kind's places
// straight under it; cleanCellData keeps them there, and the drawing opened moves them onto its layers (cellDataOnLayers). A record is a plain
// object of values under any names: numbers, booleans, text, and lists and objects of those. This is the data alone,
// checked without any plugin, so a drawing opened with a plugin off or missing keeps what it kept; whether a plugin likes
// a record is its own question. It has no limits of its own, and isn't kept in localStorage (the setting's local: false):
// autosave, in IndexedDB, brings it back. It never goes into a room.
import { MAX_COLS, maxRowsBeside } from '../lib/Cells.js';
import { ID } from '../plugins/script.js';
import { goodPluginId } from '../plugins/manifest.js';
import { isLayerId } from './layerInfo.js';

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
export const plain = (value) => {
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

// A map from outside (a file, the browser's storage) as a drawing may hold it: what isn't a record of a plugin's kind at
// a place on a layer, or at a place straight under its kind (an older drawing's, for cellDataOnLayers), is left out, and
// a layer, kind or plugin left with none. Anything else is {}. It can't know which layers the drawing has.
export function cleanCellData(value) {
  const clean = {};
  if (!plain(value)) return clean;
  const put = (pluginId, kindId, layerId, key, record) => {
    const kept = isPlace(key) ? cleanRecord(record) : undefined;
    if (!kept) return;
    const kind = ((clean[pluginId] ??= {})[kindId] ??= {});
    if (layerId) (kind[layerId] ??= {})[key] = kept;
    else kind[key] = kept;
  };
  for (const [pluginId, kinds] of Object.entries(value)) {
    if (!goodPluginId(pluginId) || !plain(kinds)) continue;
    for (const [kindId, keys] of Object.entries(kinds)) {
      if (!ID.test(kindId) || !plain(keys)) continue;
      for (const [key, held] of Object.entries(keys)) {
        if (!isLayerId(key)) put(pluginId, kindId, null, key, held);
        else if (plain(held)) for (const [place, record] of Object.entries(held)) put(pluginId, kindId, key, place, record);
      }
    }
  }
  return clean;
}

// An older drawing's records (a kind's places straight under it, as cleanCellData keeps them) moved onto the layer
// layerAt(col, row) names, and the records on a layer not in ids (the drawing's layers) dropped: a layer id is used
// again (newLayerId), so they'd land on the next new layer. A layer's own record stays where an older one would land on
// it. Itself when nothing moves or goes.
export function cellDataOnLayers(cellData, ids, layerAt) {
  const has = new Set(ids);
  const stays = (kind) => Object.keys(kind).every((key) => has.has(key));
  if (Object.values(cellData).every((kinds) => Object.values(kinds).every(stays))) return cellData;
  const next = {};
  for (const [pluginId, kinds] of Object.entries(cellData)) {
    for (const [kindId, kind] of Object.entries(kinds)) {
      const out = {};
      for (const [key, held] of Object.entries(kind)) if (has.has(key)) out[key] = { ...held };
      for (const [key, record] of Object.entries(kind)) {
        if (!isPlace(key)) continue;
        const layer = (out[layerAt(...placeOf(key))] ??= {});
        layer[key] ??= record;
      }
      if (Object.keys(out).length) (next[pluginId] ??= {})[kindId] = out;
    }
  }
  return next;
}

// A kind's ref's own id, after its plugin's ('plugin:jane.marks/mark' is 'mark'); its plugin is pluginOfSolver's.
export const kindIdOf = (ref) => ref.slice(ref.lastIndexOf('/') + 1);

// A kind's map of places on a layer, or one frozen empty object.
export const kindRecords = (cellData, pluginId, kindId, layerId) => cellData[pluginId]?.[kindId]?.[layerId] ?? EMPTY;

export const hasCellData = (cellData) => !!cellData && Object.keys(cellData).length > 0;

// The map with changes ({ place key: record, or null to remove }) made to one plugin's kind on a layer. Itself when
// nothing changes; a layer, kind or plugin left with nothing is gone, and the ones not touched keep their objects.
export function withChanges(cellData, pluginId, kindId, layerId, changes) {
  const before = kindRecords(cellData, pluginId, kindId, layerId);
  const after = { ...before };
  for (const [key, record] of Object.entries(changes)) {
    if (record === null) delete after[key];
    else after[key] = record;
  }
  const keys = Object.keys(after);
  if (keys.length === Object.keys(before).length && keys.every((key) => after[key] === before[key])) return cellData;
  const layers = { ...cellData[pluginId]?.[kindId] };
  if (keys.length) layers[layerId] = after;
  else delete layers[layerId];
  const kinds = { ...cellData[pluginId] };
  if (Object.keys(layers).length) kinds[kindId] = layers;
  else delete kinds[kindId];
  const next = { ...cellData };
  if (Object.keys(kinds).length) next[pluginId] = kinds;
  else delete next[pluginId];
  return next;
}

// A crop: every layer's records moved by dc, dr and dropped outside cols by lines. Itself when nothing moves or goes.
export function croppedCellData(cellData, dc, dr, cols, lines) {
  const everyPlace = (test) => Object.values(cellData).every((kinds) => Object.values(kinds).every((layers) => Object.values(layers).every((places) => Object.keys(places).every(test))));
  if (!dc && !dr && everyPlace((key) => {
    const [col, row] = placeOf(key);
    return col < cols && row < lines;
  })) return cellData;
  const next = {};
  for (const [pluginId, kinds] of Object.entries(cellData)) {
    for (const [kindId, layers] of Object.entries(kinds)) {
      for (const [layerId, places] of Object.entries(layers)) {
        for (const [key, record] of Object.entries(places)) {
          const [col, row] = placeOf(key).map((v, i) => v + (i ? dr : dc));
          if (col >= 0 && col < cols && row >= 0 && row < lines) (((next[pluginId] ??= {})[kindId] ??= {})[layerId] ??= {})[placeKey(col, row)] = record;
        }
      }
    }
  }
  return next;
}

// A layer's records, { plugin id: { kind id: { 'col,row': record } } }, or null when it has none: what a layer leaving the
// stack takes with it (layers.js takeOut).
export function layerRecords(cellData, layerId) {
  let out = null;
  for (const [pluginId, kinds] of Object.entries(cellData)) {
    for (const [kindId, layers] of Object.entries(kinds)) if (layers[layerId]) ((out ??= {})[pluginId] ??= {})[kindId] = layers[layerId];
  }
  return out;
}

// The map with the layer's records made records (layerRecords', or null for none). Itself when nothing changes.
export function withLayerRecords(cellData, layerId, records) {
  let next = cellData;
  const put = (pluginId, kindId) => {
    const had = Object.keys(kindRecords(cellData, pluginId, kindId, layerId)).map((key) => [key, null]);
    next = withChanges(next, pluginId, kindId, layerId, { ...Object.fromEntries(had), ...records?.[pluginId]?.[kindId] });
  };
  for (const map of [cellData, records ?? {}]) for (const [pluginId, kinds] of Object.entries(map)) for (const kindId of Object.keys(kinds)) put(pluginId, kindId);
  return next;
}

// A merge: the records of the layers ids inside rect ({ c0, r0, c1, r1 }; all of them with none) joined onto the layer
// to (one of ids), a later one's winning a cell they share: ids bottom first, as what shows there is the higher one's art.
// Itself when nothing moves.
export function joinedCellData(cellData, ids, to, rect = null) {
  const inside = (key) => {
    const [col, row] = placeOf(key);
    return !rect || (col >= rect.c0 && col <= rect.c1 && row >= rect.r0 && row <= rect.r1);
  };
  let next = cellData;
  for (const [pluginId, kinds] of Object.entries(cellData)) {
    for (const [kindId, layers] of Object.entries(kinds)) {
      const joined = {};
      for (const id of ids) {
        const taken = Object.entries(layers[id] ?? {}).filter(([key]) => inside(key));
        Object.assign(joined, Object.fromEntries(taken));
        if (id !== to) next = withChanges(next, pluginId, kindId, id, Object.fromEntries(taken.map(([key]) => [key, null])));
      }
      next = withChanges(next, pluginId, kindId, to, joined);
    }
  }
  return next;
}
