// Cell data: records plugins keep on grid cells, { plugin id: { kind id: { 'col,row': record } } }. A record is a plain
// object of values under any names: numbers, booleans, text, and lists and objects of those. This is the data alone,
// checked without any plugin, so a drawing opened with a plugin off or missing keeps what it kept; whether a plugin likes
// a record is its own question. It has no limits of its own: the project's (MOST_PROJECT_BYTES) hold it. It never goes
// into a room.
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

// A value a record may hold: a finite number, a boolean, a string, or a list or plain object of these at any depth. It's
// walked without recursion, so no depth runs out the stack, and an object met twice (inside itself, say) isn't one.
export function goodValue(value) {
  const seen = new Set(), left = [value];
  while (left.length) {
    const v = left.pop();
    if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || typeof v === 'string') continue;
    if (!(Array.isArray(v) || plain(v)) || seen.has(v)) return false;
    seen.add(v);
    left.push(...Object.values(v));
  }
  return true;
}

// A record: a plain object of good values, under any names.
export const goodRecord = (record) => plain(record) && goodValue(record);

// A good value frozen through, each list and object in it; it's already frozen when it came from here.
export function deepFrozen(value) {
  const left = [value];
  while (left.length) {
    const v = left.pop();
    if (v === null || typeof v !== 'object' || Object.isFrozen(v)) continue;
    Object.freeze(v);
    left.push(...Object.values(v));
  }
  return value;
}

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
        if (isPlace(key) && goodRecord(record)) ((clean[pluginId] ??= {})[kindId] ??= {})[key] = deepFrozen(structuredClone(record));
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
