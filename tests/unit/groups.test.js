// A group's record: a transform and a stacking order that the records inside it share.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { IDENTITY, makeShape, rectShape, shapeFromStranger, withShape } from '../../src/document/shapes.js';
import { isGroup, makeGroup } from '../../src/document/groups.js';
import { tweenPart } from '../../src/document/tweens.js';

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
test('a group turns and scales about its own origin', () => {
  const a = makeGroup({}), b = makeGroup({ m: [2, 0, 0, 2, 0, 0] });
  assert.deepEqual(tweenPart('transform', a, b, 0.5).m, [1.5, 0, 0, 1.5, 0, 0]);
});
