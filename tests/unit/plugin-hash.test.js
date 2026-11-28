// The Marketplace's hash check: SHA-256 from the browser's crypto.subtle, or, in a page that isn't a secure context
// (plain http at an address that isn't localhost) and has none, worked out in JavaScript, the same digest.
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { sha256, sha256Bytes } from '../../src/plugins/hash.js';

afterEach(() => vi.unstubAllGlobals());

const node = (bytes) => createHash('sha256').update(bytes).digest('hex');
const utf8 = (text) => new TextEncoder().encode(text);

test('the JavaScript digest gives FIPS 180-4\'s answers', () => {
  expect(sha256Bytes(utf8(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(sha256Bytes(utf8('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  expect(sha256Bytes(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))
    .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
});

// Every length up to three blocks, so each place the padding and the length can fall (55, 56, 63, 64 bytes...) is met.
test('the JavaScript digest agrees with Node\'s at every length to three blocks, and on a large text', () => {
  for (let length = 0; length <= 192; length++) {
    const bytes = randomBytes(length);
    expect([length, sha256Bytes(bytes)]).toEqual([length, node(bytes)]);
  }
  const big = randomBytes(1048576 + 3); // a script's limit, and then some
  expect(sha256Bytes(big)).toBe(node(big));
});

test('without crypto.subtle the text is hashed in JavaScript, its UTF-8 bytes, as with it', async () => {
  const text = 'Midnight 🌙 — été\n{"phosphor": 2}';
  const withSubtle = await sha256(text);
  expect(withSubtle).toBe(node(utf8(text)));
  vi.stubGlobal('crypto', {});
  expect(await sha256(text)).toBe(withSubtle);
  vi.stubGlobal('crypto', undefined);
  expect(await sha256(text)).toBe(withSubtle);
});
