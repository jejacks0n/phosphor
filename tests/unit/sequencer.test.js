// CI's browser shards (tests/support/sequencer.js): every file in exactly one, dealt by time, the same on every runner.
import { test, expect } from 'vitest';
import { deal } from '../support/sequencer.js';

test('each file goes to exactly one shard, longest first to the one with the least so far, whatever order they come in', () => {
  const files = [['a', 50], ['b', 40], ['c', 30], ['d', 20], ['e', 20], ['f', 10], ['g', 5]].map(([key, ms]) => ({ key, ms }));
  const shards = deal(files, 3);
  expect(shards).toEqual([
    { ms: 60, keys: ['a', 'f'] },
    { ms: 60, keys: ['b', 'e'] },
    { ms: 55, keys: ['c', 'd', 'g'] },
  ]);
  expect(deal([...files].reverse(), 3)).toEqual(shards); // ties (d and e) by key, not by the order they were listed
  expect(deal(files, 10).flatMap(({ keys }) => keys).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
});
