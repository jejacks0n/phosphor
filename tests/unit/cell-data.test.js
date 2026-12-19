import { describe, it, expect } from 'vitest';
import { cellDataOnLayers, cleanCellData, croppedCellData, hasCellData, isPlace, joinedCellData, kindRecords, layerRecords, placeKey, placeOf, withChanges, withLayerRecords } from '@/document/cellData.js';

const good = { 'jane.marks': { mark: { edit: { '2,3': { h: 1, v: 0 } } } } };
const one = (record, key = '2,3', plugin = 'jane.marks', kind = 'mark', layer = 'edit') => ({ [plugin]: { [kind]: { [layer]: { [key]: record } } } });

describe('cell data', () => {
  it('isPlace takes a key only as placeKey writes it', () => {
    expect(isPlace(placeKey(2, 3))).toBe(true);
    for (const key of ['02,3', '-1,0', 'a,b', '1.5,2', '2,3,4', '300,0']) expect(isPlace(key)).toBe(false);
  });

  it('place keys round-trip', () => {
    expect(placeKey(4, 7)).toBe('4,7');
    expect(placeOf('4,7')).toEqual([4, 7]);
  });

  it('cleanCellData keeps good records and freezes them', () => {
    const out = cleanCellData(good);
    expect(out).toEqual(good);
    expect(Object.isFrozen(out['jane.marks'].mark.edit['2,3'])).toBe(true);
  });

  it('cleanCellData reads an older drawing\'s records, a kind\'s keys its places, and keeps them there for the layers to take', () => {
    const old = { 'jane.marks': { mark: { '2,3': { h: 1 }, '4,0': { h: 2 } } } };
    expect(cleanCellData(old)).toEqual(old);
    const both = { 'jane.marks': { mark: { '2,3': { h: 1 }, base: { '4,0': { h: 2 } }, L3: { '0,0': { h: 3 } } } } };
    expect(cleanCellData(both)).toEqual(both);
  });

  it('cleanCellData drops a key that\'s neither a place nor a layer id, a layer that isn\'t a map of places, and a layer left empty', () => {
    for (const layer of ['Base', 'L', 'L-1', 'layer', '__proto__', '2']) expect(cleanCellData(one({ h: 1 }, '2,3', 'jane.marks', 'mark', layer))).toEqual({});
    for (const places of [null, [], 'x', { '2,3': 'x' }, { base: { '2,3': { h: 1 } } }, {}]) expect(cleanCellData({ 'jane.marks': { mark: { edit: places } } })).toEqual({});
    expect(cleanCellData({ 'jane.marks': { mark: { edit: { '2,3': { h: 1 }, x: { h: 2 } }, vector: {} } } })).toEqual(one({ h: 1 }));
  });

  it("cleanCellData drops what isn't the shape", () => {
    for (const key of ['02,3', '-1,0', 'a,b', '300,0']) expect(cleanCellData(one({ h: 1 }, key))).toEqual({});
    expect(cleanCellData(one({ h: 1 }, '2,3', 'NoDot'))).toEqual({});
    expect(cleanCellData(one({ h: 1 }, '2,3', 'jane.marks', 'Mark'))).toEqual({});
    for (const value of [null, [], 'x']) expect(cleanCellData(value)).toEqual({});
  });

  it('cleanCellData keeps a record of any names and values of any depth', () => {
    const record = { h: 1, tags: ['a', 2, true], at: { x: [1, { y: 'z' }] }, 'Any name': 'line\nbreak' };
    const out = cleanCellData(one(record));
    expect(out).toEqual(one(record));
    expect(Object.isFrozen(out['jane.marks'].mark.edit['2,3'].tags)).toBe(true);
    expect(Object.isFrozen(out['jane.marks'].mark.edit['2,3'].at.x[1])).toBe(true);
    expect(cleanCellData(one(Object.assign(Object.create(null), { h: 1 })))).toEqual(one({ h: 1 }));
  });

  it('cleanCellData drops a record holding a value that isn\'t data, at any depth', () => {
    for (const bad of [NaN, Infinity, undefined, () => 1, new Date(0), null]) {
      expect(cleanCellData(one({ h: 1, v: bad }))).toEqual({});
      expect(cleanCellData(one({ h: 1, v: [1, bad] }))).toEqual({});
      expect(cleanCellData(one({ h: 1, v: { a: { b: [bad] } } }))).toEqual({});
    }
    expect(cleanCellData(one([1, 2]))).toEqual({});
  });

  it('cleanCellData keeps a long list, a deep one, and a value used twice, and copies what it keeps', () => {
    const long = Array.from({ length: 200_000 }, (_, i) => i);
    let deep = 'z';
    for (let i = 0; i < 10_000; i++) deep = [deep];
    const shared = [1, 2], record = { long, deep, a: shared, b: { c: shared } };
    Object.defineProperty(record, '__proto__', { value: 7, enumerable: true });
    const kept = cleanCellData(one(record))['jane.marks'].mark.edit['2,3'];
    expect(kept.long).toEqual(long);
    let depth = 0;
    for (let at = kept.deep; Array.isArray(at); at = at[0]) depth++; // not JSON.stringify: Node's worker stack is smaller than a browser's
    expect(depth).toBe(10_000);
    expect(kept.a).toEqual([1, 2]);
    expect(kept.b.c).toEqual([1, 2]);
    expect(Object.hasOwn(kept, '__proto__') && kept.__proto__).toBe(7); // a name, not a prototype
    expect(Object.isFrozen(kept.long)).toBe(true);
    expect(Object.isFrozen(long)).toBe(false); // the stranger's object isn't touched
  });

  it('cleanCellData drops a list with a hole and a list inside itself', () => {
    expect(cleanCellData(one({ v: [1, , 2] }))).toEqual({}); // eslint-disable-line no-sparse-arrays
    const loop = [1];
    loop.push(loop);
    expect(cleanCellData(one({ v: loop }))).toEqual({});
    const deep = { a: { b: {} } };
    deep.a.b.up = deep;
    expect(cleanCellData(one(deep))).toEqual({});
  });

  it('cleanCellData keeps a large map whole', () => {
    const marks = {};
    for (let i = 0; i < 1200; i++) marks[`${i % 300},${Math.floor(i / 300)}`] = { t: 'y'.repeat(250) };
    expect(JSON.stringify(marks).length).toBeGreaterThan(300 * 1024);
    expect(cleanCellData({ 'jane.marks': { mark: { L2: marks } } })['jane.marks'].mark.L2).toEqual(marks);
  });

  it('withChanges sets, replaces and removes on a layer, and returns the same object for no change', () => {
    const set = withChanges({}, 'jane.marks', 'mark', 'edit', { '1,1': { h: 2 } });
    expect(set).toEqual(one({ h: 2 }, '1,1'));
    expect(withChanges(set, 'jane.marks', 'mark', 'edit', { '1,1': { h: 3 } })).toEqual(one({ h: 3 }, '1,1'));
    expect(withChanges(set, 'jane.marks', 'mark', 'edit', { '1,1': null })).toEqual({});
    const m = good;
    expect(withChanges(m, 'jane.marks', 'mark', 'edit', { '1,1': null })).toBe(m);
    expect(withChanges(m, 'jane.marks', 'mark', 'base', { '2,3': null })).toBe(m);
    const other = withChanges(m, 'al.other', 'k', 'edit', { '0,0': { a: 1 } });
    expect(other['jane.marks']).toBe(m['jane.marks']);
    const sibling = withChanges(other, 'jane.marks', 'mark', 'edit', { '2,3': null });
    expect(sibling['al.other']).toBe(other['al.other']);
    expect(sibling['jane.marks']).toBeUndefined();
  });

  it('withChanges keeps each layer\'s records apart, a layer left with none gone and the others untouched', () => {
    const two = withChanges(good, 'jane.marks', 'mark', 'base', { '2,3': { h: 9 } });
    expect(two['jane.marks'].mark).toEqual({ edit: { '2,3': { h: 1, v: 0 } }, base: { '2,3': { h: 9 } } });
    expect(two['jane.marks'].mark.edit).toBe(good['jane.marks'].mark.edit);
    expect(withChanges(two, 'jane.marks', 'mark', 'base', { '2,3': null })).toEqual(good);
  });

  it('layerRecords takes a layer\'s records out and withLayerRecords puts them on a layer, itself when nothing changes', () => {
    const a = { n: 1 }, b = { n: 2 };
    const m = { p: { k: { L1: { '0,0': a }, edit: { '1,1': b } }, j: { L1: { '2,2': b } } }, q: { k: { edit: { '0,0': a } } } };
    const held = layerRecords(m, 'L1');
    expect(held).toEqual({ p: { k: { '0,0': a }, j: { '2,2': b } } });
    expect(layerRecords(m, 'L2')).toBe(null);
    const out = withLayerRecords(m, 'L1', null);
    expect(out).toEqual({ p: { k: { edit: { '1,1': b } } }, q: { k: { edit: { '0,0': a } } } });
    expect(out.q).toBe(m.q);
    expect(withLayerRecords(out, 'L1', held)).toEqual(m);
    expect(withLayerRecords(out, 'L3', held)).toEqual({ p: { k: { L3: { '0,0': a }, edit: { '1,1': b } }, j: { L3: { '2,2': b } } }, q: m.q });
    expect(withLayerRecords(m, 'L1', held)).toBe(m);
    expect(withLayerRecords(m, 'L2', null)).toBe(m);
  });

  it('joinedCellData joins layers\' records onto one, a higher layer\'s winning a shared cell, inside a rect when given', () => {
    const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
    const m = { p: { k: { base: { '0,0': a, '4,4': a }, edit: { '0,0': b, '1,1': b }, L1: { '0,0': c, '5,5': c } } } };
    expect(joinedCellData(m, ['edit', 'L1'], 'edit')).toEqual({ p: { k: { base: { '0,0': a, '4,4': a }, edit: { '0,0': c, '1,1': b, '5,5': c } } } });
    expect(joinedCellData(m, ['base', 'edit', 'L1'], 'base')).toEqual({ p: { k: { base: { '0,0': c, '1,1': b, '4,4': a, '5,5': c } } } });
    expect(joinedCellData(m, ['edit', 'L1'], 'edit', { c0: 0, r0: 0, c1: 2, r1: 2 })).toEqual({ p: { k: { base: m.p.k.base, edit: { '0,0': c, '1,1': b }, L1: { '5,5': c } } } });
    expect(joinedCellData(m, ['edit', 'L2'], 'edit')).toBe(m);
    expect(joinedCellData(m, ['edit', 'L1'], 'edit', { c0: 8, r0: 8, c1: 9, r1: 9 })).toBe(m);
  });

  it('croppedCellData moves every layer\'s and drops, a layer left with none gone', () => {
    const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
    const m = { p: { k: { base: { '0,0': a, '5,2': b }, L2: { '6,3': c }, edit: { '0,1': a } } } };
    expect(croppedCellData(m, -4, -1, 3, 3)).toEqual({ p: { k: { base: { '1,1': b }, L2: { '2,2': c } } } });
    expect(croppedCellData(m, 0, 0, 10, 10)).toBe(m);
    expect(croppedCellData(m, 0, 0, 6, 10)).toEqual({ p: { k: { base: { '0,0': a, '5,2': b }, edit: { '0,1': a } } } });
  });

  it('cellDataOnLayers moves an older drawing\'s records onto the layer each one\'s cell is on, and drops a layer the stack hasn\'t', () => {
    const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
    const at = (col) => (col === 1 ? 'edit' : col === 2 ? 'L2' : 'base');
    const old = { p: { k: { '1,0': a, '2,0': b, '3,0': c, L2: { '5,5': c }, L7: { '0,0': a } } } };
    expect(cellDataOnLayers(old, ['base', 'edit', 'L2'], at)).toEqual({ p: { k: { edit: { '1,0': a }, L2: { '2,0': b, '5,5': c }, base: { '3,0': c } } } });
    expect(cellDataOnLayers({ p: { k: { L7: { '0,0': a } } } }, ['base', 'edit'], at)).toEqual({});
    const now = { p: { k: { base: { '3,0': c } } } };
    expect(cellDataOnLayers(now, ['base', 'edit'], at)).toBe(now); // already on layers: the same object
    expect(cellDataOnLayers({ p: { k: { '2,0': b, L2: { '2,0': c } } } }, ['base', 'L2'], at)).toEqual({ p: { k: { L2: { '2,0': c } } } }); // the layer's own stays
  });

  it('kindRecords and hasCellData', () => {
    expect(kindRecords(good, 'jane.marks', 'mark', 'edit')).toBe(good['jane.marks'].mark.edit);
    expect(kindRecords(good, 'jane.marks', 'mark', 'base')).toBe(kindRecords({}, 'a.b', 'c', 'edit'));
    expect(kindRecords(good, 'x.y', 'z', 'edit')).toBe(kindRecords({}, 'a.b', 'c', 'edit'));
    expect(Object.isFrozen(kindRecords({}, 'a.b', 'c', 'edit'))).toBe(true);
    expect(hasCellData(good)).toBe(true);
    expect(hasCellData({})).toBe(false);
    expect(hasCellData(null)).toBe(false);
    expect(hasCellData(undefined)).toBe(false);
  });
});
