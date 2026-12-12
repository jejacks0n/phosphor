// Cell data: records plugins keep on grid cells, { plugin id: { kind id: { 'col,row': record } } }. A record is a small
// plain object of numbers, booleans and short text. This is the data alone, checked without any plugin, so a drawing
// opened with a plugin off or missing keeps what it kept; whether a plugin likes a record is its own question.
import { MAX_COLS, maxRowsBeside } from '../lib/Cells.js';
import { ID, OPTION_ID } from '../plugins/script.js';
import { goodPluginId, plainText } from '../plugins/manifest.js';

// The whole map's JSON. It travels whole in a room's settings message (a host's sendSettings), which a data channel caps
// at 256 KB with every other setting beside it, so it's a quarter of that.
export const MOST_CELL_DATA_JSON = 64 * 1024;
export const MOST_FIELD_TEXT = 256;
const MOST_FIELDS = 12;

export const placeKey = (col, row) => `${col},${row}`;
export const placeOf = (key) => key.split(',').map(Number);

const EMPTY = Object.freeze({});
const json = (value) => JSON.stringify(value).length;

// A place as placeKey writes it, so no two keys name one place, inside the largest drawing.
export function isPlace(key) {
  if (!/^\d+,\d+$/.test(key)) return false;
  const [col, row] = placeOf(key);
  return placeKey(col, row) === key && col < MAX_COLS && row < maxRowsBeside(1);
}

const goodValue = (v) => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || (typeof v === 'string' && v.length <= MOST_FIELD_TEXT && plainText(v)));

// An object as a stranger may have made it: plain, or made without a prototype.
const plain = (value) => {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// A record frozen as { id: value }, or null when it isn't one.
function cleanRecord(record) {
  if (!plain(record)) return null;
  const entries = Object.entries(record);
  if (entries.length > MOST_FIELDS || !entries.every(([id, v]) => OPTION_ID.test(id) && goodValue(v))) return null;
  return Object.freeze(Object.fromEntries(entries));
}

// The length of a map's JSON.
export const cellDataSize = (cellData) => json(cellData);

// A map from outside (a file, a room, the browser's storage) as a drawing may hold it. Entries are taken in order, and
// one that would take its JSON past MOST_CELL_DATA_JSON is left out, the ones after it still tried. Anything else is {}.
export function cleanCellData(value) {
  const clean = {};
  if (!plain(value)) return clean;
  let size = 2; // the JSON of what's taken so far, counted as it grows
  for (const [pluginId, kinds] of Object.entries(value)) {
    if (!goodPluginId(pluginId) || !plain(kinds)) continue;
    for (const [kindId, places] of Object.entries(kinds)) {
      if (!ID.test(kindId) || !plain(places)) continue;
      for (const [key, record] of Object.entries(places)) {
        const kept = isPlace(key) ? cleanRecord(record) : null;
        if (!kept) continue;
        const kind = clean[pluginId]?.[kindId];
        const cost = json(key) + 1 + json(kept) + (kind ? 1 : 0)
          + (kind ? 0 : json(kindId) + 1 + 2 + (clean[pluginId] ? 1 : 0))
          + (clean[pluginId] ? 0 : json(pluginId) + 1 + 2 + (size > 2 ? 1 : 0));
        if (size + cost > MOST_CELL_DATA_JSON) continue;
        size += cost;
        ((clean[pluginId] ??= {})[kindId] ??= {})[key] = kept;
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
