// The extensions a format may name (extensions.js): the rule a format's and a manifest's opens share, and whether a
// manifest's opens is the set its script's formats read.
import { test, expect } from 'vitest';
import { RESERVED_EXTENSIONS, goodExtension, opensMismatch } from '../../src/plugins/extensions.js';

test('an extension is 1 to 10 lowercase letters and digits, and none Phosphor keeps for itself', () => {
  for (const ext of ['msg', 'asc', 'a', '0123456789']) expect([ext, goodExtension(ext)]).toEqual([ext, true]);
  for (const ext of ['', 'MSG', '.msg', 'abcdefghijk', 'a-b', 5, null, ...RESERVED_EXTENSIONS]) expect([ext, goodExtension(ext)]).toEqual([ext, false]);
});

const reads = (...extensions) => ({ extensions, read: {}, write: null });
const writes = (...extensions) => ({ extensions, read: null, write: {} });
test('opens matches the extensions of the formats that read, as a set', () => {
  expect(opensMismatch(['msg'], [reads('msg')])).toBe(null);
  expect(opensMismatch(['asc', 'msg'], [reads('msg'), reads('asc', 'msg')])).toBe(null);
  expect(opensMismatch([], [reads('msg')])).toEqual({ missing: 'msg' });
  expect(opensMismatch(['msg', 'pip'], [reads('msg')])).toEqual({ extra: 'pip' });
  expect(opensMismatch([], [writes('msg')])).toBe(null); // a format that only writes adds nothing
  expect(opensMismatch(['msg'], [writes('msg')])).toEqual({ extra: 'msg' });
  expect(opensMismatch([], [])).toBe(null);
});
