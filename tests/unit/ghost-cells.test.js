import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ghostCell, ghostFade, ghostedCells, pictureOwners, tinted, veilPixels } from '../../src/lib/ghostCells.js';
import { frameDuration } from '../../src/document/frames.js';

const color = (r, g, b) => ({ r, g, b, hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`, c: [r, g, b] });
const cell = (char, fg, bg) => ({ char, fg, bg });

test('frameDuration: a hold wins, else one tick at the fps', () => {
  assert.equal(frameDuration({ hold: 0 }, 8), 125);
  assert.equal(frameDuration({ hold: 2.5 }, 8), 2500);
});

test('ghostCell at strength 0.35 mixes toward the base colors', () => {
  const ghost = ghostCell(cell('A', color(200, 100, 0), color(0, 0, 100)), cell(' ', color(0, 0, 0), color(100, 100, 100)));
  assert.equal(ghost.char, 'A');
  assert.deepEqual([ghost.fg.r, ghost.fg.g, ghost.fg.b], [70, 35, 0]);
  assert.deepEqual([ghost.bg.r, ghost.bg.g, ghost.bg.b], [65, 65, 100]);
  assert.equal(ghost.fg.hex, '#462300');
});

test('a ghost of a wide character stays that half', () => {
  const ghost = ghostCell({ ...cell('漢', color(9, 9, 9), color(9, 9, 9)), wide: 'trail' }, cell(' ', color(0, 0, 0), color(0, 0, 0)));
  assert.equal(ghost.wide, 'trail');
});

test('ghostedCells ghosts a cell over the one under it, and leaves one with nothing under it as it is', () => {
  const base = cell(' ', color(0, 0, 0), color(0, 0, 0));
  const cells = [cell('A', color(100, 100, 100), color(0, 0, 0)), cell('B', color(100, 100, 100), color(0, 0, 0))];
  const out = ghostedCells(cells, (i) => (i === 1 ? base : null));
  assert.equal(out[0], cells[0]);
  assert.notEqual(out[1], cells[1]);
  assert.equal(out[1].fg.r, 35);
});

test('ghostedCells gives the same array when no cell has one under it', () => {
  const cells = [cell('A', color(100, 100, 100), color(0, 0, 0))];
  assert.equal(ghostedCells(cells, () => null), cells);
});

test('ghostedCells gives one cell object at two indexes one ghost', () => {
  const base = cell(' ', color(0, 0, 0), color(0, 0, 0)), a = cell('A', color(100, 100, 100), color(0, 0, 0));
  const out = ghostedCells([a, a], () => base);
  assert.notEqual(out[0], a);
  assert.equal(out[1], out[0]);
});

test('veilPixels covers both halves of a ghost cell in what’s under it, enough to leave the ghost’s strength showing', () => {
  const base = Uint8ClampedArray.from([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255]); // 2 x 2
  const veil = new Uint8ClampedArray(16);
  veilPixels(veil, base, [1], 2, 0.35);
  assert.deepEqual([...veil], [0, 0, 0, 0, 40, 50, 60, 166, 0, 0, 0, 0, 100, 110, 120, 166]);
});

test('a ghost at strength 0 is the cell under it, character and all', () => {
  const under = cell('▄', color(0, 0, 0), color(100, 100, 100));
  assert.equal(ghostCell(cell('A', color(200, 100, 0), color(0, 0, 100)), under, 0), under);
});

test('ghostFade: the nearest of n frames keeps the whole strength, each further one a share less', () => {
  assert.equal(ghostFade(1, 1), 1);
  assert.deepEqual([1, 2, 3].map((k) => ghostFade(k, 3)), [1, 2 / 3, 1 / 3]);
});

test('tinted: a frame after\'s cell, both colors most of the way to the cool tint as bright as they are (black stays black), the character kept', () => {
  const ghost = tinted(cell('A', color(255, 0, 0), color(0, 0, 0)));
  assert.equal(ghost.char, 'A');
  assert.deepEqual(ghost.fg.c, [99, 160, 204]);
  assert.deepEqual(ghost.bg.c, [0, 0, 0]);
  assert.deepEqual(tinted(cell('A', color(128, 0, 0), color(0, 0, 0))).fg.c, [50, 80, 102]);
});

test('veilPixels with a tint veils in the tinted color', () => {
  const base = Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 0, 255]); // 1 x 2: one cell
  const veil = new Uint8ClampedArray(8);
  veilPixels(veil, base, [0], 1, 0, true);
  assert.deepEqual([...veil], [99, 160, 204, 255, 0, 0, 0, 255]);
});

test('pictureOwners: each ghost cell goes to the first (nearest) picture that has it, a wide character\'s trail with its lead', () => {
  const plain = cell('A', color(1, 1, 1), color(0, 0, 0)), trail = { ...plain, wide: 'trail' };
  const near = { cells: new Set([1]), built: { cells: [plain, plain, plain, plain] } };
  const far = { cells: new Set([1, 2]), built: { cells: [plain, plain, plain, trail] } };
  const owners = pictureOwners([near, far]);
  assert.deepEqual([...owners.keys()].sort(), [1, 2, 3]);
  assert.equal(owners.get(1), near);
  assert.equal(owners.get(2), far);
  assert.equal(owners.get(3), far);
});
