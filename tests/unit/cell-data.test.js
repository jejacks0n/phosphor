import { describe, it, expect } from 'vitest';
import { cleanCellData, croppedCellData, hasCellData, isPlace, kindRecords, placeKey, placeOf, withChanges } from '@/document/cellData.js';

const good = { 'jane.marks': { mark: { '2,3': { h: 1, v: 0 } } } };
const one = (record, key = '2,3', plugin = 'jane.marks', kind = 'mark') => ({ [plugin]: { [kind]: { [key]: record } } });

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
    expect(Object.isFrozen(out['jane.marks'].mark['2,3'])).toBe(true);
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
    expect(Object.isFrozen(out['jane.marks'].mark['2,3'].tags)).toBe(true);
    expect(Object.isFrozen(out['jane.marks'].mark['2,3'].at.x[1])).toBe(true);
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
    const kept = cleanCellData(one(record))['jane.marks'].mark['2,3'];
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
    expect(cleanCellData({ 'jane.marks': { mark: marks } })['jane.marks'].mark).toEqual(marks);
  });

  it('withChanges sets, replaces and removes, and returns the same object for no change', () => {
    const set = withChanges({}, 'jane.marks', 'mark', { '1,1': { h: 2 } });
    expect(set).toEqual(one({ h: 2 }, '1,1'));
    expect(withChanges(set, 'jane.marks', 'mark', { '1,1': { h: 3 } })).toEqual(one({ h: 3 }, '1,1'));
    expect(withChanges(set, 'jane.marks', 'mark', { '1,1': null })).toEqual({});
    const m = good;
    expect(withChanges(m, 'jane.marks', 'mark', { '1,1': null })).toBe(m);
    const other = withChanges(m, 'al.other', 'k', { '0,0': { a: 1 } });
    expect(other['jane.marks']).toBe(m['jane.marks']);
    const sibling = withChanges(other, 'jane.marks', 'mark', { '2,3': null });
    expect(sibling['al.other']).toBe(other['al.other']);
    expect(sibling['jane.marks']).toBeUndefined();
  });

  it('croppedCellData moves and drops', () => {
    const a = { n: 1 }, b = { n: 2 };
    const m = { p: { k: { '0,0': a, '5,2': b } } };
    expect(croppedCellData(m, -4, -1, 3, 3)).toEqual({ p: { k: { '1,1': b } } });
    expect(croppedCellData(m, 0, 0, 10, 10)).toBe(m);
  });

  it('kindRecords and hasCellData', () => {
    expect(kindRecords(good, 'jane.marks', 'mark')).toBe(good['jane.marks'].mark);
    expect(kindRecords(good, 'x.y', 'z')).toBe(kindRecords({}, 'a.b', 'c'));
    expect(Object.isFrozen(kindRecords({}, 'a.b', 'c'))).toBe(true);
    expect(hasCellData(good)).toBe(true);
    expect(hasCellData({})).toBe(false);
    expect(hasCellData(null)).toBe(false);
    expect(hasCellData(undefined)).toBe(false);
  });
});
