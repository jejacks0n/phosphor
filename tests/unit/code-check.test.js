// The one check a record's text passes before it's in a drawing, made without a plugin: a run of codes in caret
// notation that reads back as itself, a back-quote only last, within the limits.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cleanCodes, goodCodeText } from '../../src/lib/codeCheck.js';
import { MOST_CODE_TEXT } from '../../src/lib/codes.js';

// The good ones are every record the round trip through Ctrl-A's writer and reader kept, and ^A1, a code well formed
// that Synchronet wouldn't keep (a background color): asking the format is left to a code a person types.
test('a record\'s text is good when it\'s a run of codes in caret notation that reads back as itself', () => {
  const run = '^A"a b.msg^A,'; // an included file's name runs to the next code; 85 of ^A, are 255 characters
  for (const text of ['^A,', '^AP', '^Ap', '^A^D', '^A~', '^A`', '^A"tide.msg', '^A,^A,^A,', run, '^A,^A`', '^A1', '^A,'.repeat(85)]) {
    assert.equal(goodCodeText(text), true, text);
  }
  for (const text of ['', 'hello', '^A', '^A,x', 'x^A,', '^a,', '^A,^', '^Ä', '^A\n', '^A`^A,', '^A`^A`', `^A"${'n'.repeat(MOST_CODE_TEXT)}`, 7, null]) {
    assert.equal(goodCodeText(text), false, String(text));
  }
});

test('a map from outside is cleaned to its good records, at places as placeKey writes them', () => {
  assert.deepEqual(cleanCodes({ '2,0': { text: '^A,', kind: 'wait' }, x: { text: '^A,' }, '-1,0': { text: '^A,' }, '3,0': { text: '^AR' }, '4,0': '^A,', '5,0': { text: 7 }, '6,0': null, '7,0': { text: '^A' } }), { '2,0': { text: '^A,' }, '3,0': { text: '^AR' } });
  assert.deepEqual([cleanCodes(null), cleanCodes([]), cleanCodes('x')], [{}, {}, {}]);
  // a key is kept only as placeKey writes it, so no two keys name one place
  assert.deepEqual(cleanCodes({ '01,0': { text: '^A,' }, '1,0': { text: '^AP' }, '1,00': { text: '^A,' }, '99999999999999999999,0': { text: '^A,' } }), { '1,0': { text: '^AP' } });
  const many = cleanCodes(Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`${i},0`, { text: '^A,' }])));
  assert.ok(JSON.stringify(many).length <= 16 * 1024);
  assert.deepEqual(many['0,0'], { text: '^A,' }); // the first are the ones kept
  assert.ok(Object.isFrozen(many['0,0']));
});

test('a record may hold @-codes, each a whole code of at most 128 characters, among its Ctrl-A ones', () => {
  for (const text of ['@PROTNAME-L15@', '^AP@FileNoun@', '@[Main_Menu]M@', '^A,^AP@FileNoun@^AQ', '@' + 'A'.repeat(126) + '@']) assert.equal(goodCodeText(text), true, text);
  // a broken @-code, one past 128 characters, and a Ctrl-A part that wouldn't read back, beside a good @-code
  for (const text of ['@FILE NOUN@', '@' + 'A'.repeat(127) + '@', '@ALIAS@x', '@ALIAS@^A`^A,', '^A@ALIAS@']) assert.equal(goodCodeText(text), false, text);
  // an @-code holds only the characters a reader takes in one (! to ~), so a writer never copies a control or a
  // character past ASCII into a file, whatever form the code has
  for (const text of ['@A\x1b[2J@', '@A\x1b]0;x\x07@', '@Café@', '@X€@', '@A\x00@', '@A\x7f@', '@~M\x1b~m@', '@`M`m\x01@', '@[M\x07]m@', '^AP@A\x1b@']) {
    assert.equal(goodCodeText(text), false, JSON.stringify(text));
  }
  assert.deepEqual(cleanCodes({ '0,0': { text: '@A\x1b[2J@' }, '1,0': { text: '@ALIAS@' } }), { '1,0': { text: '@ALIAS@' } });
});
