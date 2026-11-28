// The ledger: numbering every change, a stack per position, and undo that takes back one person's stroke.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { Ledger, keptForWire, keptFromWire } from '../../src/document/ledger.js';
import { hashCell, hashPixel, eachPixel, Tail } from '../../src/document/changes.js';
import { TILE } from '../../src/document/History.js';
import { keyLayer, layerKey } from '../../src/document/layerInfo.js';

// The ledger's own: 64 MB in a room, and what a cell counts for.
const MOST_BYTES = 64 * 1024 * 1024, CELL_BYTES = 128;
// The tests that fill a ledger to those 64 MB: half a million cells, or thousands of tiles each read, written and
// undone, is work no smaller ledger can stand in for. The cells one takes 0.8 s on a laptop and 2.4 to 3.7 s in CI,
// and 5.4 s once on a loaded runner, past the 5 s default; this leaves several times that.
const AT_THE_LIMIT = 30_000;

const RED = 0xff0000ff, GREEN = 0x00ff00ff, BLUE = 0x0000ffff, GRAY = 0x80808080;
const cell = (char) => Object.freeze({ char });
const X = cell('x'), Y = cell('y'), Z = cell('z'), START = cell('s');

// A pixel's key as its layer and place, worked out once a key: readTile goes through every pixel held for each tile it
// reads, and the tests at the byte limit read thousands of tiles over thousands of pixels.
const places = new Map();
const placeOf = (at) => {
  let place = places.get(at);
  if (!place) {
    const { id, key } = keyLayer(at), [x, y] = key.split(',').map(Number);
    places.set(at, place = { id, x, y });
  }
  return place;
};

// A picture over Maps, as a store would be: reads for the ledger, and apply for what comes back. Pixels are 'x,y' on the
// edit layer and 'id:x,y' on another (layerKey).
function picture({ cells = [], pixels = [] } = {}) {
  const held = { cells: new Map(cells), pixels: new Map(pixels), tileReads: 0 };
  return Object.assign(held, {
    readCell: (key) => held.cells.get(key),
    readTile(x, y, id = 'edit') {
      held.tileReads++;
      const data = new Uint8ClampedArray(TILE * TILE * 4);
      for (const [at, rgba] of held.pixels) {
        const { id: on, x: px, y: py } = placeOf(at);
        if (on !== id || px < x || py < y || px >= x + TILE || py >= y + TILE) continue;
        const i = ((py - y) * TILE + (px - x)) * 4;
        data.set([rgba >>> 24, (rgba >>> 16) & 0xff, (rgba >>> 8) & 0xff, rgba & 0xff], i);
      }
      return data;
    },
    apply({ cells: changed, runs }) {
      for (const [key, entry] of changed) {
        if (entry) held.cells.set(key, entry);
        else held.cells.delete(key);
      }
      eachPixel(runs, (x, y, rgba, id = 'edit') => {
        if (rgba) held.pixels.set(layerKey(id, `${x},${y}`), rgba);
        else held.pixels.delete(layerKey(id, `${x},${y}`));
      });
    },
    px: (x, y, id = 'edit') => held.pixels.get(layerKey(id, `${x},${y}`)) ?? 0,
    // The check, worked out the slow way.
    sum() {
      let sum = 0;
      for (const [key, entry] of held.cells) sum ^= hashCell(key, entry);
      for (const [at, rgba] of held.pixels) {
        const { id, key } = keyLayer(at), [x, y] = key.split(',').map(Number);
        sum ^= hashPixel(x, y, rgba, id);
      }
      return sum;
    },
  });
}

// A ledger over a picture whose every result is applied at once, as a caller does.
function setup(start, options) {
  const pic = picture(start);
  const ledger = new Ledger({ readCell: pic.readCell, readTile: pic.readTile, sum: pic.sum(), ...options });
  const go = (numbered) => { if (numbered) pic.apply(numbered); return numbered; };
  return {
    pic,
    ledger,
    go,
    drawCell: (by, stroke, key, entry) => go(ledger.submit(by, stroke, { cells: [[key, entry]], runs: [] })),
    drawRuns: (by, stroke, runs) => go(ledger.submit(by, stroke, { cells: [], runs })),
    undo: (by, stroke) => go(ledger.undo(by, stroke)),
    redo: (by, stroke) => go(ledger.redo(by, stroke)),
  };
}

test('changes get the next number, in order', () => {
  const { ledger, drawCell, undo, redo } = setup();
  assert.equal(drawCell('a', 's1', '0,0', X).n, 1);
  assert.equal(drawCell('b', 's2', '1,0', Y).n, 2);
  assert.equal(ledger.note(), 3);
  assert.equal(undo('a', 's1').n, 4);
  assert.equal(redo('a', 's1').n, 5);
  assert.equal(ledger.n, 5);

  const later = setup(undefined, { n: 41 });
  assert.deepEqual(later.drawCell('a', 's', '0,0', X), { n: 42, by: 'a', stroke: 's', cells: [['0,0', X]], runs: [] });
});

test('what\'s numbered goes in the tail, but a note leaves that to its caller', () => {
  const { ledger, drawCell, undo, redo } = setup(undefined, { tail: new Tail() });
  const one = drawCell('a', 's', '0,0', X), two = undo('a', 's'), three = redo('a', 's');
  assert.deepEqual(ledger.tail.since(0), [one, two, three]);
  ledger.note();
  assert.deepEqual(ledger.tail.since(0), [one, two, three]);
});

test('if I draw over you and undo, yours comes back', () => {
  const { pic, drawCell, undo } = setup({ cells: [['0,0', START]] });
  drawCell('you', 'yours', '0,0', X);
  drawCell('me', 'mine', '0,0', Y);
  assert.deepEqual(undo('me', 'mine').cells, [['0,0', X]]);
  assert.equal(pic.cells.get('0,0'), X);
});

test('if you draw over me and I undo, yours stays and mine is gone from beneath it', () => {
  const { pic, drawCell, undo } = setup({ cells: [['0,0', START]] });
  drawCell('me', 'mine', '0,0', X);
  drawCell('you', 'yours', '0,0', Y);
  assert.deepEqual(undo('me', 'mine').cells, []); // nothing visible changes
  assert.equal(pic.cells.get('0,0'), Y);
  assert.deepEqual(undo('you', 'yours').cells, [['0,0', START]]); // what it started with, not mine
});

test('a position that started empty goes back to empty', () => {
  const { pic, drawCell, undo } = setup();
  drawCell('a', 's', '0,0', X);
  assert.deepEqual(undo('a', 's').cells, [['0,0', null]]);
  assert.equal(pic.cells.has('0,0'), false);
});

test('undoing a stroke of many slices takes back all of them', () => {
  const { pic, drawCell, drawRuns, undo } = setup({ cells: [['1,0', START]] });
  drawCell('a', 's', '0,0', X);
  drawRuns('a', 's', [[0, 0, 2, RED]]);
  drawCell('a', 's', '1,0', Y);
  drawRuns('a', 's', [[70, 0, 1, BLUE]]);
  undo('a', 's');
  assert.equal(pic.cells.has('0,0'), false);
  assert.equal(pic.cells.get('1,0'), START);
  assert.equal(pic.pixels.size, 0);
});

test('a slice writing a position its stroke already wrote still undoes in one step', () => {
  const { pic, drawCell, drawRuns, undo } = setup({ cells: [['0,0', START]], pixels: [['5,5', GRAY]] });
  drawCell('a', 's', '0,0', X);
  drawCell('a', 's', '0,0', Y);
  drawRuns('a', 's', [[5, 5, 1, RED]]);
  drawRuns('a', 's', [[5, 5, 1, BLUE]]);
  const undone = undo('a', 's');
  assert.deepEqual(undone.cells, [['0,0', START]]);
  assert.deepEqual(undone.runs, [[5, 5, 1, GRAY]]);
  assert.equal(pic.px(5, 5), GRAY);
});

test('a stroke writing again over someone who drew between comes out on top, and undoes past both of its values', () => {
  const { pic, drawCell, drawRuns, undo } = setup({ cells: [['0,0', START]] });
  drawCell('a', 'as', '0,0', X);
  drawRuns('a', 'as', [[5, 5, 2, RED]]);
  drawCell('b', 'bs', '0,0', Y);
  drawRuns('b', 'bs', [[5, 5, 1, GREEN]]);
  drawCell('a', 'as', '0,0', Z);
  drawRuns('a', 'as', [[5, 5, 1, BLUE]]);
  assert.equal(pic.px(5, 5), BLUE);

  undo('a', 'as');
  assert.equal(pic.cells.get('0,0'), Y);
  assert.equal(pic.px(5, 5), GREEN);
  assert.equal(pic.px(6, 5), 0);
  undo('b', 'bs');
  assert.equal(pic.cells.get('0,0'), START);
  assert.equal(pic.px(5, 5), 0);
});

test('nobody can undo another person\'s stroke', () => {
  const { ledger, pic, drawCell } = setup();
  drawCell('a', 's', '0,0', X);
  assert.equal(ledger.undo('b', 's'), null);
  assert.equal(ledger.undo('a', 'unknown'), null);
  assert.equal(ledger.n, 1);
  assert.equal(pic.cells.get('0,0'), X);
  ledger.undo('a', 's');
  assert.equal(ledger.redo('b', 's'), null);
  assert.equal(ledger.undo('a', 's'), null); // already undone
});

test('nobody can add to another person\'s stroke, or to one that was undone', () => {
  const { ledger, drawCell, undo } = setup();
  drawCell('a', 's', '0,0', X);
  assert.equal(ledger.submit('b', 's', { cells: [['0,0', Y]], runs: [] }), null);
  undo('a', 's');
  assert.equal(ledger.submit('a', 's', { cells: [['0,0', Y]], runs: [] }), null);
  assert.equal(ledger.n, 2);
});

// The triage's: mine on 2 to 14, yours over 8 to 14, in cells and in paint.
function underLater() {
  const it = setup();
  const row = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i},0`);
  it.go(it.ledger.submit('me', 'mine', { cells: row(2, 14).map((key) => [key, X]), runs: [[2, 1, 13, RED]] }));
  it.go(it.ledger.submit('you', 'yours', { cells: row(8, 14).map((key) => [key, Y]), runs: [[8, 1, 7, GREEN]] }));
  const shows = (from, to, cell, rgba) => {
    for (let x = from; x <= to; x++) {
      assert.equal(it.pic.cells.get(`${x},0`), cell, `cell ${x}`);
      assert.equal(it.pic.px(x, 1), rgba, `pixel ${x}`);
    }
  };
  return { ...it, row, shows };
}

test('redo puts my stroke back where it was: what you drew over it since stays on top', () => {
  const { undo, redo, row, shows } = underLater();
  undo('me', 'mine');
  shows(2, 7, undefined, 0);
  shows(8, 14, Y, GREEN);
  const redone = redo('me', 'mine');
  assert.deepEqual(redone.cells, row(2, 7).map((key) => [key, X])); // only what shows again
  assert.deepEqual(redone.runs, [[2, 1, 6, RED]]);
  shows(2, 7, X, RED);
  shows(8, 14, Y, GREEN);
});

test('redo under a later stroke: undoing that one afterward shows mine beneath it', () => {
  const { undo, redo, shows } = underLater();
  undo('me', 'mine');
  redo('me', 'mine');
  undo('you', 'yours');
  shows(2, 14, X, RED);
  redo('you', 'yours');
  shows(8, 14, Y, GREEN);
});

test('redo when the later stroke is undone too brings mine back whole, and its redo goes back over mine', () => {
  const { undo, redo, shows } = underLater();
  undo('me', 'mine');
  undo('you', 'yours');
  shows(2, 14, undefined, 0);
  redo('me', 'mine');
  shows(2, 14, X, RED);
  redo('you', 'yours');
  shows(2, 7, X, RED);
  shows(8, 14, Y, GREEN);
});

test('what someone draws while my stroke is undone is later than it, and stays on top of my redo', () => {
  const { pic, drawCell, drawRuns, undo, redo } = setup();
  drawCell('me', 'mine', '0,0', X);
  drawRuns('me', 'mine', [[1, 1, 3, RED]]);
  undo('me', 'mine');
  drawCell('you', 'yours', '0,0', Y);
  drawRuns('you', 'yours', [[2, 1, 1, GREEN]]);
  const redone = redo('me', 'mine');
  assert.deepEqual(redone.cells, []);
  assert.deepEqual(redone.runs, [[1, 1, 1, RED], [3, 1, 1, RED]]);
  assert.equal(pic.cells.get('0,0'), Y);
  assert.equal(pic.px(2, 1), GREEN);

  undo('you', 'yours'); // and mine is what's beneath
  assert.equal(pic.cells.get('0,0'), X);
  assert.equal(pic.px(2, 1), RED);
});

test('redo with nobody over it brings the whole stroke back', () => {
  const { pic, drawCell, drawRuns, undo, redo } = setup();
  drawCell('me', 'mine', '0,0', X);
  drawRuns('me', 'mine', [[1, 1, 3, RED]]);
  undo('me', 'mine');
  const redone = redo('me', 'mine');
  assert.deepEqual(redone.cells, [['0,0', X]]);
  assert.deepEqual(redone.runs, [[1, 1, 3, RED]]);
  assert.equal(pic.px(3, 1), RED);
});

test('a stroke written in turns with another comes back under each of the other\'s later writes', () => {
  const { pic, drawRuns, undo, redo } = setup();
  drawRuns('me', 'mine', [[0, 0, 2, RED]]);
  drawRuns('you', 'yours', [[0, 0, 1, GREEN]]);
  drawRuns('me', 'mine', [[0, 0, 1, BLUE]]); // over yours again: this pixel's mine
  drawRuns('you', 'yours', [[1, 0, 1, GREEN]]); // and this one's yours
  undo('me', 'mine');
  redo('me', 'mine');
  assert.equal(pic.px(0, 0), BLUE);
  assert.equal(pic.px(1, 0), GREEN);
});

test('a ledger kept before undone strokes held their place still redoes them, on top as it did then', () => {
  const { pic, ledger, drawCell, drawRuns, undo } = setup();
  drawCell('me', 'mine', '0,0', X);
  drawRuns('me', 'mine', [[1, 1, 1, RED]]);
  drawCell('you', 'yours', '0,0', Y);
  drawRuns('you', 'yours', [[1, 1, 1, GREEN]]);
  undo('me', 'mine');
  const kept = structuredClone(ledger.kept()), { stacks } = kept, mine = stacks.strokes.get('mine');
  const stack = stacks.cells.get('0,0'); // as it was kept then: an undone stroke left its stacks
  stack.strokes = stack.strokes.filter((record) => record !== mine);
  for (const tile of stacks.tiles.values()) tile.entries = tile.entries.filter((entry) => entry.stroke !== 'mine');
  const back = Ledger.restore(kept, { readCell: pic.readCell, readTile: pic.readTile });
  pic.apply(back.redo('me', 'mine'));
  assert.deepEqual(pic.cells.get('0,0'), X);
  assert.equal(pic.px(1, 1), RED);
  assert.equal(back.sum, pic.sum());
});

test('an undo lists only the positions that visibly change', () => {
  const { drawCell, drawRuns, undo } = setup({ pixels: [['0,0', RED]] });
  drawRuns('a', 's', [[0, 0, 1, RED], [1, 0, 1, RED]]); // the first pixel was already this color
  drawCell('b', 'bs', '0,0', X);
  drawCell('a', 't', '0,0', { char: 'x' }); // reads the same as what's beneath, though another object
  assert.deepEqual(undo('a', 't').cells, []);
  assert.deepEqual(undo('a', 's').runs, [[1, 0, 1, 0]]);
});

test('paint: two strokes apart in one tile each undo alone', () => {
  const { pic, drawRuns, undo } = setup({ pixels: [['20,20', GRAY]] });
  drawRuns('a', 'as', [[1, 1, 4, RED]]);
  drawRuns('b', 'bs', [[10, 10, 4, GREEN]]);
  assert.deepEqual(undo('a', 'as').runs, [[1, 1, 4, 0]]);
  assert.equal(pic.px(10, 10), GREEN);
  assert.equal(pic.px(1, 1), 0);
  assert.deepEqual(undo('b', 'bs').runs, [[10, 10, 4, 0]]);
  assert.equal(pic.px(20, 20), GRAY);
});

test('paint: a stroke over part of another reveals only the part it covered', () => {
  const { pic, drawRuns, undo } = setup();
  drawRuns('a', 'as', [[0, 0, 6, RED]]);
  drawRuns('b', 'bs', [[2, 0, 2, GREEN]]);
  assert.deepEqual(undo('b', 'bs').runs, [[2, 0, 2, RED]]);
  assert.equal(pic.px(0, 0), RED);
  assert.equal(pic.px(2, 0), RED);
});

test('paint: undoing a stroke under part of another leaves that part alone', () => {
  const { pic, drawRuns, undo } = setup();
  drawRuns('a', 'as', [[0, 0, 6, RED]]);
  drawRuns('b', 'bs', [[2, 0, 2, GREEN]]);
  assert.deepEqual(undo('a', 'as').runs, [[0, 0, 2, 0], [4, 0, 2, 0]]);
  assert.equal(pic.px(2, 0), GREEN);
  assert.deepEqual(undo('b', 'bs').runs, [[2, 0, 2, 0]]);
});

test('paint: erasing is a value, and undoing it brings back what it erased', () => {
  const { pic, drawRuns, undo } = setup({ pixels: [['3,3', GRAY]] });
  drawRuns('a', 'as', [[3, 3, 1, RED]]);
  drawRuns('b', 'bs', [[3, 3, 1, 0]]);
  assert.equal(pic.px(3, 3), 0);
  assert.deepEqual(undo('b', 'bs').runs, [[3, 3, 1, RED]]);
  assert.deepEqual(undo('a', 'as').runs, [[3, 3, 1, GRAY]]);
});

test('a stroke on another layer is undone by itself', () => {
  const { pic, ledger, go, drawCell, undo } = setup();
  go(ledger.submit('a', 's', { cells: [['L1:2,3', X]], runs: [[0, 0, 4, RED, 'L1']] }));
  drawCell('a', 't', '2,3', Y);
  assert.equal(pic.px(0, 0, 'L1'), RED);
  assert.equal(pic.px(0, 0), 0);
  const back = undo('a', 's');
  assert.deepEqual(back.cells, [['L1:2,3', null]]);
  assert.deepEqual(back.runs, [[0, 0, 4, 0, 'L1']]);
  assert.equal(pic.cells.get('2,3'), Y);
  assert.deepEqual(ledger.redo('a', 's').runs, [[0, 0, 4, RED, 'L1']]);
});

test('tiles of two layers don\'t share a stack', () => {
  const { pic, ledger, drawRuns, undo } = setup({ pixels: [['1,0', GRAY], ['L1:1,0', GREEN]] });
  drawRuns('a', 's', [[1, 0, 1, RED]]);
  drawRuns('a', 't', [[1, 0, 1, BLUE, 'L1']]);
  assert.equal(pic.tileReads, 2);
  assert.equal(ledger.sum, pic.sum());
  assert.deepEqual(undo('a', 's').runs, [[1, 0, 1, GRAY]]);
  assert.equal(pic.px(1, 0, 'L1'), BLUE);
  assert.equal(ledger.sum, pic.sum());
  assert.deepEqual(undo('a', 't').runs, [[1, 0, 1, GREEN, 'L1']]);
  assert.equal(pic.px(1, 0), GRAY);
  assert.equal(ledger.sum, pic.sum());
});

test('a run across tiles lands in each of them', () => {
  const { pic, drawRuns, undo } = setup();
  drawRuns('a', 's', [[TILE - 2, TILE - 1, 4, RED]]);
  undo('a', 's');
  assert.equal(pic.pixels.size, 0);
});

test('each position\'s start is read once, at its first touch, before the change is applied', () => {
  const { pic, drawRuns, undo } = setup({ pixels: [['1,1', GRAY]] });
  drawRuns('a', 's', [[1, 1, 1, RED]]);
  drawRuns('b', 't', [[2, 2, 1, RED]]);
  assert.equal(pic.tileReads, 1);
  drawRuns('b', 't', [[TILE, 0, 1, RED]]);
  assert.equal(pic.tileReads, 2);
  assert.deepEqual(undo('a', 's').runs, [[1, 1, 1, GRAY]]);
});

// A soft brush: every pixel a different color, so runs and per-pixel objects would be at their worst.
function softBrushRuns(width, height) {
  const runs = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) runs.push([x, y, 1, ((x * 40503 + y * 2654435) << 8 | (x % 255) + 1) >>> 0]);
  return runs;
}

// What's really held: an array reached twice is one array.
const typedBytes = (value, seen = new Set()) => {
  if (!value || typeof value !== 'object' || seen.has(value)) return 0;
  seen.add(value);
  if (ArrayBuffer.isView(value)) return value.byteLength;
  const inside = value instanceof Map ? [...value.keys(), ...value.values()] : Object.values(value);
  return inside.reduce((sum, item) => sum + typedBytes(item, seen), 0);
};

test('a soft-brush stroke across the layer holds no more than its tiles would have', () => {
  const { ledger, drawRuns } = setup();
  drawRuns('a', 's', softBrushRuns(TILE * 4, TILE * 4));
  const tiles = 16, beforeAndAfter = tiles * 2 * TILE * TILE * 4;
  const held = ledger.kept();
  assert.ok(typedBytes(held) <= beforeAndAfter, `holds ${typedBytes(held)} bytes`);
  assert.ok(ledger.bytesOf('s') <= beforeAndAfter, `counts ${ledger.bytesOf('s')} bytes`);
  assert.ok(ledger.bytesOf('s') >= typedBytes(held), 'counts at least what it holds');
});

test('a small mark in a tile costs its tile, and undoing everything lets go of the tile', () => {
  const { ledger, drawRuns, undo } = setup();
  drawRuns('a', 's', [[0, 0, 1, RED]]);
  const held = ledger.kept();
  assert.ok(typedBytes(held) <= 2 * TILE * TILE * 4);
  undo('a', 's');
  ledger.forget('s');
  assert.equal(typedBytes(ledger.kept()), 0);
  assert.equal(ledger.bytesOf('s'), 0);
});

test('with limits off a person\'s 51st-oldest stroke still undoes', () => {
  const { pic, drawCell, undo } = setup();
  for (let i = 0; i < 51; i++) drawCell('a', `s${i}`, `${i},0`, X);
  assert.ok(undo('a', 's0'));
  assert.equal(pic.cells.has('0,0'), false);
});

test('past 50 strokes a person\'s oldest can\'t be undone, and what it drew stays', () => {
  const { ledger, pic, drawCell, undo } = setup(undefined, { limits: true });
  drawCell('b', 'theirs', '99,0', Y);
  for (let i = 0; i < 51; i++) drawCell('a', `s${i}`, `${i},0`, X);
  assert.equal(ledger.undo('a', 's0'), null);
  assert.equal(pic.cells.get('0,0'), X);
  assert.ok(undo('a', 's1')); // the next oldest still can
  assert.ok(undo('b', 'theirs')); // and someone else's count is their own
  assert.equal(ledger.redo('a', 's0'), null);
});

test('setLimits turns the limits on and off, and applies at once', () => {
  const { ledger, pic, drawCell, undo } = setup();
  for (let i = 0; i < 52; i++) drawCell('a', `s${i}`, `${i},0`, X);
  ledger.setLimits(true);
  assert.equal(ledger.undo('a', 's1'), null);
  assert.equal(pic.cells.get('1,0'), X);
  assert.ok(undo('a', 's2'));
  ledger.setLimits(false);
  for (let i = 52; i < 120; i++) drawCell('a', `s${i}`, `${i},0`, X);
  assert.ok(undo('a', 's3'));
});

test('past 64 MB in all the oldest stroke goes first, and the newest stays however big', () => {
  const { ledger, pic, drawRuns, undo } = setup(undefined, { limits: true });
  // A pixel in each of 1000 tiles, on two rows of tiles: 32 MB counted, before and after.
  const stroke = (y) => Array.from({ length: 1000 }, (_, i) => [(i % 500) * TILE, y + Math.floor(i / 500) * TILE, 1, RED]);
  drawRuns('a', 'old', stroke(0));
  drawRuns('b', 'mid', stroke(TILE * 2));
  assert.ok(ledger.bytesOf('old') > 0);
  drawRuns('a', 'new', stroke(TILE * 4));
  assert.equal(ledger.undo('a', 'old'), null);
  assert.equal(pic.px(0, 0), RED);
  assert.equal(ledger.bytesOf('old'), 0);
  assert.ok(undo('a', 'new'));
  assert.ok(undo('b', 'mid'));

  const alone = setup(undefined, { limits: true });
  alone.drawRuns('a', 'huge', [...stroke(0), ...stroke(TILE * 2), ...stroke(TILE * 4)]);
  assert.ok(alone.undo('a', 'huge'));
}, AT_THE_LIMIT);

test('a stroke that keeps writing past 50 strokes is never the oldest, and undoes whole', () => {
  const { ledger, pic, drawCell, undo } = setup(undefined, { limits: true });
  drawCell('a', 'open', '0,0', X);
  for (let i = 1; i <= 60; i++) {
    drawCell('a', `s${i}`, `${i},1`, Y);
    drawCell('a', 'open', `${i},0`, X);
  }
  assert.equal(ledger.undo('a', 's1'), null); // the others went in its place
  undo('a', 'open');
  for (let i = 0; i <= 60; i++) assert.equal(pic.cells.has(`${i},0`), false);
});

test('a stroke that keeps writing past 64 MB is never the oldest, and undoes whole', () => {
  const { ledger, pic, drawRuns, undo } = setup(undefined, { limits: true });
  const tiles = (row) => Array.from({ length: 1100 }, (_, i) => [i * TILE, row * TILE, 1, GREEN]); // 35 MB counted
  drawRuns('a', 'open', [[0, 0, 1, RED]]);
  drawRuns('b', 'first', tiles(1));
  drawRuns('a', 'open', [[1, 0, 1, RED]]);
  drawRuns('b', 'second', tiles(2));
  assert.equal(ledger.undo('b', 'first'), null);
  assert.deepEqual(undo('a', 'open').runs, [[0, 0, 2, 0]]);
  assert.equal(pic.px(0, 0), 0);
});

test('a stroke quiet past a limit goes like any other, and what it writes after that undoes alone', () => {
  const { ledger, pic, drawCell, undo } = setup(undefined, { limits: true });
  drawCell('a', 'quiet', '0,0', X);
  for (let i = 1; i <= 50; i++) drawCell('a', `s${i}`, `${i},1`, Y);
  assert.equal(ledger.bytesOf('quiet'), 0);
  drawCell('a', 'quiet', '1,0', X);
  assert.deepEqual(undo('a', 'quiet').cells, [['1,0', null]]);
  assert.equal(pic.cells.get('0,0'), X);
});

test('the running sum matches a sum over the positions from scratch, after draw, undo and redo', () => {
  const { pic, ledger, drawCell, drawRuns, undo, redo } = setup({ cells: [['0,0', START]], pixels: [['1,1', GRAY]] });
  const agrees = () => assert.equal(ledger.sum, pic.sum());
  agrees();
  drawCell('a', 'as', '0,0', X); agrees();
  drawRuns('a', 'as', [[1, 1, 3, RED]]); agrees();
  drawCell('b', 'bs', '0,0', Y); agrees();
  drawRuns('b', 'bs', [[2, 1, 5, GREEN]]); agrees();
  drawRuns('a', 'as', [[1, 1, 1, 0]]); agrees();
  undo('a', 'as'); agrees();
  redo('a', 'as'); agrees();
  undo('b', 'bs'); agrees();
  undo('a', 'as'); agrees();
  assert.notEqual(ledger.sum, 0);
});

test('seeding the sum leaves the stacks alone, and it follows the picture from there', () => {
  const { pic, ledger, drawCell, drawRuns, undo } = setup({ cells: [['0,0', START]], pixels: [['1,1', GRAY]] }, { sum: 0 });
  drawCell('a', 'before', '0,0', X);
  drawRuns('a', 'before', [[1, 1, 1, RED]]);
  assert.notEqual(ledger.sum, pic.sum());

  ledger.seedSum(pic.sum());
  assert.equal(ledger.sum, pic.sum());
  drawCell('b', 'after', '0,0', Y);
  drawRuns('b', 'after', [[1, 1, 2, GREEN]]);
  assert.equal(ledger.sum, pic.sum());
  undo('b', 'after');
  assert.equal(ledger.sum, pic.sum());
  assert.deepEqual(undo('a', 'before').cells, [['0,0', START]]); // and what came before still undoes
  assert.equal(ledger.sum, pic.sum());
});

test('the sum already holds a change when it\'s returned, before anyone applies it', () => {
  const { pic, ledger } = setup();
  const numbered = ledger.submit('a', 's', { cells: [['0,0', X]], runs: [[0, 0, 1, RED]] });
  assert.equal(pic.cells.size, 0);
  const sum = ledger.sum;
  pic.apply(numbered);
  assert.equal(sum, pic.sum());
});

test('kept() and restore() give a ledger that undoes the same', () => {
  const { pic, ledger, drawCell, drawRuns, undo } = setup({ cells: [['0,0', START]], pixels: [['1,1', GRAY]] }, { epoch: 'e1' });
  drawCell('a', 'as', '0,0', X);
  drawRuns('a', 'as', [[1, 1, 3, RED]]);
  drawCell('b', 'bs', '0,0', Y);
  drawRuns('b', 'bs', [[2, 1, 1, GREEN]]);
  drawCell('c', 'cs', '5,5', Z);
  undo('c', 'cs');

  const back = Ledger.restore(structuredClone(ledger.kept()), { readCell: pic.readCell, readTile: pic.readTile });
  assert.equal(back.n, ledger.n);
  assert.equal(back.epoch, 'e1');
  assert.equal(back.sum, ledger.sum);
  assert.deepEqual(back.tail.since(1), ledger.tail.since(1));

  assert.equal(back.undo('c', 'as'), null);
  assert.equal(back.redo('c', 'as'), null);
  const first = back.undo('a', 'as');
  assert.deepEqual(first, ledger.undo('a', 'as'));
  pic.apply(first);
  assert.equal(back.sum, pic.sum());
  const second = back.undo('b', 'bs');
  assert.deepEqual(second.cells, [['0,0', START]]);
  assert.deepEqual(second.runs, [[2, 1, 1, 0]]);
  pic.apply(second);
  const third = back.redo('c', 'cs');
  assert.deepEqual(third.cells, [['5,5', Z]]);
  assert.equal(back.submit('z', 'next', { cells: [], runs: [] }).n, third.n + 1);
});

test('restore keeps which stroke was written longest ago', () => {
  const { pic, ledger, drawCell } = setup(undefined, { limits: true });
  for (let i = 0; i < 50; i++) drawCell('a', `s${i}`, `${i},0`, X);
  drawCell('a', 's0', '0,1', X);
  const back = Ledger.restore(structuredClone(ledger.kept()), { readCell: pic.readCell, readTile: pic.readTile });
  back.submit('a', 'one more', { cells: [['60,0', X]], runs: [] });
  assert.equal(back.undo('a', 's1'), null);
  assert.ok(back.undo('a', 's0'));
});

test('restore keeps whether the limits are on', () => {
  const { pic, ledger, drawCell } = setup(undefined, { limits: true });
  for (let i = 0; i < 50; i++) drawCell('a', `s${i}`, `${i},0`, X);
  const back = Ledger.restore(structuredClone(ledger.kept()), { readCell: pic.readCell, readTile: pic.readTile });
  back.submit('a', 'one more', { cells: [['60,0', X]], runs: [] });
  assert.equal(back.undo('a', 's0'), null);
});

test('reset drops the stacks and keeps counting', () => {
  const { pic, ledger, drawCell, drawRuns, undo } = setup(undefined, { epoch: 'e1' });
  drawCell('a', 's', '0,0', X);
  drawRuns('a', 's', [[0, 0, 1, RED]]);
  ledger.reset({ epoch: 'e2', sum: pic.sum() });
  assert.equal(ledger.epoch, 'e2');
  assert.equal(ledger.n, 2);
  assert.equal(ledger.sum, pic.sum());
  assert.equal(ledger.undo('a', 's'), null);
  assert.equal(drawCell('a', 't', '0,0', Y).n, 3);
  assert.deepEqual(undo('a', 't').cells, [['0,0', X]]); // what was there at the reset is now what's beneath
});

test('reset changes the sum only when it\'s given one', () => {
  const { pic, ledger, drawCell } = setup();
  drawCell('a', 's', '0,0', X);
  const sum = pic.sum();
  ledger.reset();
  assert.equal(ledger.sum, sum);
  ledger.reset({ sum: 0 });
  assert.equal(ledger.sum, 0);
});

test('takeStacks and putStacks bring undo back as it was', () => {
  const { pic, ledger, drawCell, drawRuns, undo, redo } = setup({ cells: [['0,0', START]] });
  drawCell('a', 'before', '0,0', X);
  drawRuns('a', 'before', [[0, 0, 1, RED]]);
  const sum = ledger.sum, cells = new Map(pic.cells), pixels = new Map(pic.pixels);

  // A merge: the layer empties, and its stacks wait in the merge's entry.
  const merged = ledger.takeStacks();
  pic.cells.clear();
  pic.pixels.clear();
  assert.equal(ledger.undo('a', 'before'), null);
  assert.equal(ledger.sum, sum); // not the stacks' to change: a merge in a room is followed by a project, which seeds
  drawCell('a', 'after', '1,1', Y);
  undo('a', 'after');

  // Undoing the merge swaps: what's there now waits for a redo of the merge.
  const later = ledger.takeStacks();
  ledger.putStacks(merged);
  pic.cells = cells;
  pic.pixels = pixels;
  assert.equal(ledger.sum, sum);
  const undone = undo('a', 'before');
  assert.deepEqual(undone.cells, [['0,0', START]]);
  assert.deepEqual(undone.runs, [[0, 0, 1, 0]]);
  redo('a', 'before');
  assert.equal(pic.cells.get('0,0'), X);

  ledger.takeStacks();
  ledger.putStacks(later);
  assert.equal(ledger.undo('a', 'before'), null);
  assert.ok(ledger.redo('a', 'after'));
});

test('forget leaves the picture alone, and strokes above it still undo', () => {
  const { pic, ledger, drawCell, drawRuns, undo } = setup({ cells: [['0,0', START]] });
  drawCell('a', 'below', '0,0', X);
  drawRuns('a', 'below', [[0, 0, 2, RED]]);
  drawCell('b', 'gone', '0,0', Y);
  drawRuns('b', 'gone', [[0, 0, 2, GREEN]]);
  drawCell('c', 'above', '0,0', Z);
  drawRuns('c', 'above', [[1, 0, 1, BLUE]]);
  const sum = ledger.sum;

  ledger.forget('gone');
  assert.equal(ledger.sum, sum);
  assert.equal(pic.cells.get('0,0'), Z);
  assert.equal(ledger.undo('b', 'gone'), null);

  assert.deepEqual(undo('c', 'above').cells, [['0,0', Y]]); // what it drew is part of what's beneath now
  assert.equal(pic.px(1, 0), GREEN);
  assert.deepEqual(undo('a', 'below').cells, []); // beneath what can't go, so nothing shows
  assert.deepEqual(undo('a', 'below'), null);
  assert.equal(pic.cells.get('0,0'), Y);
  assert.equal(pic.px(0, 0), GREEN);
});

test('forget of an undone stroke lets go of it: its undo stays and redo is off', () => {
  const { pic, ledger, drawCell, undo } = setup({ cells: [['0,0', START]] });
  drawCell('a', 's', '0,0', X);
  undo('a', 's');
  ledger.forget('s');
  assert.equal(pic.cells.get('0,0'), START);
  assert.equal(ledger.redo('a', 's'), null);
});

test('forget of a stroke nobody knows does nothing', () => {
  const { ledger } = setup();
  ledger.forget('never');
  assert.equal(ledger.sum, 0);
});

// The same rules the slow way, one object per position, against the ledger through a long random run. Positions are on
// the edit layer and on a second layer, which is sometimes dropped (dropLayer, its share read from the picture) and
// another one with a new id put in its place, as a room's delete and add do.
const FUZZ_SEEDS = Number(process.env.VITE_FUZZ_SEEDS ?? 0);
const fuzzSeeds = (seeds) => (FUZZ_SEEDS ? Array.from({ length: FUZZ_SEEDS }, (_, i) => i + 1) : seeds);
test.each(fuzzSeeds([1, 2, 3, 4, 5, 6]))('many hands, in any order, end as position-by-position stacks would (seed %i)', (seed) => {
  let state = seed * 2654435761;
  const random = (under) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % under;
  };

  const startCells = [['0,0', START]], startPixels = [['2,2', GRAY], [`${TILE + 1},2`, GRAY]];
  const { pic, ledger, go } = setup({ cells: startCells, pixels: startPixels });
  const positions = new Map();
  for (let i = 0; i < 4; i++) positions.set(`${i},0`, { cell: true, base: i ? null : START, stack: [] });
  for (const x of [1, 2, 3, TILE - 1, TILE, TILE + 1]) for (const y of [2, 3]) {
    positions.set(`p${x},${y}`, { x, y, base: pic.px(x, y), stack: [] });
  }
  let layer = 0;
  const addLayer = () => { // its cells and pixels, empty to start
    const id = `L${++layer + 1}`;
    for (let i = 0; i < 4; i++) positions.set(`${id}:${i},0`, { cell: true, base: null, stack: [] });
    for (const x of [2, TILE]) positions.set(`p${id}:${x},2`, { x, y: 2, id, base: 0, stack: [] });
    for (const [name, spot] of positions) spot.name = name;
    return id;
  };
  let other = addLayer();
  const strokes = new Map(); // id: { by, undone, values: Map<position, value> }; an undone one keeps its place
  const pixelValues = [RED, GREEN, BLUE, 0], cellValues = [X, Y, Z, null];
  let names = [...positions.keys()];
  const shown = (spot) => {
    const top = spot.stack.findLast((id) => !strokes.get(id).undone);
    return top ? strokes.get(top).values.get(spot.name) : spot.base;
  };
  for (const [name, spot] of positions) spot.name = name;
  const removeFrom = (spot, id) => { spot.stack = spot.stack.filter((other) => other !== id); };

  for (let step = 0; step < 400; step++) {
    const live = [...strokes].filter(([, s]) => !s.undone), undone = [...strokes].filter(([, s]) => s.undone);
    const roll = random(10);
    if (roll < 5 || !strokes.size) {
      const carryOn = live.length && random(2);
      const id = carryOn ? live[random(live.length)][0] : `s${step}`;
      const by = carryOn ? strokes.get(id).by : `person${random(3)}`;
      if (!strokes.has(id)) strokes.set(id, { by, undone: false, values: new Map(), tiles: new Set() }); // tiles: the ledger's paint, kept after what's above is forgotten
      const stroke = strokes.get(id), change = { cells: [], runs: [] };
      for (let i = random(4) + 1; i > 0; i--) {
        const name = names[random(names.length)], spot = positions.get(name);
        const value = spot.cell ? cellValues[random(4)] : pixelValues[random(4)];
        if (spot.cell) change.cells.push([name, value]);
        else {
          change.runs.push(spot.id ? [spot.x, spot.y, 1, value, spot.id] : [spot.x, spot.y, 1, value]);
          stroke.tiles.add(`${spot.id ?? 'edit'}|${Math.floor(spot.x / TILE)},${Math.floor(spot.y / TILE)}`);
        }
        removeFrom(spot, id);
        spot.stack.push(id);
        stroke.values.set(name, value);
      }
      go(ledger.submit(by, id, change));
    } else if (roll < 9 && (roll < 7 ? live : undone).length) {
      const pick = roll < 7 ? live : undone, [id, stroke] = pick[random(pick.length)];
      const before = new Map(names.map((name) => [name, shown(positions.get(name))]));
      stroke.undone = roll < 7;
      const numbered = go(roll < 7 ? ledger.undo(stroke.by, id) : ledger.redo(stroke.by, id));
      const listed = numbered.cells.length + numbered.runs.reduce((sum, run) => sum + run[2], 0);
      const changed = names.filter((name) => {
        const a = before.get(name), b = shown(positions.get(name));
        return positions.get(name).cell ? JSON.stringify(a) !== JSON.stringify(b) : a !== b;
      }).length;
      assert.equal(listed, changed, 'an undo or redo lists exactly what changes');
    } else if (roll === 9 && random(3) === 0) { // the second layer deleted, and another added
      const on = (at) => keyLayer(at).id === other;
      let share = 0;
      for (const [key, entry] of pic.cells) if (on(key)) share ^= hashCell(key, entry);
      for (const [at, rgba] of pic.pixels) if (on(at)) share ^= hashPixel(...keyLayer(at).key.split(',').map(Number), rgba, other);
      ledger.dropLayer(other, share);
      for (const key of [...pic.cells.keys()]) if (on(key)) pic.cells.delete(key);
      for (const at of [...pic.pixels.keys()]) if (on(at)) pic.pixels.delete(at);
      const gone = new Set([...positions].filter(([name, spot]) => (spot.cell ? on(name) : spot.id === other)).map(([name]) => name));
      for (const name of gone) positions.delete(name);
      for (const [id, stroke] of [...strokes]) { // one that had something there and has nothing left anywhere goes: its undo is refused
        const tiles = [...stroke.tiles].filter((tile) => tile.startsWith(`${other}|`));
        const had = tiles.length || [...stroke.values.keys()].some((name) => gone.has(name));
        for (const name of gone) stroke.values.delete(name);
        for (const tile of tiles) stroke.tiles.delete(tile);
        if (had && !stroke.values.size && !stroke.tiles.size) strokes.delete(id);
      }
      for (const [id, { by, undone }] of strokes) assert.equal(ledger.strokesBy(by).includes(id), !undone, `stroke ${id} kept`);
      other = addLayer();
      names = [...positions.keys()];
    } else if (strokes.size) {
      const ids = [...strokes.keys()], id = ids[random(ids.length)], stroke = strokes.get(id);
      if (stroke.undone) for (const spot of positions.values()) removeFrom(spot, id);
      else {
        for (const [name, value] of stroke.values) {
          const spot = positions.get(name), at = spot.stack.indexOf(id);
          for (const lower of spot.stack.slice(0, at)) strokes.get(lower).values.delete(name);
          spot.stack = spot.stack.slice(at + 1);
          spot.base = value;
        }
      }
      strokes.delete(id);
      ledger.forget(id);
    }

    for (const [name, spot] of positions) {
      if (spot.cell) assert.deepEqual(pic.cells.get(name) ?? null, shown(spot), `cell ${name} at step ${step}`);
      else assert.equal(pic.px(spot.x, spot.y, spot.id), shown(spot), `pixel ${name} at step ${step}`);
    }
    assert.equal(ledger.sum, pic.sum(), `sum at step ${step}`);
  }
});

test('off numbering, the tail stays empty and the sum still, until startNumbering seeds it', () => {
  const ledger = new Ledger({ readCell: () => null, readTile: () => new Uint8ClampedArray(TILE * TILE * 4), numbering: false });
  const cell = { char: 'a' };
  ledger.submit('me', 's', { cells: [['0,0', cell]], runs: [[1, 1, 2, 0xff0000ff]] });
  ledger.undo('me', 's');
  ledger.redo('me', 's');
  assert.deepEqual(ledger.tail.items, []);
  assert.equal(ledger.sum, 0);
  assert.equal(ledger.n, 3);

  ledger.startNumbering({ sum: 7 });
  assert.equal(ledger.sum, 7);
  const numbered = ledger.submit('me', 's', { cells: [['0,0', { char: 'b' }]] });
  assert.deepEqual(ledger.tail.items, [numbered]);
  assert.equal(ledger.sum, 7 ^ hashCell('0,0', cell) ^ hashCell('0,0', { char: 'b' }));
});

test('rename: the same person under another name keeps their strokes', () => {
  const pic = picture();
  const ledger = new Ledger({ readCell: pic.readCell, readTile: pic.readTile });
  ledger.submit('me', 's1', { cells: [['1,1', X]] });
  ledger.submit('them', 's2', { cells: [['2,2', Y]] });
  ledger.rename('me', 'sub');
  assert.equal(ledger.undo('me', 's1'), null);
  assert.deepEqual(ledger.undo('sub', 's1').cells, [['1,1', null]]);
  assert.equal(ledger.undo('sub', 's2'), null);
});

test('stopNumbering: from there on the tail and the sum stand still, and numbers still count', () => {
  const pic = picture();
  const ledger = new Ledger({ readCell: pic.readCell, readTile: pic.readTile });
  ledger.submit('a', 's1', { cells: [['1,1', X]] });
  const { sum } = ledger;
  ledger.stopNumbering();
  const numbered = ledger.submit('a', 's2', { cells: [['2,2', Y]] });
  assert.equal(numbered.n, 2);
  assert.equal(ledger.sum, sum);
  assert.equal(ledger.tail.items.length, 1);
});

test('a change too big for mostBytes takes several numbers, all in the tail; alone it is one', () => {
  const pic = picture();
  const cells = Array.from({ length: 200 }, (_, i) => [`${i},0`, X]);
  const small = new Ledger({ readCell: pic.readCell, readTile: pic.readTile, mostBytes: 1000 });
  const whole = small.submit('a', 's1', { cells });
  assert.ok(whole.parts.length > 1);
  assert.deepEqual(whole.cells, cells); // the caller writes the whole of it, and sends the parts
  assert.equal(whole.n, small.n);
  whole.parts.forEach((part, i) => {
    assert.equal(part.stroke, 's1');
    assert.equal(part.n, whole.n - whole.parts.length + 1 + i);
    assert.ok(JSON.stringify({ cells: part.cells, runs: part.runs }).length <= 1000);
  });
  assert.deepEqual(whole.parts.flatMap((part) => part.cells), cells);
  assert.deepEqual(small.tail.items.map(({ n }) => n), whole.parts.map(({ n }) => n));

  const undone = small.undo('a', 's1');
  assert.ok(undone.parts.length > 1);
  assert.equal(small.tail.items.at(-1).n, undone.n);

  const fits = small.submit('a', 's2', { cells: [['9,9', Y]] });
  assert.equal(fits.parts, undefined);

  const alone = new Ledger({ readCell: pic.readCell, readTile: pic.readTile, mostBytes: 1000, numbering: false });
  assert.equal(alone.submit('a', 's1', { cells }).parts, undefined);
});

test('a ledger with as many strokes as its limits leave passes keptFromWire, and one more can\'t be from a ledger', () => {
  const { ledger, drawCell } = setup({}, { limits: true, epoch: 'e' });
  for (let person = 0; person < 64; person++) for (let i = 0; i < 51; i++) drawCell(`p${person}`, `s${person}-${i}`, `${person},${i}`, { char: 'x' });
  const full = keptForWire(ledger.kept());
  assert.equal(full.strokes.length, 64 * 50);
  assert.ok(keptFromWire(full));
  const stroke = { id: 'one-more', by: 'p64', undone: false, bytes: 0, cells: [], paint: [] };
  assert.throws(() => keptFromWire({ ...full, strokes: [...full.strokes, stroke] }), /Not a ledger/);
});

test('a ledger with as many cells as its bytes hold passes keptFromWire, and one more can\'t be from a ledger', () => {
  const { ledger } = setup({}, { limits: true, epoch: 'e' });
  const strokes = 16, each = MOST_BYTES / CELL_BYTES / strokes;
  for (let s = 0; s < strokes; s++) ledger.submit('ann', `s${s}`, { cells: Array.from({ length: each }, (_, i) => [`${i},${s}`, { char: 'x' }]), runs: [] });
  const full = keptForWire(ledger.kept());
  assert.equal(full.cells.length, MOST_BYTES / CELL_BYTES);
  assert.ok(keptFromWire(full));
  assert.throws(() => keptFromWire({ ...full, cells: [...full.cells, ['0,99', null, []]] }), /Not a ledger/);
  ledger.submit('ann', 'more', { cells: [['0,99', { char: 'y' }]], runs: [] });
  assert.ok(keptFromWire(keptForWire(ledger.kept())));   // past its bytes, the oldest went
}, AT_THE_LIMIT);

test('a ledger kept for the wire and read back keeps each tile\'s layer', () => {
  const { pic, ledger, go } = setup({ pixels: [['L2:1,0', GREEN]] }, { epoch: 'e' });
  go(ledger.submit('a', 's', { cells: [['L2:2,3', X]], runs: [[0, 0, 4, RED], [0, 0, 2, BLUE, 'L2']] }));
  go(ledger.submit('b', 't', { cells: [['2,3', Y]], runs: [[1, 0, 1, RED, 'L2'], [TILE, 0, 1, BLUE, 'L2']] }));
  const back = Ledger.restore(keptFromWire(JSON.parse(JSON.stringify(keptForWire(ledger.kept())))), { readCell: pic.readCell, readTile: pic.readTile });
  const tileIds = (kept) => [...kept.stacks.tiles].map(([name, { id }]) => [name, id]);
  assert.deepEqual(tileIds(back.kept()), [['0,0', 'edit'], ['L2:0,0', 'L2'], [`L2:${TILE},0`, 'L2']]);
  assert.deepEqual(tileIds(back.kept()), tileIds(ledger.kept()));
  assert.deepEqual(keptForWire(back.kept()), keptForWire(ledger.kept()));
  assert.equal(back.sum, ledger.sum);
  assert.deepEqual(back.undo('a', 's'), ledger.undo('a', 's'));
  assert.deepEqual(back.undo('b', 't').runs, [[1, 0, 1, GREEN, 'L2'], [TILE, 0, 1, 0, 'L2']]);
});

test('dropping a layer takes its cells and pixels out of the sum, and its strokes\' undo is refused', () => {
  const { pic, ledger, go } = setup();
  go(ledger.submit('a', 'on-l2', { cells: [['L2:0,0', X]], runs: [[0, 0, 2, RED, 'L2']] }));
  go(ledger.submit('b', 'on-edit', { cells: [['0,0', Y]], runs: [[0, 0, 1, BLUE]] }));
  const share = hashCell('L2:0,0', X) ^ hashPixel(0, 0, RED, 'L2') ^ hashPixel(1, 0, RED, 'L2'); // L2 as the picture has it
  ledger.dropLayer('L2', share);

  const fresh = setup();
  fresh.go(fresh.ledger.submit('b', 'on-edit', { cells: [['0,0', Y]], runs: [[0, 0, 1, BLUE]] }));
  assert.equal(ledger.sum, fresh.ledger.sum);
  assert.equal(ledger.undo('a', 'on-l2'), null);
  assert.deepEqual(ledger.strokesBy('a'), []);
  const undone = go(ledger.undo('b', 'on-edit'));
  assert.deepEqual(undone.cells, [['0,0', null]]);
  assert.deepEqual(undone.runs, [[0, 0, 1, 0]]);
  pic.cells.delete('L2:0,0');
  for (const x of [0, 1]) pic.pixels.delete(`L2:${x},0`);
  assert.equal(ledger.sum, pic.sum());
});

test('dropping a layer leaves a stroke\'s other layers, and a vector layer\'s shapes go by the layer they\'re on', () => {
  const { ledger, go } = setup();
  const SHAPE = Object.freeze({ type: 'rect', layer: 'V2' }), OTHER = Object.freeze({ type: 'rect' });
  go(ledger.submit('a', 'both', { cells: [['L2:0,0', X], ['1,1', Y], ['v:one', SHAPE], ['v:two', OTHER]], runs: [] }));
  ledger.dropLayer('L2');
  ledger.dropLayer('V2');
  assert.deepEqual(ledger.recordsOf('both'), [['v:two', null], ['v:two', OTHER]]); // its shapes', not '1,1'
  assert.deepEqual(go(ledger.undo('a', 'both')).cells, [['1,1', null], ['v:two', null]]);
});

// reader() gives a readCell for one submit, undo or redo (the store's, read once for a fill's half a million cells): the
// ledger asks it, never readCell, while one runs, and the numbers, cells and check come out as they do with readCell alone.
test('a ledger with a reader reads through it, once a submit or flip, and gives what readCell alone gives', () => {
  const run = (withReader) => {
    const { pic, ledger, go } = setup({ cells: [['0,0', START], ['1,0', START]] });
    let readers = 0, viaReader = 0;
    if (withReader) {
      ledger.reader = () => {
        readers++;
        return (key) => { viaReader++; return pic.readCell(key); };
      };
      ledger.readCell = () => assert.fail('readCell asked while a reader is given');
    }
    const out = [
      go(ledger.submit('a', 's1', { cells: [['0,0', X], ['1,0', Y], ['2,0', Z]], runs: [] })),
      go(ledger.submit('b', 's2', { cells: [['0,0', Y]], runs: [] })),
      go(ledger.undo('a', 's1')),
      go(ledger.undo('b', 's2')),
      go(ledger.redo('a', 's1')), // every stroke undone at '1,0' and '2,0': read again
    ].map(({ n, cells }) => ({ n, cells }));
    return { out, cells: [...pic.cells], sum: ledger.sum, readers, viaReader };
  };
  const plain = run(false), read = run(true);
  assert.deepEqual(read.out, plain.out);
  assert.deepEqual(read.cells, plain.cells);
  assert.equal(read.sum, plain.sum);
  assert.equal(read.readers, 5); // one a submit, undo or redo
  assert.equal(read.viaReader, 6); // three new positions, and again where every stroke there was undone
});
