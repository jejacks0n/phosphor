/**
 * The base layer's record, kept with its pixels: pinned characters (the converter keeps them
 * instead of picking one). Erasing the base is black pixels plus a pinned space. Records are frozen
 * and replaced on every change, like the edit cells, so undo can keep both sides and identity says
 * what changed.
 *
 * BaseRecords = { pins: Map<'col,row', char>, indexes: Map<'col,row', { fgIndex?, bgIndex? }> }. Indexes sit beside a
 * pin: the 256-color index its cell's color was given when a lower index shares the color (xterm's 16 and 231, as edit
 * cells' fgIndex and bgIndex), so the export writes it back. chars: the ▄ pins that are characters (Map<'col,row', true>):
 * a ▄ pin is otherwise its cell's two pixels as ANSI shows them (a merge's or Colors only's), which the ASCII styles
 * convert (Renderer.pinAt); one of these was a laid or typed ▄ and shows as ▄ in every style. docs/model.md R15.
 * backed: the pins whose top pixel is a background even where it's the bottom's color (Map<'col,row', true>): a character
 * on a background of its own color merged down, a box of that color, which Color ASCII would show as that color's ink on
 * black (pinnedCell). docs/model.md R8.
 */
import { cellKey, moveCells, parseKey } from './editCells.js';
import { cellAt, isWideChar } from '../lib/Cells.js';
import { usableChar } from '../lib/CharWidth.js';

const make = (pins, indexes = new Map(), chars = new Map(), backed = new Map()) => Object.freeze({ pins, indexes, chars, backed });

// Whether the pin at key is a ▄ that's a character (chars), not two pixels.
export const isCharPin = (records, key) => records.chars.has(key) && records.pins.get(key) === '▄';

// Whether the pin at key shows its top pixel as a background even where the two are one color (backed, R8).
export const isBackedPin = (records, key) => records.backed.has(key);

export const EMPTY_BASE = make(new Map());

// A cell's indexes ({ fgIndex?, bgIndex? }) as kept beside its pin, or undefined when it has none.
const indexesOf = ({ fgIndex, bgIndex }) => (fgIndex === undefined && bgIndex === undefined ? undefined
  : Object.freeze({ ...(fgIndex !== undefined && { fgIndex }), ...(bgIndex !== undefined && { bgIndex }) }));
const sameIndexes = (a, b) => a?.fgIndex === b?.fgIndex && a?.bgIndex === b?.bgIndex;

// list: [{ col, row, char, fgIndex?, bgIndex?, glyph?, backed? }], each cell pinned to its char with its indexes (none
// when it has none). glyph: whether a ▄ is a character (chars); left out, a ▄ written over a ▄ keeps what it was (a
// recolor, a flip), and any other character has none. backed: whether it shows a background of its top pixel's color
// (R8); left out, the same character written over it keeps what it was, and any other has none.
export function withPins(records, list) {
  const charAfter = (cell, key) => cell.char === '▄' && (cell.glyph ?? isCharPin(records, key));
  const backedAfter = (cell, key) => cell.backed ?? (records.pins.get(key) === cell.char && isBackedPin(records, key));
  if (list.every((cell) => {
    const key = cellKey(cell.col, cell.row);
    return records.pins.get(key) === cell.char && sameIndexes(records.indexes.get(key), cell) && charAfter(cell, key) === records.chars.has(key) && backedAfter(cell, key) === records.backed.has(key);
  })) return records;
  const pins = new Map(records.pins), indexes = new Map(records.indexes), chars = new Map(records.chars), backed = new Map(records.backed);
  for (const cell of list) {
    const key = cellKey(cell.col, cell.row), kept = indexesOf(cell), glyph = charAfter(cell, key), back = backedAfter(cell, key);
    pins.set(key, cell.char);
    if (kept) indexes.set(key, kept);
    else indexes.delete(key);
    if (glyph) chars.set(key, true);
    else chars.delete(key);
    if (back) backed.set(key, true);
    else backed.delete(key);
  }
  return make(pins, indexes, chars, backed);
}

export function withoutPins(records, cells) {
  const keys = cells.map(({ col, row }) => cellKey(col, row)).filter(key => records.pins.has(key));
  if (!keys.length) return records;
  const pins = new Map(records.pins), indexes = new Map(records.indexes), chars = new Map(records.chars), backed = new Map(records.backed);
  keys.forEach(key => { pins.delete(key); indexes.delete(key); chars.delete(key); backed.delete(key); });
  return make(pins, indexes, chars, backed);
}

// The records with line and column moves made (moveCells): each pin goes with its indexes and marks.
export function movePins(records, moves) {
  const pins = moveCells(records.pins, moves);
  return pins === records.pins ? records : make(pins, moveCells(records.indexes, moves), moveCells(records.chars, moves), moveCells(records.backed, moves));
}

// The records on a resized grid (cols x rows grid pixels), following the picture the way the paint
// does (transform: resizeTransform's, in grid pixels): a pin goes to the one cell over its old
// center, and drops when that's off the grid.
export function remapBaseRecords(records, { offsetX, offsetY, scaleX, scaleY }, cols, rows) {
  if (!records.pins.size) return records;
  const pins = new Map(), indexes = new Map(), chars = new Map(), backed = new Map();
  for (const [key, char] of records.pins) {
    const { col, row } = parseKey(key);
    const to = cellAt(offsetX + (col + 0.5) * scaleX, offsetY + (2 * row + 1) * scaleY, cols, rows);
    if (!to) continue;
    const at = cellKey(to.col, to.row);
    pins.set(at, char);
    if (records.indexes.has(key)) indexes.set(at, records.indexes.get(key));
    else indexes.delete(at); // another pin landed here before
    if (records.chars.has(key)) chars.set(at, true);
    else chars.delete(at);
    if (records.backed.has(key)) backed.set(at, true);
    else backed.delete(at);
  }
  return make(pins, indexes, chars, backed);
}

// The records of a base scaled to a layout's box (rendering.js remapLayers, transform resizeTransform's): a ▄ pin that's
// its cell's two pixels (R15) goes with them as remapBaseRecords moves it in a resize; every other pin is a character
// of someone's own and stays in its cell, over a moved pin that lands there.
export function scaledPins(records, transform, cols, rows) {
  const own = [...records.pins.keys()].filter((key) => records.pins.get(key) !== '▄' || records.chars.has(key));
  if (own.length === records.pins.size) return records;
  const moved = remapBaseRecords(withoutPins(records, own.map(parseKey)), transform, cols, rows);
  return withPins(moved, own.map((key) => ({ ...parseKey(key), char: records.pins.get(key), ...records.indexes.get(key), glyph: records.chars.has(key), backed: records.backed.has(key) })));
}

// Whether a layout map (rendering.js remapLayers: for each cell of a cols-wide grid, the drawn cell, row × drawnCols +
// col, it copies, or -1) has the cell after target i, on its row, copy the cell after i's, on that one's: where a wide
// character copied to i shows whole. One it doesn't follow is a space.
export const trailFollows = (map, i, drawnCols, cols) => (i + 1) % cols !== 0 && map[i] % drawnCols < drawnCols - 1 && map[i + 1] === map[i] + 1;

// The records laid out by a map (trailFollows'). A pin goes with its indexes to every cell that copies it, a wide one a
// space where its trail doesn't follow; a -1 has none.
export function remapPins(records, map, drawnCols, cols) {
  const pins = new Map(), indexes = new Map(), chars = new Map(), backed = new Map();
  map.forEach((from, i) => {
    const key = from < 0 ? null : cellKey(from % drawnCols, Math.floor(from / drawnCols)), pin = key && records.pins.get(key);
    if (pin == null) return;
    const at = cellKey(i % cols, Math.floor(i / cols));
    pins.set(at, isWideChar(pin) && !trailFollows(map, i, drawnCols, cols) ? ' ' : pin);
    if (records.indexes.has(key)) indexes.set(at, records.indexes.get(key));
    if (records.chars.has(key)) chars.set(at, true);
    if (records.backed.has(key)) backed.set(at, true);
  });
  return pins.size ? make(pins, indexes, chars, backed) : EMPTY_BASE;
}

// For the project file: null when there's nothing to save.
export function serializeBase(records) {
  if (!records.pins.size) return null;
  return { pins: [...records.pins], ...(records.indexes.size && { indexes: [...records.indexes] }), ...(records.chars.size && { chars: [...records.chars.keys()] }), ...(records.backed.size && { backed: [...records.backed.keys()] }) };
}

// Project files (and a room's base) are untrusted: anything that isn't a 'col,row' key (or a pin a cell can hold, or an
// index that's a whole number under 256 beside a pin) is skipped; files from before indexes have none. Files from before
// the base had its own pixels kept erased cells as a record too; they come back as cells (erased: [{ col, row }]) for the
// store to erase, unless a pin is on the same cell.
const KEY = /^\d+,\d+$/;
const isIndex = (v) => Number.isInteger(v) && v >= 0 && v < 256;
export function deserializeBase(json) {
  const pins = (Array.isArray(json?.pins) ? json.pins : []).filter(pair =>
    Array.isArray(pair) && typeof pair[0] === 'string' && KEY.test(pair[0]) && usableChar(pair[1]));
  const pinned = new Set(pins.map(([key]) => key));
  const indexes = (Array.isArray(json?.indexes) ? json.indexes : [])
    .filter(pair => Array.isArray(pair) && pinned.has(pair[0]) && pair[1] && typeof pair[1] === 'object')
    .map(([key, { fgIndex, bgIndex }]) => [key, indexesOf({ fgIndex: isIndex(fgIndex) ? fgIndex : undefined, bgIndex: isIndex(bgIndex) ? bgIndex : undefined })])
    .filter(([, kept]) => kept);
  const pinOf = new Map(pins), chars = (Array.isArray(json?.chars) ? json.chars : []).filter((key) => pinOf.get(key) === '▄'); // a ▄ pin's alone
  const backed = (Array.isArray(json?.backed) ? json.backed : []).filter((key) => pinned.has(key));
  const erased = (Array.isArray(json?.erased) ? json.erased : [])
    .filter(key => typeof key === 'string' && KEY.test(key) && !pinned.has(key)).map(parseKey);
  return { records: pins.length ? make(new Map(pins), new Map(indexes), new Map(chars.map((key) => [key, true])), new Map(backed.map((key) => [key, true]))) : EMPTY_BASE, erased };
}
