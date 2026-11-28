/**
 * Numbers every change to the edit layer and keeps, per position, who drew there in order over what it
 * started with, so undo can take back one person's stroke and leave everyone else's. What it returns is
 * a Numbered, { n, by, stroke, cells, runs }, for the caller to apply and send; nothing here touches the
 * picture, it only reads it. While numbering, one too big for mostBytes takes a number per piece: it comes
 * back whole, to apply, with those pieces as parts, to send. readCell(key) gives a cell's entry (reader(), when given, a
 * readCell good while a submit, undo or redo runs, so one with many cells reads its picture once), and readTile(x, y, id) a tile's RGBA pixels
 * on layer id: x and y TILE-aligned, always TILE x TILE, transparent past the layer's edge. Keys and runs name their layer
 * (layerInfo.js: layerKey; a run is [x, y, length, rgba, id?], no id the edit layer's), and so do tiles: 'x,y' on the
 * edit layer, 'id:x,y' on another, so each layer's positions have stacks of their own. Both are read the first
 * time a position is touched, and again while only undone strokes are there, so they must show the picture with
 * every Numbered so far applied, and without the change being submitted.
 *
 * Cells: a position's stack is the strokes that wrote it, oldest first, and each stroke holds its values.
 * Paint: per tile, what it started with and a list of entries, oldest first. An entry is one stroke's
 * pixels in that tile as a typed array, so a stroke costs what its tiles do however its pixels are spread.
 * An undone stroke keeps its place in each stack, showing nowhere, so its redo puts it back where it was:
 * under whatever anyone drew over it since, as undo leaves that on top.
 */
import { hashCell, hashPixel, eachPixel, pack, changeBytes, splitChange, Tail } from './changes.js';
import { TILE } from './History.js';
import { isLayerId, keyLayer, layerKey, onLayer } from './layerInfo.js';
import { isShapeKey } from './shapes.js';

// In a room; alone, History's limits decide and tell us through forget.
const MOST_STROKES = 50;
const MOST_BYTES = 64 * 1024 * 1024;

// An entry counts as a before and an after, what a tile costs in History. It really holds less: entries
// in a tile share one start.
const TILE_BYTES = 2 * TILE * TILE * 4;
const CELL_BYTES = 128; // about: a key, an entry and a place in a stack

// In an entry 0 means "this stroke didn't write here", so transparent, which is a value, is held as this.
// It can't be a real color: a pixel without alpha is always packed as 0.
const ERASED = 0x100;
const held = (rgba) => (rgba & 0xff ? rgba : ERASED);
const color = (value) => (value === ERASED ? 0 : value);

const sameCell = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const noStacks = () => ({ cells: new Map(), tiles: new Map(), strokes: new Map(), bytes: 0 });

// A tile's pixels for JSON, mostly nothing: [index, value, index, value...].
const sparse = (px) => {
  const pairs = [];
  for (let i = 0; i < px.length; i++) if (px[i]) pairs.push(i, px[i]);
  return pairs;
};
const filled = (pairs) => {
  const px = new Uint32Array(TILE * TILE);
  for (let i = 0; i < pairs.length; i += 2) px[pairs[i]] = pairs[i + 1];
  return px;
};

// kept() as JSON can carry it, for a handover. A stroke's array is the same array as its entry's in a tile (an
// undo goes by that), so arrays go in a table and are named by place. No tail: the new host has its own.
export function keptForWire({ n, epoch, limits, sum, stacks }) {
  const places = new Map();
  const place = (px) => {
    if (!places.has(px)) places.set(px, places.size);
    return places.get(px);
  };
  const strokes = [...stacks.strokes.values()].map(({ id, by, undone, bytes, cells, paint }) => ({ id, by, undone, bytes, cells: [...cells], paint: [...paint].map(([name, px]) => [name, place(px)]) }));
  const cells = [...stacks.cells].map(([key, { base, strokes: on }]) => [key, base, on.map(({ id }) => id)]);
  const tiles = [...stacks.tiles].map(([name, { x, y, base, entries }]) => [name, x, y, sparse(base), entries.map(({ stroke, px }) => [stroke, place(px)])]);
  return { n, epoch, limits, sum, bytes: stacks.bytes, strokes, cells, tiles, arrays: [...places.keys()].map(sparse) };
}

// Each array or tile sent costs a whole tile here, however few bytes it took to say. A ledger at its limit holds about
// 2000 (MOST_BYTES), and the newest stroke may run past that.
const MOST_WIRE_TILES = 8192;
// A ledger keeps MOST_STROKES a person, of the most a room can list (ponytail: at a time, and it holds those gone too: a room
// through more than that refuses a hand-over, and undo starts over); and a stack costs a cell in some stroke.
const MOST_WIRE_STROKES = MOST_STROKES * 64;
const MOST_WIRE_CELLS = MOST_BYTES / CELL_BYTES;
const must = (ok) => { if (!ok) throw new Error('Not a ledger'); };
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const isPairs = (pairs) => Array.isArray(pairs) && pairs.length % 2 === 0 && pairs.length <= 2 * TILE * TILE
  && pairs.every((value, i) => (i % 2 ? Number.isInteger(value) && value > 0 && value <= 0xffffffff : Number.isInteger(value) && value >= 0 && value < TILE * TILE));

// keptForWire's other side, from a stranger: it throws for anything a ledger couldn't have said, by what it's made
// of and by what its parts say of each other, as undo and redo walk from one to the other without looking. What a
// cell holds is the caller's to read. width, height: the layer, which tiles are inside.
export function keptFromWire({ n, epoch, limits, sum, bytes, strokes, cells, tiles, arrays }, { width = Infinity, height = Infinity } = {}) {
  must(isCount(n) && typeof epoch === 'string' && typeof limits === 'boolean' && Number.isInteger(sum) && isCount(bytes));
  must(Array.isArray(strokes) && Array.isArray(cells) && Array.isArray(tiles) && Array.isArray(arrays));
  must(arrays.length <= MOST_WIRE_TILES && tiles.length <= MOST_WIRE_TILES && arrays.every(isPairs));
  must(strokes.length <= MOST_WIRE_STROKES && cells.length <= MOST_WIRE_CELLS);
  const inLayer = (x, y) => isCount(x) && isCount(y) && !(x % TILE) && !(y % TILE) && x < width && y < height;
  // A tile's name, layerKey(id, 'x,y') with a place inside, as its layer and place; null for any other string.
  const tileAt = (name) => {
    const { id, key } = typeof name === 'string' ? keyLayer(name) : {};
    return isLayerId(id) && layerKey(id, key) === name && /^\d+,\d+$/.test(key) && inLayer(...key.split(',').map(Number)) ? { id, key } : null;
  };
  const pixels = arrays.map(filled);
  const pixelsAt = (at) => {
    must(Number.isInteger(at) && at >= 0 && at < pixels.length);
    return pixels[at];
  };
  const records = new Map();
  for (const { id, by, undone, bytes: held, cells: own, paint } of strokes.map((stroke) => stroke ?? {})) {
    must(typeof id === 'string' && id && !records.has(id) && typeof by === 'string' && typeof undone === 'boolean' && isCount(held));
    must(Array.isArray(own) && Array.isArray(paint) && own.every((cell) => Array.isArray(cell) && cell.length === 2 && typeof cell[0] === 'string'));
    must(paint.every((tile) => Array.isArray(tile) && tile.length === 2 && tileAt(tile[0])));
    records.set(id, { id, by, undone, bytes: held, cells: new Map(own), paint: new Map(paint.map(([name, at]) => [name, pixelsAt(at)])) });
  }
  const stacks = {
    bytes, strokes: records,
    cells: new Map(cells.map((stack) => {
      must(Array.isArray(stack) && stack.length === 3 && typeof stack[0] === 'string' && Array.isArray(stack[2]));
      const [key, base, on] = stack;
      return [key, {
        base,
        strokes: on.map((id) => {
          must(records.get(id)?.cells.has(key));
          return records.get(id);
        }),
      }];
    })),
    tiles: new Map(tiles.map((tile) => {
      must(Array.isArray(tile) && tile.length === 5 && inLayer(tile[1], tile[2]) && tileAt(tile[0])?.key === `${tile[1]},${tile[2]}` && isPairs(tile[3]) && Array.isArray(tile[4]));
      const [name, x, y, base, entries] = tile;
      return [name, {
        x, y, id: tileAt(name).id, base: filled(base),
        entries: entries.map((entry) => {
          must(Array.isArray(entry) && entry.length === 2 && records.get(entry[0])?.paint.has(name));
          return { stroke: entry[0], px: pixelsAt(entry[1]) };
        }),
      }];
    })),
  };
  for (const record of records.values()) {
    if (record.undone) continue; // a ledger from before undone strokes kept their place has them in no stack: restore places them
    for (const key of record.cells.keys()) must(stacks.cells.get(key)?.strokes.includes(record));
    for (const name of record.paint.keys()) must(stacks.tiles.get(name)?.entries.some(({ stroke }) => stroke === record.id));
  }
  return { n, epoch, limits, sum, stacks, tail: [] };
}

export class Ledger {
  // Plain data all the way down, so kept() is just this. Strokes are shared between stacks, which a
  // structured clone keeps.
  #stacks;
  #sum;
  #numbering; // keeping the tail and the sum, which only someone else ever asks for
  #read = null; // reader()'s, while a submit or a flip runs

  constructor({ readCell, reader = null, readTile, n = 0, epoch, tail = new Tail(), sum = 0, limits = false, numbering = true, mostBytes = Infinity }) {
    this.readCell = readCell;
    this.reader = reader;
    this.readTile = readTile;
    this.n = n; // the last number used
    this.epoch = epoch;
    this.tail = tail;
    this.limits = limits;
    this.mostBytes = mostBytes;
    this.#stacks = noStacks();
    this.#sum = sum;
    this.#numbering = numbering;
  }

  // From here on the tail and the sum follow every change: someone drawing alone pays for neither.
  startNumbering({ sum = this.#sum } = {}) {
    this.#numbering = true;
    this.#sum = sum;
  }

  stopNumbering() { this.#numbering = false; }

  // The check over the agreed picture, with every Numbered returned so far already in it. It only means
  // anything while sharing: it follows changes from what it was seeded with, and nothing here scans the
  // picture, so whoever starts sharing or sends a project seeds it.
  get sum() { return this.#sum; }

  seedSum(sum) { this.#sum = sum; }

  // The same person under another name: sharing gives someone drawing alone their id.
  rename(from, to) {
    for (const record of this.#stacks.strokes.values()) if (record.by === from) record.by = to;
  }

  // What its undo or redo moves between at each shape it wrote, for what that would reach (a room's locks): [key, what's
  // under it] and [key, what it wrote]. Reads only what's held.
  recordsOf(stroke) {
    const record = this.#stacks.strokes.get(stroke);
    return [...(record?.cells ?? [])].filter(([key]) => isShapeKey(key)).flatMap(([key, value]) => {
      const { strokes, base } = this.#stacks.cells.get(key), below = strokes.slice(0, strokes.indexOf(record)).findLast((other) => !other.undone);
      return [[key, below ? below.cells.get(key) : base], [key, value]];
    });
  }

  // About what a stroke holds, for History's byte limit.
  bytesOf(stroke) { return this.#stacks.strokes.get(stroke)?.bytes ?? 0; }

  // Null when the stroke is someone else's or was undone: what's asked for can't be recorded honestly.
  submit(by, stroke, { cells = [], runs = [] }) {
    const { strokes } = this.#stacks;
    let record = strokes.get(stroke);
    if (record && (record.by !== by || record.undone)) return null;
    record ??= { id: stroke, by, undone: false, cells: new Map(), paint: new Map(), bytes: 0 };
    // Oldest first means written longest ago, so a stroke still being written isn't what a limit takes.
    // ponytail: one quiet past a limit does go, and its next slice starts over; only what's after that undoes.
    strokes.delete(stroke);
    strokes.set(stroke, record);

    this.#read = this.reader?.() ?? null;
    try {
      for (const [key, entry] of cells) this.#writeCell(record, key, entry ?? null);
    } finally {
      this.#read = null;
    }
    let tile = null;
    eachPixel(runs, (x, y, rgba, id = 'edit') => {
      const tx = Math.floor(x / TILE) * TILE, ty = Math.floor(y / TILE) * TILE;
      if (tile?.x !== tx || tile?.y !== ty || tile.id !== id) tile = this.#tile(tx, ty, id);
      this.#writePixel(record, tile, (y - ty) * TILE + (x - tx), rgba);
    });
    this.#trim(stroke);
    return this.#numbered(by, stroke, cells, runs);
  }

  // Each position it's on top of goes to the next value down; where it's buried nothing shows. Lists only what
  // visibly changes, so someone's undo can be nothing at all but still takes a number.
  undo(by, stroke) { return this.#flip(by, stroke, true); }

  // Back in its place in each stack: where someone drew over it since, theirs stays on top.
  redo(by, stroke) { return this.#flip(by, stroke, false); }

  // A number for a settings, base or project message; those go in the tail through their caller.
  note() { return ++this.n; }

  // A project's effect: the positions don't mean what they did. sum, if given, is the check over the new picture.
  reset({ epoch = this.epoch, sum = this.#sum } = {}) {
    this.epoch = epoch;
    this.#sum = sum;
    this.#stacks = noStacks();
  }

  // A merge empties the stacks and its entry keeps them, to put back when it's undone. Neither touches the
  // sum: a merge in a room is followed by a project, which seeds it.
  takeStacks() {
    const stacks = this.#stacks;
    this.#stacks = noStacks();
    return stacks;
  }

  putStacks(stacks) { this.#stacks = stacks; }

  // A tile is read whole the first time a stroke touches it, and on an animation frame what's under the pixels no
  // stroke has touched can change after that, by way of an earlier frame. The picture has them right now: the
  // caller says when it holds that, on arriving at a frame.
  refreshBases() {
    for (const { x, y, id, base, entries } of this.#stacks.tiles.values()) {
      const data = this.readTile(x, y, id);
      for (let i = 0; i < base.length; i++) if (!entries.some(({ px, undone }) => px[i] && !undone)) base[i] = pack(data, i * 4);
    }
  }

  setLimits(on) {
    this.limits = on;
    this.#trim();
  }

  // What it drew becomes part of what's beneath. Anything under it can never show again, so that goes too.
  forget(stroke) {
    const stacks = this.#stacks, record = stacks.strokes.get(stroke);
    if (!record) return;
    if (record.undone) { // it shows nowhere: it only leaves the stacks
      for (const key of record.cells.keys()) {
        const stack = stacks.cells.get(key);
        stack.strokes.splice(stack.strokes.indexOf(record), 1);
        if (!stack.strokes.length) stacks.cells.delete(key);
      }
      for (const name of record.paint.keys()) {
        const tile = stacks.tiles.get(name);
        tile.entries = tile.entries.filter((entry) => entry.stroke !== stroke);
        if (!tile.entries.length) stacks.tiles.delete(name);
      }
    } else {
      for (const [key, value] of record.cells) {
        const stack = stacks.cells.get(key);
        const below = stack.strokes.splice(0, stack.strokes.indexOf(record) + 1);
        below.pop();
        for (const other of below) {
          other.cells.delete(key);
          other.bytes -= CELL_BYTES;
          stacks.bytes -= CELL_BYTES;
        }
        stack.base = value;
        if (!stack.strokes.length) stacks.cells.delete(key);
      }
      for (const name of record.paint.keys()) {
        const tile = stacks.tiles.get(name);
        tile.entries.forEach((entry, at) => {
          if (entry.stroke !== stroke) return;
          for (let i = 0; i < entry.px.length; i++) {
            if (!entry.px[i]) continue;
            tile.base[i] = color(entry.px[i]);
            for (let lower = 0; lower < at; lower++) tile.entries[lower].px[i] = 0;
          }
        });
        tile.entries = tile.entries.filter((entry) => entry.stroke !== stroke);
        if (!tile.entries.length) stacks.tiles.delete(name);
      }
    }
    stacks.bytes -= record.bytes;
    stacks.strokes.delete(stroke);
  }

  // Someone else's number for a change, in its place: a host catching up from an artist's tail. The picture must
  // not have it yet. A number doesn't say what it was, so an undo is held as a change like any other: that stroke's
  // redo finds nothing to do, and it's still taken back whole by an undo.
  takeNumbered({ n, by, stroke, cells, runs }) {
    const record = this.#stacks.strokes.get(stroke);
    if (record && (record.by !== by || record.undone)) this.forget(stroke);
    this.n = n - 1;
    this.submit(by, stroke, { cells, runs });
    this.n = n;
  }

  // The layer with the id gone from the stack: its stacks and tiles go (a vector layer's shapes' too), and strokes keep what
  // they wrote on other layers, a stroke left with nothing going with them, so its undo is refused. share: the layer's part
  // of the check as the picture has it, which the sum loses: nothing here reads a whole layer.
  dropLayer(id, share = 0) {
    const stacks = this.#stacks, emptied = new Set();
    for (const [key, stack] of stacks.cells) {
      if (!onLayer(key, id, [stack.base, ...stack.strokes.map((record) => record.cells.get(key))])) continue;
      for (const record of stack.strokes) {
        record.cells.delete(key);
        this.#charge(record, -CELL_BYTES);
        emptied.add(record);
      }
      stacks.cells.delete(key);
    }
    for (const [name, tile] of stacks.tiles) {
      if (tile.id !== id) continue;
      for (const { stroke } of tile.entries) {
        const record = stacks.strokes.get(stroke);
        record.paint.delete(name);
        this.#charge(record, -TILE_BYTES);
        emptied.add(record);
      }
      stacks.tiles.delete(name);
    }
    for (const record of emptied) {
      if (record.cells.size || record.paint.size) continue;
      stacks.bytes -= record.bytes;
      stacks.strokes.delete(record.id);
    }
    this.#sum ^= share;
  }

  // The strokes of one person that can still be undone, oldest first.
  strokesBy(by) {
    return [...this.#stacks.strokes.values()].filter((record) => record.by === by && !record.undone).map((record) => record.id);
  }

  // Shares what the ledger holds, so store or clone it before the next change; a clone is what restore wants.
  kept() {
    return { n: this.n, epoch: this.epoch, limits: this.limits, sum: this.#sum, stacks: this.#stacks, tail: this.tail.items };
  }

  static restore({ n, epoch, limits, sum, stacks, tail: items }, { readCell, reader, readTile, mostBytes }) {
    const tail = new Tail();
    for (const numbered of items) tail.add(numbered);
    const ledger = new Ledger({ readCell, reader, readTile, n, epoch, tail, sum, limits, mostBytes });
    // As frozen as a live ledger's. They're no longer the picture's own objects, which only sameCell ever meets.
    for (const stack of stacks.cells.values()) Object.freeze(stack.base);
    for (const record of stacks.strokes.values()) for (const value of record.cells.values()) Object.freeze(value);
    for (const [name, tile] of stacks.tiles) {
      tile.id ??= keyLayer(name).id; // kept before tiles named their layer
      for (const entry of tile.entries) entry.undone = stacks.strokes.get(entry.stroke).undone; // a wire's has no flags
    }
    ledger.#stacks = stacks;
    // Kept before an undone stroke kept its place, it's in no stack: it goes on top of each, where redo once put it.
    for (const record of stacks.strokes.values()) {
      if (!record.undone) continue;
      for (const key of record.cells.keys()) {
        const stack = ledger.#cellStack(key);
        if (!stack.strokes.includes(record)) stack.strokes.push(record);
      }
      for (const [name, px] of record.paint) {
        const { id, key } = keyLayer(name), [x, y] = key.split(',').map(Number), tile = ledger.#tile(x, y, id);
        if (!tile.entries.some((entry) => entry.stroke === record.id)) tile.entries.push({ stroke: record.id, px, undone: true });
      }
    }
    return ledger;
  }

  #numbered(by, stroke, cells, runs) {
    if (!this.#numbering) return { n: ++this.n, by, stroke, cells, runs };
    if (this.mostBytes === Infinity || changeBytes({ cells, runs }) <= this.mostBytes) {
      const numbered = { n: ++this.n, by, stroke, cells, runs };
      this.tail.add(numbered);
      return numbered;
    }
    const parts = splitChange({ cells, runs }, this.mostBytes).map((part) => ({ n: ++this.n, by, stroke, ...part }));
    for (const part of parts) this.tail.add(part);
    return { n: this.n, by, stroke, cells, runs, parts };
  }

  #sumCell(key, from, to) {
    if (this.#numbering) this.#sum ^= hashCell(key, from) ^ hashCell(key, to);
  }

  #sumPixel(tile, i, from, to) {
    if (!this.#numbering) return;
    const x = tile.x + i % TILE, y = tile.y + Math.floor(i / TILE);
    this.#sum ^= hashPixel(x, y, from, tile.id) ^ hashPixel(x, y, to, tile.id);
  }

  // A stack or tile with nothing showing in it (all undone) reads what's beneath again, as a new one would: on a frame
  // that can have changed since.
  #cellStack(key) {
    const { cells } = this.#stacks;
    let stack = cells.get(key);
    if (!stack) cells.set(key, stack = { base: null, strokes: [] });
    if (stack.strokes.every((record) => record.undone)) stack.base = (this.#read ?? this.readCell)(key) ?? null;
    return stack;
  }

  #shownCell(key, stack) {
    const top = stack.strokes.findLast((record) => !record.undone);
    return top ? top.cells.get(key) : stack.base;
  }

  // A stroke has one value per position. Writing again moves it to the top, over whoever drew since.
  #writeCell(record, key, entry) {
    const stack = this.#cellStack(key);
    this.#sumCell(key, this.#shownCell(key, stack), entry);
    const at = stack.strokes.indexOf(record);
    if (at >= 0) stack.strokes.splice(at, 1);
    else this.#charge(record, CELL_BYTES);
    stack.strokes.push(record);
    record.cells.set(key, entry);
  }

  #tile(x, y, id = 'edit') {
    const { tiles } = this.#stacks, name = layerKey(id, `${x},${y}`);
    let tile = tiles.get(name);
    if (!tile) tiles.set(name, tile = { x, y, id, base: new Uint32Array(TILE * TILE), entries: [] });
    if (tile.entries.every((entry) => entry.undone)) {
      const data = this.readTile(x, y, id);
      for (let i = 0; i < tile.base.length; i++) tile.base[i] = pack(data, i * 4);
    }
    return tile;
  }

  // A stroke's pixel goes in its newest entry in the tile, unless someone has drawn that pixel since that
  // entry: then it needs a new entry on top of theirs. So only taking turns on the same pixels costs more
  // entries, and a stroke still has one value per pixel, however many entries it has.
  #writePixel(record, tile, i, rgba) {
    const { entries } = tile;
    if (this.#numbering) this.#sumPixel(tile, i, shownPixel(tile, i), rgba);

    let target = null, covered = false;
    for (let at = entries.length - 1; at >= 0 && !target; at--) {
      if (entries[at].stroke === record.id) target = entries[at];
      else if (entries[at].px[i]) covered = true;
    }
    if (!target || covered) {
      target = { stroke: record.id, px: new Uint32Array(TILE * TILE) };
      entries.push(target);
      this.#charge(record, TILE_BYTES);
      const name = layerKey(tile.id, `${tile.x},${tile.y}`);
      if (!record.paint.has(name)) record.paint.set(name, target.px);
    }
    for (const entry of entries) if (entry.stroke === record.id && entry !== target) entry.px[i] = 0;
    target.px[i] = held(rgba);
  }

  // Undo or redo: the stroke goes out of sight or comes back in its place. Where it's under someone's, nothing
  // shows; where it's on top, the value it covers comes or goes. The stroke has one value per position, so one
  // of its entries in a tile at most holds a pixel.
  #flip(by, stroke, undo) {
    const record = this.#stacks.strokes.get(stroke);
    if (!record || record.by !== by || record.undone === undo) return null;
    const cells = [], runs = [];
    this.#read = this.reader?.() ?? null;
    try {
      for (const [key, value] of record.cells) {
        const { strokes, base } = this.#cellStack(key), at = strokes.indexOf(record);
        if (strokes.some((other, i) => i > at && !other.undone)) continue;
        const below = strokes.findLast((other, i) => i < at && !other.undone), under = below ? below.cells.get(key) : base;
        const [from, to] = undo ? [value, under] : [under, value];
        if (sameCell(from, to)) continue;
        cells.push([key, to]);
        this.#sumCell(key, from, to);
      }
    } finally {
      this.#read = null;
    }
    for (const name of record.paint.keys()) {
      const { id, key } = keyLayer(name), [x, y] = key.split(',').map(Number);
      const tile = this.#tile(x, y, id), { entries } = tile;
      for (let i = 0; i < TILE * TILE; i++) {
        let at = entries.length - 1, mine = 0; // as held: 0 is not drawn here
        for (; at >= 0 && !mine; at--) {
          const entry = entries[at];
          if (!entry.px[i]) continue;
          if (entry.stroke === stroke) mine = entry.px[i];
          else if (!entry.undone) break; // under someone's
        }
        if (!mine) continue;
        const under = shownPixel(tile, i, at);
        const [from, to] = undo ? [color(mine), under] : [under, color(mine)];
        if (from !== to) this.#listPixel(runs, tile, i, from, to);
      }
      for (const entry of entries) if (entry.stroke === stroke) entry.undone = undo;
    }
    record.undone = undo;
    return this.#numbered(by, stroke, cells, runs);
  }

  #listPixel(runs, tile, i, from, to) {
    const x = tile.x + i % TILE, y = tile.y + Math.floor(i / TILE), id = tile.id === 'edit' ? undefined : tile.id;
    this.#sumPixel(tile, i, from, to);
    const last = runs.at(-1);
    if (last && last[1] === y && last[0] + last[2] === x && last[3] === to && last[4] === id) last[2]++;
    else runs.push(id ? [x, y, 1, to, id] : [x, y, 1, to]);
  }

  #charge(record, bytes) {
    record.bytes += bytes;
    this.#stacks.bytes += bytes;
  }

  // The newest stays, however big: it's the edit just made.
  #trim(newest) {
    if (!this.limits) return;
    const { strokes } = this.#stacks, counts = new Map();
    for (const { by } of strokes.values()) counts.set(by, (counts.get(by) ?? 0) + 1);
    for (const { id, by } of strokes.values()) {
      if (id === newest || counts.get(by) <= MOST_STROKES) continue;
      counts.set(by, counts.get(by) - 1);
      this.forget(id);
    }
    for (const { id } of strokes.values()) {
      if (this.#stacks.bytes <= MOST_BYTES) break;
      if (id !== newest) this.forget(id);
    }
  }
}

// What shows at a pixel, from the entry at down.
function shownPixel(tile, i, at = tile.entries.length - 1) {
  for (; at >= 0; at--) {
    const { px, undone } = tile.entries[at];
    if (px[i] && !undone) return color(px[i]);
  }
  return tile.base[i];
}
