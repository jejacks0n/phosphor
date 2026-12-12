import { describe, it, expect } from 'vitest';
import { MOST_CELL_DATA_JSON, MOST_FIELD_TEXT, cellDataSize, cleanCellData, croppedCellData, hasCellData, isPlace, kindRecords, placeKey, placeOf, withChanges } from '@/document/cellData.js';

const good = { 'jane.marks': { mark: { '2,3': { h: 1, v: 0 } } } };
const one = (record, key = '2,3', plugin = 'jane.marks', kind = 'mark') => ({ [plugin]: { [kind]: { [key]: record } } });

describe('cell data', () => {
  it('the cap leaves room for the rest of a room\'s settings message, which a data channel takes at most 256 KB of', () => {
    expect(MOST_CELL_DATA_JSON).toBe(64 * 1024);
  });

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
    expect(cleanCellData(one(Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`f${i}`, 1]))))).toEqual({});
    expect(cleanCellData(one({ 'Bad-Id': 1 }))).toEqual({});
    for (const value of [NaN, {}, 'x'.repeat(MOST_FIELD_TEXT + 1), 'a\nb', 'a b']) expect(cleanCellData(one({ h: value }))).toEqual({});
    for (const value of [null, [], 'x']) expect(cleanCellData(value)).toEqual({});
  });

  it('cleanCellData stops at the cap and still tries later entries', () => {
    const marks = {};
    for (let i = 0; i < 1100; i++) marks[`${i % 300},${Math.floor(i / 300)}`] = { t: 'y'.repeat(MOST_FIELD_TEXT) };
    marks['0,9'] = { h: 1 };
    const out = cleanCellData({ 'jane.marks': { mark: marks } });
    expect(cellDataSize(out)).toBeLessThanOrEqual(MOST_CELL_DATA_JSON);
    expect(cellDataSize(out)).toBeGreaterThan(MOST_CELL_DATA_JSON - 400); // counted as it grew, no more than it need be
    expect(Object.keys(out['jane.marks'].mark).length).toBeLessThan(1101);
    expect(out['jane.marks'].mark['0,9']).toEqual({ h: 1 });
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
