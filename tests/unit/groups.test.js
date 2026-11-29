// A group's record: a transform and a stacking order that the records inside it share.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { IDENTITY, apply, makeShape, rectShape, rotation, shapeFromStranger, stacked, withShape } from '../../src/document/shapes.js';
import { makeArt } from '../../src/document/artLayers.js';
import { MOST_GROUP_DEPTH, ancestorsOf, descendantsOf, groupBounds, hasArtWithin, intoGroup, isGroup, makeGroup, outermostBelow, parentOf, pressedOut, resolveGroups, worldMatrixOf } from '../../src/document/groups.js';
import { shapeAt, tweenPart } from '../../src/document/tweens.js';
import { placeFollowers } from '../../src/document/followers.js';

test('a group record is frozen, its defaults left out, and survives JSON', () => {
  const g = makeGroup({ z: 3, m: [2, 0, 0, 2, 10.123456, 4] });
  assert.deepEqual(g, { z: 3, m: [2, 0, 0, 2, 10.1235, 4], group: true });
  assert.ok(Object.isFrozen(g) && isGroup(g));
  assert.deepEqual(shapeFromStranger(JSON.parse(JSON.stringify(g))), g);
  assert.deepEqual(makeGroup({ in: 'v:a', layer: 'L2' }), { z: 0, m: [1, 0, 0, 1, 0, 0], group: true, in: 'v:a', layer: 'L2' });
});
test('a group\'s name is cleaned as a layer\'s, and left out when empty', () => {
  assert.equal(makeGroup({ name: '  Lens  ' }).name, 'Lens');
  assert.equal(makeGroup({ name: 'x'.repeat(60) }).name.length, 40);
  assert.equal('name' in makeGroup({ name: '' }), false);
  assert.equal(shapeFromStranger({ z: 0, m: IDENTITY, group: true, name: 7 }), null);
  assert.equal(shapeFromStranger({ z: 0, m: IDENTITY, group: true, name: ' Lens ' }), null); // a stranger's must already be clean
  assert.equal(shapeFromStranger({ ...rectShape(0, 0, 4, 4), name: 'Lens' }), null); // names are a group's only
});
test('a stranger\'s group is refused unless it is exactly a group', () => {
  for (const bad of [{ z: 0, m: IDENTITY, group: 1 }, { z: 0, m: IDENTITY, group: true, fill: '#ff0000' }, { z: 0, m: IDENTITY, group: true, in: 'nope' }, { z: 0.5, m: IDENTITY, group: true }, { z: 0, m: [0, 0, 0, 0, 0, 0], group: true }])
    assert.equal(shapeFromStranger(bad), null, JSON.stringify(bad));
});
test('in is kept on a shape and an art layer, written only when given, and checked', () => {
  const s = makeShape({ ...rectShape(0, 0, 4, 4), in: 'v:g' });
  assert.equal(s.in, 'v:g');
  assert.equal('in' in makeShape(rectShape(0, 0, 4, 4)), false);
  assert.equal(withShape(s, { fill: '#00ff00' }).in, 'v:g');
  assert.equal(shapeFromStranger({ ...s, in: 'x' }), null);
  assert.deepEqual(shapeFromStranger(JSON.parse(JSON.stringify(s))), s);
  const art = makeShape({ z: 0, m: [1, 0, 0, 1, 0, 0], art: { cols: 1, rows: 1, cells: [[0, 'A', null, null]] }, in: 'v:g' });
  assert.equal(art.in, 'v:g');
  assert.deepEqual(shapeFromStranger(JSON.parse(JSON.stringify(art))), art);
});
test('in must be a string key: an array that reads as one is refused everywhere', () => {
  const art = { z: 0, m: [1, 0, 0, 1, 0, 0], art: { cols: 1, rows: 1, cells: [[0, 'A', null, null]] } };
  for (const rec of [makeGroup({}), makeShape(rectShape(0, 0, 4, 4)), makeShape(art)])
    assert.equal(shapeFromStranger({ ...rec, in: ['v:a'] }), null, JSON.stringify(rec));
});
test('a group\'s transform tweens as a shape\'s', () => {
  const a = makeGroup({}), b = makeGroup({ m: [1, 0, 0, 1, 10, 0] });
  assert.deepEqual(tweenPart('transform', a, b, 0.5).m, [1, 0, 0, 1, 5, 0]);
});
test('a group turns and scales about the middle of what\'s in it on its first key', () => {
  const state = (cell) => ({ cell }), turned = [-1, 0, 0, -1, 80, 40], scaled = [3, 0, 0, 3, -80, -40]; // each about (40, 20)
  for (const m of [turned, scaled]) {
    const frames = [
      { kind: 'blank', changes: new Map([['v:g', state(makeGroup({}))], ['v:s', state(rectShape(36, 18, 44, 22, { in: 'v:g' }))]]), tweens: new Map([['v:g', new Map([['transform', 'linear']])]]) },
      { kind: 'blank', changes: new Map() },
      { kind: 'blank', changes: new Map([['v:g', state(makeGroup({ m }))]]) },
    ];
    const middle = apply(shapeAt(frames, 'v:g', 1).m, 40, 20);
    assert.ok(Math.hypot(middle.x - 40, middle.y - 20) < 1e-3, `${m}: ${middle.x}, ${middle.y}`);
  }
});

const rect = (extra = {}, box = [0, 0, 4, 4]) => withShape(rectShape(...box), extra);
const art = (extra = {}) => makeArt({ m: [1, 0, 0, 1, 0, 0], art: { cols: 2, rows: 1, cells: [[0, 'A', '#ffffff', null]] }, ...extra });

test('resolving a map with no groups gives back the same map', () => {
  const map = new Map([['v:a', rect()], ['v:b', rect({ z: 1 })]]);
  assert.equal(resolveGroups(map), map);
});
test('a member\'s world transform is its group\'s times its own, nested', () => {
  const map = new Map([
    ['v:A', makeGroup({ m: [1, 0, 0, 1, 10, 0] })],
    ['v:B', makeGroup({ m: [2, 0, 0, 2, 0, 0], in: 'v:A' })],
    ['v:s', rect({ m: [1, 0, 0, 1, 1, 1], in: 'v:B' })],
  ]);
  const out = resolveGroups(map), leaf = out.get('v:s');
  assert.deepEqual(leaf.m, [2, 0, 0, 2, 12, 2]);
  assert.deepEqual([...out.keys()], ['v:s']); // no group record in the result
  assert.equal('in' in leaf, false);
});
test('tree order: a group\'s members draw in its place among its siblings', () => {
  const map = new Map([
    ['v:s2', rect({ z: 2 })], ['v:m1', rect({ z: 1, in: 'v:g' })], ['v:g', makeGroup({ z: 1 })],
    ['v:m0', rect({ z: 0, in: 'v:g' })], ['v:s0', rect({ z: 0 })],
  ]);
  assert.deepEqual(stacked(resolveGroups(map)).map(([key]) => key), ['v:s0', 'v:m0', 'v:m1', 'v:s2']);
  assert.deepEqual(stacked(resolveGroups(map)).map(([, leaf]) => leaf.z), [0, 1, 2, 3]);
});
test('a member whose group isn\'t there is neither drawn nor hit; a loop or a group on another layer draws it at the top level', () => {
  const own = [1, 0, 0, 1, 3, 3], moved = makeGroup({ m: [1, 0, 0, 1, 10, 0] });
  const missing = resolveGroups(new Map([['v:s', rect({ m: own, in: 'v:gone' })], ['v:t', rect()]]));
  assert.equal(missing.has('v:s'), false);
  assert.equal(resolveGroups(new Map([['v:s', rect({ m: own, in: 'v:t' })], ['v:t', rect()]])).has('v:s'), false); // names a shape, not a group
  const looped = resolveGroups(new Map([['v:A', makeGroup({ m: moved.m, in: 'v:B' })], ['v:B', makeGroup({ m: moved.m, in: 'v:A' })], ['v:s', rect({ m: own, in: 'v:A' })]]));
  assert.deepEqual(looped.get('v:s').m, own);
  const across = resolveGroups(new Map([['v:g', makeGroup({ m: moved.m, layer: 'L2' })], ['v:s', rect({ m: own, in: 'v:g' })]]));
  assert.deepEqual(across.get('v:s').m, own);
});
test('nesting past MOST_GROUP_DEPTH draws the deep record at the top level', () => {
  const map = new Map();
  for (let i = 0; i <= MOST_GROUP_DEPTH; i++) map.set(`v:g${i}`, makeGroup({ m: [1, 0, 0, 1, 1, 0], ...(i && { in: `v:g${i - 1}` }) }));
  map.set('v:deep', rect({ in: `v:g${MOST_GROUP_DEPTH}` })); // MOST_GROUP_DEPTH + 1 groups over it
  map.set('v:held', rect({ in: `v:g${MOST_GROUP_DEPTH - 1}` })); // MOST_GROUP_DEPTH
  const out = resolveGroups(map);
  assert.equal(out.get('v:deep').m[4], 0);
  assert.equal(out.get('v:held').m[4], MOST_GROUP_DEPTH);
  assert.equal(ancestorsOf(map, 'v:held').length, MOST_GROUP_DEPTH);
  assert.equal(parentOf(map, 'v:deep'), null);
});
test('an art layer in a scaled or offset group lands on whole cells', () => {
  const offset = resolveGroups(new Map([['v:g', makeGroup({ m: [1, 0, 0, 1, 0.6, 1.2] })], ['v:a', art({ in: 'v:g' })]])).get('v:a');
  assert.ok(Number.isInteger(offset.m[4]) && offset.m[5] % 2 === 0, `${offset.m}`);
  const scaled = resolveGroups(new Map([['v:g', makeGroup({ m: [2, 0, 0, 2, 0.6, 1.2] })], ['v:a', art({ m: [1, 0, 0, 1, 3, 2], in: 'v:g' })]])).get('v:a');
  assert.deepEqual(scaled.m, [1, 0, 0, 1, 7, 6]); // its corner at (6.6, 5.2), on whole cells
});
test('the same frame resolves to the same objects', () => {
  const map = new Map([['v:g', makeGroup({ m: [1, 0, 0, 1, 5, 0] })], ['v:s', rect({ in: 'v:g' })], ['v:t', rect({ z: 1 })]]);
  assert.equal(resolveGroups(map).get('v:s'), resolveGroups(map).get('v:s'));
  assert.equal(resolveGroups(new Map(map)).get('v:t'), resolveGroups(map).get('v:t'));
  assert.equal(resolveGroups(map).get('v:t'), map.get('v:t')); // a top-level record that comes out as it is, is itself
});
test('working out where a tweening group turns leaves the frame resolving to the same objects', () => {
  // The middle it turns about is read off its key frame's records, the group taken out of its own group, so they
  // resolve there to other places and orders than the frame's: what the frame resolved to must still be what it gets.
  const state = (cell) => ({ cell });
  // Last, the group first on its layer in an unmoved group with a clip of its own, keyed where it is: its leaves resolve
  // to the same places there, under one clip fewer.
  for (const [nested, clip, last] of [[false, false], [false, true], [true, false], [true, true], [true, true, true]]) {
    const records = new Map([
      ...(last ? [] : [['v:t', rect({ z: 0 })]]), ['v:g', makeGroup({ z: 1, ...(nested && { in: 'v:p' }) })], ['v:s', rect({ in: 'v:g' })],
      ...(clip ? [['v:c', rect({ in: 'v:g', clip: true, z: 1 }, [1, 1, 3, 3])]] : []),
      ...(nested ? [['v:p', makeGroup({ z: 2, ...(!last && { m: [1, 0, 0, 1, 5, 0] }) })], ['v:u', rect({ in: 'v:p', z: 2 })]] : []),
      ...(last ? [['v:pc', rect({ in: 'v:p', clip: true, z: 3 }, [0, 0, 2, 2])]] : []),
    ]);
    const frames = [
      { kind: 'blank', changes: new Map([...records].map(([key, record]) => [key, state(record)])), tweens: new Map([['v:g', new Map([['transform', 'linear']])]]) },
      { kind: 'blank', changes: new Map() },
      { kind: 'blank', changes: new Map([['v:g', state(withShape(records.get('v:g'), { m: last ? [1, 0, 0, 1, 0, 0] : [2, 0, 0, 2, 10, 0] }))]]) },
    ];
    const shown = new Map([...records, ['v:g', shapeAt(frames, 'v:g', 1)]]), before = placeFollowers(shown);
    shapeAt(frames, 'v:g', 1); // frame 1 worked out again, as a change elsewhere on it does
    const after = placeFollowers(new Map(shown)), label = `nested ${nested}, clip ${clip}${last ? ', unmoved and clipped' : ''}`;
    assert.deepEqual([...after.keys()], [...before.keys()], label);
    for (const [key, leaf] of before) assert.equal(after.get(key), leaf, `${label}: ${key}`);
  }
});
test('outermostBelow, ancestorsOf, descendantsOf, groupBounds on a two-level tree', () => {
  const map = new Map([
    ['v:O', makeGroup({ m: [1, 0, 0, 1, 10, 0] })],
    ['v:s1', rect({ in: 'v:O' })],
    ['v:I', makeGroup({ z: 1, m: [2, 0, 0, 2, 0, 0], in: 'v:O' })],
    ['v:s2', rect({ m: [1, 0, 0, 1, 1, 1], in: 'v:I' }, [0, 0, 2, 2])],
  ]);
  assert.deepEqual(ancestorsOf(map, 'v:s2'), ['v:I', 'v:O']);
  assert.deepEqual(ancestorsOf(map, 'v:O'), []);
  assert.deepEqual([parentOf(map, 'v:s1'), parentOf(map, 'v:O')], ['v:O', null]);
  assert.deepEqual(descendantsOf(map, 'v:O'), ['v:s1', 'v:I', 'v:s2']);
  assert.deepEqual(descendantsOf(map, 'v:I'), ['v:s2']);
  assert.equal(outermostBelow(map, 'v:s2', []), 'v:O');
  assert.equal(outermostBelow(map, 'v:s2', ['v:O']), 'v:I');
  assert.equal(outermostBelow(map, 'v:s2', ['v:O', 'v:I']), 'v:s2');
  assert.equal(outermostBelow(map, 'v:s1', ['v:O', 'v:I']), null); // not in the group stepped into
  assert.deepEqual(worldMatrixOf(map, 'v:I'), [2, 0, 0, 2, 10, 0]);
  assert.deepEqual(worldMatrixOf(map, 'v:s2'), [2, 0, 0, 2, 12, 2]);
  assert.deepEqual(groupBounds(map, 'v:O'), { x0: 0, y0: 0, x1: 6, y1: 6 }); // s1's 0..4, s2's 1..3 doubled
  assert.deepEqual(groupBounds(map, 'v:I'), { x0: 1, y0: 1, x1: 3, y1: 3 });
  assert.equal(groupBounds(new Map([['v:e', makeGroup({})]]), 'v:e'), null);
  assert.equal(hasArtWithin(map, 'v:O'), false);
  assert.equal(hasArtWithin(new Map([...map, ['v:a', art({ in: 'v:I' })]]), 'v:O'), true);
  assert.deepEqual(groupBounds(new Map([['v:t', makeGroup({ m: rotation(Math.PI / 2) })], ['v:r', rect({ in: 'v:t' })]]), 'v:t'), { x0: 0, y0: 0, x1: 4, y1: 4 }); // in its own space, unturned
});
test('groupBounds takes an art layer\'s box into a scaled or turned group\'s own space', () => {
  const scaled = new Map([['v:g', makeGroup({ m: [2, 0, 0, 2, 0, 0] })], ['v:a', art({ m: [1, 0, 0, 1, 4, 4], in: 'v:g' })]]);
  const world = resolveGroups(scaled).get('v:a'), box = groupBounds(scaled, 'v:g');
  const { cols, rows } = world.art, [x, y] = world.m.slice(4);
  assert.deepEqual(box, { x0: x / 2, y0: y / 2, x1: (x + cols) / 2, y1: (y + 2 * rows) / 2 });
  const turned = new Map([['v:g', makeGroup({ m: rotation(Math.PI / 2) })], ['v:a', art({ m: [1, 0, 0, 1, -8, 4], in: 'v:g' })]]);
  const there = resolveGroups(turned).get('v:a'), [tx, ty] = there.m.slice(4), b = groupBounds(turned, 'v:g');
  // A quarter turn back: world (x, y) is (y, -x) in the group.
  const want = { x0: ty, y0: -(tx + there.art.cols), x1: ty + 2 * there.art.rows, y1: -tx };
  for (const side of ['x0', 'y0', 'x1', 'y1']) assert.ok(Math.abs(b[side] - want[side]) < 1e-9, `${side}: ${b[side]} for ${want[side]}`);
});
// An art layer is on whole cells in its group too, and rounded again where it shows: put in, it shows where it was.
test('an art layer put into a moved group shows on the cells it was made on', () => {
  const shows = (m, at) => {
    const group = new Map([['v:g', makeGroup({ m })]]);
    group.set('v:a', intoGroup(group, art({ m: [1, 0, 0, 1, ...at] }), 'v:g'));
    return resolveGroups(group).get('v:a').m.slice(4);
  };
  const offsets = [-3, -1, -0.5, 0, 0.5, 1, 1.5, 3, 7.25];
  for (const dx of offsets) for (const dy of offsets) for (const at of [[20, 20], [21, 18], [-3, -2], [0, 0]]) {
    assert.deepEqual(shows([1, 0, 0, 1, dx, dy], at), at, `offset ${dx}, ${dy} for ${at}`);
  }
  assert.deepEqual(shows([0.5, 0, 0, 0.5, 1, 3], [20, 20]), [20, 20]);
  assert.deepEqual(shows([0, 1, -1, 0, 0, 1], [20, 20]), [20, 20]); // turned
  // Three times as big, its cells there are 3 across and 6 down apart: the nearest.
  assert.deepEqual(shows([3, 0, 0, 3, 0, 0], [20, 20]), [21, 18]);
});

test('pressedOut takes the pressed shapes\' outermost groups, lifting their guides where they showed', () => {
  const shapes = new Map([
    ['v:outer', makeGroup({ z: 3, m: [1, 0, 0, 1, 5, 2] })],
    ['v:inner', makeGroup({ z: 0, m: [2, 0, 0, 2, 0, 0], in: 'v:outer' })],
    ['v:a', rect({ in: 'v:outer', z: 1 })],
    ['v:b', rect({ in: 'v:inner', z: 0 })],
    ['v:g1', rect({ in: 'v:inner', z: 1, guide: true })],
    ['v:g2', rect({ in: 'v:outer', z: 2, guide: true })],
    ['v:other', makeGroup({ z: 4 })],
    ['v:c', rect({ in: 'v:other' })],
    ['v:alone', rect({ z: 5 })],
  ]);
  const out = pressedOut(shapes, new Set(['v:a', 'v:b', 'v:g1', 'v:alone'])); // a guide is never pressed
  assert.deepEqual([...out.keys()], ['v:g1', 'v:g2', 'v:other', 'v:c']);
  for (const key of ['v:other', 'v:c']) assert.equal(out.get(key), shapes.get(key));
  for (const key of ['v:g1', 'v:g2']) {
    const guide = out.get(key);
    assert.deepEqual([guide.in, guide.z, guide.guide, guide.m], [undefined, 3, true, worldMatrixOf(shapes, key)]);
  }
  assert.deepEqual(pressedOut(shapes, new Set(['v:g1', 'v:g2'])), shapes); // guides alone press nothing
});
