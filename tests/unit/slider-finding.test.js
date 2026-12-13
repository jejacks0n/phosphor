import { describe, it, expect } from 'vitest';
import { sliderFinding } from '../../src/document/sliderFinding.js';

const cell = (char, fg = '#fff', bg = '#000') => ({ char, fg: { hex: fg }, bg: { hex: bg } });
const same4 = () => [cell('a'), cell('b'), cell('c'), cell('d')];
const changed = () => [cell('a'), cell('X'), cell('c'), cell('d')];
const none = () => null;
const run = (over) => sliderFinding({
  key: 'dither', settings: { dither: 50 }, shownBefore: same4(), shownAfter: same4(), baseBefore: same4(), baseAfter: same4(),
  coveredBy: none, baseHidden: false, pinnedAt: () => false, ...over,
});

describe('sliderFinding', () => {
  it('a visible change is null even when a rules row says it waits', () => {
    expect(run({ key: 'edgeColor', settings: { edges: 0 }, shownAfter: changed() })).toBeNull();
  });
  it('equal colors in fresh objects are no visible change, and a resized grid is one', () => {
    expect(run({ key: 'edgeColor', settings: { edges: 0 } })).toMatchObject({ kind: 'waits' });
    expect(run({ shownAfter: same4().slice(0, 2) })).toBeNull();
  });
  it('a base grid of another size says nothing', () => {
    expect(run({ baseAfter: same4().slice(0, 2), coveredBy: () => 'Top' })).toBeNull();
  });
  it('waits on the setting its effect needs', () => {
    expect(run({ key: 'edgeColor', settings: { edges: 0 } })).toEqual({ kind: 'waits', key: 'edgeColor', on: 'edges' });
  });
  it('hidden whenever the base is, its cells (drawn from black) changed or not', () => {
    expect(run({ baseAfter: changed(), baseHidden: true })).toEqual({ kind: 'hidden', key: 'dither' });
    expect(run({ baseHidden: true })).toEqual({ kind: 'hidden', key: 'dither' });
  });
  it('covered names the layer over the changed cells', () => {
    expect(run({ baseAfter: changed(), coveredBy: () => 'Layer 2' }))
      .toEqual({ kind: 'covered', key: 'dither', layer: 'Layer 2', count: 1, cells: [1] });
  });
  it('pinned when every changed cell is pinned', () => {
    expect(run({ baseAfter: changed(), pinnedAt: () => true })).toEqual({ kind: 'pinned', key: 'dither', count: 1 });
  });
  it('absorbed when no base cell differs', () => {
    expect(run({})).toEqual({ kind: 'absorbed', key: 'dither' });
  });
  it('a mix of covered and pinned cells names covered when most are covered', () => {
    const after = [cell('A'), cell('B'), cell('C'), cell('d')];
    const f = run({ baseAfter: after, coveredBy: (i) => (i < 2 ? 'Top' : null), pinnedAt: (i) => i === 2 });
    expect(f).toMatchObject({ kind: 'covered', layer: 'Top', count: 3, cells: [0, 1, 2] });
  });
  it('a base change that is neither covered nor pinned says nothing', () => {
    expect(run({ baseAfter: changed() })).toBeNull();
  });
});
