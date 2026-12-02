// What a desktop window opens beyond Phosphor's own (desktop/files.js): the extensions its page says its plugins' formats
// add, checked here because a page is untrusted, and kept per window.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { OFFICIAL_OPENS } from '../../src/plugins/official.js';
import { OPENABLE, extraExtensions, isOpenableIn } from '../../desktop/files.js';

test("a page's extensions keep real ones and drop the rest, 64 at most, each once", () => {
  assert.deepEqual(extraExtensions(['pip', '../x', 'ANS', 'toolongextension', 'a.b', 7, null, 'pip', 'a1']), ['pip', 'a1']);
  const many = Array.from({ length: 70 }, (_, n) => `e${n}`);
  assert.deepEqual(extraExtensions(many), many.slice(0, 64));
  assert.deepEqual([extraExtensions('pip'), extraExtensions(undefined)], [[], []]);
});

test("a window's filter and gate have its own extensions, and another window's don't", () => {
  const [one, other] = [extraExtensions(['pip']), extraExtensions([])];
  assert.ok([...OPENABLE, ...one].includes('pip') && ![...OPENABLE, ...other].includes('pip'));
  assert.ok(isOpenableIn('/a/boat.PIP', one) && !isOpenableIn('/a/boat.pip', other) && !isOpenableIn('/a/boat.pip'));
  assert.ok(isOpenableIn('/a/art.ans', other));
});

test('the desktop app opens every extension an official plugin opens', () => {
  for (const ext of OFFICIAL_OPENS) assert.ok(OPENABLE.includes(ext), ext);
});
