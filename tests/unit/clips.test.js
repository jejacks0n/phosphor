// A group's clip: the records, which shapes clip, and resolving.
import { test, expect } from 'vitest';
import { makeShape, rectShape, shapeFromStranger, translation, withShape } from '../../src/document/shapes.js';
import { makeArt } from '../../src/document/artLayers.js';
import { groupBounds, makeGroup } from '../../src/document/groups.js';
import { placeFollowers, shownShapes } from '../../src/document/followers.js';
import { clipGroupOf, clippingKeys, clipsOf, shownBounds } from '../../src/document/clips.js';

const g = (more) => makeGroup({ z: 0, ...more });
const box = (x0, y0, x1, y1, more) => rectShape(x0, y0, x1, y1, { z: 0, fill: '#ff0000', ...more });
const scene = (extra = []) => new Map([['v:g', g()], ['v:a', box(0, 0, 20, 20, { in: 'v:g' })], ['v:c', box(5, 5, 10, 10, { in: 'v:g', clip: true, z: 1 })], ...extra]);
const art = (more) => makeArt({ z: 0, m: [1, 0, 0, 1, 0, 0], art: { cols: 1, rows: 1, cells: [] }, ...more });

test('clip is written only when true, and only on a shape with outlines', () => {
  expect('clip' in box(0, 0, 1, 1)).toBe(false);
  expect('clip' in withShape(box(0, 0, 1, 1, { clip: true }), { clip: undefined })).toBe(false);
  expect('clip' in withShape(box(0, 0, 1, 1, { clip: true }), { guide: true })).toBe(false); // no file reads both
  expect(shapeFromStranger(box(0, 0, 1, 1, { clip: true })).clip).toBe(true);
  expect(shapeFromStranger({ ...box(0, 0, 1, 1), clip: false })).toBeNull();
  expect(shapeFromStranger({ ...box(0, 0, 1, 1), clip: true, guide: true })).toBeNull();
  expect(shapeFromStranger({ ...g(), clip: true })).toBeNull();
  expect(shapeFromStranger({ ...art(), clip: true })).toBeNull();
});
test('the keys that clip: marked members of a group with something to clip', () => {
  expect([...clippingKeys(scene())]).toEqual(['v:c']);
  expect(clippingKeys(new Map([['v:a', box(0, 0, 2, 2, { clip: true })]])).size).toBe(0); // at the top level
  const marked = box(0, 0, 2, 2, { in: 'v:g', clip: true });
  expect(clippingKeys(new Map([['v:g', g()], ['v:c', marked], ['v:p', box(0, 0, 2, 2, { in: 'v:g', guide: true })]])).size).toBe(0);
  expect([...clippingKeys(new Map([['v:g', g()], ['v:c', marked], ['v:t', art({ in: 'v:g' })]]))]).toEqual(['v:c']); // art is clipped
  expect([...clippingKeys(new Map([['v:g', g()], ['v:c', marked], ['v:h', g({ in: 'v:g' })]]))]).toEqual(['v:c']); // so is a group
  expect(clippingKeys(new Map([['v:c', marked], ['v:a', box(0, 0, 2, 2, { in: 'v:g' })]])).size).toBe(0); // its group isn't there
});
test('a leaf carries the clips over it, outermost first, and the clip draws nothing', () => {
  const placed = placeFollowers(scene());
  expect(clipsOf(placed.get('v:a'))).toEqual([{ group: 'v:g', shapes: [placed.get('v:c')] }]);
  expect(clipGroupOf(placed.get('v:c'))).toBe('v:g');
  expect(clipsOf(placed.get('v:c'))).toEqual([]);
  expect([...placed.keys()]).toEqual(['v:a', 'v:c']);
  expect([...shownShapes(scene()).keys()]).toEqual(['v:a']);
  expect(clipsOf(shownShapes(scene()).get('v:a'))).toHaveLength(1);
});
test('nested clips stack, and a clip inside a moved group moves with it', () => {
  const records = scene([
    ['v:h', g({ z: 2, m: translation(2, 0), in: 'v:g' })],
    ['v:b', box(0, 0, 20, 20, { in: 'v:h' })],
    ['v:d', box(1, 1, 4, 4, { in: 'v:h', clip: true, z: 1 })],
  ]);
  const placed = placeFollowers(records), over = clipsOf(placed.get('v:b'));
  expect(over.map((e) => e.group)).toEqual(['v:g', 'v:h']);
  expect(over[0].shapes).toEqual([placed.get('v:c')]);
  expect(over[1].shapes[0]).toBe(placed.get('v:d'));
  expect(over[1].shapes[0].m).toEqual([1, 0, 0, 1, 2, 0]);
  expect(clipGroupOf(placed.get('v:d'))).toBe('v:h');
  expect(clipsOf(placed.get('v:d'))).toEqual([]);
  expect(clipsOf(placed.get('v:a')).map((e) => e.group)).toEqual(['v:g']);
});
test('the same records resolve to the same objects; moving the clip renews only what it is over', () => {
  const records = scene([['v:free', box(0, 0, 2, 2, { z: 1 })]]), first = placeFollowers(records);
  expect(placeFollowers(records).get('v:a')).toBe(first.get('v:a'));
  expect(placeFollowers(records).get('v:c')).toBe(first.get('v:c'));
  const moved = new Map(records).set('v:c', withShape(records.get('v:c'), { m: [1, 0, 0, 1, 1, 0] })), next = placeFollowers(moved);
  expect(next.get('v:a')).not.toBe(first.get('v:a'));
  expect(next.get('v:free')).toBe(first.get('v:free'));
});
test('a group moved, or its clip taken away, renews the leaves under it: ShapeLayer draws again what changed', () => {
  const records = scene(), first = placeFollowers(records);
  const moved = placeFollowers(new Map(records).set('v:g', withShape(records.get('v:g'), { m: [1, 0, 0, 1, 3, 0] })));
  expect(moved.get('v:a')).not.toBe(first.get('v:a'));
  expect(moved.get('v:a').m).toEqual([1, 0, 0, 1, 3, 0]);
  expect(clipsOf(moved.get('v:a'))[0].shapes[0]).toBe(moved.get('v:c'));
  expect(moved.get('v:c').m).toEqual([1, 0, 0, 1, 3, 0]);
  const bare = new Map(records);
  bare.delete('v:c');
  const without = placeFollowers(bare);
  expect(without.get('v:a')).not.toBe(first.get('v:a'));
  expect(clipsOf(without.get('v:a'))).toEqual([]);
  expect(placeFollowers(bare).get('v:a')).toBe(without.get('v:a')); // and the same records again, the same leaf
});
test('a top-level mark, and a group of nothing but clips and guides, are ignored', () => {
  expect([...shownShapes(new Map([['v:a', box(0, 0, 2, 2, { clip: true })]])).keys()]).toEqual(['v:a']);
  const only = scene(); only.delete('v:a');
  expect([...shownShapes(only).keys()]).toEqual(['v:c']);
  expect(clipGroupOf(placeFollowers(only).get('v:c'))).toBeNull();
});
test('a clip following a path clips where it shows', () => {
  const records = scene([['v:path', makeShape({ points: [[40, 40, 0, 0, 0, 0, 0], [60, 40, 0, 0, 0, 0, 0]], closed: false, z: 1 })]]);
  records.set('v:c', withShape(records.get('v:c'), { follow: { key: 'v:path' } }));
  const placed = placeFollowers(records), clip = clipsOf(placed.get('v:a'))[0].shapes[0];
  expect(clip).toBe(placed.get('v:c'));
  expect(clip).not.toBe(records.get('v:c'));
  expect(clip.m).toEqual([1, 0, 0, 1, 32.5, 32.5]); // its middle on the path's start
});
test('shownBounds is a leaf\'s bounds cut to its clips, empty when they miss it', () => {
  const placed = placeFollowers(scene());
  expect(shownBounds(placed.get('v:a'))).toEqual({ x: 5, y: 5, w: 5, h: 5 });
  expect(shownBounds(box(0, 0, 20, 20))).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  const two = placeFollowers(scene([['v:d', box(30, 0, 40, 40, { in: 'v:g', clip: true, z: 2 })]])); // a union: only where it meets
  expect(shownBounds(two.get('v:a'))).toEqual({ x: 5, y: 5, w: 5, h: 5 });
  const apart = shownBounds(placeFollowers(scene().set('v:a', box(30, 30, 40, 40, { in: 'v:g' }))).get('v:a'));
  expect(Math.min(apart.w, apart.h)).toBe(0);
});
test('a clipped group\'s box is what shows, its own clip\'s when nothing meets it', () => {
  expect(groupBounds(scene(), 'v:g')).toEqual({ x0: 5, y0: 5, x1: 10, y1: 10 });
  const larger = scene().set('v:c', box(-10, -10, 30, 30, { in: 'v:g', clip: true, z: 1 }));
  expect(groupBounds(larger, 'v:g')).toEqual({ x0: 0, y0: 0, x1: 20, y1: 20 }); // the clip's own box isn't contents
  const apart = scene().set('v:a', box(30, 30, 40, 40, { in: 'v:g' }));
  expect(groupBounds(apart, 'v:g')).toEqual({ x0: 5, y0: 5, x1: 10, y1: 10 });
});
test('a group\'s box is cut by its own clips and those under it, never by those above', () => {
  const records = scene([['v:h', g({ z: 2, in: 'v:g' })], ['v:b', box(0, 0, 20, 20, { in: 'v:h' })], ['v:d', box(1, 1, 8, 8, { in: 'v:h', clip: true, z: 1 })]]);
  expect(groupBounds(records, 'v:h')).toEqual({ x0: 1, y0: 1, x1: 8, y1: 8 }); // not cut to v:g's 5..10
  records.delete('v:a');
  expect(groupBounds(records, 'v:g')).toEqual({ x0: 5, y0: 5, x1: 8, y1: 8 }); // both
});
test('a group with no clip of its own, all of it hidden by a clip under it, boxes as the clips under it', () => {
  const records = new Map([
    ['v:g', g()], ['v:h', g({ in: 'v:g', m: translation(2, 0) })],
    ['v:a', box(30, 30, 40, 40, { in: 'v:h' })], ['v:d', box(5, 5, 10, 10, { in: 'v:h', clip: true, z: 1 })],
  ]);
  expect(groupBounds(records, 'v:g')).toEqual({ x0: 7, y0: 5, x1: 12, y1: 10 }); // in v:g's space, v:h's move in it
});
